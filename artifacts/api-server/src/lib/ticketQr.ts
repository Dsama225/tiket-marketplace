import { randomUUID } from "crypto";

/**
 * Identifiant unique opaque embarqué dans le QR.
 * Aucune URL ni paramètre d'action — la validité se décide uniquement au scan serveur.
 */
export function generateTicketQrCode(_orderId?: number, _ticketTypeId?: number): string {
  return `BILLET-${randomUUID()}`;
}

/** Accepte les QR historiques TICKET-… et les nouveaux BILLET-… */
export function isTicketQrPayload(qrCode: string): boolean {
  const v = qrCode.trim();
  return /^BILLET-[0-9a-f-]{36}$/i.test(v) || /^TICKET-\d+-\d+-[0-9a-f-]{36}$/i.test(v);
}
