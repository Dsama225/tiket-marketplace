import { useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, ScrollText, Search } from "lucide-react";
import { AdminAuthGate } from "@/components/layout/AdminAuthGate";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  fetchAdminAuditLogs,
  getAdminOpsApiErrorMessage,
  type AdminAuditLogItem,
} from "@/lib/adminOpsApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useAdminOpsBadges } from "@/hooks/useAdminOpsBadges";
import { cn } from "@/lib/utils";

export default function AdminAuditLog() {
  const searchString = useSearch();
  const params = new URLSearchParams(searchString);
  const [q, setQ] = useState(params.get("q") ?? "");
  const [action, setAction] = useState(params.get("action") ?? "all");
  const [from, setFrom] = useState(params.get("from") ?? "");
  const [to, setTo] = useState(params.get("to") ?? "");
  const [targetUserId, setTargetUserId] = useState(params.get("targetUserId") ?? "");
  const [applied, setApplied] = useState({
    q: params.get("q") ?? "",
    action: params.get("action") ?? "all",
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    targetUserId: params.get("targetUserId") ?? "",
  });
  const { logout, token } = useAdminAuth();
  const [, setLocation] = useLocation();
  const { data: opsBadges } = useAdminOpsBadges();

  const { data, isLoading, isError, error, refetch, isFetching, dataUpdatedAt } = useQuery({
    queryKey: [
      "admin",
      "audit-logs",
      applied.q,
      applied.action,
      applied.from,
      applied.to,
      applied.targetUserId,
      token,
    ],
    queryFn: () =>
      fetchAdminAuditLogs({
        q: applied.q || undefined,
        action: applied.action,
        from: applied.from || undefined,
        to: applied.to || undefined,
        targetUserId: applied.targetUserId || undefined,
      }),
    enabled: !!token,
    refetchInterval: 25_000,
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
      q: q.trim(),
      action,
      from,
      to,
      targetUserId: targetUserId.trim(),
    };
    setApplied(next);
    const sp = new URLSearchParams();
    if (next.q) sp.set("q", next.q);
    if (next.action && next.action !== "all") sp.set("action", next.action);
    if (next.from) sp.set("from", next.from);
    if (next.to) sp.set("to", next.to);
    if (next.targetUserId) sp.set("targetUserId", next.targetUserId);
    const qs = sp.toString();
    setLocation(`/adminBillet/journal${qs ? `?${qs}` : ""}`);
  };

  return (
    <AdminAuthGate>
      <AdminLayout
        title="Journal d'audit"
        subtitle="Flux live des actions admin — validation, ventes, litiges, versements…"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-white/45">
          <span className="flex items-center gap-1.5">
            <ScrollText className="w-3.5 h-3.5" />
            Aujourd&apos;hui : {opsBadges?.auditToday ?? "…"} action(s)
            {data ? ` · ${data.total} résultat(s) filtrés` : ""}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 border-white/20 text-white/70"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            <RefreshCw className={cn("w-3.5 h-3.5 mr-1.5", isFetching && "animate-spin")} />
            {dataUpdatedAt
              ? new Date(dataUpdatedAt).toLocaleTimeString("fr-FR")
              : "Actualiser"}
          </Button>
        </div>

        <form
          className="mb-5 flex flex-wrap gap-2 items-end"
          onSubmit={applyFilters}
        >
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Action, motif, e-mail, metadata…"
            className="bg-white/5 border-white/15 text-white h-10 flex-1 min-w-[200px]"
          />
          <select
            value={action}
            onChange={(e) => setAction(e.target.value)}
            className="h-10 rounded-md border border-white/15 bg-white/5 text-white text-sm px-3"
          >
            <option value="all">Toutes actions</option>
            <option value="organizer_">Organisateurs</option>
            <option value="order_">Commandes</option>
            <option value="order_refund">Remboursements</option>
            <option value="order_dispute">Litiges</option>
            <option value="wallet_">Portefeuilles</option>
            <option value="payout_">Versements</option>
            <option value="event_">Événements</option>
            <option value="user_">Utilisateurs</option>
          </select>
          <Input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="bg-white/5 border-white/15 text-white h-10 w-[150px]"
          />
          <Input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="bg-white/5 border-white/15 text-white h-10 w-[150px]"
          />
          <Input
            value={targetUserId}
            onChange={(e) => setTargetUserId(e.target.value)}
            placeholder="User ID"
            className="bg-white/5 border-white/15 text-white h-10 w-[100px]"
          />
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
          <p className="text-white/40 text-sm">Chargement…</p>
        ) : isError ? (
          <p className="text-red-300 text-sm">{getAdminOpsApiErrorMessage(error)}</p>
        ) : !data?.logs.length ? (
          <p className="text-white/40 text-sm py-8 text-center">Aucune entrée</p>
        ) : (
          <ul className="space-y-2">
            {data.logs.map((log: AdminAuditLogItem) => {
              const orderIdRaw = log.metadata?.orderId;
              const orderId =
                typeof orderIdRaw === "number"
                  ? orderIdRaw
                  : typeof orderIdRaw === "string"
                    ? Number(orderIdRaw)
                    : null;
              return (
                <li
                  key={log.id}
                  className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3"
                >
                  <div className="flex flex-wrap justify-between gap-2 mb-1">
                    <p className="text-white font-medium text-sm">{log.action}</p>
                    <span className="text-white/35 text-[11px] tabular-nums">
                      {new Date(log.createdAt).toLocaleString("fr-FR")}
                    </span>
                  </div>
                  <p className="text-white/55 text-xs">
                    Par {log.adminEmail}
                    {log.reason ? ` — ${log.reason}` : ""}
                  </p>
                  {(log.targetUserId || (orderId != null && Number.isFinite(orderId))) && (
                    <p className="text-white/40 text-xs mt-1 flex flex-wrap gap-x-3 gap-y-1">
                      {log.targetUserId && (
                        <Link href={`/adminBillet/utilisateurs/${log.targetUserId}`}>
                          <span className="hover:text-[#FF6B00]">
                            Cible #{log.targetUserId}
                            {log.targetName ? ` (${log.targetName})` : ""}
                          </span>
                        </Link>
                      )}
                      {orderId != null && Number.isFinite(orderId) && (
                        <Link href={`/adminBillet/commandes/${orderId}`}>
                          <span className="hover:text-[#FF6B00]">Commande #{orderId}</span>
                        </Link>
                      )}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </AdminLayout>
    </AdminAuthGate>
  );
}
