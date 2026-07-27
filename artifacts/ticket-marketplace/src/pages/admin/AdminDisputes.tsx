import { useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, RefreshCw, Search } from "lucide-react";
import { AdminAuthGate } from "@/components/layout/AdminAuthGate";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { AdminCountBadge } from "@/components/admin/AdminCountBadge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  fetchAdminDisputes,
  getAdminOpsApiErrorMessage,
  type AdminDisputeListItem,
} from "@/lib/adminOpsApi";
import { invalidateAdminOpsQueries } from "@/lib/adminOpsInvalidate";
import { postAdminOrderDispute } from "@/lib/adminOrdersApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

function formatMoney(value: number, currency = "XOF") {
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value)} ${currency}`;
}

function categoryLabel(category: string) {
  const labels: Record<string, string> = {
    payment: "Paiement",
    ticket: "Billet",
    fraud: "Fraude",
    support: "Support",
  };
  return labels[category] ?? category;
}

export default function AdminDisputes() {
  const searchString = useSearch();
  const params = new URLSearchParams(searchString);
  const [q, setQ] = useState(params.get("q") ?? "");
  const [status, setStatus] = useState(params.get("status") ?? "open");
  const [organizerId, setOrganizerId] = useState(params.get("organizerId") ?? "");
  const [applied, setApplied] = useState({
    q: params.get("q") ?? "",
    status: params.get("status") ?? "open",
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
      "disputes",
      applied.q,
      applied.status,
      applied.organizerId,
      token,
    ],
    queryFn: () =>
      fetchAdminDisputes({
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
    setLocation(`/adminBillet/litiges${qs ? `?${qs}` : ""}`);
  };

  const closeMutation = useMutation({
    mutationFn: (row: AdminDisputeListItem) =>
      postAdminOrderDispute(row.orderId, {
        action: "close",
        reason: reason.trim(),
      }),
    onSuccess: () => {
      toast({ title: "Litige clôturé" });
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

  const open = data?.badges.open ?? 0;

  const closeDispute = (row: AdminDisputeListItem) => {
    if (!reason.trim()) {
      toast({
        title: "Motif requis",
        description: "Indiquez un motif de clôture.",
        variant: "destructive",
      });
      return;
    }
    closeMutation.mutate(row);
  };

  return (
    <AdminAuthGate>
      <AdminLayout
        title="Litiges"
        subtitle="File live — clôturer depuis la liste ou ouvrir la commande"
      >
        {open > 0 && (
          <button
            type="button"
            onClick={() => {
              setStatus("open");
              setApplied((a) => ({ ...a, status: "open" }));
              setLocation("/adminBillet/litiges?status=open");
            }}
            className="mb-5 w-full flex items-center gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-left hover:bg-red-500/15 transition-colors"
          >
            <span className="relative flex items-center justify-center w-9 h-9 rounded-lg bg-red-500/15 border border-red-500/25 shrink-0">
              <AlertTriangle className="w-4 h-4 text-red-300" />
              <AdminCountBadge
                count={open}
                pulse={false}
                className="absolute -top-1.5 -right-1.5 h-4 min-w-[1rem] text-[9px]"
              />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-red-100">
                {open === 1 ? "1 litige ouvert" : `${open} litiges ouverts`}
              </span>
              <span className="block text-xs text-red-200/70 mt-0.5">
                Actualisation auto toutes les 20 s
              </span>
            </span>
          </button>
        )}

        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Motif obligatoire pour clôturer…"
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
            placeholder="E-mail, motif, #commande…"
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
            <option value="open">Ouverts</option>
            <option value="closed">Clos</option>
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
        ) : !data?.disputes.length ? (
          <p className="text-white/40 text-sm py-8 text-center">Aucun litige</p>
        ) : (
          <ul className="space-y-2">
            {data.disputes.map((row) => (
              <li
                key={row.id}
                className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3 flex flex-wrap items-start justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="text-white font-medium">
                      Litige #{row.id} · cmd #{row.orderId}
                    </span>
                    <span
                      className={cn(
                        "text-[11px] px-2 py-0.5 rounded-md border",
                        row.status === "open"
                          ? "border-red-500/25 bg-red-500/10 text-red-300"
                          : "border-white/15 bg-white/5 text-white/50",
                      )}
                    >
                      {row.status === "open" ? "Ouvert" : "Clos"}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded-md border border-white/15 text-white/55">
                      {categoryLabel(row.category)}
                    </span>
                    {row.escalateFraud && (
                      <span className="text-[11px] px-2 py-0.5 rounded-md border border-orange-500/30 text-orange-300">
                        Fraude
                      </span>
                    )}
                  </div>
                  <p className="text-white/80 text-sm">{row.reason}</p>
                  <p className="text-white/45 text-xs mt-1">
                    {row.holderName} · {row.holderEmail} ·{" "}
                    {formatMoney(row.orderTotal, row.currency)}
                  </p>
                  {row.organizerNames.length > 0 && (
                    <p className="text-white/40 text-xs">
                      Orga :{" "}
                      {row.organizerIds.map((oid, i) => (
                        <Link key={oid} href={`/adminBillet/organisateurs/${oid}`}>
                          <span className="hover:text-[#FF6B00]">
                            {row.organizerNames[i] ?? `#${oid}`}
                            {i < row.organizerIds.length - 1 ? ", " : ""}
                          </span>
                        </Link>
                      ))}
                    </p>
                  )}
                  {row.eventTitles.length > 0 && (
                    <p className="text-white/35 text-xs truncate">
                      {row.eventTitles.join(" · ")}
                    </p>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2 shrink-0">
                  <span className="text-white/35 text-[11px]">
                    {new Date(row.createdAt).toLocaleString("fr-FR")}
                  </span>
                  <div className="flex flex-wrap gap-1.5 justify-end">
                    {row.status === "open" && (
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 bg-[#FF6B00] hover:bg-[#FF6B00]/90 text-white"
                        disabled={closeMutation.isPending}
                        onClick={() => closeDispute(row)}
                      >
                        Clôturer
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
            ))}
          </ul>
        )}
      </AdminLayout>
    </AdminAuthGate>
  );
}
