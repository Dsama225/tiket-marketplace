import { customFetch } from "@workspace/api-client-react";
import { readAdminToken } from "@/lib/adminAuth";

export type OrganizerStatus = "pending" | "approved" | "rejected" | "suspended";

export type AdminOrganizerListItem = {
  id: number;
  email: string;
  name: string;
  phone: string;
  role: "client" | "organizer";
  accountStatus: "active" | "suspended" | "banned" | "deleted";
  organizerStatus: OrganizerStatus | null;
  commissionRate: number | null;
  effectiveCommissionRate: number;
  organizerAccessBlocked: boolean;
  flaggedDispute: boolean;
  flaggedFraud: boolean;
  createdAt: string;
  updatedAt: string;
  eventsCount: number;
  activeEventsCount: number;
  ticketsSold: number;
  revenue: number;
  paidOrdersCount: number;
  staffCount: number;
  incidentsCount: number;
};

export type AdminOrganizerDetail = {
  organizer: AdminOrganizerListItem & {
    avatarUrl: string | null;
    sessionVersion: number;
    deletedAt: string | null;
    anonymizedAt: string | null;
  };
  stats: {
    eventsCount: number;
    activeEventsCount: number;
    ticketsSold: number;
    revenue: number;
    paidOrdersCount: number;
    staffCount: number;
    incidentsCount: number;
  };
  events: Array<{
    id: number;
    title: string;
    city: string;
    venue: string;
    date: string;
    isFeatured: boolean;
    isSuspended: boolean;
    remainingSeats: number | null;
    totalSeats: number | null;
    currency: string;
    ticketsSold: number;
    revenue: number;
    createdAt: string;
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
    eventTitle: string;
    userId: number;
    userName: string;
    userEmail: string;
    role: string;
    revokedAt: string | null;
    createdAt: string;
  }>;
  reports: Array<{
    id: number;
    reportType: string;
    message: string;
    status: string;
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

export function getAdminOrganizerApiErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  if (raw.includes("401") || raw.toLowerCase().includes("unauthorized")) {
    return "Session admin expirée ou invalide. Reconnectez-vous.";
  }
  if (raw.includes("404")) {
    return "Route API admin introuvable — redémarrez `pnpm dev`.";
  }
  if (
    raw.toLowerCase().includes("column") ||
    raw.toLowerCase().includes("organizer_status") ||
    raw.toLowerCase().includes("commission_rate")
  ) {
    return "Schéma DB incomplet — exécutez supabase/migrations/add_admin_organizer_moderation.sql";
  }
  return raw || "Erreur API admin organisateurs";
}

export type AdminOrganizerBadges = {
  pending: number;
};

export function fetchAdminOrganizerBadges() {
  return customFetch<AdminOrganizerBadges>("/api/admin/organizers/badges", {
    headers: adminHeaders(),
  });
}

export function fetchAdminOrganizers(params: {
  q?: string;
  status?: string;
  organizerStatus?: string;
}) {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.status && params.status !== "all") sp.set("status", params.status);
  if (params.organizerStatus && params.organizerStatus !== "all") {
    sp.set("organizerStatus", params.organizerStatus);
  }
  const qs = sp.toString();
  return customFetch<AdminOrganizerListItem[]>(`/api/admin/organizers${qs ? `?${qs}` : ""}`, {
    headers: adminHeaders(),
  });
}

export function fetchAdminOrganizerDetail(id: number) {
  return customFetch<AdminOrganizerDetail>(`/api/admin/organizers/${id}`, {
    headers: adminHeaders(),
  });
}

export function patchOrganizerValidation(
  id: number,
  status: "pending" | "approved" | "rejected",
  reason?: string,
) {
  return customFetch<AdminOrganizerListItem>(`/api/admin/organizers/${id}/validation`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ status, reason }),
  });
}

export function patchOrganizerStatus(id: number, action: "suspend" | "reactivate", reason?: string) {
  return customFetch<AdminOrganizerListItem>(`/api/admin/organizers/${id}/status`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ action, reason }),
  });
}

export function patchOrganizerCommission(id: number, commissionRate: number, reason: string) {
  return customFetch<AdminOrganizerListItem>(`/api/admin/organizers/${id}/commission`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ commissionRate, reason }),
  });
}

export function patchOrganizerAccess(id: number, organizerAccessBlocked: boolean, reason?: string) {
  return customFetch<AdminOrganizerListItem>(`/api/admin/organizers/${id}/access`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ organizerAccessBlocked, reason }),
  });
}

export function patchOrganizerRevokeRole(id: number, reason: string) {
  return customFetch<AdminOrganizerListItem>(`/api/admin/organizers/${id}/revoke-role`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ reason }),
  });
}

export function postOrganizerRevokeStaff(id: number, reason?: string) {
  return customFetch<{ ok: boolean; revoked: number }>(`/api/admin/organizers/${id}/revoke-staff`, {
    method: "POST",
    headers: adminHeaders(),
    body: JSON.stringify({ reason }),
  });
}

export function patchOrganizerEventSuspend(
  organizerId: number,
  eventId: number,
  suspended: boolean,
  reason?: string,
) {
  return customFetch<{ id: number; title: string; isSuspended: boolean }>(
    `/api/admin/organizers/${organizerId}/events/${eventId}/suspend`,
    {
      method: "PATCH",
      headers: adminHeaders(),
      body: JSON.stringify({ suspended, reason }),
    },
  );
}
