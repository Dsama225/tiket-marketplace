import fs from "node:fs";

const ua = process.env.npm_config_user_agent ?? "";
const execPath = process.env.npm_execpath ?? "";
const isPnpm = ua.includes("pnpm") || execPath.includes("pnpm");

if (!isPnpm) {
  console.error("Use pnpm instead");
  process.exit(1);
}

for (const lockfile of ["package-lock.json", "yarn.lock"]) {
  try {
    fs.unlinkSync(lockfile);
  } catch {
    // ignore
  }
}
