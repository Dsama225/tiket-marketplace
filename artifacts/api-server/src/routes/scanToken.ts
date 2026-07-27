import { Router } from "express";
import { eq } from "drizzle-orm";
import { db, eventScanTokensTable } from "@workspace/db";
import {
  getEventById,
  getEventTicketSummary,
  validateEventTicket,
} from "../lib/ticketControl";

const router = Router();

function isTokenActive(token: {
  expiresAt: Date;
  revokedAt: Date | null;
}): boolean {
  if (token.revokedAt) return false;
  return token.expiresAt.getTime() > Date.now();
}

async function resolveScanToken(tokenValue: string) {
  const [row] = await db
    .select()
    .from(eventScanTokensTable)
    .where(eq(eventScanTokensTable.token, tokenValue))
    .limit(1);

  if (!row || !isTokenActive(row)) return null;
  return row;
}

router.get("/scan/:token", async (req, res) => {
  const scanToken = await resolveScanToken(req.params.token);
  if (!scanToken) {
    return res.status(404).json({ error: "Lien de scan invalide ou expiré" });
  }

  const event = await getEventById(scanToken.eventId);
  if (!event) {
    return res.status(404).json({ error: "Événement introuvable" });
  }

  return res.json({
    eventId: event.id,
    title: event.title,
    city: event.city,
    venue: event.venue,
    date: event.date.toISOString(),
    imageUrl: event.imageUrl,
    expiresAt: scanToken.expiresAt.toISOString(),
    label: scanToken.label,
  });
});

router.get("/scan/:token/tickets", async (req, res) => {
  const scanToken = await resolveScanToken(req.params.token);
  if (!scanToken) {
    return res.status(404).json({ error: "Lien de scan invalide ou expiré" });
  }

  res.set("Cache-Control", "no-store");
  const summary = await getEventTicketSummary(scanToken.eventId);
  return res.json(summary);
});

router.post("/scan/:token/validate", async (req, res) => {
  const scanToken = await resolveScanToken(req.params.token);
  if (!scanToken) {
    return res.status(404).json({ error: "Lien de scan invalide ou expiré", valid: false });
  }

  const event = await getEventById(scanToken.eventId);
  if (!event) {
    return res.status(404).json({ error: "Événement introuvable", valid: false });
  }

  const { qrCode } = req.body as { qrCode?: string };
  const result = await validateEventTicket(event, qrCode ?? "");
  const { httpStatus, ...body } = result;
  return res.status(httpStatus).json(body);
});

export default router;
