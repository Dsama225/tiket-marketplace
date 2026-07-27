import { useState, useEffect } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Bell, Search } from "lucide-react";
import { AdminAuthGate } from "@/components/layout/AdminAuthGate";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { AdminCountBadge } from "@/components/admin/AdminCountBadge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  fetchAdminOrganizers,
  getAdminOrganizerApiErrorMessage,
  type AdminOrganizerListItem,
  type OrganizerStatus,
} from "@/lib/adminOrganizersApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useAdminOrganizerBadges } from "@/hooks/useAdminOrganizerBadges";
import { cn } from "@/lib/utils";

function validationBadge(status: OrganizerStatus | null) {
  const styles: Record<string, string> = {
    pending: "bg-amber-500/15 text-amber-400 border-amber-500/25",
    approved: "bg-emerald-500/15 text-emerald-400 border-emerald-500/25",
    rejected: "bg-red-500/15 text-red-400 border-red-500/25",
    suspended: "bg-orange-500/15 text-orange-300 border-orange-500/25",
  };
  const label = status ?? "—";
  return (
    <span
      className={cn(
        "text-[11px] px-2 py-0.5 rounded-md border uppercase tracking-wide",
        styles[status ?? ""] ?? "bg-white/10 text-white/45 border-white/15",
      )}
    >
      {label}
    </span>
  );
}

function accountBadge(status: AdminOrganizerListItem["accountStatus"]) {
  const styles: Record<string, string> = {
    active: "bg-emerald-500/15 text-emerald-400 border-emerald-500/25",
    suspended: "bg-amber-500/15 text-amber-400 border-amber-500/25",
    banned: "bg-red-500/15 text-red-400 border-red-500/25",
    deleted: "bg-white/10 text-white/45 border-white/15",
  };
  return (
    <span className={cn("text-[11px] px-2 py-0.5 rounded-md border uppercase tracking-wide", styles[status])}>
      {status}
    </span>
  );
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value);
}

export default function AdminOrganizers() {
  const searchString = useSearch();
  const initialValidation = new URLSearchParams(searchString).get("validation");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [organizerStatus, setOrganizerStatus] = useState(
    initialValidation === "pending" ? "pending" : "all",
  );
  const [search, setSearch] = useState("");
  const { logout, token } = useAdminAuth();
  const [, setLocation] = useLocation();
  const { data: badges } = useAdminOrganizerBadges();
  const pendingCount = badges?.pending ?? 0;

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin", "organizers", search, status, organizerStatus, token],
    queryFn: () => fetchAdminOrganizers({ q: search, status, organizerStatus }),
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
    const v = new URLSearchParams(searchString).get("validation");
    if (v === "pending") setOrganizerStatus("pending");
  }, [searchString]);

  const applySearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearch(q.trim());
  };

  return (
    <AdminAuthGate>
      <AdminLayout
        title="Organisateurs"
        subtitle="Validation, suspension, commissions — pilotage commercial"
      >
        {pendingCount > 0 && (
          <button
            type="button"
            onClick={() => setOrganizerStatus("pending")}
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
                  ? "1 utilisateur veut devenir organisateur"
                  : `${pendingCount} utilisateurs veulent devenir organisateur`}
              </span>
              <span className="block text-xs text-amber-200/55 mt-0.5">
                Cliquez pour filtrer les demandes en attente de validation
              </span>
            </span>
          </button>
        )}

        <form onSubmit={applySearch} className="flex flex-col md:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/35" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Rechercher nom, email…"
              className="pl-9 bg-white/5 border-white/15 text-white h-11"
            />
          </div>
          <div className="relative">
            <select
              value={organizerStatus}
              onChange={(e) => setOrganizerStatus(e.target.value)}
              className="h-11 rounded-md bg-white/5 border border-white/15 text-white/80 text-sm px-3 pr-10"
            >
              <option value="all">Validation (tous)</option>
              <option value="pending">
                En attente{pendingCount > 0 ? ` (${pendingCount})` : ""}
              </option>
              <option value="approved">Validé</option>
              <option value="rejected">Rejeté</option>
              <option value="suspended">Suspendu (org.)</option>
            </select>
            {pendingCount > 0 && organizerStatus !== "pending" && (
              <AdminCountBadge
                count={pendingCount}
                className="absolute -top-1.5 -right-1.5 pointer-events-none"
              />
            )}
          </div>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-11 rounded-md bg-white/5 border border-white/15 text-white/80 text-sm px-3"
          >
            <option value="all">Compte (tous)</option>
            <option value="active">Actif</option>
            <option value="suspended">Suspendu</option>
            <option value="banned">Banni</option>
            <option value="deleted">Anonymisé</option>
          </select>
          <Button type="submit" variant="accent" className="h-11 rounded-xl px-5">
            Filtrer
          </Button>
        </form>

        <div className="rounded-xl border border-white/10 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-white/[0.03] text-white/45 text-xs uppercase tracking-wider">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Organisateur</th>
                  <th className="text-left font-medium px-4 py-3">Validation</th>
                  <th className="text-left font-medium px-4 py-3">Compte</th>
                  <th className="text-left font-medium px-4 py-3">Inscription</th>
                  <th className="text-left font-medium px-4 py-3">Events</th>
                  <th className="text-left font-medium px-4 py-3">CA</th>
                  <th className="text-left font-medium px-4 py-3">Commission</th>
                  <th className="text-right font-medium px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {isLoading && (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-white/40">
                      Chargement des organisateurs…
                    </td>
                  </tr>
                )}
                {isError && (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center">
                      <p className="text-red-400 text-sm mb-3">
                        {getAdminOrganizerApiErrorMessage(error)}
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
                    <td colSpan={8} className="px-4 py-10 text-center text-white/40">
                      Aucun organisateur trouvé.
                    </td>
                  </tr>
                )}
                {data?.map((org) => (
                  <tr key={org.id} className="border-t border-white/8 hover:bg-white/[0.02]">
                    <td className="px-4 py-3">
                      <p className="text-white font-medium">{org.name}</p>
                      <p className="text-white/45 text-xs">{org.email}</p>
                      {(org.flaggedDispute || org.flaggedFraud || org.organizerAccessBlocked) && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {org.organizerAccessBlocked && (
                            <span className="text-[10px] text-white/50">accès bloqué</span>
                          )}
                          {org.flaggedDispute && (
                            <span className="text-[10px] text-amber-400">litige</span>
                          )}
                          {org.flaggedFraud && (
                            <span className="text-[10px] text-red-400">fraude</span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">{validationBadge(org.organizerStatus)}</td>
                    <td className="px-4 py-3">{accountBadge(org.accountStatus)}</td>
                    <td className="px-4 py-3 text-white/55 text-xs whitespace-nowrap">
                      {new Date(org.createdAt).toLocaleDateString("fr-FR")}
                    </td>
                    <td className="px-4 py-3 text-white/70">
                      {org.activeEventsCount}
                      <span className="text-white/35"> / {org.eventsCount}</span>
                    </td>
                    <td className="px-4 py-3 text-white/70 whitespace-nowrap">
                      {formatMoney(org.revenue)}
                    </td>
                    <td className="px-4 py-3 text-white/70">
                      {Math.round(org.effectiveCommissionRate * 100)}%
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button asChild variant="outline" size="sm" className="border-white/15 text-white/80">
                        <Link href={`/adminBillet/organisateurs/${org.id}`}>Fiche</Link>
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
