import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import {
  useListEvents,
  useListFeaturedEvents,
  getListEventsQueryKey,
  getListFeaturedEventsQueryKey,
} from "@workspace/api-client-react";
import {
  Ticket,
  Flame,
  Calendar as CalendarIcon,
  MapPin,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
} from "lucide-react";
import { formatAvailableTickets, formatCurrency, formatDateTime } from "@/lib/format";
import { NetflixRow } from "@/components/cinematic/NetflixRow";
import { OrganizerPromoSection } from "@/components/home/OrganizerPromoSection";
import { categorySeeAllHref } from "@/lib/eventsNav";
import { categoryLabel } from "@/lib/labels";
import { GlassEventCard } from "@/components/cinematic/GlassEventCard";
import { Skeleton } from "@/components/ui/skeleton";
import { motion, AnimatePresence } from "framer-motion";
import { useState, useEffect, useMemo } from "react";
import type { Event } from "@workspace/api-client-react/src/generated/api.schemas";

export default function Home() {
  const [heroIndex, setHeroIndex] = useState(0);

  const {
    data: featuredEvents = [],
    isLoading: isLoadingFeatured,
    isError: isErrorFeatured,
  } = useListFeaturedEvents({
    query: { queryKey: getListFeaturedEventsQueryKey() },
  });

  const {
    data: allEvents = [],
    isLoading: isLoadingAll,
    isError: isErrorAll,
  } = useListEvents(
    {},
    { query: { queryKey: getListEventsQueryKey({}) } },
  );

  const isLoading = isLoadingFeatured || isLoadingAll;
  const isError = isErrorFeatured || isErrorAll;

  const eventsByCategory = useMemo(() => {
    return allEvents.reduce<Record<string, Event[]>>((acc, ev) => {
      if (!acc[ev.category]) acc[ev.category] = [];
      acc[ev.category].push(ev);
      return acc;
    }, {});
  }, [allEvents]);

  const popularEvents = useMemo(() => {
    if (featuredEvents.length) return featuredEvents;
    return allEvents.slice(0, 12);
  }, [featuredEvents, allEvents]);

  /** Slides du hero : vedettes en priorité, puis autres événements si < 2 vedettes */
  const heroSlides = useMemo(() => {
    const slides: Event[] = [];
    const seen = new Set<number>();

    for (const e of featuredEvents) {
      if (!seen.has(e.id)) {
        slides.push(e);
        seen.add(e.id);
      }
    }

    if (slides.length < 2) {
      const byDate = [...allEvents].sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
      );
      for (const e of byDate) {
        if (slides.length >= 6) break;
        if (!seen.has(e.id)) {
          slides.push(e);
          seen.add(e.id);
        }
      }
    }

    return slides;
  }, [featuredEvents, allEvents]);

  useEffect(() => {
    if (heroSlides.length <= 1) return;
    const timer = setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % heroSlides.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [heroSlides]);

  useEffect(() => {
    if (heroIndex >= heroSlides.length) setHeroIndex(0);
  }, [heroSlides.length, heroIndex]);

  const currentHero = heroSlides[heroIndex];
  const hasCarousel = heroSlides.length > 1;

  return (
    <div className="page-cinematic min-h-screen overflow-x-hidden">
      {/* ── Hero carousel (événements vedettes, style Netflix) ─────────────── */}
      <section className="relative min-h-[85vh] max-h-[920px] overflow-hidden -mt-[var(--navbar-height)] pt-[var(--navbar-height)]">
        {/* Fond : images en carousel (plein écran, y compris sous la navbar) */}
        <AnimatePresence mode="sync">
          {currentHero ? (
            <motion.div
              key={heroIndex}
              initial={{ opacity: 0, scale: 1.06 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.2, ease: "easeInOut" }}
              className="absolute inset-0 z-0"
            >
              <img
                src={currentHero.imageUrl}
                alt={currentHero.title}
                className="w-full h-full object-cover object-[center_25%]"
              />
            </motion.div>
          ) : (
            <div
              className="absolute inset-0 z-0 bg-[radial-gradient(ellipse_at_30%_20%,#FF6B0033,transparent_50%),radial-gradient(ellipse_at_80%_60%,#1a1a2e,#050505)]"
              aria-hidden
            />
          )}
        </AnimatePresence>

        <div className="absolute inset-0 z-0 bg-gradient-to-t from-[#050505] via-[#050505]/60 to-[#050505]/25" />
        <div className="absolute inset-0 z-0 bg-gradient-to-r from-[#050505]/90 via-[#050505]/35 to-transparent" />

        {/* Contenu carousel — aligné en bas, au-dessus des indicateurs */}
        <div className="hero-carousel-content z-10">
          <div className="page-container pb-2 md:pb-3">
          {isLoading && !currentHero ? (
            <div className="max-w-2xl space-y-4">
              <Skeleton className="h-8 w-48 rounded-full bg-white/10" />
              <Skeleton className="h-12 w-full bg-white/10" />
              <Skeleton className="h-12 w-3/4 bg-white/10" />
              <Skeleton className="h-11 w-56 rounded-full bg-white/10" />
            </div>
          ) : currentHero ? (
              <AnimatePresence mode="wait">
                <motion.div
                  key={`hero-content-${heroIndex}`}
                  initial={{ opacity: 0, y: 28 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.65, ease: [0.25, 0.46, 0.45, 0.94] }}
                  className="max-w-2xl min-w-0"
                >
                  <div className="inline-flex items-center gap-2 glass rounded-full px-4 py-1.5 text-sm font-semibold text-[#FF6B00] mb-4 md:mb-5 border-[#FF6B00]/30">
                    <Flame className="w-4 h-4 shrink-0" />
                    <span>Événement vedette</span>
                  </div>

                  <h1 className="text-2xl sm:text-4xl md:text-5xl lg:text-6xl font-bold text-white leading-[1.08] tracking-tight mb-4 md:mb-5 drop-shadow-2xl line-clamp-3">
                    {currentHero.title}
                  </h1>

                  <div className="flex flex-wrap gap-2 md:gap-3 text-white/85 text-sm mb-6 md:mb-8">
                    <div className="flex items-center gap-2 glass rounded-full px-3 md:px-4 py-1.5 max-w-full">
                      <CalendarIcon className="w-4 h-4 shrink-0 text-[#FF6B00]" />
                      <span className="truncate">{formatDateTime(currentHero.date)}</span>
                    </div>
                    <div className="flex items-center gap-2 glass rounded-full px-3 md:px-4 py-1.5 max-w-full">
                      <MapPin className="w-4 h-4 shrink-0 text-[#FF6B00]" />
                      <span className="truncate">
                        {currentHero.venue}, {currentHero.city}
                      </span>
                    </div>
                    {formatAvailableTickets(currentHero.remainingSeats) && (
                      <div className="flex items-center gap-2 glass rounded-full px-3 md:px-4 py-1.5 max-w-full">
                        <Ticket className="w-4 h-4 shrink-0 text-[#FF6B00]" />
                        <span className="truncate">
                          {formatAvailableTickets(currentHero.remainingSeats)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-2.5 md:gap-3">
                    <Button
                      size="lg"
                      asChild
                      variant="accent"
                      className="w-[61%] text-sm md:text-base px-6 md:px-8 h-11 md:h-12 rounded-full shadow-xl glow-primary font-semibold"
                    >
                      <Link href={`/events/${currentHero.id}`}>
                        <Ticket className="mr-2 h-5 w-5 shrink-0" />
                        <span className="truncate">
                          Billets à partir de{" "}
                          {formatCurrency(currentHero.minPrice, currentHero.currency)}
                        </span>
                      </Link>
                    </Button>
                    <div className="flex flex-col sm:flex-row gap-2.5 md:gap-3">
                      <Button
                        size="lg"
                        variant="outline"
                        asChild
                        className="text-sm md:text-base px-6 md:px-8 h-11 md:h-12 rounded-full glass border-white/25 text-white hover:bg-white/15 font-medium"
                      >
                        <Link href="/decouvrir">Découvrir les événements</Link>
                      </Button>
                      <Button
                        size="lg"
                        variant="outline"
                        asChild
                        className="text-sm md:text-base px-6 md:px-8 h-11 md:h-12 rounded-full glass border-white/25 text-white hover:bg-white/15 font-medium"
                      >
                        <Link href="/organizer">Espace Organisateur</Link>
                      </Button>
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>
            ) : (
              <div className="max-w-2xl min-w-0">
                <h1 className="text-2xl sm:text-4xl md:text-5xl font-bold text-white mb-4 line-clamp-3">
                  Le pouls de la scène culturelle de Côte d&apos;Ivoire
                </h1>
                <p className="text-[#A0A0A0] mb-6">
                  Découvrez et réservez les meilleurs événements près de chez vous.
                </p>
                <div className="flex flex-col sm:flex-row gap-2.5 md:gap-3">
                  <Button
                    size="lg"
                    asChild
                    variant="accent"
                    className="rounded-full h-11 md:h-12 px-6 md:px-8"
                  >
                    <Link href="/decouvrir">Découvrir les événements</Link>
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    asChild
                    className="rounded-full glass border-white/25 text-white hover:bg-white/15 h-11 md:h-12 px-6 md:px-8"
                  >
                    <Link href="/organizer">Espace Organisateur</Link>
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>

        {hasCarousel && (
          <>
            <div className="absolute bottom-5 md:bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-2 z-10">
              {heroSlides.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setHeroIndex(i)}
                  aria-label={`Événement ${i + 1}`}
                  className={`hero-dot ${i === heroIndex ? "active" : "w-2"}`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                setHeroIndex((prev) => (prev - 1 + heroSlides.length) % heroSlides.length)
              }
              className="hero-carousel-controls absolute left-3 md:left-6 -translate-y-1/2 glass-dark text-white rounded-full w-10 h-10 md:w-11 md:h-11 hidden md:flex items-center justify-center hover:bg-white/20 transition-colors z-10"
              aria-label="Événement précédent"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setHeroIndex((prev) => (prev + 1) % heroSlides.length)}
              className="hero-carousel-controls absolute right-3 md:right-6 -translate-y-1/2 glass-dark text-white rounded-full w-10 h-10 md:w-11 md:h-11 hidden md:flex items-center justify-center hover:bg-white/20 transition-colors z-10"
              aria-label="Événement suivant"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}
      </section>

      {/* ── Événements populaires (À la une) ───────────────────────────────── */}
      <section className="py-16 md:py-24">
        <div className="page-container">
          <div className="flex items-end justify-between gap-4 mb-8 md:mb-10">
            <div>
              <h2 className="text-2xl md:text-3xl font-bold text-white tracking-tight">
                À la une
              </h2>
              <p className="text-[#A0A0A0] text-sm mt-2">
                Les événements les plus demandés du moment
              </p>
            </div>
            <Link
              href="/decouvrir"
              className="text-[#FF6B00] text-sm font-semibold hover:text-[#ff7f26] transition-colors flex items-center gap-1 shrink-0"
            >
              Voir tout <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="aspect-[3/4] w-full rounded-2xl bg-white/10" />
              ))}
            </div>
          ) : isError ? (
            <p className="text-red-300/90 text-center py-12">
              Impossible de charger les événements. Vérifiez votre connexion et réessayez.
            </p>
          ) : popularEvents.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {popularEvents.slice(0, 8).map((event) => (
                <GlassEventCard key={event.id} event={event} variant="featured" />
              ))}
            </div>
          ) : (
            <p className="text-[#A0A0A0] text-center py-12">Aucun événement disponible pour le moment.</p>
          )}
        </div>
      </section>

      {/* ── Rangées par catégorie (style Netflix) ──────────────────────────── */}
      {Object.keys(eventsByCategory).length > 0 && (
        <div className="space-y-4 pb-16 md:pb-24">
          {Object.entries(eventsByCategory).map(([category, events]) => (
            <NetflixRow
              key={category}
              title={categoryLabel(category)}
              categoryKey={category}
              events={events}
              seeAllHref={categorySeeAllHref(category)}
            />
          ))}
        </div>
      )}

      {/* ── Section organisateur ─────────────────────────────────────────── */}
      <OrganizerPromoSection />
    </div>
  );
}
