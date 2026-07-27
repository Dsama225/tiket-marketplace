import { customFetch } from "@workspace/api-client-react";
import { readAdminToken } from "@/lib/adminAuth";

export type AdminUserListItem = {
  id: number;
  email: string;
  name: string;
  phone: string;
  role: "client" | "organizer";
  displayRole: "buyer" | "organizer" | "staff";
  isStaff: boolean;
  accountStatus: "active" | "suspended" | "banned" | "deleted";
  organizerStatus?: "pending" | "approved" | "rejected" | "suspended" | null;
  commissionRate?: number | null;
  purchaseBlocked: boolean;
  organizerAccessBlocked: boolean;
  flaggedDispute: boolean;
  flaggedFraud: boolean;
  createdAt: string;
  updatedAt: string;
  ordersCount: number;
  ticketsCount: number;
};

export type AdminUserDetail = {
  user: AdminUserListItem & {
    avatarUrl: string | null;
    sessionVersion: number;
    deletedAt: string | null;
    anonymizedAt: string | null;
  };
  orders: Array<{
    id: number;
    status: string;
    total: number;
    currency: string;
    paymentMethod: string;
    createdAt: string;
  }>;
  tickets: Array<{
    id: number;
    orderId: number;
    status: string;
    holderName: string;
    price: number;
    currency: string;
    createdAt: string;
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
  staffAssignments: Array<{
    id: number;
    eventId: number;
    role: string;
    revokedAt: string | null;
    createdAt: string;
  }>;
  activity: Array<{ type: string; at: string; label: string }>;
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

export function getAdminApiErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  if (raw.includes("401") || raw.toLowerCase().includes("unauthorized")) {
    return "Session admin expirée ou invalide. Déconnectez-vous puis reconnectez-vous.";
  }
  if (raw.includes("404")) {
    return "Route API admin introuvable — redémarrez `pnpm dev`.";
  }
  if (
    raw.toLowerCase().includes("column") ||
    raw.toLowerCase().includes("relation") ||
    raw.toLowerCase().includes("account_status")
  ) {
    return "Schéma DB incomplet — exécutez supabase/migrations/add_admin_user_moderation.sql (et add_admin_organizer_moderation.sql si besoin)";
  }
  return raw || "Erreur API admin";
}

export function fetchAdminUsers(params: {
  q?: string;
  role?: string;
  status?: string;
}) {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.role && params.role !== "all") sp.set("role", params.role);
  if (params.status && params.status !== "all") sp.set("status", params.status);
  const qs = sp.toString();
  return customFetch<AdminUserListItem[]>(`/api/admin/users${qs ? `?${qs}` : ""}`, {
    headers: adminHeaders(),
  });
}

export function fetchAdminUserDetail(id: number) {
  return customFetch<AdminUserDetail>(`/api/admin/users/${id}`, {
    headers: adminHeaders(),
  });
}

export function patchAdminUserStatus(id: number, status: string, reason?: string) {
  return customFetch<AdminUserListItem>(`/api/admin/users/${id}/status`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ status, reason }),
  });
}

export function postInvalidateSessions(id: number, reason?: string) {
  return customFetch<{ ok: boolean; sessionVersion: number }>(
    `/api/admin/users/${id}/invalidate-sessions`,
    {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify({ reason }),
    },
  );
}

export function patchAdminUserRole(
  id: number,
  role: "client" | "organizer",
  opts?: { revokeStaff?: boolean; reason?: string },
) {
  return customFetch<AdminUserListItem>(`/api/admin/users/${id}/role`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({
      role,
      revokeStaff: opts?.revokeStaff ?? false,
      reason: opts?.reason,
    }),
  });
}

export function postPasswordRecovery(id: number, reason?: string) {
  return customFetch<{ ok: boolean; recoveryLink: string }>(
    `/api/admin/users/${id}/password-recovery`,
    {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify({ reason }),
    },
  );
}

export function patchAdminUserFlags(
  id: number,
  flags: Partial<{
    flaggedDispute: boolean;
    flaggedFraud: boolean;
    purchaseBlocked: boolean;
    organizerAccessBlocked: boolean;
  }>,
  reason?: string,
) {
  return customFetch<AdminUserListItem>(`/api/admin/users/${id}/flags`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ ...flags, reason }),
  });
}

export function postAnonymizeUser(id: number, reason?: string) {
  return customFetch<AdminUserListItem>(`/api/admin/users/${id}/anonymize`, {
    method: "POST",
    headers: adminHeaders(),
    body: JSON.stringify({ reason }),
  });
}

export function postUserReport(id: number, message: string, reportType = "other") {
  return customFetch(`/api/admin/users/${id}/reports`, {
    method: "POST",
    headers: adminHeaders(),
    body: JSON.stringify({ message, reportType }),
  });
}
