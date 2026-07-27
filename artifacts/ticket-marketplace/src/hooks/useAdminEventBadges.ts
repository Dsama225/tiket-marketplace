import { useQuery } from "@tanstack/react-query";
import { fetchAdminEventBadges } from "@/lib/adminEventsApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export const ADMIN_EVENT_BADGES_KEY = ["admin", "events", "badges"] as const;

/** Compteurs de notification pour le module Événements. */
export function useAdminEventBadges() {
  const { token } = useAdminAuth();

  return useQuery({
    queryKey: [...ADMIN_EVENT_BADGES_KEY, token],
    queryFn: fetchAdminEventBadges,
    enabled: !!token,
    refetchInterval: 60_000,
    staleTime: 20_000,
  });
}
