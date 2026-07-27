import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

// Les endpoints renvoient des données dynamiques — désactiver l'ETag (évite les 304 côté fetch).
app.set("etag", false);

// Derrière un reverse proxy / load balancer : req.ip lit X-Forwarded-For.
// TRUST_PROXY=1 (ou true) en prod si l'API n'est pas exposée directement.
const trustProxy = process.env.TRUST_PROXY?.trim().toLowerCase();
if (trustProxy === "1" || trustProxy === "true" || trustProxy === "yes") {
  app.set("trust proxy", 1);
} else if (trustProxy && /^\d+$/.test(trustProxy)) {
  app.set("trust proxy", Number(trustProxy));
}

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

export default app;
