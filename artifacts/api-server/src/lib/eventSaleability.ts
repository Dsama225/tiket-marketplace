import type { Event } from "@workspace/db";

/** Visible on public marketplace listings / detail pages. */
export function isEventPubliclyVisible(event: Pick<Event, "isSuspended" | "publicationStatus">): boolean {
  if (event.isSuspended) return false;
  if (event.publicationStatus === "cancelled") return false;
  if (event.publicationStatus === "draft") return false;
  return true;
}

/** Can accept new cart adds / checkouts. */
export function isEventSaleable(
  event: Pick<Event, "isSuspended" | "publicationStatus" | "salesBlocked">,
): boolean {
  if (!isEventPubliclyVisible(event)) return false;
  if (event.salesBlocked) return false;
  return true;
}

export function getEventSaleBlockReason(
  event: Pick<Event, "isSuspended" | "publicationStatus" | "salesBlocked" | "title">,
): string | null {
  if (event.isSuspended) {
    return `L'événement « ${event.title} » est suspendu — ventes indisponibles`;
  }
  if (event.publicationStatus === "cancelled") {
    return `L'événement « ${event.title} » a été annulé`;
  }
  if (event.publicationStatus === "draft") {
    return `L'événement « ${event.title} » n'est pas publié`;
  }
  if (event.salesBlocked) {
    return `Les ventes pour « ${event.title} » sont temporairement bloquées`;
  }
  return null;
}
