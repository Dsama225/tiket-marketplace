import { useState, useMemo } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useListEvents, useListEventCategories, customFetch } from "@workspace/api-client-react";
import { getListEventsQueryKey, getListEventCategoriesQueryKey } from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Search, SlidersHorizontal } from "lucide-react";
import type {
  Event,
  ListEventsDateRange,
  ListEventsPriceOrder,
} from "@workspace/api-client-react/src/generated/api.schemas";
import { NetflixRow } from "@/components/cinematic/NetflixRow";
import { GlassEventCard } from "@/components/cinematic/GlassEventCard";
import {
  BROWSE_NAV,
  BROWSE_PAGE_CONFIG,
  categorySeeAllHref,
  hrefForCategory,
  type BrowsePageId,
} from "@/lib/eventsNav";
import { cn } from "@/lib/utils";
import { categoryLabel } from "@/lib/labels";

type EventCity = { name: string; count: number };

function EventsGrid({ events, loading }: { events: Event[]; loading?: boolean }) {
  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
        {Array(6)
          .fill(0)
          .map((_, i) => (
            <Skeleton key={i} className="aspect-[3/4] w-full rounded-2xl bg-white/10" />
          ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
      {events.map((event) => (
        <GlassEventCard key={event.id} event={event} variant="featured" />
      ))}
    </div>
  );
}

export function EventsBrowsePage({ pageId }: { pageId: BrowsePageId }) {
  const config = BROWSE_PAGE_CONFIG[pageId];
  const fixedCategory = config.category;
  const isDiscoverPage = pageId === "decouvrir";

  const [q, setQ] = useState("");
  const [dateRange, setDateRange] = useState<ListEventsDateRange | "all">("all");
  const [priceOrder, setPriceOrder] = useState<ListEventsPriceOrder | "all">("all");
  const [city, setCity] = useState("all");

  const queryParams = {
    ...(q ? { q } : {}),
    ...(fixedCategory ? { category: fixedCategory } : {}),
    ...(dateRange !== "all" ? { dateRange: dateRange as ListEventsDateRange } : {}),
    ...(priceOrder !== "all" ? { priceOrder: priceOrder as ListEventsPriceOrder } : {}),
    ...(city !== "all" ? { city } : {}),
  };

  const hasExtraFilters =
    !!q || dateRange !== "all" || priceOrder !== "all" || city !== "all";

  const isDiscoverBrowse = isDiscoverPage && !hasExtraFilters;

  const { data: events, isLoading, isError } = useListEvents(queryParams, {
    query: { queryKey: getListEventsQueryKey(queryParams) },
  });

  const { data: categories } = useListEventCategories({
    query: { queryKey: getListEventCategoriesQueryKey() },
  });

  const { data: cities = [] } = useQuery({
    queryKey: ["events", "cities"],
    queryFn: () => customFetch<EventCity[]>("/api/events/cities"),
  });

  const eventsByCategory = useMemo(() => {
    if (!events || !isDiscoverBrowse) return null;
    return events.reduce<Record<string, NonNullable<typeof events>>>((acc, ev) => {
      if (!acc[ev.category]) acc[ev.category] = [];
      acc[ev.category].push(ev);
      return acc;
    }, {});
  }, [events, isDiscoverBrowse]);

  const resetFilters = () => {
    setQ("");
    setDateRange("all");
    setPriceOrder("all");
    setCity("all");
  };

  return (
    <div className="page-cinematic min-h-screen">
      <div className="cinematic-orbs" aria-hidden />

      <section className="border-b border-white/8 bg-[#050505]/80">
        <div className="page-container py-12 md:py-16">
          <div className="max-w-3xl">
            {config.icon && (
              <span className="text-3xl mb-4 block" aria-hidden>
                {config.icon}
              </span>
            )}
            <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold text-white tracking-tight mb-3">
              {config.title}
            </h1>
            <p className="text-[#A0A0A0] text-base md:text-lg leading-relaxed">
              {config.subtitle}
            </p>
          </div>

          <nav
            className="flex flex-wrap gap-2 mt-8 md:mt-10"
            aria-label="Navigation billetterie"
          >
            {BROWSE_NAV.map(({ id, label, href }) => (
              <Link
                key={id}
                href={href}
                className={cn(
                  "rounded-full px-5 py-2 text-sm font-medium transition-colors",
                  pageId === id
                    ? "bg-[#FF6B00] text-white shadow-lg glow-primary"
                    : "glass text-white/80 hover:text-white hover:bg-white/10 border-white/15",
                )}
              >
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </section>

      <section className="py-12 md:py-16">
        {isDiscoverBrowse ? (
          isLoading ? (
            <div className="page-container space-y-12 pb-8">
              {[1, 2, 3].map((n) => (
                <div key={n}>
                  <Skeleton className="h-7 w-40 mb-6 bg-white/10" />
                  <div className="flex gap-4 overflow-hidden">
                    {Array(4)
                      .fill(0)
                      .map((_, i) => (
                        <Skeleton
                          key={i}
                          className="w-[280px] shrink-0 aspect-[3/4] rounded-2xl bg-white/10"
                        />
                      ))}
                  </div>
                </div>
              ))}
            </div>
          ) : isError ? (
            <div className="page-container">
              <div className="glass rounded-3xl flex flex-col items-center justify-center py-24 text-center px-6 border border-red-500/20">
                <h3 className="text-xl font-bold text-white mb-2">Erreur de chargement</h3>
                <p className="text-[#A0A0A0] max-w-md">
                  Impossible de récupérer les événements. Vérifiez votre connexion et réessayez.
                </p>
              </div>
            </div>
          ) : !events || events.length === 0 ? (
            <div className="page-container">
              <div className="glass rounded-3xl flex flex-col items-center justify-center py-24 text-center px-6 border border-white/10">
                <Search className="h-10 w-10 text-[#FF6B00]/60 mb-4" />
                <h3 className="text-xl font-bold text-white mb-2">Aucun événement trouvé</h3>
                <p className="text-[#A0A0A0] max-w-md">
                  Revenez bientôt pour découvrir de nouveaux événements.
                </p>
              </div>
            </div>
          ) : eventsByCategory ? (
            <div className="space-y-2 pb-8">
              {Object.entries(eventsByCategory).map(([cat, catEvents]) => (
                <NetflixRow
                  key={cat}
                  title={categoryLabel(cat)}
                  categoryKey={cat}
                  events={catEvents}
                  seeAllHref={categorySeeAllHref(cat)}
                />
              ))}
            </div>
          ) : null
        ) : (
          <div className="page-container">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12">
              <aside className="lg:col-span-3">
                <div className="glass-dark rounded-2xl p-6 space-y-5 lg:sticky lg:top-[calc(var(--navbar-height)+1rem)]">
                  <div className="flex items-center gap-2 font-semibold text-white pb-4 border-b border-white/10">
                    <SlidersHorizontal className="h-5 w-5 text-[#FF6B00]" />
                    Filtres
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-[#A0A0A0]">Recherche</label>
                    <div className="relative">
                      <Search className="absolute left-3 top-3 h-4 w-4 text-white/40" />
                      <Input
                        placeholder="Nom de l'événement..."
                        className="glass-input pl-9 rounded-xl h-11"
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                      />
                    </div>
                  </div>

                  {isDiscoverPage && (
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-[#A0A0A0]">Catégorie</label>
                      <Select
                        onValueChange={(value) => {
                          window.location.href = hrefForCategory(value);
                        }}
                      >
                        <SelectTrigger className="glass-input rounded-xl h-11">
                          <SelectValue placeholder="Choisir une page..." />
                        </SelectTrigger>
                        <SelectContent>
                          {categories?.map((c) => (
                            <SelectItem key={c.name} value={c.name}>
                              {categoryLabel(c.name)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-[#A0A0A0]">Ville</label>
                    <Select value={city} onValueChange={setCity}>
                      <SelectTrigger className="glass-input rounded-xl h-11">
                        <SelectValue placeholder="Toutes" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Toutes les villes</SelectItem>
                        {cities.map((c) => (
                          <SelectItem key={c.name} value={c.name}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-[#A0A0A0]">Date</label>
                    <Select
                      value={dateRange}
                      onValueChange={(v) => setDateRange(v as ListEventsDateRange | "all")}
                    >
                      <SelectTrigger className="glass-input rounded-xl h-11">
                        <SelectValue placeholder="Toute date" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Toute date</SelectItem>
                        <SelectItem value="today">Aujourd&apos;hui</SelectItem>
                        <SelectItem value="weekend">Ce week-end</SelectItem>
                        <SelectItem value="month">Ce mois-ci</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-[#A0A0A0]">Prix</label>
                    <Select
                      value={priceOrder}
                      onValueChange={(v) => setPriceOrder(v as ListEventsPriceOrder | "all")}
                    >
                      <SelectTrigger className="glass-input rounded-xl h-11">
                        <SelectValue placeholder="Tous" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Tous les prix</SelectItem>
                        <SelectItem value="asc">Croissant</SelectItem>
                        <SelectItem value="desc">Décroissant</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <Button
                    variant="outline"
                    className="w-full glass border-white/15 text-white hover:bg-white/10 rounded-xl h-11"
                    onClick={resetFilters}
                  >
                    Réinitialiser
                  </Button>
                </div>
              </aside>

              <div className="lg:col-span-9 min-w-0">
                {events && events.length > 0 && (
                  <p className="text-[#A0A0A0] text-sm mb-6">
                    <span className="text-white font-semibold">{events.length}</span>{" "}
                    événement{events.length > 1 ? "s" : ""} trouvé{events.length > 1 ? "s" : ""}
                  </p>
                )}

                {isLoading ? (
                  <EventsGrid events={[]} loading />
                ) : isError ? (
                  <div className="glass rounded-3xl flex flex-col items-center justify-center py-24 text-center px-6 border border-red-500/20">
                    <h3 className="text-xl font-bold text-white mb-2">Erreur de chargement</h3>
                    <p className="text-[#A0A0A0] max-w-md">
                      Impossible de récupérer les événements. Vérifiez votre connexion et réessayez.
                    </p>
                  </div>
                ) : !events || events.length === 0 ? (
                  <div className="glass rounded-3xl flex flex-col items-center justify-center py-24 text-center px-6 border border-white/10">
                    <Search className="h-10 w-10 text-[#FF6B00]/60 mb-4" />
                    <h3 className="text-xl font-bold text-white mb-2">Aucun événement trouvé</h3>
                    <p className="text-[#A0A0A0] max-w-md">
                      Modifiez vos filtres ou explorez une autre section.
                    </p>
                    <Button
                      asChild
                      variant="accent"
                      className="mt-6 rounded-full"
                    >
                      <Link href="/decouvrir">Voir tout le catalogue</Link>
                    </Button>
                  </div>
                ) : (
                  <EventsGrid events={events} />
                )}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
