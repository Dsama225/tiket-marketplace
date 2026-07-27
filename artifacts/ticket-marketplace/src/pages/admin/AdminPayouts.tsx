import { useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Bell, Banknote, Search } from "lucide-react";
import { AdminAuthGate } from "@/components/layout/AdminAuthGate";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { AdminCountBadge } from "@/components/admin/AdminCountBadge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  fetchAdminPayouts,
  getAdminPayoutApiErrorMessage,
  type AdminPayoutListItem,
  type AdminPayoutStatus,
} from "@/lib/adminPayoutsApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useAdminPayoutBadges } from "@/hooks/useAdminPayoutBadges";
import { paymentMethodLabel } from "@/lib/labels";
import { cn } from "@/lib/utils";

function statusBadge(status: AdminPayoutStatus) {
  const styles: Record<string, string> = {
    pending: "bg-amber-500/15 text-amber-400 border-amber-500/25",
    deferred: "bg-sky-500/15 text-sky-300 border-sky-500/25",
    paid: "bg-emerald-500/15 text-emerald-400 border-emerald-500/25",
    rejected: "bg-red-500/15 text-red-400 border-red-500/25",
    failed: "bg-orange-500/15 text-orange-300 border-orange-500/25",
    cancelled: "bg-white/10 text-white/45 border-white/15",
  };
  const labels: Record<string, string> = {
    pending: "À payer",
    deferred: "Reporté",
    paid: "Payé",
    rejected: "Refusé",
    failed: "Échoué",
    cancelled: "Annulé",
  };
  return (
    <span
      className={cn(
        "text-[11px] px-2 py-0.5 rounded-md border uppercase tracking-wide",
        styles[status] ?? styles.cancelled,
      )}
    >
      {labels[status] ?? status}
    </span>
  );
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value);
}

export default function AdminPayouts() {
  const searchString = useSearch();
  const initialStatus = new URLSearchParams(searchString).get("status");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(
    initialStatus === "pending" || initialStatus === "deferred" ? initialStatus : "pending",
  );
  const [search, setSearch] = useState("");
  const { logout, token } = useAdminAuth();
  const [, setLocation] = useLocation();
  const { data: badges } = useAdminPayoutBadges();
  const attention = badges?.attention ?? 0;

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin", "payouts", search, status, token],
    queryFn: () => fetchAdminPayouts({ q: search, status }),
    enabled: !!token,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    const msg = error instanceof Error ? error.message : "";
    if (isError && msg.includes("401")) {
      logout();
      setLocation("/adminBillet/login");
    }
  }, [isError, error, logout, setLocation]);

  const applySearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearch(q.trim());
  };

  return (
    <AdminAuthGate>
      <AdminLayout
        title="Versements"
        subtitle="File d'attente des retraits organisateurs — payer, reporter, refuser"
      >
        {attention > 0 && (
          <button
            type="button"
            onClick={() => setStatus("pending")}
            className="mb-5 w-full flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-left hover:bg-amber-500/15 transition-colors"
          >
            <span className="relative flex items-center justify-center w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/25 shrink-0">
              <Bell className="w-4 h-4 text-amber-300" />
              <AdminCountBadge
                count={attention}
                pulse={false}
                className="absolute -top-1.5 -right-1.5 h-4 min-w-[1rem] text-[9px]"
              />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-amber-100">
                {attention === 1
                  ? "1 versement nécessite une action"
                  : `${attention} versements nécessitent une action`}
              </span>
              <span className="block text-xs text-amber-200/70 mt-0.5">
                {badges?.pending ?? 0} à payer · {badges?.deferred ?? 0} reporté(s)
              </span>
            </span>
          </button>
        )}

        <form onSubmit={applySearch} className="flex flex-col sm:flex-row gap-3 mb-5">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/35" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Organisateur, e-mail, ID…"
              className="pl-9 bg-white/5 border-white/15 text-white rounded-xl"
            />
          </div>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-10 rounded-xl bg-white/5 border border-white/15 text-white text-sm px-3"
          >
            <option value="all">Tous</option>
            <option value="pending">À payer</option>
            <option value="deferred">Reportés</option>
            <option value="paid">Payés</option>
            <option value="rejected">Refusés</option>
            <option value="failed">Échoués</option>
            <option value="cancelled">Annulés</option>
          </select>
          <Button type="submit" variant="outline" className="border-white/20 text-white rounded-xl">
            Filtrer
          </Button>
        </form>

        {isError && (
          <p className="text-sm text-red-300 mb-4">
            {getAdminPayoutApiErrorMessage(error)}{" "}
            <button type="button" className="underline" onClick={() => void refetch()}>
              Réessayer
            </button>
          </p>
        )}

        <div className="rounded-xl border border-white/10 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/10 text-left text-white/40 text-xs uppercase tracking-wide">
                  <th className="px-4 py-3 font-medium">Organisateur</th>
                  <th className="px-4 py-3 font-medium">Montant</th>
                  <th className="px-4 py-3 font-medium">Solde / Attente</th>
                  <th className="px-4 py-3 font-medium">Méthode</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium">Demandé</th>
                  <th className="px-4 py-3 font-medium" />
                </tr>
              </thead>
              <tbody>
                {isLoading || isFetching ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-white/40">
                      Chargement…
                    </td>
                  </tr>
                ) : !data?.length ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-white/40">
                      <Banknote className="w-8 h-8 mx-auto mb-2 opacity-40" />
                      Aucun versement
                    </td>
                  </tr>
                ) : (
                  data.map((row: AdminPayoutListItem) => (
                    <tr
                      key={row.id}
                      className="border-b border-white/5 hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="px-4 py-3">
                        <p className="text-white font-medium">{row.organizerName}</p>
                        <p className="text-white/40 text-xs">{row.organizerEmail}</p>
                      </td>
                      <td className="px-4 py-3 text-white font-medium tabular-nums">
                        {formatMoney(row.amount)} {row.currency}
                      </td>
                      <td className="px-4 py-3 text-xs text-white/60">
                        <span className="text-emerald-400">{formatMoney(row.availableBalance)}</span>
                        {" / "}
                        <span className="text-amber-300">{formatMoney(row.pendingAmount)}</span>
                      </td>
                      <td className="px-4 py-3 text-white/70">
                        {paymentMethodLabel(row.payoutMethod)}
                      </td>
                      <td className="px-4 py-3">{statusBadge(row.status)}</td>
                      <td className="px-4 py-3 text-white/45 text-xs whitespace-nowrap">
                        {new Date(row.requestedAt).toLocaleDateString("fr-FR")}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link href={`/adminBillet/versements/${row.id}`}>
                          <span className="text-[#FF6B00] text-xs font-medium hover:underline">
                            Traiter
                          </span>
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </AdminLayout>
    </AdminAuthGate>
  );
}
