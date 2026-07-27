import { customFetch } from "@workspace/api-client-react";
import { readAdminToken } from "@/lib/adminAuth";
import type { WalletPayoutMethod, WalletRequestStatus } from "@/lib/organizerWalletApi";

export type AdminWalletListItem = {
  id: number;
  organizerId: number;
  organizerName: string;
  organizerEmail: string;
  organizerPhone: string;
  status: WalletRequestStatus;
  legalName: string;
  documentType: string;
  payoutMethod: WalletPayoutMethod;
  accountName: string;
  emailVerifiedAtSubmit: boolean;
  submittedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  rejectionReason: string | null;
};

export type AdminWalletDetail = {
  wallet: AdminWalletListItem & {
    accountNumber: string;
    bankName: string | null;
    documents: {
      idFrontUrl: string | null;
      idBackUrl: string | null;
      companyUrl: string | null;
    };
    createdAt: string;
    updatedAt: string;
  };
  organizer: {
    id: number;
    name: string;
    email: string;
    phone: string;
    organizerStatus: string | null;
    commissionRate: number | null;
    accountStatus: string;
  };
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

export function getAdminWalletApiErrorMessage(error: unknown): string {
  if (error && typeof error === "object" && "data" in error) {
    const data = (error as { data?: unknown }).data;
    if (data && typeof data === "object" && data !== null && "error" in data) {
      const msg = (data as { error?: unknown }).error;
      if (typeof msg === "string" && msg.trim()) return msg;
    }
  }
  const raw = error instanceof Error ? error.message : String(error ?? "");
  if (raw.includes("401") || raw.toLowerCase().includes("unauthorized")) {
    return "Session admin expirée ou invalide. Reconnectez-vous.";
  }
  if (raw.includes("organizer_wallets") || raw.toLowerCase().includes("schéma")) {
    return "Schéma DB incomplet — exécutez supabase/migrations/add_organizer_wallets.sql";
  }
  return raw || "Erreur API admin portefeuilles";
}

export type AdminWalletBadges = { pending: number };

export function fetchAdminWalletBadges() {
  return customFetch<AdminWalletBadges>("/api/admin/wallets/badges", {
    headers: adminHeaders(),
  });
}

export function fetchAdminWallets(params: { q?: string; status?: string }) {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.status && params.status !== "all") sp.set("status", params.status);
  const qs = sp.toString();
  return customFetch<AdminWalletListItem[]>(`/api/admin/wallets${qs ? `?${qs}` : ""}`, {
    headers: adminHeaders(),
  });
}

export function fetchAdminWalletDetail(id: number) {
  return customFetch<AdminWalletDetail>(`/api/admin/wallets/${id}`, {
    headers: adminHeaders(),
  });
}

export function patchWalletValidation(
  id: number,
  status: "pending" | "approved" | "rejected" | "suspended",
  reason?: string,
) {
  return customFetch<AdminWalletListItem>(`/api/admin/wallets/${id}/validation`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ status, reason }),
  });
}
