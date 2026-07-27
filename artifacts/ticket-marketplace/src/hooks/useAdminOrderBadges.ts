import { useQuery } from "@tanstack/react-query";
import { fetchAdminOrderBadges } from "@/lib/adminOrdersApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export const ADMIN_ORDER_BADGES_KEY = ["admin", "orders", "badges"] as const;

/** Compteurs de notification pour le module Commandes. */
export function useAdminOrderBadges() {
  const { token } = useAdminAuth();

  return useQuery({
    queryKey: [...ADMIN_ORDER_BADGES_KEY, token],
    queryFn: fetchAdminOrderBadges,
    enabled: !!token,
    refetchInterval: 60_000,
    staleTime: 20_000,
  });
}
