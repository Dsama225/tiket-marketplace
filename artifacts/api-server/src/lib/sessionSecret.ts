const WEAK_SESSION_SECRETS = new Set([
  "change-me-to-a-long-random-string",
  "votre-secret-jwt",
  "secret",
  "session-secret",
  "dev-secret",
  "test",
]);

/** JWT signing secret — must be set via env (no demo fallback). */
export function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret) {
    throw new Error(
      "SESSION_SECRET is required. Set it in .env (see .env.example).",
    );
  }

  const isProduction = process.env.NODE_ENV === "production";
  if (isProduction) {
    if (secret.length < 32) {
      throw new Error(
        "SESSION_SECRET must be at least 32 characters in production.",
      );
    }
    if (WEAK_SESSION_SECRETS.has(secret.toLowerCase())) {
      throw new Error(
        "SESSION_SECRET is a known weak/placeholder value. Generate a strong secret for production.",
      );
    }
  }

  return secret;
}
