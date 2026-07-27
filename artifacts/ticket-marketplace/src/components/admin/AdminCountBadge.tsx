import { cn } from "@/lib/utils";
import { formatBadgeCount } from "@/hooks/useAdminOrganizerBadges";

/** Badge numérique type notification (sidebar / cartes modules). */
export function AdminCountBadge({
  count,
  className,
  pulse = true,
}: {
  count: number;
  className?: string;
  pulse?: boolean;
}) {
  if (count <= 0) return null;
  const label = formatBadgeCount(count);

  return (
    <span
      className={cn(
        "inline-flex min-w-[1.25rem] h-5 items-center justify-center rounded-full px-1.5 text-[10px] font-semibold tabular-nums",
        "bg-[#FF6B00] text-white shadow-sm shadow-[#FF6B00]/30",
        pulse && "animate-pulse",
        className,
      )}
      aria-label={`${count} en attente`}
    >
      {label}
    </span>
  );
}
