-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
--
-- Supabase exposes every table through its own public API (PostgREST), guarded only by "row level security".
-- With RLS switched off, anyone holding your project's public (anon) key could read or change these tables.
-- Turning it on with NO policies means that API sees nothing at all.
--
-- The website is not affected: the backend connects as the database owner (the `postgres` user in your
-- DATABASE_URL), which bypasses RLS.
ALTER TABLE "Product"            ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Order"              ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OrderItem"          ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WebhookEvent"       ENABLE ROW LEVEL SECURITY;
ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY;
