import { customFetch } from "@workspace/api-client-react";
import { readAdminToken } from "@/lib/adminAuth";

export type EventPublicationStatus = "draft" | "published" | "cancelled";

export type AdminEventListItem = {
  id: number;
  title: string;
  category: string;
  city: string;
  venue: string;
  date: string;
  endDate: string | null;
  imageUrl: string;
  currency: string;
  totalSeats: number | null;
  remainingSeats: number | null;
  isFeatured: boolean;
  isSuspended: boolean;
  publicationStatus: EventPublicationStatus;
  salesBlocked: boolean;
  transfersEnabled?: boolean;
  transferLockHours?: number;
  correctionRequestedAt: string | null;
  organizerId: number | null;
  organizerName: string | null;
  organizerEmail: string | null;
  ticketsSold: number;
  revenue: number;
  openReports: number;
  lowStock: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AdminEventDetail = {
  event: AdminEventListItem & { correctionNote?: string | null };
  organizer: {
    id: number;
    name: string;
    email: string;
    phone: string;
    accountStatus: string;
    organizerStatus: string | null;
    flaggedDispute: boolean;
    flaggedFraud: boolean;
  } | null;
  stats: {
    ticketsSold: number;
    revenue: number;
    paidOrdersCount: number;
    refundsCount: number;
    refundsTotal: number;
    remainingSeats: number | null;
    totalSeats: number | null;
    scans: {
      eventId: number;
      declaredTotal: number | null;
      remainingForSale: number | null;
      total: number;
      valid: number;
      used: number;
      remaining: number;
      active: number;
      transferred: number;
      cancelled: number;
    };
    activeStaff: number;
    activeScanTokens: number;
    openReports: number;
  };
  ticketTypes: Array<{
    id: number;
    name: string;
    description: string;
    price: number;
    currency: string;
    totalSeats: number | null;
    remainingSeats: number | null;
    maxPerOrder: number;
    ticketsSold: number;
    revenue: number;
  }>;
  orders: Array<{
    id: number;
    status: string;
    total: number;
    currency: string;
    paymentMethod: string;
    holderName: string;
    holderEmail: string;
    createdAt: string;
  }>;
  refunds: Array<{
    id: number;
    status: string;
    total: number;
    currency: string;
    paymentMethod: string;
    holderName: string;
    holderEmail: string;
    createdAt: string;
  }>;
  staff: Array<{
    id: number;
    eventId: number;
    userId: number;
    userName: string;
    userEmail: string;
    role: string;
    revokedAt: string | null;
    active: boolean;
    createdAt: string;
  }>;
  scanTokens: Array<{
    id: number;
    label: string | null;
    tokenPreview: string;
    expiresAt: string;
    revokedAt: string | null;
    active: boolean;
    createdAt: string;
  }>;
  fraudSignals: Array<{
    code: string;
    label: string;
    severity: "low" | "medium" | "high";
  }>;
  reports: Array<{
    id: number;
    reportType: string;
    message: string;
    status: string;
    reporterUserId: number | null;
    createdAt: string;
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

export type AdminEventBadges = {
  suspended: number;
  openReports: number;
  correctionRequested: number;
  salesBlocked: number;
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

export function getAdminEventApiErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  if (raw.includes("401") || raw.toLowerCase().includes("unauthorized")) {
    return "Session admin expirée ou invalide. Reconnectez-vous.";
  }
  if (raw.includes("404")) {
    return "Route API admin introuvable — redémarrez `pnpm dev`.";
  }
  if (
    raw.toLowerCase().includes("column") ||
    raw.toLowerCase().includes("publication_status") ||
    raw.toLowerCase().includes("sales_blocked") ||
    raw.toLowerCase().includes("event_reports") ||
    raw.includes("add_admin_event_moderation")
  ) {
    return "Schéma DB incomplet — exécutez supabase/migrations/add_admin_event_moderation.sql";
  }
  return raw || "Erreur API admin événements";
}

export function fetchAdminEventBadges() {
  return customFetch<AdminEventBadges>("/api/admin/events/badges", {
    headers: adminHeaders(),
  });
}

export function fetchAdminEvents(params: {
  q?: string;
  city?: string;
  category?: string;
  suspended?: string;
  featured?: string;
  timing?: string;
  lowStock?: string;
  hasReports?: string;
  salesBlocked?: string;
  publicationStatus?: string;
  organizerId?: string;
}) {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.city) sp.set("city", params.city);
  if (params.category && params.category !== "all") sp.set("category", params.category);
  if (params.suspended && params.suspended !== "all") sp.set("suspended", params.suspended);
  if (params.featured && params.featured !== "all") sp.set("featured", params.featured);
  if (params.timing && params.timing !== "all") sp.set("timing", params.timing);
  if (params.lowStock === "true") sp.set("lowStock", "true");
  if (params.hasReports === "true") sp.set("hasReports", "true");
  if (params.salesBlocked === "true") sp.set("salesBlocked", "true");
  if (params.publicationStatus && params.publicationStatus !== "all") {
    sp.set("publicationStatus", params.publicationStatus);
  }
  if (params.organizerId) sp.set("organizerId", params.organizerId);
  const qs = sp.toString();
  return customFetch<AdminEventListItem[]>(`/api/admin/events${qs ? `?${qs}` : ""}`, {
    headers: adminHeaders(),
  });
}

export function fetchAdminEventDetail(id: number) {
  return customFetch<AdminEventDetail>(`/api/admin/events/${id}`, {
    headers: adminHeaders(),
  });
}

export function patchAdminEventFeature(id: number, featured: boolean, reason?: string) {
  return customFetch<AdminEventListItem>(`/api/admin/events/${id}/feature`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ featured, reason }),
  });
}

export function patchAdminEventSuspend(id: number, suspended: boolean, reason?: string) {
  return customFetch<AdminEventListItem>(`/api/admin/events/${id}/suspend`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ suspended, reason }),
  });
}

export function patchAdminEventSalesBlock(id: number, blocked: boolean, reason?: string) {
  return customFetch<AdminEventListItem>(`/api/admin/events/${id}/sales-block`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ blocked, reason }),
  });
}

export function patchAdminEventTransfers(
  id: number,
  payload: { transfersEnabled?: boolean; transferLockHours?: number; reason?: string },
) {
  return customFetch<AdminEventListItem>(`/api/admin/events/${id}/transfers`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify(payload),
  });
}

export function patchAdminEventCancel(id: number, cancel: boolean, reason?: string) {
  return customFetch<AdminEventListItem>(`/api/admin/events/${id}/cancel`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ cancel, reason }),
  });
}

export function patchAdminEventCorrection(id: number, request: boolean, note?: string) {
  return customFetch<AdminEventListItem>(`/api/admin/events/${id}/correction`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ request, note, reason: note }),
  });
}

export function postAdminEventReport(id: number, message: string, reportType?: string) {
  return customFetch<{ id: number; reportType: string; message: string; status: string; createdAt: string }>(
    `/api/admin/events/${id}/reports`,
    {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify({ message, reportType }),
    },
  );
}

export function patchAdminEventReportStatus(
  id: number,
  reportId: number,
  status: "open" | "resolved" | "dismissed",
  reason?: string,
) {
  return customFetch<{ id: number; reportType: string; message: string; status: string; createdAt: string }>(
    `/api/admin/events/${id}/reports/${reportId}`,
    {
      method: "PATCH",
      headers: adminHeaders(),
      body: JSON.stringify({ status, reason }),
    },
  );
}

export function postAdminEventRevokeScanToken(id: number, tokenId: number, reason?: string) {
  return customFetch<{ ok: boolean; id: number; revoked: boolean }>(
    `/api/admin/events/${id}/scan-tokens/${tokenId}/revoke`,
    {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify({ reason }),
    },
  );
}

export function postAdminEventRevokeStaff(id: number, staffId: number, reason?: string) {
  return customFetch<{ ok: boolean; id: number; revoked: boolean }>(
    `/api/admin/events/${id}/staff/${staffId}/revoke`,
    {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify({ reason }),
    },
  );
}
