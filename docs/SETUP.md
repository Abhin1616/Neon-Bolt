# Setup and deployment

Everything needed to run Neon Bolt yourself: Supabase, Stripe test mode, and Vercel.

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

## Optional hardening
- Paste Supabase's SSL certificate (Supabase > Database > Settings > SSL Configuration > Download certificate) into a Vercel env var `DB_CA_CERT` and redeploy. The connection then verifies it is really talking to Supabase. If `/api/health` turns to `db_error` afterwards, delete the variable and redeploy to go back.
- Run `server/prisma/enable_rls.sql` once in the Supabase SQL editor, so Supabase's own public API cannot read the tables.
- In Stripe, turn on the email alert for failed webhook deliveries.
