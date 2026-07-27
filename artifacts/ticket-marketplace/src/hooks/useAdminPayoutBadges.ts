import { useQuery } from "@tanstack/react-query";
import { fetchAdminPayoutBadges } from "@/lib/adminPayoutsApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export const ADMIN_PAYOUT_BADGES_KEY = ["admin", "payouts", "badges"] as const;

export function useAdminPayoutBadges() {
  const { token } = useAdminAuth();

  return useQuery({
    queryKey: [...ADMIN_PAYOUT_BADGES_KEY, token],
    queryFn: fetchAdminPayoutBadges,
    enabled: !!token,
    refetchInterval: 60_000,
    staleTime: 20_000,
  });
}
