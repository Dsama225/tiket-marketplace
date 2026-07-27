import app from "./app";
import { getAdminConfig } from "./lib/adminAuth";
import { assertAdminIpConfig } from "./lib/adminIpAllowlist";
import { logger } from "./lib/logger";
import { getSessionSecret } from "./lib/sessionSecret";
import { releaseMaturedSaleCredits } from "./lib/walletLedger";

// Fail fast if auth secrets / admin IP allowlist are missing / weak (especially in production).
getSessionSecret();
getAdminConfig();
assertAdminIpConfig();

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

/** Libération dynamique pending → available (événements terminés). */
function startSaleReleaseWorker() {
  const raw = process.env.SALE_RELEASE_INTERVAL_MS?.trim();
  const intervalMs =
    raw && Number.isFinite(Number(raw)) ? Math.max(30_000, Number(raw)) : 5 * 60_000;

  const tick = async () => {
    try {
      const result = await releaseMaturedSaleCredits({ limit: 300 });
      if (result.released > 0) {
        logger.info(
          { released: result.released, amount: result.amount },
          "Soldes ventes libérés (événement terminé)",
        );
      }
    } catch (err) {
      logger.warn({ err }, "Échec libération soldes pending");
    }
  };

  void tick();
  setInterval(() => {
    void tick();
  }, intervalMs);
  logger.info({ intervalMs }, "Sale-release worker démarré");
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
  startSaleReleaseWorker();
});
