import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const pg = require(
  path.join(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
    "node_modules/.pnpm/pg@8.20.0/node_modules/pg",
  ),
);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envPath = path.join(root, ".env");
for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([^#=]+)=(.*)$/);
  if (m) process.env[m[1].trim()] ??= m[2].trim();
}

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL missing");
  process.exit(1);
}

const steps = [
  `DO $$ BEGIN
     ALTER TYPE public.wallet_payout_status ADD VALUE IF NOT EXISTS 'deferred';
   EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN
     ALTER TYPE public.wallet_payout_status ADD VALUE IF NOT EXISTS 'failed';
   EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `ALTER TABLE public.organizer_wallet_payouts
     ADD COLUMN IF NOT EXISTS payment_reference TEXT;`,
  `ALTER TABLE public.organizer_wallet_payouts
     ADD COLUMN IF NOT EXISTS admin_note TEXT;`,
  `DROP INDEX IF EXISTS idx_wallet_payouts_one_pending;`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_payouts_one_active
     ON public.organizer_wallet_payouts(organizer_id)
     WHERE status IN ('pending', 'deferred');`,
];

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
for (const sql of steps) {
  await client.query(sql);
  console.log("OK:", sql.replace(/\s+/g, " ").slice(0, 80));
}
await client.end();
console.log("Migration applied OK");
