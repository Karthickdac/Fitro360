import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";
import { handleStripeWebhook, suspendExpiredGraceTenants } from "./stripeWebhook";
import { setupAccessEventsWs } from "./biometric/ws";
import { startRetentionSweeper } from "./biometric/retention";
import { startEnrolmentSync } from "./biometric/enrolment-sync";
import { storage } from "./storage";
import session from "express-session";
// @ts-ignore — cookie-signature ships no types but is a transitive dep
// of express-session we already depend on for cookie validation.
import signature from "cookie-signature";
import { isStripeConfigured, setStripeReady } from "./stripeClient";
import { pool } from "./db";

const app = express();
const httpServer = createServer(app);
app.disable("x-powered-by");
app.set("trust proxy", 1); // behind nginx on the VPS
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
  if (process.env.NODE_ENV === "production") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});
app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("select 1");
    res.json({ ok: true, db: "ok", stripe: isStripeConfigured() ? "configured" : "disabled" });
  } catch {
    res.status(503).json({ ok: false, db: "error" });
  }
});

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

// Stripe webhook MUST be registered before express.json() so the body stays raw
app.post(
  "/api/stripe/webhook",
  express.raw({ type: "application/json" }),
  handleStripeWebhook,
);

app.use(
  express.json({
    limit: "5mb",
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use(express.urlencoded({ extended: false, limit: "1mb" }));

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

// Recursively scrub sensitive keys before they hit logs. Keep this list in
// sync with any new high-value fields (device.secret, biometric template data,
// encrypted device passwords, etc.).
const SENSITIVE_KEYS = new Set([
  "secret",
  "passwordEnc",
  "password",
  "templateData",
  "rawPayload",
  "signatureDataUrl",
  "imagePreviewUrl",
  "photoUrl",
]);
function redactSensitive(value: any): any {
  if (Array.isArray(value)) return value.map(redactSensitive);
  if (value && typeof value === "object") {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEYS.has(k) ? "[REDACTED]" : redactSensitive(v);
    }
    return out;
  }
  return value;
}

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        // Redact sensitive fields (device shared secrets, biometric template
        // bytes, encrypted device passwords, raw event payloads) so they
        // never land in plaintext server logs.
        const redacted = redactSensitive(capturedJsonResponse);
        logLine += ` :: ${JSON.stringify(redacted)}`;
      }

      log(logLine);
    }
  });

  next();
});

async function initStripe() {
  if (!isStripeConfigured()) {
    log("Stripe not configured (no STRIPE_SECRET_KEY) — payments disabled", "stripe");
    setStripeReady(false);
    return;
  }
  setStripeReady(true);
  log("Stripe configured from environment; webhook secret from STRIPE_WEBHOOK_SECRET", "stripe");
}

(async () => {
  if (process.env.SEED_DEMO === "true") {
    const { seedDatabase } = await import("./seed");
    try {
      await seedDatabase();
    } catch (e) {
      console.error("Seed error:", e);
    }
  }

  await registerRoutes(httpServer, app);

  // ─── Biometric live feed (WebSocket) ─────────────────────
  // Authenticates the upgrade handshake by re-reading the connect.sid
  // cookie and looking up the corresponding session in the in-memory
  // session store. Mirrors the cookie/secret config used by express-session.
  const SESSION_SECRET = process.env.SESSION_SECRET || "fitro360-dev-secret";
  setupAccessEventsWs(httpServer, async (req) => {
    try {
      const cookieHeader = req.headers.cookie || "";
      const m = cookieHeader.match(/connect\.sid=([^;]+)/);
      if (!m) return null;
      // Cookie is URL-encoded "s:<sid>.<sig>". Strip the "s:" prefix and
      // verify the HMAC before trusting the sid.
      const raw = decodeURIComponent(m[1]);
      if (!raw.startsWith("s:")) return null;
      const unsigned = signature.unsign(raw.slice(2), SESSION_SECRET);
      if (!unsigned) return null;
      // Resolve sid → session via the session store callback. We re-use
      // the same MemoryStore that express-session installed earlier.
      const store = (session as any).MemoryStore && (app as any)._sessionStore;
      const sessionData: any = await new Promise((resolve) => {
        // express-session stores the store on the middleware instance; we
        // attached our own reference in routes.ts at session() install time.
        const s = (app as any)._sessionStore || null;
        if (!s) return resolve(null);
        s.get(unsigned, (err: any, data: any) => resolve(err ? null : data));
      });
      const userId = sessionData?.userId;
      if (!userId) return null;
      const user = await storage.getUser(userId);
      if (!user || !user.tenantId) return null;
      return { userId: user.id, tenantId: user.tenantId, role: user.role };
    } catch {
      return null;
    }
  });

  // ─── Background workers ──────────────────────────────────
  // GDPR sweep runs daily; enrolment sync polls every 60s. Both modules
  // gate themselves so calling startX twice is harmless.
  startRetentionSweeper(24 * 60 * 60 * 1000);
  startEnrolmentSync(60 * 1000);

  app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    console.error("Internal Server Error:", err);

    if (res.headersSent) {
      return next(err);
    }

    return res.status(status).json({ message });
  });

  if (process.env.NODE_ENV === "production") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  const port = parseInt(process.env.PORT || (process.env.NODE_ENV === "production" ? "4000" : "5000"), 10);
  httpServer.listen(
    {
      port,
      host: process.env.HOST || (process.env.NODE_ENV === "production" ? "127.0.0.1" : "0.0.0.0"),
      reusePort: true,
    },
    () => {
      log(`serving on port ${port}`);
      // Kick Stripe initialization off in the background after the server is listening
      initStripe();
      // Sweep for expired grace periods every 6 hours
      setInterval(suspendExpiredGraceTenants, 6 * 60 * 60 * 1000);
    },
  );
})();
