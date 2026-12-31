// Growth modules (2026-12-31): self-signup+onboarding, leads CRM,
// renewals/dues/UPI collections, member self-service, freeze, diet/workout,
// forgot-password, INR pricing. Registered from routes.ts after session setup.
import type { Express, Request, Response, NextFunction } from "express";
import bcrypt from "bcryptjs";
import QRCode from "qrcode";
import crypto from "crypto";
import { pool } from "./db";
import { storage } from "./storage";
import {
  trialEndDate, daysLeft, freezeExtendedEnd, unfreezeEnd, invoiceBalance,
  invoiceStatusFor, gstSplit, upiPayString, isValidUpiId, isValidIndianMobile,
  normalizeMobile, attendanceStreak, expiryBucket, LEAD_STATUSES, LEAD_SOURCES,
  canConvertLead, memberOwnsRecord,
} from "./module-logic";

type Helpers = {
  authMiddleware: (req: Request, res: Response, next: NextFunction) => any;
  requireRole: (...roles: string[]) => (req: Request, res: Response, next: NextFunction) => any;
};

const STAFF = ["gym_owner", "manager", "sales_executive", "platform_admin"];
const MANAGERS = ["gym_owner", "manager", "platform_admin"];

async function ensureSchema() {
  await pool.query(`
    ALTER TABLE tenants ADD COLUMN IF NOT EXISTS city text;
    ALTER TABLE tenants ADD COLUMN IF NOT EXISTS owner_name text;
    ALTER TABLE tenants ADD COLUMN IF NOT EXISTS upi_id text;
    ALTER TABLE tenants ADD COLUMN IF NOT EXISTS gstin text;
    ALTER TABLE payment_records ADD COLUMN IF NOT EXISTS reference text;
    CREATE TABLE IF NOT EXISTS leads (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id varchar NOT NULL REFERENCES tenants(id), branch_id varchar,
      name text NOT NULL, phone text NOT NULL, email text,
      source text NOT NULL DEFAULT 'walk_in', interested_plan_id varchar,
      interested_plan_name text, status text NOT NULL DEFAULT 'new',
      follow_up_date date, trial_date timestamp, notes text,
      converted_member_id varchar, created_by varchar,
      created_at timestamp DEFAULT now(), updated_at timestamp DEFAULT now());
    CREATE TABLE IF NOT EXISTS membership_freezes (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id varchar NOT NULL REFERENCES tenants(id),
      member_id varchar NOT NULL REFERENCES members(id),
      days integer NOT NULL, reason text, status text NOT NULL DEFAULT 'active',
      requested_by varchar, approved_by varchar, start_date timestamp,
      end_date timestamp, original_end timestamp, extended_end timestamp,
      actual_days_used integer, created_at timestamp DEFAULT now(), updated_at timestamp DEFAULT now());
    CREATE TABLE IF NOT EXISTS wellness_templates (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id varchar NOT NULL REFERENCES tenants(id), kind text NOT NULL,
      title text NOT NULL, description text, items jsonb DEFAULT '[]',
      is_sample boolean DEFAULT false, created_by varchar, created_at timestamp DEFAULT now());
    CREATE TABLE IF NOT EXISTS member_wellness_plans (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id varchar NOT NULL REFERENCES tenants(id),
      member_id varchar NOT NULL REFERENCES members(id), template_id varchar,
      kind text NOT NULL, title text NOT NULL, items jsonb DEFAULT '[]',
      start_date date, notes text, assigned_by varchar,
      is_active boolean DEFAULT true, created_at timestamp DEFAULT now());
    CREATE TABLE IF NOT EXISTS payment_submissions (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id varchar NOT NULL REFERENCES tenants(id),
      member_id varchar NOT NULL REFERENCES members(id), invoice_id varchar,
      amount decimal(10,2) NOT NULL, method text NOT NULL DEFAULT 'upi',
      reference text NOT NULL, status text NOT NULL DEFAULT 'pending',
      reviewed_by varchar, reviewed_at timestamp, payment_record_id varchar,
      created_at timestamp DEFAULT now());
    CREATE TABLE IF NOT EXISTS password_reset_requests (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id varchar,
      user_id varchar, identifier text NOT NULL, status text NOT NULL DEFAULT 'pending',
      reset_token_hash text, token_expires_at timestamp, handled_by varchar,
      created_at timestamp DEFAULT now(), handled_at timestamp);
    CREATE INDEX IF NOT EXISTS idx_leads_tenant ON leads(tenant_id, status);
    CREATE INDEX IF NOT EXISTS idx_freezes_member ON membership_freezes(member_id, status);
    CREATE INDEX IF NOT EXISTS idx_submissions_tenant ON payment_submissions(tenant_id, status);
  `);
  // INR pricing: replace legacy seed $ prices (29/79/199) with editable INR plans.
  await pool.query(`
    UPDATE subscription_plans SET price_monthly=999, price_annual=9990
      WHERE lower(name)='basic' AND price_monthly IN (29, 999);
    UPDATE subscription_plans SET price_monthly=1999, price_annual=19990
      WHERE lower(name)='pro' AND price_monthly IN (79, 1999);
    UPDATE subscription_plans SET price_monthly=2999, price_annual=29990
      WHERE lower(name)='premium' AND price_monthly IN (199, 2999);
  `).catch(() => {});
}

const q = async (sql: string, params: any[] = []) => (await pool.query(sql, params)).rows;
const one = async (sql: string, params: any[] = []) => (await q(sql, params))[0];

function tenantOf(req: Request): string | null {
  return (req as any).user?.tenantId || null;
}

async function memberForUser(user: any) {
  if (!user?.tenantId) return null;
  const rows = await q(`SELECT * FROM members WHERE tenant_id=$1 AND user_id=$2 LIMIT 1`, [user.tenantId, user.id]);
  if (rows[0]) return rows[0];
  // Fallback: match by email within tenant (older seeded members).
  const byEmail = await q(`SELECT * FROM members WHERE tenant_id=$1 AND lower(email)=lower($2) LIMIT 1`, [user.tenantId, user.email || ""]);
  return byEmail[0] || null;
}

async function memberBalance(tenantId: string, memberId: string) {
  const invs = await q(`SELECT * FROM invoices WHERE tenant_id=$1 AND customer_id=$2 ORDER BY created_at DESC`, [tenantId, memberId]);
  const pays = await q(`SELECT * FROM payment_records WHERE tenant_id=$1 AND member_id=$2 AND status='completed' ORDER BY created_at DESC`, [tenantId, memberId]);
  let due = 0;
  const invoices = invs.map((inv: any) => {
    const linked = pays.filter((p: any) => p.invoice_id === inv.id);
    const paid = linked.reduce((s: number, p: any) => s + Number(p.amount), 0);
    const balance = invoiceBalance(Number(inv.total), linked);
    if (balance > 0) due += balance;
    return { ...inv, paid, balance, computedStatus: invoiceStatusFor(Number(inv.total), paid) };
  });
  return { invoices, payments: pays, balanceDue: Math.round(due * 100) / 100 };
}

async function recordPayment(tenantId: string, memberId: string, invoiceId: string | null, amount: number, method: string, reference: string | null, description: string) {
  const row = await one(
    `INSERT INTO payment_records (tenant_id, member_id, invoice_id, amount, currency, method, status, description, reference)
     VALUES ($1,$2,$3,$4,'INR',$5,'completed',$6,$7) RETURNING *`,
    [tenantId, memberId, invoiceId, amount, method, description, reference]);
  if (invoiceId) {
    const inv = await one(`SELECT * FROM invoices WHERE id=$1 AND tenant_id=$2`, [invoiceId, tenantId]);
    if (inv) {
      const pays = await q(`SELECT amount FROM payment_records WHERE invoice_id=$1 AND status='completed'`, [invoiceId]);
      const paid = pays.reduce((s: number, p: any) => s + Number(p.amount), 0);
      await pool.query(`UPDATE invoices SET status=$1 WHERE id=$2`, [invoiceStatusFor(Number(inv.total), paid), invoiceId]);
    }
  }
  return row;
}

export async function registerModuleRoutes(app: Express, h: Helpers) {
  await ensureSchema();
  const { authMiddleware, requireRole } = h;

  // ─── Public: plans + signup + forgot password ─────────────────────
  app.get("/api/public/plans", async (_req, res) => {
    const plans = await q(`SELECT id, name, price_monthly, price_annual, max_members, features, is_popular
      FROM subscription_plans WHERE is_active IS DISTINCT FROM false ORDER BY price_monthly ASC`);
    res.json({ plans, currency: "INR", trialDays: 14 });
  });

  const signupAttempts = new Map<string, { count: number; resetAt: number }>();
  app.post("/api/public/signup", async (req: Request, res: Response) => {
    try {
      const key = String(req.ip || "unknown");
      const now = Date.now();
      const rec = signupAttempts.get(key);
      if (rec && rec.resetAt > now && rec.count >= 5)
        return res.status(429).json({ message: "Too many signup attempts. Please try again later." });
      signupAttempts.set(key, rec && rec.resetAt > now ? { count: rec.count + 1, resetAt: rec.resetAt } : { count: 1, resetAt: now + 60 * 60 * 1000 });

      const { gymName, ownerName, mobile, email, city, password, plan } = req.body || {};
      if (!gymName?.trim() || !ownerName?.trim() || !email?.trim() || !password)
        return res.status(400).json({ message: "Gym name, owner name, email and password are required." });
      if (!isValidIndianMobile(mobile || ""))
        return res.status(400).json({ message: "Enter a valid 10-digit Indian mobile number." });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
        return res.status(400).json({ message: "Enter a valid email address." });
      if (String(password).length < 8)
        return res.status(400).json({ message: "Password must be at least 8 characters." });
      const phone = normalizeMobile(mobile);
      const mail = email.trim().toLowerCase();
      const dupUser = await one(`SELECT id FROM users WHERE lower(email)=$1 OR lower(username)=$1 OR phone=$2 OR phone=$3 LIMIT 1`, [mail, phone, `+91${phone}`]);
      if (dupUser) return res.status(409).json({ message: "An account with this email or mobile already exists. Please sign in instead." });
      const dupTenant = await one(`SELECT id FROM tenants WHERE lower(email)=$1 OR phone=$2 OR phone=$3 LIMIT 1`, [mail, phone, `+91${phone}`]);
      if (dupTenant) return res.status(409).json({ message: "A gym with this email or mobile is already registered. Please sign in instead." });

      const planName = ["basic", "pro", "premium"].includes(String(plan || "").toLowerCase()) ? String(plan).toLowerCase() : "basic";
      const trialEndsAt = trialEndDate(new Date(), 14);
      const tenant = await storage.createTenant({
        gymName: gymName.trim(), email: mail, phone, city: city?.trim() || null,
        ownerName: ownerName.trim(), address: city?.trim() || null, market: "india",
        subscriptionPlan: planName, subscriptionStatus: "trialing",
        trialEndsAt, isActive: true,
      } as any);
      const branch = await storage.createBranch({
        tenantId: tenant.id, name: `${gymName.trim()} - Main Branch`,
        address: city?.trim() || null, phone, email: mail, isActive: true,
      } as any);
      const [firstName, ...rest] = ownerName.trim().split(/\s+/);
      const hashed = await bcrypt.hash(String(password), 10);
      const user = await storage.createUser({
        tenantId: tenant.id, branchId: branch.id, username: mail, email: mail,
        password: hashed, role: "gym_owner", firstName, lastName: rest.join(" ") || "-",
        phone, isActive: true,
      } as any);
      // Starter membership plans so onboarding is one tap, prices editable.
      for (const [name, days, price] of [["Monthly", 30, 1000], ["Quarterly", 90, 2700], ["Yearly", 365, 9000]] as const) {
        await pool.query(`INSERT INTO membership_plans (tenant_id, name, duration_days, duration_type, price, currency, is_active)
          VALUES ($1,$2,$3,$4,$5,'INR',true)`,
          [tenant.id, name, days, days >= 365 ? "yearly" : days >= 90 ? "quarterly" : "monthly", price]);
      }
      await new Promise<void>((resolve) => (req as any).session.regenerate(() => resolve()));
      (req as any).session.userId = user.id;
      const { password: _pw, ...safeUser } = user as any;
      return res.status(201).json({ user: safeUser, tenant, trialEndsAt, trialDaysLeft: 14 });
    } catch (e: any) {
      return res.status(400).json({ message: e.message || "Signup failed" });
    }
  });

  app.post("/api/public/forgot-password", async (req: Request, res: Response) => {
    const identifier = String(req.body?.identifier || "").trim();
    if (!identifier) return res.status(400).json({ message: "Enter your email, mobile or username." });
    const user = await one(
      `SELECT * FROM users WHERE lower(email)=lower($1) OR lower(username)=lower($1) OR phone=$1 OR phone=$2 LIMIT 1`,
      [identifier, normalizeMobile(identifier)]);
    const smtpConfigured = !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
    let token: string | null = null;
    if (user && smtpConfigured) {
      token = crypto.randomBytes(24).toString("hex");
    }
    await pool.query(
      `INSERT INTO password_reset_requests (tenant_id, user_id, identifier, reset_token_hash, token_expires_at)
       VALUES ($1,$2,$3,$4,$5)`,
      [user?.tenant_id || null, user?.id || null, identifier,
       token ? crypto.createHash("sha256").update(token).digest("hex") : null,
       token ? new Date(Date.now() + 60 * 60 * 1000) : null]);
    if (user && smtpConfigured && token) {
      try {
        const nodemailer = await import("nodemailer" as any).catch(() => null);
        if (nodemailer) {
          const transport = nodemailer.createTransport({
            host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
            secure: process.env.SMTP_SECURE === "true",
            auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
          });
          const base = process.env.PUBLIC_BASE_URL || "https://www.fitro360.com";
          await transport.sendMail({
            from: process.env.SMTP_FROM || process.env.SMTP_USER, to: user.email,
            subject: "Fitro360 password reset",
            text: `Reset your Fitro360 password within 1 hour: ${base}/reset-password?token=${token}`,
          });
          return res.json({ message: "Password reset link sent to your email.", emailed: true });
        }
      } catch { /* fall through to honest admin-reset message */ }
    }
    return res.json({
      emailed: false,
      message: "Request received. Your gym admin will reset your password and share the new one with you. If you are the gym owner, Fitro360 support will help you.",
    });
  });

  app.post("/api/public/reset-password", async (req: Request, res: Response) => {
    const { token, password } = req.body || {};
    if (!token || !password || String(password).length < 8)
      return res.status(400).json({ message: "A valid reset link and a password of at least 8 characters are required." });
    const hash = crypto.createHash("sha256").update(String(token)).digest("hex");
    const row = await one(`SELECT * FROM password_reset_requests WHERE reset_token_hash=$1 AND status='pending' AND token_expires_at > now()`, [hash]);
    if (!row?.user_id) return res.status(400).json({ message: "This reset link is invalid or expired. Please request again." });
    await pool.query(`UPDATE users SET password=$1 WHERE id=$2`, [await bcrypt.hash(String(password), 10), row.user_id]);
    await pool.query(`UPDATE password_reset_requests SET status='done', handled_at=now() WHERE id=$1`, [row.id]);
    return res.json({ message: "Password updated. Please sign in." });
  });

  // Password reset requests: platform admin sees all, gym owner own tenant.
  app.get("/api/password-reset-requests", authMiddleware, requireRole("gym_owner", "platform_admin"), async (req, res) => {
    const user = (req as any).user;
    const rows = user.role === "platform_admin"
      ? await q(`SELECT r.*, t.gym_name FROM password_reset_requests r LEFT JOIN tenants t ON t.id=r.tenant_id ORDER BY r.created_at DESC LIMIT 100`)
      : await q(`SELECT r.*, t.gym_name FROM password_reset_requests r LEFT JOIN tenants t ON t.id=r.tenant_id WHERE r.tenant_id=$1 ORDER BY r.created_at DESC LIMIT 100`, [user.tenantId]);
    res.json(rows);
  });
  app.post("/api/password-reset-requests/:id/reset", authMiddleware, requireRole("gym_owner", "platform_admin"), async (req, res) => {
    const user = (req as any).user;
    const row = await one(`SELECT * FROM password_reset_requests WHERE id=$1`, [req.params.id]);
    if (!row || !row.user_id) return res.status(404).json({ message: "Request not found or no matching account." });
    if (user.role !== "platform_admin" && row.tenant_id !== user.tenantId)
      return res.status(404).json({ message: "Request not found." });
    const temp = `Fitro@${crypto.randomInt(100000, 999999)}`;
    await pool.query(`UPDATE users SET password=$1 WHERE id=$2`, [await bcrypt.hash(temp, 10), row.user_id]);
    await pool.query(`UPDATE password_reset_requests SET status='done', handled_by=$1, handled_at=now() WHERE id=$2`, [user.id, row.id]);
    res.json({ message: "Temporary password created. Share it with the user directly.", temporaryPassword: temp });
  });

  // ─── Onboarding checklist + trial state ───────────────────────────
  app.get("/api/onboarding", authMiddleware, requireRole(...STAFF), async (req, res) => {
    const tenantId = tenantOf(req);
    if (!tenantId) return res.status(400).json({ message: "No tenant associated" });
    const tenant = await storage.getTenant(tenantId);
    const counts = await one(`SELECT
      (SELECT count(*)::int FROM branches WHERE tenant_id=$1) AS branches,
      (SELECT count(*)::int FROM membership_plans WHERE tenant_id=$1) AS plans,
      (SELECT count(*)::int FROM users WHERE tenant_id=$1 AND role='trainer') AS trainers,
      (SELECT count(*)::int FROM members WHERE tenant_id=$1) AS members,
      (SELECT count(*)::int FROM leads WHERE tenant_id=$1) AS leads`, [tenantId]);
    const steps = [
      { key: "branch", label: "Add your branch", done: counts.branches > 0, href: "/branches" },
      { key: "plans", label: "Set membership plans & prices", done: counts.plans > 0, href: "/membership-plans" },
      { key: "upi", label: "Add gym UPI ID for collections", done: !!(tenant as any)?.upiId, href: "/settings" },
      { key: "trainers", label: "Add trainers", done: counts.trainers > 0, href: "/trainers" },
      { key: "members", label: "Add your first members", done: counts.members > 0, href: "/members" },
      { key: "leads", label: "Add enquiries / leads", done: counts.leads > 0, href: "/leads" },
    ];
    res.json({
      steps, counts,
      trial: {
        status: (tenant as any)?.subscriptionStatus || null,
        trialEndsAt: (tenant as any)?.trialEndsAt || null,
        daysLeft: daysLeft((tenant as any)?.trialEndsAt),
        plan: (tenant as any)?.subscriptionPlan || null,
      },
    });
  });

  // Gym collection settings (UPI / GSTIN) — owner only.
  app.patch("/api/tenant/collection-settings", authMiddleware, requireRole("gym_owner", "platform_admin"), async (req, res) => {
    const tenantId = tenantOf(req);
    if (!tenantId) return res.status(400).json({ message: "No tenant associated" });
    const { upiId, gstin } = req.body || {};
    if (upiId && !isValidUpiId(upiId)) return res.status(400).json({ message: "Enter a valid UPI ID, e.g. yourgym@okhdfcbank" });
    if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(gstin).toUpperCase()))
      return res.status(400).json({ message: "Enter a valid 15-character GSTIN." });
    const row = await one(`UPDATE tenants SET upi_id=$1, gstin=$2 WHERE id=$3 RETURNING id, gym_name, upi_id, gstin`,
      [upiId?.trim() || null, gstin ? String(gstin).toUpperCase() : null, tenantId]);
    res.json(row);
  });
  app.get("/api/tenant/collection-settings", authMiddleware, requireRole(...STAFF, "member", "trainer"), async (req, res) => {
    const tenantId = tenantOf(req);
    if (!tenantId) return res.json({ upi_id: null, gstin: null });
    res.json(await one(`SELECT id, gym_name, upi_id, gstin, phone FROM tenants WHERE id=$1`, [tenantId]));
  });

  // ─── Leads / CRM ──────────────────────────────────────────────────
  app.get("/api/leads", authMiddleware, requireRole(...STAFF), async (req, res) => {
    const tenantId = tenantOf(req);
    const rows = await q(`SELECT * FROM leads WHERE tenant_id=$1 ORDER BY
      CASE WHEN follow_up_date IS NOT NULL AND follow_up_date <= CURRENT_DATE AND status NOT IN ('converted','lost') THEN 0 ELSE 1 END,
      follow_up_date ASC NULLS LAST, created_at DESC`, [tenantId]);
    const stats = await one(`SELECT count(*)::int AS total,
      count(*) FILTER (WHERE status='converted')::int AS converted,
      count(*) FILTER (WHERE status NOT IN ('converted','lost') AND follow_up_date <= CURRENT_DATE)::int AS follow_up_due,
      count(*) FILTER (WHERE status='trial_booked')::int AS trials
      FROM leads WHERE tenant_id=$1`, [tenantId]);
    res.json({ leads: rows, stats: { ...stats, conversionRate: stats.total ? Math.round((stats.converted / stats.total) * 100) : 0 } });
  });
  app.post("/api/leads", authMiddleware, requireRole(...STAFF), async (req, res) => {
    const tenantId = tenantOf(req); const user = (req as any).user;
    const { name, phone, email, source, interestedPlanId, interestedPlanName, followUpDate, notes, branchId } = req.body || {};
    if (!name?.trim() || !isValidIndianMobile(phone || ""))
      return res.status(400).json({ message: "Lead name and a valid 10-digit mobile are required." });
    const row = await one(`INSERT INTO leads (tenant_id, branch_id, name, phone, email, source, interested_plan_id, interested_plan_name, follow_up_date, notes, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [tenantId, branchId || null, name.trim(), normalizeMobile(phone), email?.trim() || null,
       (LEAD_SOURCES as readonly string[]).includes(source) ? source : "walk_in",
       interestedPlanId || null, interestedPlanName || null, followUpDate || null, notes || null, user.id]);
    res.status(201).json(row);
  });
  app.patch("/api/leads/:id", authMiddleware, requireRole(...STAFF), async (req, res) => {
    const tenantId = tenantOf(req);
    const lead = await one(`SELECT * FROM leads WHERE id=$1 AND tenant_id=$2`, [req.params.id, tenantId]);
    if (!lead) return res.status(404).json({ message: "Lead not found" });
    const { status, followUpDate, notes, trialDate, source, interestedPlanName } = req.body || {};
    if (status && !(LEAD_STATUSES as readonly string[]).includes(status))
      return res.status(400).json({ message: "Invalid lead status" });
    const row = await one(`UPDATE leads SET status=COALESCE($1,status), follow_up_date=COALESCE($2,follow_up_date),
      notes=COALESCE($3,notes), trial_date=COALESCE($4,trial_date), source=COALESCE($5,source),
      interested_plan_name=COALESCE($6,interested_plan_name), updated_at=now() WHERE id=$7 RETURNING *`,
      [status || null, followUpDate || null, notes ?? null, trialDate || null, source || null, interestedPlanName || null, lead.id]);
    res.json(row);
  });
  app.post("/api/leads/:id/trial", authMiddleware, requireRole(...STAFF), async (req, res) => {
    const tenantId = tenantOf(req);
    const lead = await one(`SELECT * FROM leads WHERE id=$1 AND tenant_id=$2`, [req.params.id, tenantId]);
    if (!lead) return res.status(404).json({ message: "Lead not found" });
    const trialDate = req.body?.trialDate ? new Date(req.body.trialDate) : new Date(Date.now() + 86400000);
    const row = await one(`UPDATE leads SET status='trial_booked', trial_date=$1, updated_at=now() WHERE id=$2 RETURNING *`, [trialDate, lead.id]);
    res.json(row);
  });
  app.post("/api/leads/:id/convert", authMiddleware, requireRole(...STAFF), async (req, res) => {
    const tenantId = tenantOf(req); if (!tenantId) return res.status(400).json({ message: "No tenant" });
    const lead = await one(`SELECT * FROM leads WHERE id=$1 AND tenant_id=$2`, [req.params.id, tenantId]);
    if (!lead) return res.status(404).json({ message: "Lead not found" });
    if (!canConvertLead(lead.status)) return res.status(400).json({ message: `Lead is already ${lead.status}.` });
    const planId = req.body?.membershipPlanId || lead.interested_plan_id || null;
    let plan: any = null;
    if (planId) plan = await one(`SELECT * FROM membership_plans WHERE id=$1 AND tenant_id=$2`, [planId, tenantId]);
    const [firstName, ...rest] = String(lead.name).trim().split(/\s+/);
    const start = new Date();
    const end = plan ? new Date(start.getTime() + Number(plan.duration_days || 30) * 86400000) : null;
    const member = await storage.createMember({
      tenantId, branchId: lead.branch_id || null, firstName, lastName: rest.join(" ") || "-",
      email: lead.email || `${lead.phone}@member.fitro360.local`, phone: lead.phone,
      membershipPlanId: plan?.id || null, membershipType: plan?.duration_type || "monthly",
      membershipStart: start, membershipEnd: end, status: "active",
      notes: `Converted from lead (${lead.source})`,
    } as any);
    let invoice = null;
    if (plan && Number(plan.price) > 0) {
      invoice = await one(`INSERT INTO invoices (tenant_id, invoice_number, type, customer_id, items, subtotal, gst_rate, gst_amount, total, status)
        VALUES ($1,$2,'membership',$3,$4,$5,0,0,$5,'pending') RETURNING *`,
        [tenantId, `INV-${Date.now().toString(36).toUpperCase()}`, member.id,
         JSON.stringify([{ name: plan.name, quantity: 1, unitPrice: Number(plan.price), total: Number(plan.price) }]), Number(plan.price)]);
    }
    await pool.query(`UPDATE leads SET status='converted', converted_member_id=$1, updated_at=now() WHERE id=$2`, [member.id, lead.id]);
    res.status(201).json({ member, invoice });
  });
  app.delete("/api/leads/:id", authMiddleware, requireRole(...MANAGERS), async (req, res) => {
    const row = await one(`DELETE FROM leads WHERE id=$1 AND tenant_id=$2 RETURNING id`, [req.params.id, tenantOf(req)]);
    if (!row) return res.status(404).json({ message: "Lead not found" });
    res.json({ message: "Lead deleted" });
  });

  // ─── Renewals, dues & collections ─────────────────────────────────
  app.get("/api/renewals", authMiddleware, requireRole(...STAFF), async (req, res) => {
    const tenantId = tenantOf(req);
    const members = await q(`SELECT m.*, p.name AS plan_name, p.price AS plan_price FROM members m
      LEFT JOIN membership_plans p ON p.id=m.membership_plan_id WHERE m.tenant_id=$1 ORDER BY m.membership_end ASC NULLS LAST`, [tenantId]);
    const out = [];
    for (const m of members) {
      const bal = await memberBalance(tenantId!, m.id);
      out.push({ ...m, bucket: expiryBucket(m.membership_end), daysLeft: daysLeft(m.membership_end), balanceDue: bal.balanceDue });
    }
    const subs = await q(`SELECT s.*, m.first_name, m.last_name, m.phone FROM payment_submissions s
      JOIN members m ON m.id=s.member_id WHERE s.tenant_id=$1 AND s.status='pending' ORDER BY s.created_at DESC`, [tenantId]);
    const freezes = await q(`SELECT f.*, m.first_name, m.last_name FROM membership_freezes f
      JOIN members m ON m.id=f.member_id WHERE f.tenant_id=$1 AND f.status IN ('requested','active') ORDER BY f.created_at DESC`, [tenantId]);
    res.json({
      members: out, pendingSubmissions: subs, freezes,
      summary: {
        expired: out.filter((m: any) => m.bucket === "expired").length,
        expiring7: out.filter((m: any) => ["1d", "3d", "7d"].includes(m.bucket)).length,
        totalDue: Math.round(out.reduce((s: number, m: any) => s + m.balanceDue, 0) * 100) / 100,
        dueMembers: out.filter((m: any) => m.balanceDue > 0).length,
      },
    });
  });

  app.post("/api/collections/pay", authMiddleware, requireRole(...STAFF), async (req, res) => {
    const tenantId = tenantOf(req); if (!tenantId) return res.status(400).json({ message: "No tenant" });
    const { memberId, invoiceId, amount, method, reference } = req.body || {};
    const amt = Number(amount);
    if (!memberId || !(amt > 0)) return res.status(400).json({ message: "Member and a positive amount are required." });
    const member = await one(`SELECT * FROM members WHERE id=$1 AND tenant_id=$2`, [memberId, tenantId]);
    if (!member) return res.status(404).json({ message: "Member not found" });
    if (invoiceId) {
      const inv = await one(`SELECT * FROM invoices WHERE id=$1 AND tenant_id=$2 AND customer_id=$3`, [invoiceId, tenantId, memberId]);
      if (!inv) return res.status(404).json({ message: "Invoice not found for this member" });
      const bal = invoiceBalance(Number(inv.total), await q(`SELECT amount,status FROM payment_records WHERE invoice_id=$1`, [invoiceId]));
      if (amt > bal + 0.009) return res.status(400).json({ message: `Amount exceeds balance due ₹${bal.toFixed(2)}` });
    }
    const payment = await recordPayment(tenantId, memberId, invoiceId || null, amt,
      ["cash", "upi", "card", "bank"].includes(method) ? method : "cash", reference || null, "Membership collection");
    const bal = await memberBalance(tenantId, memberId);
    res.status(201).json({ payment, balanceDue: bal.balanceDue });
  });

  app.post("/api/collections/upi-qr", authMiddleware, async (req, res) => {
    const user = (req as any).user; const tenantId = tenantOf(req);
    const amount = Number(req.body?.amount);
    if (!(amount > 0)) return res.status(400).json({ message: "Positive amount required" });
    const tenant = await one(`SELECT gym_name, upi_id FROM tenants WHERE id=$1`, [tenantId]);
    if (!tenant?.upi_id) return res.status(400).json({ message: "Gym UPI ID is not set. Ask the gym to add it in Settings." });
    const memberId = user.role === "member" ? (await memberForUser(user))?.id : req.body?.memberId;
    const upi = upiPayString({ upiId: tenant.upi_id, payeeName: tenant.gym_name, amount, note: `Fitro360 ${memberId || ""}`.trim() });
    const qrDataUrl = await QRCode.toDataURL(upi, { width: 320, margin: 1 });
    res.json({ upi, qrDataUrl, amount, upiId: tenant.upi_id, payeeName: tenant.gym_name });
  });

  app.post("/api/collections/submit-upi", authMiddleware, async (req, res) => {
    const user = (req as any).user; const tenantId = tenantOf(req);
    const amount = Number(req.body?.amount); const reference = String(req.body?.reference || "").trim();
    if (!(amount > 0) || reference.length < 4) return res.status(400).json({ message: "Amount and UTR/reference are required." });
    let memberId = req.body?.memberId;
    if (user.role === "member") memberId = (await memberForUser(user))?.id;
    if (!memberId) return res.status(400).json({ message: "Member not found" });
    const member = await one(`SELECT * FROM members WHERE id=$1 AND tenant_id=$2`, [memberId, tenantId]);
    if (!member) return res.status(404).json({ message: "Member not found" });
    const dup = await one(`SELECT id FROM payment_submissions WHERE tenant_id=$1 AND reference=$2 AND status IN ('pending','approved')`, [tenantId, reference]);
    if (dup) return res.status(409).json({ message: "This UTR/reference was already submitted." });
    const row = await one(`INSERT INTO payment_submissions (tenant_id, member_id, invoice_id, amount, method, reference)
      VALUES ($1,$2,$3,$4,'upi',$5) RETURNING *`, [tenantId, memberId, req.body?.invoiceId || null, amount, reference]);
    res.status(201).json({ submission: row, message: "Submitted. Gym will verify and approve." });
  });

  app.post("/api/collections/submissions/:id/review", authMiddleware, requireRole(...STAFF), async (req, res) => {
    const tenantId = tenantOf(req); const user = (req as any).user;
    const sub = await one(`SELECT * FROM payment_submissions WHERE id=$1 AND tenant_id=$2`, [req.params.id, tenantId]);
    if (!sub) return res.status(404).json({ message: "Submission not found" });
    if (sub.status !== "pending") return res.status(400).json({ message: `Already ${sub.status}` });
    if (req.body?.approve) {
      const payment = await recordPayment(tenantId!, sub.member_id, sub.invoice_id, Number(sub.amount), "upi", sub.reference, "UPI payment (verified)");
      await pool.query(`UPDATE payment_submissions SET status='approved', reviewed_by=$1, reviewed_at=now(), payment_record_id=$2 WHERE id=$3`, [user.id, payment.id, sub.id]);
      const bal = await memberBalance(tenantId!, sub.member_id);
      return res.json({ message: "Approved and recorded", payment, balanceDue: bal.balanceDue });
    }
    await pool.query(`UPDATE payment_submissions SET status='rejected', reviewed_by=$1, reviewed_at=now() WHERE id=$2`, [user.id, sub.id]);
    res.json({ message: "Rejected" });
  });

  // Receipt / GST invoice data for print
  app.get("/api/collections/receipt/:paymentId", authMiddleware, async (req, res) => {
    const user = (req as any).user; const tenantId = tenantOf(req);
    const pay = await one(`SELECT p.*, m.first_name, m.last_name, m.phone AS member_phone, m.user_id AS member_user_id
      FROM payment_records p LEFT JOIN members m ON m.id=p.member_id WHERE p.id=$1 AND p.tenant_id=$2`, [req.params.paymentId, tenantId]);
    if (!pay) return res.status(404).json({ message: "Payment not found" });
    if (user.role === "member" && pay.member_user_id !== user.id) return res.status(404).json({ message: "Payment not found" });
    const tenant = await one(`SELECT gym_name, address, city, phone, email, gstin, upi_id FROM tenants WHERE id=$1`, [tenantId]);
    const bal = pay.member_id ? await memberBalance(tenantId!, pay.member_id) : { balanceDue: 0 };
    res.json({
      payment: pay, tenant, balanceDue: bal.balanceDue,
      gst: tenant?.gstin ? gstSplit(Number(pay.amount), 18) : null,
      receiptNo: `RCPT-${String(pay.id).slice(0, 8).toUpperCase()}`,
    });
  });

  // Renew membership (extends end, raises invoice for plan price)
  app.post("/api/renewals/:memberId/renew", authMiddleware, requireRole(...STAFF), async (req, res) => {
    const tenantId = tenantOf(req);
    const member = await one(`SELECT * FROM members WHERE id=$1 AND tenant_id=$2`, [req.params.memberId, tenantId]);
    if (!member) return res.status(404).json({ message: "Member not found" });
    const planId = req.body?.membershipPlanId || member.membership_plan_id;
    const plan = planId ? await one(`SELECT * FROM membership_plans WHERE id=$1 AND tenant_id=$2`, [planId, tenantId]) : null;
    if (!plan) return res.status(400).json({ message: "Select a membership plan to renew." });
    const base = member.membership_end && new Date(member.membership_end) > new Date() ? new Date(member.membership_end) : new Date();
    const end = new Date(base.getTime() + Number(plan.duration_days || 30) * 86400000);
    await pool.query(`UPDATE members SET membership_plan_id=$1, membership_end=$2, status='active' WHERE id=$3`, [plan.id, end, member.id]);
    const invoice = await one(`INSERT INTO invoices (tenant_id, invoice_number, type, customer_id, items, subtotal, gst_rate, gst_amount, total, status)
      VALUES ($1,$2,'membership',$3,$4,$5,0,0,$5,'pending') RETURNING *`,
      [tenantId, `INV-${Date.now().toString(36).toUpperCase()}`, member.id,
       JSON.stringify([{ name: `${plan.name} renewal`, quantity: 1, unitPrice: Number(plan.price), total: Number(plan.price) }]), Number(plan.price)]);
    res.json({ message: "Renewed", membershipEnd: end, invoice });
  });

  // ─── Membership freeze ────────────────────────────────────────────
  async function activeFreeze(memberId: string) {
    return one(`SELECT * FROM membership_freezes WHERE member_id=$1 AND status IN ('requested','active') ORDER BY created_at DESC LIMIT 1`, [memberId]);
  }
  app.get("/api/freezes", authMiddleware, requireRole(...STAFF), async (req, res) => {
    res.json(await q(`SELECT f.*, m.first_name, m.last_name, m.phone FROM membership_freezes f
      JOIN members m ON m.id=f.member_id WHERE f.tenant_id=$1 ORDER BY f.created_at DESC LIMIT 200`, [tenantOf(req)]));
  });
  app.post("/api/members/:id/freeze", authMiddleware, requireRole(...STAFF), async (req, res) => {
    const tenantId = tenantOf(req); const user = (req as any).user;
    const days = Number(req.body?.days);
    if (!Number.isInteger(days) || days <= 0 || days > 180) return res.status(400).json({ message: "Freeze days must be 1-180." });
    const member = await one(`SELECT * FROM members WHERE id=$1 AND tenant_id=$2`, [req.params.id, tenantId]);
    if (!member) return res.status(404).json({ message: "Member not found" });
    if (!member.membership_end) return res.status(400).json({ message: "Member has no membership end date to freeze." });
    if (await activeFreeze(member.id)) return res.status(409).json({ message: "Member already has a pending/active freeze." });
    const originalEnd = new Date(member.membership_end);
    const extendedEnd = freezeExtendedEnd(originalEnd, days);
    const row = await one(`INSERT INTO membership_freezes (tenant_id, member_id, days, reason, status, requested_by, approved_by, start_date, end_date, original_end, extended_end)
      VALUES ($1,$2,$3,$4,'active',$5,$5,now(),now() + ($3 || ' days')::interval,$6,$7) RETURNING *`,
      [tenantId, member.id, days, req.body?.reason || null, user.id, originalEnd, extendedEnd]);
    await pool.query(`UPDATE members SET membership_end=$1, status='frozen' WHERE id=$2`, [extendedEnd, member.id]);
    res.status(201).json(row);
  });
  app.post("/api/freezes/:id/unfreeze", authMiddleware, requireRole(...STAFF), async (req, res) => {
    const tenantId = tenantOf(req);
    const f = await one(`SELECT * FROM membership_freezes WHERE id=$1 AND tenant_id=$2`, [req.params.id, tenantId]);
    if (!f) return res.status(404).json({ message: "Freeze not found" });
    if (f.status !== "active") return res.status(400).json({ message: `Freeze is ${f.status}` });
    const { end, usedDays } = unfreezeEnd(new Date(f.original_end), new Date(f.extended_end), f.days, new Date(f.start_date));
    await pool.query(`UPDATE membership_freezes SET status='completed', actual_days_used=$1, end_date=now(), updated_at=now() WHERE id=$2`, [usedDays, f.id]);
    await pool.query(`UPDATE members SET membership_end=$1, status='active' WHERE id=$2`, [end, f.member_id]);
    res.json({ message: "Unfrozen", membershipEnd: end, usedDays });
  });
  app.post("/api/freezes/:id/review", authMiddleware, requireRole(...STAFF), async (req, res) => {
    const tenantId = tenantOf(req); const user = (req as any).user;
    const f = await one(`SELECT * FROM membership_freezes WHERE id=$1 AND tenant_id=$2`, [req.params.id, tenantId]);
    if (!f) return res.status(404).json({ message: "Freeze not found" });
    if (f.status !== "requested") return res.status(400).json({ message: `Freeze is ${f.status}` });
    if (!req.body?.approve) {
      await pool.query(`UPDATE membership_freezes SET status='rejected', approved_by=$1, updated_at=now() WHERE id=$2`, [user.id, f.id]);
      return res.json({ message: "Freeze request rejected" });
    }
    const member = await one(`SELECT * FROM members WHERE id=$1 AND tenant_id=$2`, [f.member_id, tenantId]);
    if (!member?.membership_end) return res.status(400).json({ message: "Member has no membership end date." });
    const originalEnd = new Date(member.membership_end);
    const extendedEnd = freezeExtendedEnd(originalEnd, f.days);
    const row = await one(`UPDATE membership_freezes SET status='active', approved_by=$1, start_date=now(),
      end_date=now() + (days || ' days')::interval, original_end=$2, extended_end=$3, updated_at=now() WHERE id=$4 RETURNING *`,
      [user.id, originalEnd, extendedEnd, f.id]);
    await pool.query(`UPDATE members SET membership_end=$1, status='frozen' WHERE id=$2`, [extendedEnd, member.id]);
    res.json(row);
  });

  // ─── Diet & workout plans ─────────────────────────────────────────
  const SAMPLE_TEMPLATES = [
    { kind: "diet", title: "Sample: Balanced Indian Diet (Demo)", description: "Sample template — edit before assigning.", items: [
      { label: "7:00 AM", detail: "Warm water + soaked almonds (5)" },
      { label: "8:00 AM Breakfast", detail: "Idli/dosa with sambar, or oats with milk" },
      { label: "1:00 PM Lunch", detail: "Rice/roti, dal, vegetable curry, curd" },
      { label: "4:30 PM Snack", detail: "Banana or sprouts salad" },
      { label: "8:00 PM Dinner", detail: "Roti, paneer/egg curry, salad" }] },
    { kind: "workout", title: "Sample: Beginner Full Body (Demo)", description: "Sample template — edit before assigning.", items: [
      { label: "Day 1", detail: "Squats 3x12, Push-ups 3x10, Lat pulldown 3x12" },
      { label: "Day 2", detail: "Rest / 20 min walk" },
      { label: "Day 3", detail: "Deadlift light 3x8, Shoulder press 3x10, Plank 3x30s" },
      { label: "Day 4", detail: "Rest / mobility" },
      { label: "Day 5", detail: "Leg press 3x12, Chest press 3x10, Seated row 3x12" }] },
    { kind: "diet", title: "Sample: High-Protein Veg (Demo)", description: "Sample template — edit before assigning.", items: [
      { label: "Breakfast", detail: "Moong dal chilla + curd" },
      { label: "Lunch", detail: "Roti, soya curry, dal, salad" },
      { label: "Post-workout", detail: "Milk / whey if advised by trainer" },
      { label: "Dinner", detail: "Paneer bhurji + roti + vegetables" }] },
  ];
  app.get("/api/wellness/templates", authMiddleware, requireRole(...STAFF, "trainer"), async (req, res) => {
    const tenantId = tenantOf(req);
    let rows = await q(`SELECT * FROM wellness_templates WHERE tenant_id=$1 ORDER BY created_at DESC`, [tenantId]);
    if (rows.length === 0 && tenantId) {
      for (const t of SAMPLE_TEMPLATES)
        await pool.query(`INSERT INTO wellness_templates (tenant_id, kind, title, description, items, is_sample) VALUES ($1,$2,$3,$4,$5,true)`,
          [tenantId, t.kind, t.title, t.description, JSON.stringify(t.items)]);
      rows = await q(`SELECT * FROM wellness_templates WHERE tenant_id=$1 ORDER BY created_at DESC`, [tenantId]);
    }
    res.json(rows);
  });
  app.post("/api/wellness/templates", authMiddleware, requireRole(...STAFF, "trainer"), async (req, res) => {
    const { kind, title, description, items } = req.body || {};
    if (!["diet", "workout"].includes(kind) || !title?.trim()) return res.status(400).json({ message: "Kind (diet/workout) and title required." });
    const cleanItems = Array.isArray(items) ? items.filter((i: any) => i?.label && i?.detail).slice(0, 50) : [];
    const row = await one(`INSERT INTO wellness_templates (tenant_id, kind, title, description, items, created_by)
      VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`, [tenantOf(req), kind, title.trim(), description || null, JSON.stringify(cleanItems), (req as any).user.id]);
    res.status(201).json(row);
  });
  app.delete("/api/wellness/templates/:id", authMiddleware, requireRole(...MANAGERS, "trainer"), async (req, res) => {
    const row = await one(`DELETE FROM wellness_templates WHERE id=$1 AND tenant_id=$2 RETURNING id`, [req.params.id, tenantOf(req)]);
    if (!row) return res.status(404).json({ message: "Template not found" });
    res.json({ message: "Deleted" });
  });
  app.get("/api/wellness/assignments", authMiddleware, requireRole(...STAFF, "trainer"), async (req, res) => {
    res.json(await q(`SELECT a.*, m.first_name, m.last_name FROM member_wellness_plans a
      JOIN members m ON m.id=a.member_id WHERE a.tenant_id=$1 AND a.is_active=true ORDER BY a.created_at DESC LIMIT 200`, [tenantOf(req)]));
  });
  app.post("/api/wellness/assign", authMiddleware, requireRole(...STAFF, "trainer"), async (req, res) => {
    const tenantId = tenantOf(req);
    const { memberId, templateId, startDate, notes } = req.body || {};
    const member = await one(`SELECT * FROM members WHERE id=$1 AND tenant_id=$2`, [memberId, tenantId]);
    if (!member) return res.status(404).json({ message: "Member not found" });
    const tpl = await one(`SELECT * FROM wellness_templates WHERE id=$1 AND tenant_id=$2`, [templateId, tenantId]);
    if (!tpl) return res.status(404).json({ message: "Template not found" });
    const row = await one(`INSERT INTO member_wellness_plans (tenant_id, member_id, template_id, kind, title, items, start_date, notes, assigned_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [tenantId, memberId, templateId, tpl.kind, tpl.title, JSON.stringify(tpl.items || []), startDate || null, notes || null, (req as any).user.id]);
    res.status(201).json(row);
  });
  app.delete("/api/wellness/assignments/:id", authMiddleware, requireRole(...STAFF, "trainer"), async (req, res) => {
    const row = await one(`UPDATE member_wellness_plans SET is_active=false WHERE id=$1 AND tenant_id=$2 RETURNING id`, [req.params.id, tenantOf(req)]);
    if (!row) return res.status(404).json({ message: "Assignment not found" });
    res.json({ message: "Removed" });
  });

  // ─── Member self-service: My Fitro ────────────────────────────────
  app.get("/api/member/me/overview", authMiddleware, async (req, res) => {
    const user = (req as any).user;
    if (user.role !== "member") return res.status(403).json({ message: "Member access only" });
    const member = await memberForUser(user);
    if (!member || !memberOwnsRecord(user, { userId: member.user_id }))
      return res.status(404).json({ message: "Member profile not linked. Please ask your gym to link your login." });
    const tenantId = user.tenantId;
    const plan = member.membership_plan_id
      ? await one(`SELECT * FROM membership_plans WHERE id=$1 AND tenant_id=$2`, [member.membership_plan_id, tenantId]) : null;
    const attendance = await q(`SELECT * FROM attendance WHERE tenant_id=$1 AND member_id=$2 ORDER BY check_in_time DESC LIMIT 90`, [tenantId, member.id]);
    const bal = await memberBalance(tenantId, member.id);
    const bookings = await q(`SELECT b.*, s.title, s.start_time, s.end_time FROM session_bookings b
      JOIN trainer_sessions s ON s.id=b.session_id WHERE b.member_id=$1 AND s.tenant_id=$2 AND b.status='confirmed'
      ORDER BY s.start_time ASC LIMIT 20`, [member.id, tenantId]);
    const sessions = await q(`SELECT s.*, u.first_name AS trainer_first, u.last_name AS trainer_last FROM trainer_sessions s
      LEFT JOIN users u ON u.id=s.trainer_id WHERE s.tenant_id=$1 AND s.start_time > now() - interval '1 day'
      ORDER BY s.start_time ASC LIMIT 30`, [tenantId]);
    const wellness = await q(`SELECT * FROM member_wellness_plans WHERE tenant_id=$1 AND member_id=$2 AND is_active=true ORDER BY created_at DESC`, [tenantId, member.id]);
    const freezes = await q(`SELECT * FROM membership_freezes WHERE tenant_id=$1 AND member_id=$2 ORDER BY created_at DESC LIMIT 10`, [tenantId, member.id]);
    const tenant = await one(`SELECT gym_name, upi_id, phone FROM tenants WHERE id=$1`, [tenantId]);
    const { password: _pw, ...safeMember } = member;
    res.json({
      member: safeMember, plan, tenant,
      expiry: { end: member.membership_end, daysLeft: daysLeft(member.membership_end), bucket: expiryBucket(member.membership_end) },
      attendance, streak: attendanceStreak(attendance.map((a: any) => a.check_in_time)),
      payments: bal.payments, invoices: bal.invoices, balanceDue: bal.balanceDue,
      bookings, sessions, wellness, freezes,
    });
  });
  app.post("/api/member/me/freeze-request", authMiddleware, async (req, res) => {
    const user = (req as any).user;
    if (user.role !== "member") return res.status(403).json({ message: "Member access only" });
    const days = Number(req.body?.days);
    if (!Number.isInteger(days) || days <= 0 || days > 90) return res.status(400).json({ message: "Freeze days must be 1-90." });
    const member = await memberForUser(user);
    if (!member) return res.status(404).json({ message: "Member profile not linked." });
    if (await activeFreeze(member.id)) return res.status(409).json({ message: "You already have a pending/active freeze." });
    const row = await one(`INSERT INTO membership_freezes (tenant_id, member_id, days, reason, status, requested_by)
      VALUES ($1,$2,$3,$4,'requested',$5) RETURNING *`, [user.tenantId, member.id, days, req.body?.reason || null, user.id]);
    res.status(201).json({ freeze: row, message: "Freeze request sent to your gym." });
  });

  // ─── SaaS platform layer: limits, admin, subscription billing ─────
  await pool.query(`
    ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS max_branches integer;
    ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS max_trainers integer;
    CREATE TABLE IF NOT EXISTS admin_audit_log (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(), admin_id varchar,
      action text NOT NULL, tenant_id varchar, details jsonb, created_at timestamp DEFAULT now());
    CREATE TABLE IF NOT EXISTS subscription_payments (
      id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id varchar NOT NULL REFERENCES tenants(id),
      amount decimal(10,2) NOT NULL, method text NOT NULL DEFAULT 'upi',
      reference text, plan_name text, period_months integer DEFAULT 1,
      period_start timestamp, period_end timestamp, recorded_by varchar,
      created_at timestamp DEFAULT now());
  `);
  await pool.query(`
    UPDATE subscription_plans SET max_members=COALESCE(max_members,100), max_branches=1, max_trainers=5 WHERE lower(name)='basic';
    UPDATE subscription_plans SET max_members=COALESCE(max_members,500), max_branches=3, max_trainers=20 WHERE lower(name)='pro';
    UPDATE subscription_plans SET max_members=COALESCE(max_members,5000), max_branches=10, max_trainers=100 WHERE lower(name)='premium';
  `).catch(() => {});

  const PLAN_LIMITS: Record<string, { members: number; branches: number; trainers: number }> = {
    basic: { members: 100, branches: 1, trainers: 5 },
    pro: { members: 500, branches: 3, trainers: 20 },
    premium: { members: 5000, branches: 10, trainers: 100 },
  };
  async function usageFor(tenantId: string) {
    const tenant = await one(`SELECT * FROM tenants WHERE id=$1`, [tenantId]);
    const planKey = String(tenant?.subscription_plan || "basic").toLowerCase();
    const planRow = await one(`SELECT * FROM subscription_plans WHERE lower(name)=$1 LIMIT 1`, [planKey]);
    const limits = {
      members: planRow?.max_members ?? PLAN_LIMITS[planKey]?.members ?? 100,
      branches: planRow?.max_branches ?? PLAN_LIMITS[planKey]?.branches ?? 1,
      trainers: planRow?.max_trainers ?? PLAN_LIMITS[planKey]?.trainers ?? 5,
    };
    const usage = await one(`SELECT
      (SELECT count(*)::int FROM members WHERE tenant_id=$1) AS members,
      (SELECT count(*)::int FROM branches WHERE tenant_id=$1) AS branches,
      (SELECT count(*)::int FROM users WHERE tenant_id=$1 AND role='trainer') AS trainers`, [tenantId]);
    return { tenant, plan: planKey, limits, usage };
  }
  app.get("/api/tenant/usage", authMiddleware, requireRole(...STAFF), async (req, res) => {
    const tenantId = tenantOf(req); if (!tenantId) return res.status(400).json({ message: "No tenant" });
    const { plan, limits, usage, tenant } = await usageFor(tenantId);
    res.json({ plan, limits, usage, subscriptionStatus: tenant?.subscription_status, trialEndsAt: tenant?.trial_ends_at, trialDaysLeft: daysLeft(tenant?.trial_ends_at) });
  });

  // Plan-limit guard on create routes (registered before main routes).
  const LIMIT_ROUTES: Record<string, "members" | "branches" | "trainers"> = {
    "/api/members": "members", "/api/branches": "branches", "/api/trainers": "trainers",
  };
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (req.method !== "POST" || !LIMIT_ROUTES[req.path]) return next();
      const userId = (req as any).session?.userId;
      if (!userId) return next();
      const user = await storage.getUser(userId);
      if (!user?.tenantId || user.role === "platform_admin") return next();
      const kind = LIMIT_ROUTES[req.path];
      const { limits, usage, plan } = await usageFor(user.tenantId);
      if (usage[kind] >= limits[kind]) {
        return res.status(403).json({
          message: `Your ${plan} plan allows ${limits[kind]} ${kind}. Please upgrade your Fitro360 plan to add more.`,
          code: "PLAN_LIMIT", kind, limit: limits[kind], usage: usage[kind],
        });
      }
      return next();
    } catch { return next(); }
  });

  async function audit(adminId: string, action: string, tenantId: string | null, details: any) {
    await pool.query(`INSERT INTO admin_audit_log (admin_id, action, tenant_id, details) VALUES ($1,$2,$3,$4)`,
      [adminId, action, tenantId, JSON.stringify(details || {})]).catch(() => {});
  }

  app.get("/api/admin/platform/tenants", authMiddleware, requireRole("platform_admin"), async (_req, res) => {
    const rows = await q(`SELECT t.*,
      (SELECT count(*)::int FROM members m WHERE m.tenant_id=t.id) AS member_count,
      (SELECT count(*)::int FROM branches b WHERE b.tenant_id=t.id) AS branch_count,
      (SELECT count(*)::int FROM users u WHERE u.tenant_id=t.id AND u.role='trainer') AS trainer_count,
      (SELECT count(*)::int FROM users u WHERE u.tenant_id=t.id) AS user_count
      FROM tenants t ORDER BY t.created_at DESC`);
    res.json(rows.map((t: any) => ({ ...t, trialDaysLeft: daysLeft(t.trial_ends_at) })));
  });
  app.get("/api/admin/platform/tenants/:id", authMiddleware, requireRole("platform_admin"), async (req, res) => {
    const tenant = await one(`SELECT * FROM tenants WHERE id=$1`, [req.params.id]);
    if (!tenant) return res.status(404).json({ message: "Tenant not found" });
    const { limits, usage } = await usageFor(tenant.id);
    const payments = await q(`SELECT * FROM subscription_payments WHERE tenant_id=$1 ORDER BY created_at DESC`, [tenant.id]);
    const owners = await q(`SELECT id, username, email, first_name, last_name, phone, role, is_active FROM users WHERE tenant_id=$1 AND role IN ('gym_owner','manager')`, [tenant.id]);
    res.json({ tenant: { ...tenant, trialDaysLeft: daysLeft(tenant.trial_ends_at) }, limits, usage, payments, owners });
  });
  app.post("/api/admin/platform/tenants/:id/action", authMiddleware, requireRole("platform_admin"), async (req, res) => {
    const admin = (req as any).user;
    const tenant = await one(`SELECT * FROM tenants WHERE id=$1`, [req.params.id]);
    if (!tenant) return res.status(404).json({ message: "Tenant not found" });
    const { action, plan, days } = req.body || {};
    let row: any = tenant;
    if (action === "extend_trial") {
      const d = Number(days) > 0 ? Number(days) : 14;
      const base = tenant.trial_ends_at && new Date(tenant.trial_ends_at) > new Date() ? new Date(tenant.trial_ends_at) : new Date();
      row = await one(`UPDATE tenants SET trial_ends_at=$1, subscription_status='trialing', is_active=true WHERE id=$2 RETURNING *`,
        [new Date(base.getTime() + d * 86400000), tenant.id]);
    } else if (action === "change_plan") {
      if (!["basic", "pro", "premium"].includes(String(plan || "").toLowerCase()))
        return res.status(400).json({ message: "Plan must be basic, pro or premium." });
      row = await one(`UPDATE tenants SET subscription_plan=$1 WHERE id=$2 RETURNING *`, [String(plan).toLowerCase(), tenant.id]);
    } else if (action === "suspend") {
      row = await one(`UPDATE tenants SET is_active=false, subscription_status='suspended' WHERE id=$1 RETURNING *`, [tenant.id]);
    } else if (action === "reactivate") {
      row = await one(`UPDATE tenants SET is_active=true, subscription_status=CASE WHEN trial_ends_at > now() THEN 'trialing' ELSE 'active' END WHERE id=$1 RETURNING *`, [tenant.id]);
    } else if (action === "mark_past_due") {
      row = await one(`UPDATE tenants SET subscription_status='past_due' WHERE id=$1 RETURNING *`, [tenant.id]);
    } else if (action === "activate") {
      row = await one(`UPDATE tenants SET is_active=true, subscription_status='active' WHERE id=$1 RETURNING *`, [tenant.id]);
    } else return res.status(400).json({ message: "Unknown action" });
    await audit(admin.id, action, tenant.id, { plan, days });
    res.json({ tenant: { ...row, trialDaysLeft: daysLeft(row.trial_ends_at) } });
  });
  app.post("/api/admin/platform/tenants/:id/subscription-payment", authMiddleware, requireRole("platform_admin"), async (req, res) => {
    const admin = (req as any).user;
    const tenant = await one(`SELECT * FROM tenants WHERE id=$1`, [req.params.id]);
    if (!tenant) return res.status(404).json({ message: "Tenant not found" });
    const amount = Number(req.body?.amount);
    const months = [1, 12].includes(Number(req.body?.periodMonths)) ? Number(req.body.periodMonths) : 1;
    if (!(amount > 0)) return res.status(400).json({ message: "Positive amount required." });
    const planName = ["basic", "pro", "premium"].includes(String(req.body?.plan || "").toLowerCase())
      ? String(req.body.plan).toLowerCase() : tenant.subscription_plan;
    const start = new Date();
    const end = new Date(start); end.setMonth(end.getMonth() + months);
    const payment = await one(`INSERT INTO subscription_payments (tenant_id, amount, method, reference, plan_name, period_months, period_start, period_end, recorded_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [tenant.id, amount, ["upi", "bank", "cash", "card"].includes(req.body?.method) ? req.body.method : "upi",
       req.body?.reference || null, planName, months, start, end, admin.id]);
    const updated = await one(`UPDATE tenants SET subscription_plan=$1, subscription_status='active', is_active=true,
      subscription_interval=$2, current_period_end=$3 WHERE id=$4 RETURNING *`,
      [planName, months === 12 ? "annual" : "monthly", end, tenant.id]);
    await audit(admin.id, "subscription_payment", tenant.id, { amount, months, planName, reference: req.body?.reference || null });
    res.status(201).json({ payment, tenant: updated, receiptNo: `SUB-${String(payment.id).slice(0, 8).toUpperCase()}` });
  });
  app.get("/api/admin/platform/audit-log", authMiddleware, requireRole("platform_admin"), async (_req, res) => {
    res.json(await q(`SELECT a.*, t.gym_name FROM admin_audit_log a LEFT JOIN tenants t ON t.id=a.tenant_id ORDER BY a.created_at DESC LIMIT 200`));
  });
  app.get("/api/admin/platform/subscription-payments", authMiddleware, requireRole("platform_admin"), async (_req, res) => {
    res.json(await q(`SELECT p.*, t.gym_name FROM subscription_payments p JOIN tenants t ON t.id=p.tenant_id ORDER BY p.created_at DESC LIMIT 200`));
  });
}
