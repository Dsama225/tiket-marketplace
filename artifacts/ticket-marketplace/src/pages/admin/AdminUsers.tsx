import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { AdminAuthGate } from "@/components/layout/AdminAuthGate";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  fetchAdminUsers,
  getAdminApiErrorMessage,
  type AdminUserListItem,
} from "@/lib/adminUsersApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { cn } from "@/lib/utils";

function statusBadge(status: AdminUserListItem["accountStatus"]) {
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

function roleLabel(role: AdminUserListItem["displayRole"]) {
  if (role === "organizer") return "organizer";
  if (role === "staff") return "staff";
  return "buyer";
}

export default function AdminUsers() {
  const [location, setLocation] = useLocation();
  const searchString = location.includes("?") ? location.slice(location.indexOf("?") + 1) : "";
  const initialRole = new URLSearchParams(searchString).get("role");
  const [q, setQ] = useState("");
  const [role, setRole] = useState(
    initialRole === "client" || initialRole === "buyer" || initialRole === "organizer" || initialRole === "staff"
      ? initialRole === "client"
        ? "buyer"
        : initialRole
      : "all",
  );
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const { logout, token } = useAdminAuth();

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["admin", "users", search, role, status, token],
    queryFn: () => fetchAdminUsers({ q: search, role, status }),
    enabled: !!token,
  });

  useEffect(() => {
    const params = new URLSearchParams(
      location.includes("?") ? location.slice(location.indexOf("?") + 1) : "",
    );
    const nextRole = params.get("role");
    if (
      nextRole === "client" ||
      nextRole === "buyer" ||
      nextRole === "organizer" ||
      nextRole === "staff"
    ) {
      setRole(nextRole === "client" ? "buyer" : nextRole);
    } else if (nextRole === "all") {
      setRole("all");
    }
  }, [location]);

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
        title="Utilisateurs"
        subtitle="Comptes, rôles, suspension / ban — pilotage plateforme"
      >
        <form
          onSubmit={applySearch}
          className="flex flex-col md:flex-row gap-3 mb-6"
        >
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/35" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Rechercher email, nom, téléphone…"
              className="pl-9 bg-white/5 border-white/15 text-white h-11"
            />
          </div>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="h-11 rounded-md bg-white/5 border border-white/15 text-white/80 text-sm px-3"
          >
            <option value="all">Tous les rôles</option>
            <option value="buyer">Buyer / client</option>
            <option value="organizer">Organizer</option>
            <option value="staff">Staff</option>
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-11 rounded-md bg-white/5 border border-white/15 text-white/80 text-sm px-3"
          >
            <option value="all">Tous les statuts</option>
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
                  <th className="text-left font-medium px-4 py-3">Utilisateur</th>
                  <th className="text-left font-medium px-4 py-3">Rôle</th>
                  <th className="text-left font-medium px-4 py-3">Statut</th>
                  <th className="text-left font-medium px-4 py-3">Inscription</th>
                  <th className="text-left font-medium px-4 py-3">Commandes</th>
                  <th className="text-right font-medium px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {isLoading && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-white/40">
                      Chargement des utilisateurs…
                    </td>
                  </tr>
                )}
                {isError && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center">
                      <p className="text-red-400 text-sm mb-3">
                        {getAdminApiErrorMessage(error)}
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
                    <td colSpan={6} className="px-4 py-10 text-center text-white/40">
                      Aucun utilisateur trouvé.
                    </td>
                  </tr>
                )}
                {data?.map((user) => (
                  <tr key={user.id} className="border-t border-white/8 hover:bg-white/[0.02]">
                    <td className="px-4 py-3">
                      <p className="text-white font-medium">{user.name}</p>
                      <p className="text-white/45 text-xs">{user.email}</p>
                    </td>
                    <td className="px-4 py-3 text-white/70">{roleLabel(user.displayRole)}</td>
                    <td className="px-4 py-3">{statusBadge(user.accountStatus)}</td>
                    <td className="px-4 py-3 text-white/55 text-xs whitespace-nowrap">
                      {new Date(user.createdAt).toLocaleDateString("fr-FR")}
                    </td>
                    <td className="px-4 py-3 text-white/70">{user.ordersCount}</td>
                    <td className="px-4 py-3 text-right">
                      <Button asChild variant="outline" size="sm" className="border-white/15 text-white/80">
                        <Link href={`/adminBillet/utilisateurs/${user.id}`}>Fiche</Link>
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
