import { useQuery } from "@tanstack/react-query";
import { fetchAdminOpsBadges } from "@/lib/adminOpsApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export const ADMIN_OPS_BADGES_KEY = ["admin", "ops", "badges"] as const;

/** Compteurs live pour ventes / remboursements / litiges / audit. */
export function useAdminOpsBadges() {
  const { token } = useAdminAuth();

  return useQuery({
    queryKey: [...ADMIN_OPS_BADGES_KEY, token],
    queryFn: fetchAdminOpsBadges,
    enabled: !!token,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    staleTime: 10_000,
  });
}
