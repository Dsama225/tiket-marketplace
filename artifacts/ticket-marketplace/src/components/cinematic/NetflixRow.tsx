import { useRef } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, ArrowRight } from "lucide-react";
import type { Event } from "@workspace/api-client-react/src/generated/api.schemas";
import { GlassEventCard, getCategoryIcon } from "./GlassEventCard";

export function NetflixRow({
  title,
  events,
  seeAllHref,
  categoryKey,
}: {
  title: string;
  events: Event[];
  seeAllHref?: string;
  /** Clé API de catégorie (ex. « Concert ») pour l'icône */
  categoryKey?: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const icon = getCategoryIcon(categoryKey ?? title);

  const scroll = (dir: "left" | "right") => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollBy({ left: dir === "left" ? -720 : 720, behavior: "smooth" });
  };

  if (events.length === 0) return null;

  return (
    <section className="py-6 md:py-8 relative group/row">
      <div className="page-container mb-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl md:text-2xl font-bold text-white flex items-center gap-2 tracking-tight">
            <span aria-hidden>{icon}</span>
            {title}
          </h2>
          {seeAllHref && (
            <Link href={seeAllHref}>
              <Button
                variant="ghost"
                size="sm"
                className="text-[#FF6B00] hover:text-[#ff7f26] hover:bg-white/5 text-sm gap-1"
              >
                Voir tout <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
          )}
        </div>
      </div>

      <div className="page-container">
        <div className="relative netflix-row-wrap -mx-6 px-6 md:-mx-0 md:px-0">
          <button
            type="button"
            onClick={() => scroll("left")}
            aria-label="Défiler vers la gauche"
            className="absolute left-0 top-1/2 -translate-y-1/2 z-10 glass-dark text-white rounded-full w-10 h-10 flex items-center justify-center opacity-0 group-hover/row:opacity-100 transition-opacity hover:bg-white/20"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div ref={scrollRef} className="netflix-row">
            {events.map((event) => (
              <GlassEventCard key={event.id} event={event} variant="row" />
            ))}
          </div>
          <button
            type="button"
            onClick={() => scroll("right")}
            aria-label="Défiler vers la droite"
            className="absolute right-0 top-1/2 -translate-y-1/2 z-10 glass-dark text-white rounded-full w-10 h-10 flex items-center justify-center opacity-0 group-hover/row:opacity-100 transition-opacity hover:bg-white/20"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </section>
  );
}
