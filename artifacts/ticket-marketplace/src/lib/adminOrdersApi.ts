import { customFetch } from "@workspace/api-client-react";
import { readAdminToken } from "@/lib/adminAuth";

export type AdminOrderListItem = {
  id: number;
  status: string;
  total: number;
  currency: string;
  paymentMethod: string;
  holderName: string;
  holderEmail: string;
  holderPhone: string;
  transactionId: string | null;
  userId: number | null;
  buyerName: string | null;
  buyerEmail: string | null;
  disputeStatus: string;
  refundStatus: string;
  refundAmount: number | null;
  eventTitles: string[];
  ticketCount: number;
  organizerId: number | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminOrderDetail = {
  order: AdminOrderListItem;
  adminNotes: string | null;
  buyer: {
    id: number;
    name: string;
    email: string;
    phone: string;
    accountStatus: string;
    flaggedDispute: boolean;
    flaggedFraud: boolean;
    purchaseBlocked: boolean;
  } | null;
  events: Array<{
    id: number;
    title: string;
    organizerId: number | null;
    date: string;
  }>;
  organizers: Array<{
    id: number;
    name: string;
    email: string;
    phone: string;
    organizerStatus: string | null;
  }>;
  items: Array<{
    id: number;
    ticketTypeId: number;
    ticketTypeName: string;
    eventId: number;
    eventTitle: string;
    organizerId: number | null;
    quantity: number;
    unitPrice: number;
    currency: string;
    lineTotal: number;
    createdAt: string;
  }>;
  tickets: Array<{
    id: number;
    ticketTypeId: number;
    ticketTypeName: string;
    eventId: number;
    eventTitle: string;
    holderName: string;
    holderEmail: string;
    qrCode: string;
    status: string;
    price: number;
    currency: string;
    createdAt: string;
    updatedAt: string;
  }>;
  ticketStats: {
    total: number;
    valid: number;
    used: number;
    cancelled: number;
    blocked: number;
    transferred: number;
  };
  pdfDownloads: Array<{
    id: number;
    ticketId: number;
    eventId: number;
    downloadedAt: string;
  }>;
  disputes: Array<{
    id: number;
    category: string;
    status: string;
    reason: string;
    escalateDispute: boolean;
    escalateFraud: boolean;
    openedBy: string;
    closedBy: string | null;
    createdAt: string;
    closedAt: string | null;
  }>;
  refunds: Array<{
    id: number;
    amount: number;
    currency: string;
    status: string;
    reason: string | null;
    requestedBy: string;
    createdAt: string;
    updatedAt: string;
  }>;
  timeline: Array<{
    at: string;
    type: string;
    label: string;
    meta?: Record<string, unknown>;
  }>;
  auditLogs: Array<{
    id: number;
    adminEmail: string;
    action: string;
    reason: string | null;
    metadata: Record<string, unknown>;
    createdAt: string;
  }>;
};

export type AdminOrderBadges = {
  pending: number;
  disputed: number;
  refundPending: number;
  attention: number;
};

function adminHeaders(): HeadersInit {
  const token = readAdminToken();
  if (!token) {
    throw new Error("Session admin expirée — reconnectez-vous sur /adminBillet/login");
  }
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

export function getAdminOrderApiErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  if (raw.includes("401") || raw.toLowerCase().includes("unauthorized")) {
    return "Session admin expirée ou invalide. Reconnectez-vous.";
  }
  if (raw.includes("404")) {
    return "Route API admin introuvable — redémarrez `pnpm dev`.";
  }
  if (
    raw.toLowerCase().includes("column") ||
    raw.toLowerCase().includes("dispute_status") ||
    raw.toLowerCase().includes("order_disputes") ||
    raw.toLowerCase().includes("order_refunds") ||
    raw.includes("add_admin_order_moderation")
  ) {
    return "Schéma DB incomplet — exécutez supabase/migrations/add_admin_order_moderation.sql";
  }
  return raw || "Erreur API admin commandes";
}

export function fetchAdminOrderBadges() {
  return customFetch<AdminOrderBadges>("/api/admin/orders/badges", {
    headers: adminHeaders(),
  });
}

export function fetchAdminOrders(params: {
  q?: string;
  status?: string;
  paymentMethod?: string;
  disputeStatus?: string;
  refundStatus?: string;
  from?: string;
  to?: string;
  eventId?: string;
  organizerId?: string;
  userId?: string;
}) {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.status && params.status !== "all") sp.set("status", params.status);
  if (params.paymentMethod && params.paymentMethod !== "all") {
    sp.set("paymentMethod", params.paymentMethod);
  }
  if (params.disputeStatus && params.disputeStatus !== "all") {
    sp.set("disputeStatus", params.disputeStatus);
  }
  if (params.refundStatus && params.refundStatus !== "all") {
    sp.set("refundStatus", params.refundStatus);
  }
  if (params.from) sp.set("from", params.from);
  if (params.to) sp.set("to", params.to);
  if (params.eventId) sp.set("eventId", params.eventId);
  if (params.organizerId) sp.set("organizerId", params.organizerId);
  if (params.userId) sp.set("userId", params.userId);
  const qs = sp.toString();
  return customFetch<AdminOrderListItem[]>(`/api/admin/orders${qs ? `?${qs}` : ""}`, {
    headers: adminHeaders(),
  });
}

export function fetchAdminOrderDetail(id: number) {
  return customFetch<AdminOrderDetail>(`/api/admin/orders/${id}`, {
    headers: adminHeaders(),
  });
}

export function patchAdminOrderStatus(id: number, status: string, reason: string) {
  return customFetch<AdminOrderListItem>(`/api/admin/orders/${id}/status`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ status, reason }),
  });
}

export function postAdminOrderSyncPayment(id: number, reason?: string) {
  return customFetch<{
    order: AdminOrderListItem;
    pspStatus: string;
    applied: boolean;
    transactionId: string;
    message: string;
  }>(`/api/admin/orders/${id}/sync-payment`, {
    method: "POST",
    headers: adminHeaders(),
    body: JSON.stringify({ reason }),
  });
}

export function postAdminOrderDispute(
  id: number,
  payload: {
    action: "open" | "close";
    reason: string;
    category?: string;
    escalateDispute?: boolean;
    escalateFraud?: boolean;
  },
) {
  return customFetch<{ ok: boolean; dispute: Record<string, unknown> }>(
    `/api/admin/orders/${id}/dispute`,
    {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify(payload),
    },
  );
}

export function patchAdminOrderTicket(
  id: number,
  ticketId: number,
  action: "invalidate" | "block" | "reissue" | "restore",
  reason: string,
) {
  return customFetch<{
    ok: boolean;
    ticket: { id: number; status: string; qrCode: string };
    reissued: { id: number; status: string; qrCode: string } | null;
  }>(`/api/admin/orders/${id}/tickets/${ticketId}`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ action, reason }),
  });
}

export function postAdminOrderRefund(
  id: number,
  payload: {
    reason: string;
    amount?: number;
    approve?: boolean;
    complete?: boolean;
  },
) {
  return customFetch<{
    ok: boolean;
    refund: {
      id: number;
      amount: number;
      currency: string;
      status: string;
      reason: string | null;
      createdAt: string;
    };
    orderStatus: string;
    refundStatus: string;
    paymentsModuleHint?: string;
  }>(`/api/admin/orders/${id}/refund`, {
    method: "POST",
    headers: adminHeaders(),
    body: JSON.stringify(payload),
  });
}

export function patchAdminOrderRefundStatus(
  id: number,
  refundId: number,
  status: "requested" | "approved" | "completed",
  reason: string,
) {
  return customFetch<{ ok: boolean; refund: { id: number; amount: number; status: string } }>(
    `/api/admin/orders/${id}/refunds/${refundId}`,
    {
      method: "PATCH",
      headers: adminHeaders(),
      body: JSON.stringify({ status, reason }),
    },
  );
}

export function patchAdminOrderNotes(id: number, notes: string) {
  return customFetch<{ ok: boolean; adminNotes: string | null }>(`/api/admin/orders/${id}/notes`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ notes }),
  });
}
