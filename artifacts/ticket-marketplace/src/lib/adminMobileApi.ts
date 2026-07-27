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

export function getAdminMobileApiErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  if (raw.includes("401") || raw.toLowerCase().includes("unauthorized")) {
    return "Session admin expirée ou invalide. Reconnectez-vous.";
  }
  if (raw.includes("add_app_remote_config") || raw.includes("ticket_transfers")) {
    return "Schéma DB incomplet — exécutez les migrations SQL (transferts / config mobile).";
  }
  return raw || "Erreur API admin mobile";
}

export type AdminMobileOverview = {
  clientsTotal: number;
  clientsWithTickets: number;
  activeTickets: number;
  paidOrdersTotal: number;
  paidOrders7d: number;
  transfersTotal: number;
  transfers24h: number;
  transfers7d: number;
};

export type AdminMobileTransfer = {
  id: number;
  fromTicketId: number;
  toTicketId: number;
  fromOrderId: number;
  toOrderId: number;
  fromUserId: number;
  toUserId: number;
  fromUserName: string | null;
  fromUserEmail: string | null;
  toUserName: string | null;
  toUserEmail: string | null;
  recipientName: string;
  recipientEmail: string;
  transferIndex: number;
  eventId: number;
  eventTitle: string;
  eventDate: string | null;
  ticketTypeName: string | null;
  fromQrCode: string;
  fromTicketStatus: string;
  toQrCode: string | null;
  toTicketStatus: string | null;
  createdAt: string;
};

export type AdminMobileClient = {
  id: number;
  name: string;
  email: string;
  phone: string;
  accountStatus: string;
  createdAt: string;
  ticketsOwned: number;
  validTickets: number;
  transfersSent: number;
  transfersReceived: number;
  paidOrders: number;
};

export type AdminMobileClientDetail = {
  user: {
    id: number;
    name: string;
    email: string;
    phone: string;
    role: string;
    accountStatus: string;
    purchaseBlocked: boolean;
    createdAt: string;
  };
  stats: {
    ticketsOwned: number;
    validTickets: number;
    paidOrders: number;
    transfersSent: number;
    transfersReceived: number;
  };
  tickets: Array<{
    id: number;
    status: string;
    qrCode: string;
    holderName: string;
    holderEmail: string;
    transferCount: number;
    orderId: number;
    eventId: number;
    eventTitle: string;
    eventDate: string | null;
    ticketTypeName: string | null;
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
  transfersSent: Array<{
    id: number;
    fromTicketId: number;
    toTicketId: number;
    toUserId: number;
    toUserName: string | null;
    toUserEmail: string | null;
    recipientName: string;
    recipientEmail: string;
    transferIndex: number;
    eventId: number;
    eventTitle: string;
    createdAt: string;
  }>;
  transfersReceived: Array<{
    id: number;
    fromTicketId: number;
    toTicketId: number;
    fromUserId: number;
    fromUserName: string | null;
    fromUserEmail: string | null;
    recipientName: string;
    recipientEmail: string;
    transferIndex: number;
    eventId: number;
    eventTitle: string;
    createdAt: string;
  }>;
};

export type AdminMobileTicketSearch = {
  tickets: Array<{
    id: number;
    status: string;
    qrCode: string;
    holderName: string;
    holderEmail: string;
    transferCount: number;
    userId: number | null;
    orderId: number;
    eventId: number;
    eventTitle: string;
    eventDate: string | null;
    ticketTypeName: string | null;
    userName: string | null;
    userEmail: string | null;
    createdAt: string;
  }>;
  transfers: Array<{
    id: number;
    fromTicketId: number;
    toTicketId: number;
    fromUserId: number;
    toUserId: number;
    recipientName: string;
    recipientEmail: string;
    transferIndex: number;
    createdAt: string;
  }>;
};

export type AdminMobileConfig = {
  id: string;
  minAppVersion: string;
  forceUpdate: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
};

export function fetchAdminMobileOverview() {
  return customFetch<AdminMobileOverview>("/api/admin/mobile/overview", {
    headers: adminHeaders(),
  });
}

export function fetchAdminMobileTransfers(params: {
  q?: string;
  fromUserId?: string;
  toUserId?: string;
  eventId?: string;
  from?: string;
  to?: string;
}) {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.fromUserId) sp.set("fromUserId", params.fromUserId);
  if (params.toUserId) sp.set("toUserId", params.toUserId);
  if (params.eventId) sp.set("eventId", params.eventId);
  if (params.from) sp.set("from", params.from);
  if (params.to) sp.set("to", params.to);
  const qs = sp.toString();
  return customFetch<AdminMobileTransfer[]>(
    `/api/admin/mobile/transfers${qs ? `?${qs}` : ""}`,
    { headers: adminHeaders() },
  );
}

export function fetchAdminMobileClients(params: { q?: string; activity?: string }) {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.activity && params.activity !== "all") sp.set("activity", params.activity);
  const qs = sp.toString();
  return customFetch<AdminMobileClient[]>(
    `/api/admin/mobile/clients${qs ? `?${qs}` : ""}`,
    { headers: adminHeaders() },
  );
}

export function fetchAdminMobileClientDetail(id: number) {
  return customFetch<AdminMobileClientDetail>(`/api/admin/mobile/clients/${id}`, {
    headers: adminHeaders(),
  });
}

export function searchAdminMobileTickets(q: string) {
  const sp = new URLSearchParams({ q });
  return customFetch<AdminMobileTicketSearch>(
    `/api/admin/mobile/tickets/search?${sp.toString()}`,
    { headers: adminHeaders() },
  );
}

export function fetchAdminMobileConfig() {
  return customFetch<AdminMobileConfig>("/api/admin/mobile/config", {
    headers: adminHeaders(),
  });
}

export function patchAdminMobileConfig(payload: {
  minAppVersion?: string;
  forceUpdate?: boolean;
  maintenanceMode?: boolean;
  maintenanceMessage?: string | null;
  reason?: string;
}) {
  return customFetch<AdminMobileConfig>("/api/admin/mobile/config", {
    method: "PATCH",
    headers: adminHeaders(),
    body: JSON.stringify(payload),
  });
}
