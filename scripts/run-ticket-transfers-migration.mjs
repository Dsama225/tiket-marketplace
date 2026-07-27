import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "../lib/db/node_modules/pg/lib/index.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function readDatabaseUrl() {
  const envPath = path.join(root, ".env");
  const text = fs.readFileSync(envPath, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^DATABASE_URL\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[1].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    return value;
  }
  return null;
}

const url = readDatabaseUrl();
if (!url) {
  console.error("DATABASE_URL missing in .env");
  process.exit(1);
}

const sqlPath = path.join(root, "supabase/migrations/add_ticket_transfers.sql");
const sql = fs.readFileSync(sqlPath, "utf8");

const client = new pg.Client({
  connectionString: url,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
try {
  await client.query(sql);
  const cols = await client.query(`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name='tickets' AND column_name='transfer_count'
  `);
  const table = await client.query(`
    SELECT to_regclass('public.ticket_transfers') AS exists
  `);
  console.log("Migration OK");
  console.log("tickets.transfer_count:", cols.rows.length > 0 ? "yes" : "no");
  console.log("ticket_transfers:", table.rows[0]?.exists ? "yes" : "no");
} finally {
  await client.end();
}
