import { useState, useEffect } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Bell, Search, Wallet } from "lucide-react";
import { AdminAuthGate } from "@/components/layout/AdminAuthGate";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { AdminCountBadge } from "@/components/admin/AdminCountBadge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  fetchAdminWallets,
  getAdminWalletApiErrorMessage,
  type AdminWalletListItem,
} from "@/lib/adminWalletsApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useAdminWalletBadges } from "@/hooks/useAdminWalletBadges";
import { paymentMethodLabel } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type { WalletRequestStatus } from "@/lib/organizerWalletApi";

function statusBadge(status: WalletRequestStatus) {
  const styles: Record<string, string> = {
    pending: "bg-amber-500/15 text-amber-400 border-amber-500/25",
    approved: "bg-emerald-500/15 text-emerald-400 border-emerald-500/25",
    rejected: "bg-red-500/15 text-red-400 border-red-500/25",
    suspended: "bg-orange-500/15 text-orange-300 border-orange-500/25",
    none: "bg-white/10 text-white/45 border-white/15",
  };
  const labels: Record<string, string> = {
    pending: "En attente",
    approved: "Approuvé",
    rejected: "Refusé",
    suspended: "Suspendu",
    none: "—",
  };
  return (
    <span
      className={cn(
        "text-[11px] px-2 py-0.5 rounded-md border uppercase tracking-wide",
        styles[status] ?? styles.none,
      )}
    >
      {labels[status] ?? status}
    </span>
  );
}

export default function AdminWallets() {
  const searchString = useSearch();
  const initialStatus = new URLSearchParams(searchString).get("status");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(initialStatus === "pending" ? "pending" : "all");
  const [search, setSearch] = useState("");
  const { logout, token } = useAdminAuth();
  const [, setLocation] = useLocation();
  const { data: badges } = useAdminWalletBadges();
  const pendingCount = badges?.pending ?? 0;

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin", "wallets", search, status, token],
    queryFn: () => fetchAdminWallets({ q: search, status }),
    enabled: !!token,
    refetchOnWindowFocus: true,
    refetchInterval: status === "pending" || status === "all" ? 30_000 : false,
  });

  useEffect(() => {
    const msg = error instanceof Error ? error.message : "";
    if (isError && msg.includes("401")) {
      logout();
      setLocation("/adminBillet/login");
    }
  }, [isError, error, logout, setLocation]);

  useEffect(() => {
    const v = new URLSearchParams(searchString).get("status");
    if (v === "pending") setStatus("pending");
  }, [searchString]);

  const applySearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearch(q.trim());
  };

  return (
    <AdminAuthGate>
      <AdminLayout
        title="Portefeuilles"
        subtitle="Demandes KYC organisateurs — validation manuelle"
      >
        {pendingCount > 0 && (
          <button
            type="button"
            onClick={() => setStatus("pending")}
            className="mb-5 w-full flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-left hover:bg-amber-500/15 transition-colors"
          >
            <span className="relative flex items-center justify-center w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/25 shrink-0">
              <Bell className="w-4 h-4 text-amber-300" />
              <AdminCountBadge
                count={pendingCount}
                pulse={false}
                className="absolute -top-1.5 -right-1.5 h-4 min-w-[1rem] text-[9px]"
              />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-amber-100">
                {pendingCount === 1
                  ? "1 demande de portefeuille en attente"
                  : `${pendingCount} demandes de portefeuille en attente`}
              </span>
              <span className="block text-xs text-amber-200/70 mt-0.5">
                Cliquez pour filtrer les demandes pending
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
              placeholder="Nom, e-mail, raison sociale…"
              className="pl-9 bg-white/5 border-white/15 text-white rounded-xl"
            />
          </div>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-10 rounded-xl bg-white/5 border border-white/15 text-white text-sm px-3"
          >
            <option value="all">Tous les statuts</option>
            <option value="pending">En attente</option>
            <option value="approved">Approuvés</option>
            <option value="rejected">Refusés</option>
            <option value="suspended">Suspendus</option>
          </select>
          <Button type="submit" variant="outline" className="border-white/20 text-white rounded-xl">
            Filtrer
          </Button>
        </form>

        {isError && (
          <p className="text-sm text-red-300 mb-4">
            {getAdminWalletApiErrorMessage(error)}{" "}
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
                  <th className="px-4 py-3 font-medium">Raison sociale</th>
                  <th className="px-4 py-3 font-medium">Paiement</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium">Soumise</th>
                  <th className="px-4 py-3 font-medium" />
                </tr>
              </thead>
              <tbody>
                {isLoading || isFetching ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-white/40">
                      Chargement…
                    </td>
                  </tr>
                ) : !data?.length ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-white/40">
                      <Wallet className="w-8 h-8 mx-auto mb-2 opacity-40" />
                      Aucune demande
                    </td>
                  </tr>
                ) : (
                  data.map((row: AdminWalletListItem) => (
                    <tr
                      key={row.id}
                      className="border-b border-white/5 hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="px-4 py-3">
                        <p className="text-white font-medium">{row.organizerName}</p>
                        <p className="text-white/40 text-xs">{row.organizerEmail}</p>
                      </td>
                      <td className="px-4 py-3 text-white/80">{row.legalName}</td>
                      <td className="px-4 py-3 text-white/70">
                        {paymentMethodLabel(row.payoutMethod)}
                      </td>
                      <td className="px-4 py-3">{statusBadge(row.status)}</td>
                      <td className="px-4 py-3 text-white/45 text-xs whitespace-nowrap">
                        {new Date(row.submittedAt).toLocaleDateString("fr-FR")}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link href={`/adminBillet/portefeuilles/${row.id}`}>
                          <span className="text-[#FF6B00] text-xs font-medium hover:underline">
                            Examiner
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
