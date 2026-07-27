/**
 * Applique schema.sql + migrations/*.sql sur Supabase (DATABASE_URL).
 * Idempotent autant que possible (IF NOT EXISTS / EXCEPTION handlers dans les SQL).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "../..");

function loadEnv(filePath) {
  const vars = {};
  if (!fs.existsSync(filePath)) return vars;
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    vars[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return vars;
}

const env = { ...loadEnv(path.join(root, ".env")), ...process.env };
const databaseUrl = env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL manquant dans .env");
  process.exit(1);
}

/** Prefer session/direct for multi-statement DDL when using pooler :6543. */
function toSessionUrl(url) {
  try {
    const u = new URL(url);
    if (u.port === "6543") {
      u.port = "5432";
      return u.toString();
    }
  } catch {
    /* keep original */
  }
  return url;
}

const migrationOrder = [
  "add_auth_id_to_users.sql",
  "add_ticket_transfers.sql",
  "add_ticket_pdf_downloads.sql",
  "add_order_claim_token.sql",
  "add_event_require_id_check.sql",
  "add_event_staff_and_scan_tokens.sql",
  "add_organizer_wallets.sql",
  "add_organizer_wallet_ledger.sql",
  "add_admin_wallet_payouts.sql",
  "add_wallet_pending_release_otp.sql",
  "add_admin_user_moderation.sql",
  "add_admin_organizer_moderation.sql",
  "add_admin_event_moderation.sql",
  "add_admin_order_moderation.sql",
  "drop_event_views.sql",
];

const sqlRoot = path.join(root, "supabase");
const migrationsDir = path.join(sqlRoot, "migrations");

const files = [
  path.join(sqlRoot, "schema.sql"),
  ...migrationOrder.map((name) => path.join(migrationsDir, name)),
];

// Append any migration not listed (future-proof)
for (const name of fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()) {
  const full = path.join(migrationsDir, name);
  if (!files.includes(full)) files.push(full);
}

const urlsToTry = [toSessionUrl(databaseUrl), databaseUrl].filter(
  (u, i, arr) => arr.indexOf(u) === i,
);

async function runWithUrl(connectionString) {
  const client = new pg.Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 30_000,
  });
  await client.connect();
  console.log("Connecté à Supabase Postgres");

  const results = [];
  for (const file of files) {
    const label = path.relative(root, file);
    if (!fs.existsSync(file)) {
      console.warn(`SKIP (absent): ${label}`);
      continue;
    }
    const sql = fs.readFileSync(file, "utf8");
    process.stdout.write(`→ ${label} ... `);
    try {
      await client.query(sql);
      console.log("OK");
      results.push({ file: label, ok: true });
    } catch (err) {
      const msg = err?.message || String(err);
      // Ignore benign “already exists” when a migration isn't fully idempotent
      if (/already exists/i.test(msg)) {
        console.log(`OK (déjà présent: ${msg.split("\n")[0]})`);
        results.push({ file: label, ok: true, note: msg });
      } else {
        console.log("FAIL");
        console.error(`  ${msg}`);
        results.push({ file: label, ok: false, error: msg });
      }
    }
  }

  const tables = await client.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);
  console.log("\nTables public:");
  console.log(tables.rows.map((r) => r.table_name).join(", "));

  await client.end();
  return results;
}

let lastError;
for (const url of urlsToTry) {
  const host = (() => {
    try {
      return new URL(url).host + ":" + (new URL(url).port || "5432");
    } catch {
      return "(url)";
    }
  })();
  console.log(`\nTentative connexion: ${host}`);
  try {
    const results = await runWithUrl(url);
    const failed = results.filter((r) => !r.ok);
    if (failed.length) {
      console.error(`\n${failed.length} fichier(s) en échec.`);
      process.exit(1);
    }
    console.log("\nSchéma + migrations appliqués avec succès.");
    process.exit(0);
  } catch (err) {
    lastError = err;
    console.error(`Connexion échouée: ${err.message}`);
  }
}

console.error("\nImpossible de se connecter à Supabase.");
console.error(lastError?.message || lastError);
process.exit(1);
