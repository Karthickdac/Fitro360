# Fitro360

Multi-tenant gym management SaaS: gyms (tenants) with branches, members,
membership plans, trainers, schedule/session bookings, QR + biometric
attendance/access control, payments/invoicing, inventory/suppliers, reports,
and a platform-admin console (tenants, plans, billing, Stripe settings).

Stack: React 18 + Vite + Tailwind/shadcn client; Express 5 + Passport-style
session auth (express-session + Postgres store, bcrypt); Drizzle ORM +
Postgres; Stripe (optional, env-configured); websockets for live access events;
biometric relay agent in `relay-agent/`.

## Run locally

```bash
npm ci
cp .env.example .env   # set DATABASE_URL + SESSION_SECRET
npm run db:push        # create/update tables (drizzle-kit)
npm run dev            # http://localhost:5000
```

Demo data (labelled demo gyms/users) is only seeded when `SEED_DEMO=true`.
Never enable it on a production database with real gyms, and rotate any demo
passwords before sharing the site.

## Production (VPS)

```bash
npm ci
npm run build          # dist/public (client) + dist/index.cjs (server)
NODE_ENV=production PORT=4000 HOST=127.0.0.1 node dist/index.cjs
```

Put nginx in front (HTTPS via Let's Encrypt) proxying to 127.0.0.1:4000,
run under systemd/pm2 with auto-restart, and back up Postgres daily.
Required env: `DATABASE_URL`, `SESSION_SECRET` (strong random),
`PUBLIC_BASE_URL=https://www.fitro360.com`.
Optional env: `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`,
`STRIPE_WEBHOOK_SECRET` — without them payments are disabled and labelled so.

## Checks

```bash
npm run check   # TypeScript
npm test        # vitest (biometric access engine/adapters/retention)
```
