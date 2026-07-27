import { customFetch } from "@workspace/api-client-react";

export type WalletRequestStatus = "none" | "pending" | "approved" | "rejected" | "suspended";
export type WalletPayoutMethod = "orange_money" | "mtn_momo" | "wave" | "flooz" | "bank";
export type WalletDocumentType = "id_card" | "company";
export type WalletDocKind = "id_front" | "id_back" | "id_scan" | "company";
export type WalletIdDocumentMode = "photos" | "images" | "pdf";

export type OrganizerWallet = {
  id: number;
  organizerId: number;
  status: WalletRequestStatus;
  legalName: string;
  documentType: string;
  idDocumentMode?: "photos" | "images" | "pdf" | null;
  hasIdDocumentFront: boolean;
  hasIdDocumentBack: boolean;
  hasCompanyDocument: boolean;
  payoutMethod: WalletPayoutMethod;
  accountName: string;
  accountNumber: string;
  bankName: string | null;
  emailVerifiedAtSubmit: boolean;
  rejectionReason: string | null;
  reviewedAt: string | null;
  submittedAt: string;
  createdAt: string;
  updatedAt: string;
  emailVerified: boolean;
  canAccess: boolean;
  grossRevenue: number;
  commissionRate: number;
  availableBalance: number;
  pendingBalance?: number;
};

export type OrganizerWalletResponse = {
  wallet: OrganizerWallet | null;
  emailVerified: boolean;
  email: string;
  canAccess: boolean;
  canSubmit: boolean;
  minPayoutAmount?: number;
  availableBalance?: number;
  pendingBalance?: number;
  pendingPayoutAmount?: number;
  pendingPayoutId?: number | null;
  pendingPayoutStatus?: string | null;
};

export type WalletLedgerEntry = {
  id: number;
  entryType: "sale_pending" | "sale_net" | "payout_hold" | "payout_release" | "adjustment";
  amount: number;
  currency: string;
  balanceAfter: number;
  referenceType: string | null;
  referenceId: number | null;
  description: string | null;
  createdAt: string;
};

export type WalletPayout = {
  id: number;
  amount: number;
  currency: string;
  status: "pending" | "cancelled" | "paid" | "rejected";
  payoutMethod: WalletPayoutMethod;
  accountName: string;
  accountNumber: string;
  bankName: string | null;
  rejectionReason: string | null;
  requestedAt: string;
  processedAt: string | null;
};

export function fetchOrganizerWallet() {
  return customFetch<OrganizerWalletResponse>("/api/organizer/wallet");
}

export function fetchWalletTransactions() {
  return customFetch<{
    balance: number;
    availableBalance?: number;
    pendingBalance?: number;
    currency: string;
    transactions: WalletLedgerEntry[];
  }>("/api/organizer/wallet/transactions");
}

export function fetchWalletPayouts() {
  return customFetch<{ payouts: WalletPayout[]; minPayoutAmount: number }>(
    "/api/organizer/wallet/payouts",
  );
}

export function requestWalletPayoutOtp(amount: number) {
  return customFetch<{
    ok: boolean;
    message: string;
    expiresAt: string;
    cooldownSeconds: number;
    maskedEmail: string;
    debugCode?: string;
  }>("/api/organizer/wallet/payouts/otp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount }),
  });
}

export function requestWalletPayout(amount: number, otp: string) {
  return customFetch<{
    payout: WalletPayout;
    balance: number;
    availableBalance?: number;
    pendingBalance?: number;
    message: string;
  }>("/api/organizer/wallet/payouts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount, otp }),
  });
}

export function cancelWalletPayout(payoutId: number) {
  return customFetch<{ payout: WalletPayout; balance: number; message: string }>(
    `/api/organizer/wallet/payouts/${payoutId}/cancel`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    },
  );
}

export function resendWalletEmailVerification() {
  return customFetch<{ ok: boolean; emailVerified: boolean; message: string }>(
    "/api/organizer/wallet/resend-email",
    { method: "POST", body: JSON.stringify({}), headers: { "Content-Type": "application/json" } },
  );
}

export function submitWalletRequest(body: {
  legalName: string;
  documentType: WalletDocumentType;
  idDocumentMode?: WalletIdDocumentMode;
  idDocumentFrontPath?: string;
  idDocumentBackPath?: string;
  companyDocumentPath?: string;
  payoutMethod: WalletPayoutMethod;
  accountName: string;
  accountNumber: string;
  bankName?: string;
}) {
  return customFetch<{ wallet: OrganizerWallet; message: string }>("/api/organizer/wallet/request", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function getOrganizerWalletErrorMessage(error: unknown): string {
  if (error && typeof error === "object" && "data" in error) {
    const data = (error as { data?: unknown }).data;
    if (data && typeof data === "object" && data !== null && "error" in data) {
      const msg = (data as { error?: unknown }).error;
      if (typeof msg === "string" && msg.trim()) return msg;
    }
  }
  const raw = error instanceof Error ? error.message : String(error ?? "");
  if (raw.includes("organizer_wallets") || raw.toLowerCase().includes("schéma")) {
    return "Schéma DB incomplet — exécutez supabase/migrations/add_organizer_wallets.sql";
  }
  return raw || "Erreur portefeuille";
}
