import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pg = require(
  path.join(root, "node_modules/.pnpm/pg@8.20.0/node_modules/pg"),
);

const envPath = path.join(root, ".env");
for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([^#=]+)=(.*)$/);
  if (m) process.env[m[1].trim()] ??= m[2].trim();
}

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL missing");
  process.exit(1);
}

const sqlPath = path.join(
  root,
  "supabase/migrations/add_wallet_pending_release_otp.sql",
);
const sql = fs.readFileSync(sqlPath, "utf8");

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
try {
  await client.query(sql);
  console.log("Migration applied OK:", path.basename(sqlPath));

  const check = await client.query(`
    SELECT
      EXISTS (
        SELECT 1 FROM pg_enum e
        JOIN pg_type t ON t.oid = e.enumtypid
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'public'
          AND t.typname = 'wallet_ledger_entry_type'
          AND e.enumlabel = 'sale_pending'
      ) AS has_sale_pending,
      EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name = 'organizer_wallet_payout_otps'
      ) AS has_otp_table
  `);
  console.log("Verify:", check.rows[0]);
} finally {
  await client.end();
}
