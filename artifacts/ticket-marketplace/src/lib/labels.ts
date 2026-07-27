const CATEGORY_LABELS: Record<string, string> = {
  Concert: "Concert",
  Festival: "Festival",
  Sports: "Sports",
  Theatre: "Théâtre",
  Comedy: "Comédie",
  Art: "Art",
  Cinema: "Cinéma",
  Tech: "Technologie",
};

export function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category;
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  paid: "Payée",
  pending: "En attente",
  failed: "Échouée",
  cancelled: "Annulée",
  refunded: "Remboursée",
  refund_pending: "Remboursement en cours",
  partially_refunded: "Remboursée partiellement",
};

export function orderStatusLabel(status: string): string {
  return ORDER_STATUS_LABELS[status] ?? status;
}

const TICKET_STATUS_LABELS: Record<string, string> = {
  valid: "Valide",
  used: "Utilisé",
  transferred: "Transféré",
  cancelled: "Annulé",
  blocked: "Bloqué",
};

export function ticketStatusLabel(status: string): string {
  return TICKET_STATUS_LABELS[status] ?? status;
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  orange_money: "Orange Money",
  mtn_momo: "MTN MoMo",
  wave: "Wave",
  flooz: "Moov Flooz",
  card: "Carte bancaire",
  bank: "Compte bancaire",
};

export function paymentMethodLabel(method: string): string {
  return PAYMENT_METHOD_LABELS[method] ?? method.replace(/_/g, " ");
}

export const EVENT_CATEGORIES = [
  { value: "Concert", label: "Concert" },
  { value: "Festival", label: "Festival" },
  { value: "Sports", label: "Sports" },
  { value: "Theatre", label: "Théâtre" },
  { value: "Comedy", label: "Comédie" },
  { value: "Art", label: "Art" },
  { value: "Cinema", label: "Cinéma" },
  { value: "Tech", label: "Technologie" },
] as const;
