import { execSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const API_PORT = 8080;
const WEB_PORT = 21305;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getListeningPids(port: number): number[] {
  if (process.platform === "win32") {
    try {
      const output = execSync("netstat -ano -p TCP", { encoding: "utf8" });
      const pids = new Set<number>();
      for (const line of output.split("\n")) {
        if (!line.includes("LISTENING")) continue;
        const parts = line.trim().split(/\s+/);
        const localAddress = parts[1];
        const pid = Number(parts.at(-1));
        if (!localAddress?.endsWith(`:${port}`) || !pid || pid === process.pid) continue;
        pids.add(pid);
      }
      return [...pids];
    } catch {
      return [];
    }
  }

  try {
    const output = execSync(`lsof -nP -iTCP:${port} -sTCP:LISTEN -t`, {
      encoding: "utf8",
    });
    return output
      .trim()
      .split("\n")
      .map(Number)
      .filter((pid) => pid > 0 && pid !== process.pid);
  } catch {
    return [];
  }
}

function killProcess(pid: number) {
  try {
    if (process.platform === "win32") {
      execSync(`taskkill /PID ${pid} /T /F`, { stdio: "ignore" });
    } else {
      process.kill(pid, "SIGTERM");
    }
  } catch {
    // Process may already be gone.
  }
}

async function freePort(port: number) {
  const pids = getListeningPids(port);
  if (pids.length === 0) return;

  console.log(
    `Port ${port} occupé — arrêt du processus précédent (${pids.join(", ")})...`,
  );
  for (const pid of pids) killProcess(pid);
  await sleep(500);
}

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

function requireEnv(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

function requireSupabaseEnv() {
  loadEnvFile(path.join(root, ".env"));

  const missing: string[] = [];
  if (!requireEnv("SUPABASE_URL")) missing.push("SUPABASE_URL");
  if (!requireEnv("SUPABASE_ANON_KEY")) missing.push("SUPABASE_ANON_KEY");
  if (!requireEnv("SUPABASE_SERVICE_ROLE_KEY")) missing.push("SUPABASE_SERVICE_ROLE_KEY");
  if (!requireEnv("DATABASE_URL")) missing.push("DATABASE_URL");
  if (!requireEnv("SESSION_SECRET")) missing.push("SESSION_SECRET");
  if (!requireEnv("ADMIN_EMAIL")) missing.push("ADMIN_EMAIL");
  if (!requireEnv("ADMIN_PASSWORD")) missing.push("ADMIN_PASSWORD");

  if (missing.length > 0) {
    console.error("\nVariables manquantes dans .env :\n");
    for (const key of missing) console.error(`  - ${key}`);
    console.error("\nCopiez .env.example vers .env et renseignez les valeurs.");
    console.error("Exécutez supabase/schema.sql dans le SQL Editor Supabase avant de lancer l'app.\n");
    process.exit(1);
  }
}

requireSupabaseEnv();

const sharedEnv = {
  ...process.env,
  NODE_ENV: "development",
};

function run(
  command: string,
  args: string[],
  extraEnv: Record<string, string> = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      env: { ...sharedEnv, ...extraEnv },
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} exited with ${code}`));
    });
  });
}

async function main() {
  console.log("Connexion à Supabase...");
  console.log(`  ${process.env.SUPABASE_URL}\n`);

  console.log("Building API server...");
  await run("pnpm", ["--filter", "@workspace/api-server", "run", "build"]);

  await freePort(API_PORT);
  await freePort(WEB_PORT);

  console.log("\nTicket Marketplace is running:");
  console.log(`  Frontend: http://localhost:${WEB_PORT}`);
  console.log(`  API:      http://localhost:${API_PORT}/api`);
  console.log("");

  const api = spawn(
    "node",
    ["--enable-source-maps", "artifacts/api-server/dist/index.mjs"],
    {
      cwd: root,
      env: { ...sharedEnv, PORT: String(API_PORT) },
      stdio: "inherit",
    },
  );

  const web = spawn(
    "pnpm",
    ["--filter", "@workspace/ticket-marketplace", "run", "dev"],
    {
      cwd: root,
      env: { ...sharedEnv, PORT: String(WEB_PORT), BASE_PATH: "/" },
      stdio: "inherit",
      shell: process.platform === "win32",
    },
  );

  const shutdown = () => {
    api.kill("SIGTERM");
    web.kill("SIGTERM");
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  await Promise.race([
    new Promise((_, reject) =>
      api.on("exit", (code) => reject(new Error(`API exited (${code})`))),
    ),
    new Promise((_, reject) =>
      web.on("exit", (code) => reject(new Error(`Web exited (${code})`))),
    ),
  ]);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
