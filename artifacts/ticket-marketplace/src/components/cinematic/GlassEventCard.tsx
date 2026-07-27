import { Link } from "wouter";
import { Calendar as CalendarIcon, Ticket } from "lucide-react";
import { formatAvailableTickets, formatCurrency, formatDateTime } from "@/lib/format";
import { categoryLabel } from "@/lib/labels";
import type { Event } from "@workspace/api-client-react/src/generated/api.schemas";
import { cn } from "@/lib/utils";

const CATEGORY_ICONS: Record<string, string> = {
  Concert: "🎵",
  Festival: "🎪",
  Sports: "⚽",
  Theatre: "🎭",
  Comedy: "😂",
  Art: "🎨",
  Cinema: "🎬",
  Tech: "💻",
};

export function getCategoryIcon(category: string) {
  return CATEGORY_ICONS[category] ?? "🎫";
}

export function GlassEventCard({
  event,
  className = "",
  variant = "row",
}: {
  event: Event;
  className?: string;
  variant?: "row" | "featured";
}) {
  const isFeatured = variant === "featured";
  const availableLabel = formatAvailableTickets(event.remainingSeats);
  const isSoldOut = event.remainingSeats != null && event.remainingSeats <= 0;
  const isLowStock =
    event.remainingSeats != null && event.remainingSeats > 0 && event.remainingSeats < 20;

  return (
    <Link href={`/events/${event.id}`} className={cn(isFeatured && "block w-full", className)}>
      <article
        className={cn(
          "glass-card relative overflow-hidden cursor-pointer group aspect-[3/4]",
          isFeatured
            ? "w-full rounded-2xl"
            : "w-[260px] sm:w-[280px] shrink-0 rounded-2xl",
        )}
      >
        <img
          src={event.imageUrl}
          alt={event.title}
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
          loading="lazy"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#050505] via-[#050505]/70 to-[#050505]/10" />

        <div className="absolute top-3 left-3 z-10 flex flex-wrap gap-1.5">
          <span className="bg-[#FF6B00] text-white text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-md">
            {categoryLabel(event.category)}
          </span>
          {isSoldOut && (
            <span className="bg-white/15 text-white text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-md">
              Complet
            </span>
          )}
        </div>

        <div className="absolute inset-x-0 bottom-0 z-10 p-4">
          <h3
            className={cn(
              "font-bold text-white leading-tight line-clamp-2 mb-2",
              isFeatured ? "text-base" : "text-sm",
            )}
          >
            {event.title}
          </h3>
          <div className="flex items-center gap-1.5 text-[#A0A0A0] text-xs mb-2">
            <CalendarIcon className="w-3.5 h-3.5 shrink-0 text-[#FF6B00]" />
            <span className="line-clamp-1">{formatDateTime(event.date)}</span>
          </div>
          {availableLabel && !isSoldOut && (
            <div
              className={cn(
                "flex items-center gap-1.5 text-xs mb-3",
                isLowStock ? "text-[#FF6B00]" : "text-white/70",
              )}
            >
              <Ticket className="w-3.5 h-3.5 shrink-0" />
              <span className="line-clamp-1">{availableLabel}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#FF6B00] font-bold text-sm md:text-base">
              {formatCurrency(event.minPrice, event.currency)}
            </span>
            {!isFeatured && (
              <span className="glass text-white/80 text-xs px-2 py-0.5 rounded-full truncate max-w-[90px]">
                {event.city}
              </span>
            )}
          </div>
        </div>
      </article>
    </Link>
  );
}
