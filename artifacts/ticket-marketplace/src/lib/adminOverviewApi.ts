import { customFetch } from "@workspace/api-client-react";
import { readAdminToken } from "@/lib/adminAuth";

export type AdminOverview = {
  salesPeriodTotal: number;
  salesCurrency: string;
  salesPeriodDays: number;
  usersCount: number;
  clientsCount: number;
  organizersCount: number;
  activeEventsCount: number;
  openIncidents: number;
};

function adminHeaders(): HeadersInit {
  const token = readAdminToken();
  if (!token) throw new Error("401 Unauthorized");
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

export function fetchAdminOverview() {
  return customFetch<AdminOverview>("/api/admin/overview", {
    headers: adminHeaders(),
  });
}
