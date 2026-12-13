# Neon Bolt

Fictional energy-drink site: React + three.js frontend (`client/`), Express + Postgres + Stripe backend (`server/`), deployed together on Vercel.


Express + Prisma + Postgres (Supabase) + Stripe, deployed on Vercel together with the site (one project, one address).

## What it enforces
- Prices, shipping, offer (4+ cans, any mix) and limits are decided on the server only (`src/lib/rules.ts`).
- Max 16 cans per order, 4 per flavor.
- 5 paid orders per hour per person, counted by guest cookie AND by IP address (stored only as a salted hash). Whichever reaches 5 first blocks the next order, so clearing cookies does not help. An order stops counting 60 minutes after it was paid, so nobody is blocked for good (`ORDER_WINDOW_MINUTES` in `rules.ts`). A shared network (college, office) shares one allowance of 5. The limit is checked when checkout starts and again when the payment lands, so opening many checkouts at once does not get around it (the extras are refunded).
- Every `/api` request is limited per IP (120 a minute, `RATE_LIMIT_PER_MIN`). The count is kept in memory per server instance, so it is a speed bump against hammering, not an exact limit. The order limits above are exact (database).
- Optional hardening: paste Supabase's SSL certificate (Supabase > Database > Settings > SSL Configuration > Download certificate) into a Vercel env var `DB_CA_CERT`, then redeploy. The connection then verifies it is talking to Supabase. If `/api/health` turns to `db_error` afterwards, delete the variable and redeploy to go back.
- Production refuses to run without `IP_HASH_SALT`. Run `server/prisma/enable_rls.sql` once in the Supabase SQL editor so Supabase's own public API cannot read the tables.
- Cancelled or abandoned checkouts never count. A visitor has one open checkout at a time.
- Stock can never go below zero. If stock runs out between checkout and payment, the order is refunded automatically.
- A payment that arrives for a cancelled order is refunded. A payment with an unexpected amount is marked `review` (look at it by hand).

Order statuses: `pending`, `paid`, `cancelled`, `refunded`, `review`. Look at `note` on an order to see why.

## One-time setup
1. **Supabase**: create a project. Settings -> Database -> Connection string. Copy the *Transaction pooler* string (port 6543) as `DATABASE_URL` and the *Direct connection* string (port 5432) as `DIRECT_URL`.
2. **Local env**: copy `.env.example` to `.env` and fill it in.
3. **Tables**: `cd server && npm install && npx prisma migrate deploy` (uses `DIRECT_URL`).
4. **Flavors**: `npm run db:seed` (safe to re-run, never resets stock).
5. **Stripe**: use test mode. Developers -> Webhooks -> add endpoint `https://YOUR-SITE/api/webhooks/stripe` with events `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`. Copy its signing secret to `STRIPE_WEBHOOK_SECRET`.
6. **Vercel**: Project Settings -> General -> **Root Directory: the repo root** (leave empty), **Framework Preset: Other**. Leave the build settings alone: `vercel.json` has them. Add the env vars from `.env.example` (`DATABASE_URL`, `DIRECT_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `IP_HASH_SALT`). Redeploy.
7. Check `https://YOUR-SITE/api/health` says `{"status":"ok"}`.

## Local development
- Terminal 1: `cd server && npm run dev` (API on :5000)
- Terminal 2: `cd client && npm run dev` (site on :5173, `/api` is proxied to :5000)
- Terminal 3 (to test payments): `stripe listen --forward-to localhost:5000/api/webhooks/stripe`, put the `whsec_...` it prints in `.env`. Test card: 4242 4242 4242 4242.

## Tests
`DATABASE_URL=postgresql://user@localhost:5432/testdb npm test` runs the real app against a real Postgres with Stripe faked. It wipes orders, so use a throwaway database, never Supabase.

## Not done yet (security pass)
Certificate verification for the Supabase connection, Supabase row-level security, general request rate limits, dependency audit, secrets review.
