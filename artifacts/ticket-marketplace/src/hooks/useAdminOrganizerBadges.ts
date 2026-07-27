import { useQuery } from "@tanstack/react-query";
import { fetchAdminOrganizerBadges } from "@/lib/adminOrganizersApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";

export const ADMIN_ORGANIZER_BADGES_KEY = ["admin", "organizers", "badges"] as const;

/** Compteurs de notification pour le module Organisateurs (ex. demandes pending). */
export function useAdminOrganizerBadges() {
  const { token } = useAdminAuth();

  return useQuery({
    queryKey: [...ADMIN_ORGANIZER_BADGES_KEY, token],
    queryFn: fetchAdminOrganizerBadges,
    enabled: !!token,
    refetchInterval: 60_000,
    staleTime: 20_000,
  });
}

export function formatBadgeCount(n: number): string {
  if (n <= 0) return "";
  if (n > 99) return "99+";
  return String(n);
}
