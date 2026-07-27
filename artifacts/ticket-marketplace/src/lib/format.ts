export function formatCurrency(amount: number, currency: string = "XOF") {
  return new Intl.NumberFormat("fr-CI", {
    style: "currency",
    currency: currency,
    maximumFractionDigits: 0,
  }).format(amount).replace("XOF", "F CFA");
}

/** Libellé des tickets encore disponibles pour un événement. */
export function formatAvailableTickets(remainingSeats: number | null | undefined): string | null {
  if (remainingSeats == null) return null;
  if (remainingSeats <= 0) return "Complet";
  if (remainingSeats === 1) return "1 ticket disponible";
  return `${remainingSeats} tickets disponibles`;
}

export function formatDate(dateString: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(dateString));
}

export function formatDateTime(dateString: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(dateString));
}
