import { useState, useEffect } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Search } from "lucide-react";
import { AdminAuthGate } from "@/components/layout/AdminAuthGate";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { AdminCountBadge } from "@/components/admin/AdminCountBadge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  fetchAdminEvents,
  getAdminEventApiErrorMessage,
  type AdminEventListItem,
} from "@/lib/adminEventsApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useAdminEventBadges } from "@/hooks/useAdminEventBadges";
import { cn } from "@/lib/utils";

function formatMoney(value: number) {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value);
}

function statusBadges(ev: AdminEventListItem) {
  return (
    <div className="flex flex-wrap gap-1">
      {ev.isFeatured && (
        <span className="text-[11px] px-2 py-0.5 rounded-md border border-[#FF6B00]/30 bg-[#FF6B00]/15 text-[#FF6B00]">
          Featured
        </span>
      )}
      {ev.isSuspended && (
        <span className="text-[11px] px-2 py-0.5 rounded-md border border-amber-500/25 bg-amber-500/15 text-amber-300">
          Suspendu
        </span>
      )}
      {ev.salesBlocked && !ev.isSuspended && (
        <span className="text-[11px] px-2 py-0.5 rounded-md border border-orange-500/25 bg-orange-500/10 text-orange-300">
          Ventes bloquées
        </span>
      )}
      {ev.publicationStatus === "cancelled" && (
        <span className="text-[11px] px-2 py-0.5 rounded-md border border-red-500/25 bg-red-500/15 text-red-300">
          Annulé
        </span>
      )}
      {ev.correctionRequestedAt && (
        <span className="text-[11px] px-2 py-0.5 rounded-md border border-violet-500/25 bg-violet-500/10 text-violet-300">
          Correction
        </span>
      )}
      {ev.lowStock && (
        <span className="text-[11px] px-2 py-0.5 rounded-md border border-white/15 bg-white/5 text-white/55">
          Stock bas
        </span>
      )}
      {ev.openReports > 0 && (
        <span className="text-[11px] px-2 py-0.5 rounded-md border border-red-500/25 bg-red-500/10 text-red-300">
          {ev.openReports} signal.
        </span>
      )}
    </div>
  );
}

export default function AdminEvents() {
  const searchString = useSearch();
  const params = new URLSearchParams(searchString);
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [suspended, setSuspended] = useState(params.get("suspended") === "true" ? "true" : "all");
  const [featured, setFeatured] = useState("all");
  const [timing, setTiming] = useState("all");
  const [publicationStatus, setPublicationStatus] = useState("all");
  const [lowStock, setLowStock] = useState(false);
  const [hasReports, setHasReports] = useState(params.get("reports") === "open");
  const { logout, token } = useAdminAuth();
  const [, setLocation] = useLocation();
  const { data: badges } = useAdminEventBadges();
  const attention = badges?.attention ?? 0;

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: [
      "admin",
      "events",
      search,
      suspended,
      featured,
      timing,
      publicationStatus,
      lowStock,
      hasReports,
      token,
    ],
    queryFn: () =>
      fetchAdminEvents({
        q: search,
        suspended,
        featured,
        timing,
        publicationStatus,
        lowStock: lowStock ? "true" : undefined,
        hasReports: hasReports ? "true" : undefined,
      }),
    enabled: !!token,
  });

  useEffect(() => {
    const msg = error instanceof Error ? error.message : "";
    if (isError && msg.includes("401")) {
      logout();
      setLocation("/adminBillet/login");
    }
  }, [isError, error, logout, setLocation]);

  useEffect(() => {
    if (params.get("suspended") === "true") setSuspended("true");
    if (params.get("reports") === "open") setHasReports(true);
  }, [searchString]);

  const applySearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearch(q.trim());
  };

  return (
    <AdminAuthGate>
      <AdminLayout
        title="Événements"
        subtitle="Modération, publication, suspension, signalements"
      >
        {attention > 0 && (
          <button
            type="button"
            onClick={() => {
              setSuspended("true");
              setHasReports(true);
            }}
            className="mb-5 w-full flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-left hover:bg-amber-500/15 transition-colors"
          >
            <span className="relative flex items-center justify-center w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/25 shrink-0">
              <AlertTriangle className="w-4 h-4 text-amber-300" />
              <AdminCountBadge
                count={attention}
                pulse={false}
                className="absolute -top-1.5 -right-1.5 h-4 min-w-[1rem] text-[9px]"
              />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-amber-100">
                {attention === 1
                  ? "1 événement nécessite une attention"
                  : `${attention} événements nécessitent une attention`}
              </span>
              <span className="block text-xs text-amber-200/55 mt-0.5">
                Suspendus, signalements ouverts ou corrections demandées
              </span>
            </span>
          </button>
        )}

        <form onSubmit={applySearch} className="flex flex-col gap-3 mb-6">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/35" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Titre, ville, catégorie, organisateur…"
                className="pl-9 bg-white/5 border-white/15 text-white h-11"
              />
            </div>
            <Button type="submit" variant="accent" className="h-11 rounded-xl px-5">
              Filtrer
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={timing}
              onChange={(e) => setTiming(e.target.value)}
              className="h-10 rounded-md bg-white/5 border border-white/15 text-white/80 text-sm px-3"
            >
              <option value="all">Dates (toutes)</option>
              <option value="upcoming">À venir</option>
              <option value="past">Passés</option>
            </select>
            <select
              value={suspended}
              onChange={(e) => setSuspended(e.target.value)}
              className="h-10 rounded-md bg-white/5 border border-white/15 text-white/80 text-sm px-3"
            >
              <option value="all">Suspension (tous)</option>
              <option value="true">Suspendus</option>
              <option value="false">Non suspendus</option>
            </select>
            <select
              value={featured}
              onChange={(e) => setFeatured(e.target.value)}
              className="h-10 rounded-md bg-white/5 border border-white/15 text-white/80 text-sm px-3"
            >
              <option value="all">Featured (tous)</option>
              <option value="true">Mis en avant</option>
              <option value="false">Non featured</option>
            </select>
            <select
              value={publicationStatus}
              onChange={(e) => setPublicationStatus(e.target.value)}
              className="h-10 rounded-md bg-white/5 border border-white/15 text-white/80 text-sm px-3"
            >
              <option value="all">Publication (tous)</option>
              <option value="published">Publié</option>
              <option value="cancelled">Annulé</option>
              <option value="draft">Brouillon</option>
            </select>
            <label className="inline-flex items-center gap-2 h-10 px-3 rounded-md bg-white/5 border border-white/15 text-white/70 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={lowStock}
                onChange={(e) => setLowStock(e.target.checked)}
                className="rounded border-white/30"
              />
              Stock faible
            </label>
            <label className="inline-flex items-center gap-2 h-10 px-3 rounded-md bg-white/5 border border-white/15 text-white/70 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={hasReports}
                onChange={(e) => setHasReports(e.target.checked)}
                className="rounded border-white/30"
              />
              Signalements
            </label>
          </div>
        </form>

        <div className="rounded-xl border border-white/10 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-white/[0.03] text-white/45 text-xs uppercase tracking-wider">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Événement</th>
                  <th className="text-left font-medium px-4 py-3">Organisateur</th>
                  <th className="text-left font-medium px-4 py-3">Date</th>
                  <th className="text-left font-medium px-4 py-3">Statuts</th>
                  <th className="text-left font-medium px-4 py-3">Ventes</th>
                  <th className="text-left font-medium px-4 py-3">CA</th>
                  <th className="text-right font-medium px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {isLoading && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-white/40">
                      Chargement des événements…
                    </td>
                  </tr>
                )}
                {isError && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center">
                      <p className="text-red-400 text-sm mb-3">
                        {getAdminEventApiErrorMessage(error)}
                      </p>
                      <div className="flex justify-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="border-white/20 text-white"
                          onClick={() => refetch()}
                          disabled={isFetching}
                        >
                          Réessayer
                        </Button>
                        <Button asChild variant="accent" size="sm" className="rounded-lg">
                          <Link href="/adminBillet/login">Se reconnecter</Link>
                        </Button>
                      </div>
                    </td>
                  </tr>
                )}
                {!isLoading && !isError && (data?.length ?? 0) === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-white/40">
                      Aucun événement trouvé.
                    </td>
                  </tr>
                )}
                {data?.map((ev) => (
                  <tr key={ev.id} className="border-t border-white/8 hover:bg-white/[0.02]">
                    <td className="px-4 py-3">
                      <p className="text-white font-medium">{ev.title}</p>
                      <p className="text-white/45 text-xs">
                        {ev.city} · {ev.category}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      {ev.organizerId ? (
                        <Link
                          href={`/adminBillet/organisateurs/${ev.organizerId}`}
                          className={cn("text-white/80 hover:text-[#FF6B00] text-sm")}
                        >
                          {ev.organizerName ?? `Org #${ev.organizerId}`}
                        </Link>
                      ) : (
                        <span className="text-white/35 text-xs">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-white/55 text-xs whitespace-nowrap">
                      {new Date(ev.date).toLocaleString("fr-FR", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="px-4 py-3">{statusBadges(ev)}</td>
                    <td className="px-4 py-3 text-white/70">
                      {ev.ticketsSold}
                      {ev.remainingSeats != null && (
                        <span className="text-white/35 text-xs ml-1">
                          / {ev.remainingSeats} rest.
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-white/70 whitespace-nowrap">
                      {formatMoney(ev.revenue)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button asChild variant="outline" size="sm" className="border-white/15 text-white/80">
                        <Link href={`/adminBillet/evenements/${ev.id}`}>Fiche</Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </AdminLayout>
    </AdminAuthGate>
  );
}
