import { customFetch } from "@workspace/api-client-react";
import { readAdminToken } from "@/lib/adminAuth";
import type { WalletPayoutMethod } from "@/lib/organizerWalletApi";

export type AdminPayoutStatus =
  | "pending"
  | "deferred"
  | "paid"
  | "rejected"
  | "failed"
  | "cancelled";

export type AdminPayoutListItem = {
  id: number;
  organizerId: number;
  organizerName: string;
  organizerEmail: string;
  organizerPhone: string;
  legalName: string;
  amount: number;
  currency: string;
  status: AdminPayoutStatus;
  payoutMethod: WalletPayoutMethod;
  accountName: string;
  accountNumber: string;
  bankName: string | null;
  paymentReference: string | null;
  adminNote: string | null;
  rejectionReason: string | null;
  requestedAt: string;
  processedAt: string | null;
  processedBy: string | null;
  availableBalance: number;
  pendingAmount: number;
};

export type AdminPayoutDetail = {
  payout: AdminPayoutListItem;
  organizer: {
    id: number;
    name: string;
    email: string;
    phone: string;
    commissionRate: number | null;
  };
  wallet: {
    id: number;
    legalName: string;
    status: string;
    payoutMethod: WalletPayoutMethod;
  };
  reconciliation: {
    organizerId: number;
    grossSales: number;
    commissionRate: number;
    expectedNet: number;
    saleNetCredited: number;
    pendingSalesBalance: number;
    adjustmentTotal: number;
    holdTotal: number;
    releaseTotal: number;
    availableBalance: number;
    pendingPayoutAmount: number;
    paidPayoutAmount: number;
    balanceIfPendingReleased: number;
  };
  ledger: Array<{
    id: number;
    entryType: string;
    amount: number;
    currency: string;
    balanceAfter: number;
    description: string | null;
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: number;
    adminEmail: string;
    action: string;
    reason: string | null;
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

export function getAdminPayoutApiErrorMessage(error: unknown): string {
  if (error && typeof error === "object" && "data" in error) {
    const data = (error as { data?: unknown }).data;
    if (data && typeof data === "object" && data !== null && "error" in data) {
      const msg = (data as { error?: unknown }).error;
      if (typeof msg === "string" && msg.trim()) return msg;
    }
  }
  const raw = error instanceof Error ? error.message : String(error ?? "");
  if (raw.includes("401")) return "Session admin expirée. Reconnectez-vous.";
  if (raw.toLowerCase().includes("schéma") || raw.includes("organizer_wallet")) {
    return "Schéma DB incomplet — exécutez les migrations wallet/payouts.";
  }
  return raw || "Erreur API versements";
}

export type AdminPayoutBadges = {
  pending: number;
  deferred: number;
  attention: number;
};

export function fetchAdminPayoutBadges() {
  return customFetch<AdminPayoutBadges>("/api/admin/payouts/badges", {
    headers: adminHeaders(),
  });
}

export function fetchAdminPayouts(params: { q?: string; status?: string }) {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.status && params.status !== "all") sp.set("status", params.status);
  const qs = sp.toString();
  return customFetch<AdminPayoutListItem[]>(`/api/admin/payouts${qs ? `?${qs}` : ""}`, {
    headers: adminHeaders(),
  });
}

export function fetchAdminPayoutDetail(id: number) {
  return customFetch<AdminPayoutDetail>(`/api/admin/payouts/${id}`, {
    headers: adminHeaders(),
  });
}

export function patchPayoutPay(id: number, paymentReference: string, reason?: string) {
  return customFetch<AdminPayoutListItem>(`/api/admin/payouts/${id}/pay`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ paymentReference, reason }),
  });
}

export function patchPayoutReject(id: number, reason: string) {
  return customFetch<AdminPayoutListItem>(`/api/admin/payouts/${id}/reject`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ reason }),
  });
}

export function patchPayoutDefer(id: number, reason: string) {
  return customFetch<AdminPayoutListItem>(`/api/admin/payouts/${id}/defer`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ reason }),
  });
}

export function patchPayoutFail(id: number, reason: string) {
  return customFetch<AdminPayoutListItem>(`/api/admin/payouts/${id}/fail`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ reason }),
  });
}

export function patchPayoutRequeue(id: number, reason?: string) {
  return customFetch<AdminPayoutListItem>(`/api/admin/payouts/${id}/requeue`, {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify({ reason }),
  });
}

export function postWalletAdjust(
  organizerId: number,
  amount: number,
  reason: string,
  idempotencyKey?: string,
) {
  return customFetch<{ ok: boolean; amount: number; balance: number; created?: boolean }>(
    `/api/admin/payouts/organizers/${organizerId}/adjust`,
    {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify({ amount, reason, idempotencyKey }),
    },
  );
}
