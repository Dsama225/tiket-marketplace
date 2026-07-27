import { useQuery } from "@tanstack/react-query";
import { fetchAdminWalletBadges } from "@/lib/adminWalletsApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export const ADMIN_WALLET_BADGES_KEY = ["admin", "wallets", "badges"] as const;

/** Compteurs de notification pour le module Portefeuilles. */
export function useAdminWalletBadges() {
  const { token } = useAdminAuth();

  return useQuery({
    queryKey: [...ADMIN_WALLET_BADGES_KEY, token],
    queryFn: fetchAdminWalletBadges,
    enabled: !!token,
    refetchInterval: 60_000,
    staleTime: 20_000,
  });
}
