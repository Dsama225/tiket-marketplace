import { useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, Search, TrendingUp } from "lucide-react";
import { AdminAuthGate } from "@/components/layout/AdminAuthGate";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  fetchAdminSales,
  getAdminOpsApiErrorMessage,
} from "@/lib/adminOpsApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useAdminOpsBadges } from "@/hooks/useAdminOpsBadges";
import { cn } from "@/lib/utils";

function formatMoney(value: number) {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value);
}

function defaultFrom() {
  const d = new Date();
  d.setDate(d.getDate() - 29);
  return d.toISOString().slice(0, 10);
}

function defaultTo() {
  return new Date().toISOString().slice(0, 10);
}

export default function AdminSales() {
  const searchString = useSearch();
  const params = new URLSearchParams(searchString);
  const [from, setFrom] = useState(params.get("from") ?? defaultFrom());
  const [to, setTo] = useState(params.get("to") ?? defaultTo());
  const [organizerId, setOrganizerId] = useState(params.get("organizerId") ?? "");
  const [eventId, setEventId] = useState(params.get("eventId") ?? "");
  const [applied, setApplied] = useState({
    from: params.get("from") ?? defaultFrom(),
    to: params.get("to") ?? defaultTo(),
    organizerId: params.get("organizerId") ?? "",
    eventId: params.get("eventId") ?? "",
  });
  const { logout, token } = useAdminAuth();
  const [, setLocation] = useLocation();
  const { data: opsBadges } = useAdminOpsBadges();

  const { data, isLoading, isError, error, refetch, isFetching, dataUpdatedAt } = useQuery({
    queryKey: [
      "admin",
      "sales",
      applied.from,
      applied.to,
      applied.organizerId,
      applied.eventId,
      token,
    ],
    queryFn: () =>
      fetchAdminSales({
        from: applied.from,
        to: applied.to,
        organizerId: applied.organizerId || undefined,
        eventId: applied.eventId || undefined,
      }),
    enabled: !!token,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    const msg = error instanceof Error ? error.message : "";
    if (isError && (msg.includes("401") || msg.toLowerCase().includes("expirée"))) {
      logout();
      setLocation("/adminBillet/login");
    }
  }, [isError, error, logout, setLocation]);

  const applyFilters = (e?: React.FormEvent) => {
    e?.preventDefault();
    const next = {
      from,
      to,
      organizerId: organizerId.trim(),
      eventId: eventId.trim(),
    };
    setApplied(next);
    const sp = new URLSearchParams();
    if (next.from) sp.set("from", next.from);
    if (next.to) sp.set("to", next.to);
    if (next.organizerId) sp.set("organizerId", next.organizerId);
    if (next.eventId) sp.set("eventId", next.eventId);
    const qs = sp.toString();
    setLocation(`/adminBillet/ventes${qs ? `?${qs}` : ""}`);
  };

  const maxDayRevenue = Math.max(...(data?.byDay.map((d) => d.grossRevenue) ?? [0]), 1);

  return (
    <AdminAuthGate>
      <AdminLayout
        title="Surveillance des ventes"
        subtitle="Données live — CA payé, organisateurs, types de billets"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-xs text-white/45">
          <span>
            Aujourd&apos;hui : {opsBadges?.salesTodayOrders ?? "…"} cmd ·{" "}
            {formatMoney(opsBadges?.salesTodayRevenue ?? 0)} XOF
          </span>
          <span className="flex items-center gap-2">
            {dataUpdatedAt
              ? `MAJ ${new Date(dataUpdatedAt).toLocaleTimeString("fr-FR")}`
              : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 border-white/20 text-white/70"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              <RefreshCw className={cn("w-3.5 h-3.5 mr-1.5", isFetching && "animate-spin")} />
              Actualiser
            </Button>
          </span>
        </div>

        <form className="mb-6 flex flex-wrap gap-2 items-end" onSubmit={applyFilters}>
          <div>
            <label className="text-[11px] text-white/40 block mb-1">Du</label>
            <Input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="bg-white/5 border-white/15 text-white h-10 w-[150px]"
            />
          </div>
          <div>
            <label className="text-[11px] text-white/40 block mb-1">Au</label>
            <Input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="bg-white/5 border-white/15 text-white h-10 w-[150px]"
            />
          </div>
          <div>
            <label className="text-[11px] text-white/40 block mb-1">Orga ID</label>
            <Input
              value={organizerId}
              onChange={(e) => setOrganizerId(e.target.value)}
              placeholder="ex. 12"
              className="bg-white/5 border-white/15 text-white h-10 w-[100px]"
            />
          </div>
          <div>
            <label className="text-[11px] text-white/40 block mb-1">Event ID</label>
            <Input
              value={eventId}
              onChange={(e) => setEventId(e.target.value)}
              placeholder="ex. 3"
              className="bg-white/5 border-white/15 text-white h-10 w-[100px]"
            />
          </div>
          <Button
            type="submit"
            className="h-10 bg-[#FF6B00] hover:bg-[#FF6B00]/90 text-white"
            disabled={isFetching}
          >
            <Search className="w-4 h-4 mr-2" />
            Filtrer
          </Button>
        </form>

        {isLoading ? (
          <p className="text-white/40 text-sm">Chargement des ventes…</p>
        ) : isError ? (
          <p className="text-red-300 text-sm">{getAdminOpsApiErrorMessage(error)}</p>
        ) : !data ? null : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-8">
              {[
                { label: "Commandes payées", value: String(data.summary.paidOrders) },
                { label: "Billets vendus", value: String(data.summary.ticketsSold) },
                {
                  label: "CA brut",
                  value: `${formatMoney(data.summary.grossRevenue)} ${data.currency}`,
                },
                {
                  label: "Commission est.",
                  value: `${formatMoney(data.summary.platformFeeEstimate)} ${data.currency}`,
                },
                {
                  label: "Net organisateurs",
                  value: `${formatMoney(data.summary.organizerNetEstimate)} ${data.currency}`,
                },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-3"
                >
                  <p className="text-white/40 text-[11px] uppercase tracking-wide">{kpi.label}</p>
                  <p className="text-white text-lg font-medium mt-1 tabular-nums">{kpi.value}</p>
                </div>
              ))}
            </div>

            <section className="mb-8 rounded-xl border border-white/10 bg-white/[0.02] p-4 md:p-5">
              <div className="flex items-center gap-2 mb-4">
                <TrendingUp className="w-4 h-4 text-[#FF6B00]" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#FF6B00]/90">
                  Tendance quotidienne
                </h2>
              </div>
              {data.byDay.length === 0 ? (
                <p className="text-white/40 text-sm">Aucune vente sur la période.</p>
              ) : (
                <div className="space-y-2">
                  {data.byDay.map((day) => {
                    const width = Math.max(
                      (day.grossRevenue / maxDayRevenue) * 100,
                      day.grossRevenue > 0 ? 4 : 0,
                    );
                    return (
                      <div
                        key={day.date}
                        className="grid grid-cols-[88px_1fr_auto] gap-3 items-center text-sm"
                      >
                        <span className="text-white/45 text-xs tabular-nums">
                          {day.date.slice(5)}
                        </span>
                        <div className="h-2 rounded-full bg-white/5 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#FF6B00]/80"
                            style={{ width: `${width}%` }}
                          />
                        </div>
                        <span className="text-white/70 text-xs tabular-nums text-right min-w-[120px]">
                          {day.ticketsSold} bil. · {formatMoney(day.grossRevenue)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="mb-8">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#FF6B00]/90 mb-3">
                Par organisateur
              </h2>
              <div className="rounded-xl border border-white/10 overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-white/[0.03] text-white/45 text-[11px] uppercase tracking-wide">
                    <tr>
                      <th className="text-left px-3 py-2.5 font-medium">Organisateur</th>
                      <th className="text-right px-3 py-2.5 font-medium">Billets</th>
                      <th className="text-right px-3 py-2.5 font-medium hidden sm:table-cell">
                        CA
                      </th>
                      <th className="text-right px-3 py-2.5 font-medium">Net orga</th>
                      <th className="px-3 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {data.byOrganizer.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-white/40 text-center">
                          Aucune vente
                        </td>
                      </tr>
                    ) : (
                      data.byOrganizer.map((row) => (
                        <tr key={row.organizerId} className="border-t border-white/8">
                          <td className="px-3 py-3">
                            <p className="text-white font-medium">{row.organizerName}</p>
                            <p className="text-white/40 text-xs">{row.organizerEmail}</p>
                            <p className="text-white/30 text-[11px] mt-0.5">
                              Comm. {Math.round(row.commissionRate * 100)}% · {row.paidOrders} cmd
                            </p>
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-white/80">
                            {row.ticketsSold}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-white/80 hidden sm:table-cell">
                            {formatMoney(row.grossRevenue)}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-emerald-300/90">
                            {formatMoney(row.organizerNet)}
                          </td>
                          <td className="px-3 py-3 text-right">
                            <Link href={`/adminBillet/organisateurs/${row.organizerId}`}>
                              <span className="text-[#FF6B00] text-xs hover:underline">Fiche</span>
                            </Link>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#FF6B00]/90 mb-3">
                Par type de billet
              </h2>
              <ul className="space-y-2">
                {data.byTicketType.length === 0 ? (
                  <li className="text-white/40 text-sm">Aucun détail type.</li>
                ) : (
                  data.byTicketType.map((t) => (
                    <li
                      key={`${t.ticketTypeId}-${t.eventId}`}
                      className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3 flex flex-wrap justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-white font-medium">
                          {t.ticketTypeName}
                          <span className="text-white/40 font-normal"> · {t.eventTitle}</span>
                        </p>
                        {t.organizerId != null && (
                          <Link href={`/adminBillet/organisateurs/${t.organizerId}`}>
                            <span className="text-white/40 text-xs hover:text-[#FF6B00]">
                              Orga #{t.organizerId}
                            </span>
                          </Link>
                        )}
                      </div>
                      <div className="text-right text-sm">
                        <p className="text-white tabular-nums">{t.ticketsSold} vendus</p>
                        <p className="text-white/50 text-xs tabular-nums">
                          {formatMoney(t.grossRevenue)} {data.currency}
                        </p>
                      </div>
                    </li>
                  ))
                )}
              </ul>
            </section>
          </>
        )}
      </AdminLayout>
    </AdminAuthGate>
  );
}
