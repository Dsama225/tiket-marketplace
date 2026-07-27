import { useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, RefreshCw, Search } from "lucide-react";
import { AdminAuthGate } from "@/components/layout/AdminAuthGate";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { AdminCountBadge } from "@/components/admin/AdminCountBadge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  fetchAdminRefunds,
  getAdminOpsApiErrorMessage,
  type AdminRefundListItem,
} from "@/lib/adminOpsApi";
import { invalidateAdminOpsQueries } from "@/lib/adminOpsInvalidate";
import { patchAdminOrderRefundStatus } from "@/lib/adminOrdersApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

function formatMoney(value: number, currency = "XOF") {
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value)} ${currency}`;
}

function statusBadge(status: string) {
  const styles: Record<string, string> = {
    requested: "bg-amber-500/15 text-amber-300 border-amber-500/25",
    approved: "bg-orange-500/15 text-orange-300 border-orange-500/25",
    completed: "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
  };
  const labels: Record<string, string> = {
    requested: "Demandé",
    approved: "Approuvé",
    completed: "Terminé",
  };
  return (
    <span
      className={cn(
        "text-[11px] px-2 py-0.5 rounded-md border uppercase tracking-wide",
        styles[status] ?? "bg-white/10 text-white/50 border-white/15",
      )}
    >
      {labels[status] ?? status}
    </span>
  );
}

export default function AdminRefunds() {
  const searchString = useSearch();
  const params = new URLSearchParams(searchString);
  const [q, setQ] = useState(params.get("q") ?? "");
  const [status, setStatus] = useState(params.get("status") ?? "pending");
  const [organizerId, setOrganizerId] = useState(params.get("organizerId") ?? "");
  const [applied, setApplied] = useState({
    q: params.get("q") ?? "",
    status: params.get("status") ?? "pending",
    organizerId: params.get("organizerId") ?? "",
  });
  const [reason, setReason] = useState("");
  const { logout, token } = useAdminAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error, refetch, isFetching, dataUpdatedAt } = useQuery({
    queryKey: [
      "admin",
      "refunds",
      applied.q,
      applied.status,
      applied.organizerId,
      token,
    ],
    queryFn: () =>
      fetchAdminRefunds({
        q: applied.q || undefined,
        status: applied.status,
        organizerId: applied.organizerId || undefined,
      }),
    enabled: !!token,
    refetchInterval: 20_000,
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
      status,
      organizerId: organizerId.trim(),
    };
    setApplied(next);
    const sp = new URLSearchParams();
    if (next.q) sp.set("q", next.q);
    if (next.status) sp.set("status", next.status);
    if (next.organizerId) sp.set("organizerId", next.organizerId);
    const qs = sp.toString();
    setLocation(`/adminBillet/remboursements${qs ? `?${qs}` : ""}`);
  };

  const actionMutation = useMutation({
    mutationFn: ({
      orderId,
      refundId,
      nextStatus,
    }: {
      orderId: number;
      refundId: number;
      nextStatus: "approved" | "completed";
    }) => patchAdminOrderRefundStatus(orderId, refundId, nextStatus, reason.trim()),
    onSuccess: (_res, vars) => {
      toast({
        title: vars.nextStatus === "completed" ? "Remboursement terminé" : "Remboursement approuvé",
        description: "Ledger orga mis à jour si solde disponible.",
      });
      setReason("");
      invalidateAdminOpsQueries(queryClient);
    },
    onError: (e: Error) =>
      toast({
        title: "Erreur",
        description: getAdminOpsApiErrorMessage(e),
        variant: "destructive",
      }),
  });

  const pending = data?.badges.pending ?? 0;

  const runAction = (row: AdminRefundListItem, nextStatus: "approved" | "completed") => {
    if (!reason.trim()) {
      toast({
        title: "Motif requis",
        description: "Indiquez un motif avant d'agir.",
        variant: "destructive",
      });
      return;
    }
    actionMutation.mutate({ orderId: row.orderId, refundId: row.id, nextStatus });
  };

  return (
    <AdminAuthGate>
      <AdminLayout
        title="Remboursements"
        subtitle="File live — approuver / finaliser (clawback ledger orga)"
      >
        {pending > 0 && (
          <button
            type="button"
            onClick={() => {
              setStatus("pending");
              setApplied((a) => ({ ...a, status: "pending" }));
              setLocation("/adminBillet/remboursements?status=pending");
            }}
            className="mb-5 w-full flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-left hover:bg-amber-500/15 transition-colors"
          >
            <span className="relative flex items-center justify-center w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/25 shrink-0">
              <Bell className="w-4 h-4 text-amber-300" />
              <AdminCountBadge
                count={pending}
                pulse={false}
                className="absolute -top-1.5 -right-1.5 h-4 min-w-[1rem] text-[9px]"
              />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-amber-100">
                {pending === 1
                  ? "1 remboursement en attente"
                  : `${pending} remboursements en attente`}
              </span>
              <span className="block text-xs text-amber-200/70 mt-0.5">
                Actualisation auto toutes les 20 s
              </span>
            </span>
          </button>
        )}

        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Motif obligatoire pour Approuver / Finaliser…"
            className="bg-white/5 border-white/15 text-white h-10 flex-1 min-w-[220px]"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-10 border-white/20 text-white/70"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            <RefreshCw className={cn("w-3.5 h-3.5 mr-1.5", isFetching && "animate-spin")} />
            {dataUpdatedAt
              ? new Date(dataUpdatedAt).toLocaleTimeString("fr-FR")
              : "Actualiser"}
          </Button>
        </div>

        <form className="mb-5 flex flex-wrap gap-2" onSubmit={applyFilters}>
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="E-mail, nom, #commande…"
            className="bg-white/5 border-white/15 text-white h-10 flex-1 min-w-[180px]"
          />
          <Input
            value={organizerId}
            onChange={(e) => setOrganizerId(e.target.value)}
            placeholder="Orga ID"
            className="bg-white/5 border-white/15 text-white h-10 w-[100px]"
          />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-10 rounded-md border border-white/15 bg-white/5 text-white text-sm px-3"
          >
            <option value="pending">En attente</option>
            <option value="requested">Demandés</option>
            <option value="approved">Approuvés</option>
            <option value="completed">Terminés</option>
            <option value="all">Tous</option>
          </select>
          <Button type="submit" className="h-10 bg-[#FF6B00] hover:bg-[#FF6B00]/90 text-white">
            <Search className="w-4 h-4 mr-2" />
            Filtrer
          </Button>
        </form>

        {isLoading ? (
          <p className="text-white/40 text-sm">Chargement…</p>
        ) : isError ? (
          <p className="text-red-300 text-sm">{getAdminOpsApiErrorMessage(error)}</p>
        ) : !data?.refunds.length ? (
          <p className="text-white/40 text-sm py-8 text-center">Aucun remboursement</p>
        ) : (
          <ul className="space-y-2">
            {data.refunds.map((row) => {
              const actionable = row.status === "requested" || row.status === "approved";
              return (
                <li
                  key={row.id}
                  className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="text-white font-medium">
                        #{row.id} · cmd #{row.orderId}
                      </span>
                      {statusBadge(row.status)}
                    </div>
                    <p className="text-white/70 text-sm">
                      {formatMoney(row.amount, row.currency)}
                      <span className="text-white/40">
                        {" "}
                        / total {formatMoney(row.orderTotal, row.currency)}
                      </span>
                    </p>
                    <p className="text-white/45 text-xs mt-0.5 truncate">
                      {row.holderName} · {row.holderEmail}
                      {row.organizerNames.length > 0
                        ? ` · ${row.organizerNames.join(", ")}`
                        : ""}
                    </p>
                    {row.eventTitles.length > 0 && (
                      <p className="text-white/35 text-xs truncate">
                        {row.eventTitles.join(" · ")}
                      </p>
                    )}
                    {row.reason && (
                      <p className="text-white/50 text-xs mt-1 line-clamp-2">{row.reason}</p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <span className="text-white/35 text-[11px]">
                      {new Date(row.createdAt).toLocaleString("fr-FR")}
                    </span>
                    <div className="flex flex-wrap gap-1.5 justify-end">
                      {row.status === "requested" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 border-orange-500/40 text-orange-300"
                          disabled={actionMutation.isPending}
                          onClick={() => runAction(row, "approved")}
                        >
                          Approuver
                        </Button>
                      )}
                      {actionable && (
                        <Button
                          type="button"
                          size="sm"
                          className="h-8 bg-[#FF6B00] hover:bg-[#FF6B00]/90 text-white"
                          disabled={actionMutation.isPending}
                          onClick={() => runAction(row, "completed")}
                        >
                          Finaliser
                        </Button>
                      )}
                      <Link href={`/adminBillet/commandes/${row.orderId}`}>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="border-white/20 text-white/80 h-8"
                        >
                          Commande
                        </Button>
                      </Link>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </AdminLayout>
    </AdminAuthGate>
  );
}
