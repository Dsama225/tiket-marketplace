import { customFetch } from "@workspace/api-client-react";
import { readAdminToken } from "@/lib/adminAuth";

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

export function getAdminOpsApiErrorMessage(error: unknown): string {
  if (error && typeof error === "object" && "data" in error) {
    const data = (error as { data?: unknown }).data;
    if (data && typeof data === "object" && data !== null && "error" in data) {
      const msg = (data as { error?: unknown }).error;
      if (typeof msg === "string" && msg.trim()) return msg;
    }
  }
  const raw = error instanceof Error ? error.message : String(error ?? "");
  if (raw.includes("401") || raw.toLowerCase().includes("unauthorized")) {
    return "Session admin expirée. Reconnectez-vous.";
  }
  if (raw.includes("404")) {
    return "Route API introuvable — redémarrez le serveur (`pnpm dev`).";
  }
  if (raw.toLowerCase().includes("schéma") || raw.toLowerCase().includes("does not exist")) {
    return "Schéma DB incomplet — exécutez les migrations admin.";
  }
  return raw || "Erreur API admin";
}

export type AdminOpsBadges = {
  refundPending: number;
  disputesOpen: number;
  salesTodayOrders: number;
  salesTodayRevenue: number;
  auditToday: number;
  attention: number;
};

export function fetchAdminOpsBadges() {
  return customFetch<AdminOpsBadges>("/api/admin/ops/badges", {
    headers: adminHeaders(),
  });
}

export type AdminSalesResponse = {
  from: string;
  to: string;
  currency: string;
  summary: {
    paidOrders: number;
    ticketsSold: number;
    grossRevenue: number;
    platformFeeEstimate: number;
    organizerNetEstimate: number;
  };
  byOrganizer: Array<{
    organizerId: number;
    organizerName: string;
    organizerEmail: string;
    commissionRate: number;
    paidOrders: number;
    ticketsSold: number;
    grossRevenue: number;
    platformFee: number;
    organizerNet: number;
  }>;
  byDay: Array<{
    date: string;
    ticketsSold: number;
    grossRevenue: number;
    paidOrders: number;
  }>;
  byTicketType: Array<{
    ticketTypeId: number;
    ticketTypeName: string;
    eventId: number;
    eventTitle: string;
    organizerId: number | null;
    ticketsSold: number;
    grossRevenue: number;
  }>;
};

export function fetchAdminSales(params: {
  from?: string;
  to?: string;
  organizerId?: string;
  eventId?: string;
}) {
  const sp = new URLSearchParams();
  if (params.from) sp.set("from", params.from);
  if (params.to) sp.set("to", params.to);
  if (params.organizerId) sp.set("organizerId", params.organizerId);
  if (params.eventId) sp.set("eventId", params.eventId);
  const qs = sp.toString();
  return customFetch<AdminSalesResponse>(`/api/admin/sales${qs ? `?${qs}` : ""}`, {
    headers: adminHeaders(),
  });
}

export type AdminRefundListItem = {
  id: number;
  orderId: number;
  amount: number;
  currency: string;
  status: string;
  reason: string | null;
  requestedBy: string;
  orderStatus: string;
  orderTotal: number;
  orderRefundStatus: string;
  holderName: string;
  holderEmail: string;
  eventTitles: string[];
  organizerIds: number[];
  organizerNames: string[];
  createdAt: string;
  updatedAt: string;
};

export function fetchAdminRefunds(params: {
  q?: string;
  status?: string;
  organizerId?: string;
}) {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.status && params.status !== "all") sp.set("status", params.status);
  if (params.organizerId) sp.set("organizerId", params.organizerId);
  const qs = sp.toString();
  return customFetch<{ badges: { pending: number }; refunds: AdminRefundListItem[] }>(
    `/api/admin/refunds${qs ? `?${qs}` : ""}`,
    { headers: adminHeaders() },
  );
}

export type AdminDisputeListItem = {
  id: number;
  orderId: number;
  category: string;
  status: string;
  reason: string;
  escalateDispute: boolean;
  escalateFraud: boolean;
  openedBy: string;
  closedBy: string | null;
  orderStatus: string;
  orderTotal: number;
  currency: string;
  holderName: string;
  holderEmail: string;
  disputeStatus: string;
  eventTitles: string[];
  organizerIds: number[];
  organizerNames: string[];
  createdAt: string;
  closedAt: string | null;
};

export function fetchAdminDisputes(params: {
  q?: string;
  status?: string;
  organizerId?: string;
}) {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.status && params.status !== "all") sp.set("status", params.status);
  if (params.organizerId) sp.set("organizerId", params.organizerId);
  const qs = sp.toString();
  return customFetch<{ badges: { open: number }; disputes: AdminDisputeListItem[] }>(
    `/api/admin/disputes${qs ? `?${qs}` : ""}`,
    { headers: adminHeaders() },
  );
}

export type AdminAuditLogItem = {
  id: number;
  adminEmail: string;
  targetUserId: number | null;
  targetName: string | null;
  targetEmail: string | null;
  action: string;
  reason: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export function fetchAdminAuditLogs(params: {
  q?: string;
  action?: string;
  adminEmail?: string;
  targetUserId?: string;
  from?: string;
  to?: string;
}) {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.action && params.action !== "all") sp.set("action", params.action);
  if (params.adminEmail) sp.set("adminEmail", params.adminEmail);
  if (params.targetUserId) sp.set("targetUserId", params.targetUserId);
  if (params.from) sp.set("from", params.from);
  if (params.to) sp.set("to", params.to);
  const qs = sp.toString();
  return customFetch<{ total: number; logs: AdminAuditLogItem[] }>(
    `/api/admin/audit-logs${qs ? `?${qs}` : ""}`,
    { headers: adminHeaders() },
  );
}

/** Invalide tous les caches liés aux 4 modules ops organisateur. */
export const ADMIN_OPS_QUERY_ROOTS = [
  ["admin", "ops", "badges"],
  ["admin", "sales"],
  ["admin", "refunds"],
  ["admin", "disputes"],
  ["admin", "audit-logs"],
  ["admin", "orders", "badges"],
] as const;
