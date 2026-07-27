import { db, ticketsTable } from "@workspace/db";
import { generateTicketQrCode } from "./ticketQr";

export type CreatedTicket = typeof ticketsTable.$inferSelect & {
  eventTitle: string;
  ticketTypeName: string;
  eventDate: string;
  eventVenue: string;
  eventImageUrl: string | null;
};

type TicketInput = {
  orderId: number;
  ticketTypeId: number;
  quantity: number;
  holderName: string;
  holderEmail: string;
  price: number;
  currency: string;
  eventTitle: string;
  ticketTypeName: string;
  eventDate: string;
  eventVenue: string;
  eventImageUrl: string | null;
};

/** Crée les billets d'une commande avec un QR code unique par billet. */
export async function createTicketsForOrder(items: TicketInput[]): Promise<CreatedTicket[]> {
  const allTickets: CreatedTicket[] = [];

  for (const item of items) {
    for (let i = 0; i < item.quantity; i++) {
      const qrCode = generateTicketQrCode(item.orderId, item.ticketTypeId);
      const [ticket] = await db
        .insert(ticketsTable)
        .values({
          orderId: item.orderId,
          ticketTypeId: item.ticketTypeId,
          holderName: item.holderName,
          holderEmail: item.holderEmail,
          qrCode,
          status: "valid",
          price: item.price,
          currency: item.currency,
        })
        .returning();

      allTickets.push({
        ...ticket,
        eventTitle: item.eventTitle,
        ticketTypeName: item.ticketTypeName,
        eventDate: item.eventDate,
        eventVenue: item.eventVenue,
        eventImageUrl: item.eventImageUrl,
      });
    }
  }

  return allTickets;
}
