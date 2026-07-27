import { useQuery } from "@tanstack/react-query";
import { fetchOrganizerWallet } from "@/lib/organizerWalletApi";
import { useAuth } from "@/hooks/useAuth";

/** Statut portefeuille live (nav organisateur). */
export function useOrganizerWalletStatus() {
  const { user } = useAuth();
  const enabled = user?.role === "organizer";

  return useQuery({
    queryKey: ["organizer", "wallet"],
    queryFn: fetchOrganizerWallet,
    enabled,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
    refetchInterval: (query) => {
      const d = query.state.data;
      if (!d) return false;
      if (d.wallet?.status === "pending") return 30_000;
      return false;
    },
  });
}
