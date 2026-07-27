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
  fetchAdminOrders,
  getAdminOrderApiErrorMessage,
  type AdminOrderListItem,
} from "@/lib/adminOrdersApi";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useAdminOrderBadges } from "@/hooks/useAdminOrderBadges";
import { orderStatusLabel, paymentMethodLabel } from "@/lib/labels";
import { cn } from "@/lib/utils";

function formatMoney(value: number, currency = "XOF") {
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value)} ${currency}`;
}

function statusBadge(status: string) {
  const styles: Record<string, string> = {
    paid: "border-emerald-500/25 bg-emerald-500/15 text-emerald-300",
    pending: "border-amber-500/25 bg-amber-500/15 text-amber-300",
    failed: "border-red-500/25 bg-red-500/15 text-red-300",
    cancelled: "border-white/15 bg-white/5 text-white/55",
    refunded: "border-sky-500/25 bg-sky-500/15 text-sky-300",
    refund_pending: "border-orange-500/25 bg-orange-500/10 text-orange-300",
    partially_refunded: "border-sky-500/25 bg-sky-500/10 text-sky-200",
  };
  return (
    <span
      className={cn(
        "text-[11px] px-2 py-0.5 rounded-md border",
        styles[status] ?? "border-white/15 bg-white/5 text-white/60",
      )}
    >
      {orderStatusLabel(status)}
    </span>
  );
}

function disputeBadge(order: AdminOrderListItem) {
  if (order.disputeStatus !== "open") return null;
  return (
    <span className="text-[11px] px-2 py-0.5 rounded-md border border-red-500/25 bg-red-500/10 text-red-300">
      Litige
    </span>
  );
}

export default function AdminOrders() {
  const searchString = useSearch();
  const params = new URLSearchParams(searchString);
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(params.get("status") ?? "all");
  const [paymentMethod, setPaymentMethod] = useState("all");
  const [disputeStatus, setDisputeStatus] = useState(
    params.get("dispute") === "open" ? "open" : "all",
  );
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [eventId, setEventId] = useState(params.get("eventId") ?? "");
  const [organizerId, setOrganizerId] = useState(params.get("organizerId") ?? "");
  const { logout, token } = useAdminAuth();
  const [, setLocation] = useLocation();
  const { data: badges } = useAdminOrderBadges();
  const attention = badges?.attention ?? 0;

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: [
      "admin",
      "orders",
      search,
      status,
      paymentMethod,
      disputeStatus,
      from,
      to,
      eventId,
      organizerId,
      token,
    ],
    queryFn: () =>
      fetchAdminOrders({
        q: search,
        status,
        paymentMethod,
        disputeStatus,
        from: from || undefined,
        to: to || undefined,
        eventId: eventId || undefined,
        organizerId: organizerId || undefined,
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
    if (params.get("status")) setStatus(params.get("status")!);
    if (params.get("dispute") === "open") setDisputeStatus("open");
  }, [searchString]);

  const applySearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearch(q.trim());
  };

  return (
    <AdminAuthGate>
      <AdminLayout
        title="Commandes"
        subtitle="Recherche, litiges, billets, remboursements"
      >
        {attention > 0 && (
          <button
            type="button"
            onClick={() => {
              setStatus("pending");
              setDisputeStatus("open");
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
                  ? "1 commande nécessite une attention"
                  : `${attention} commandes nécessitent une attention`}
              </span>
              <span className="block text-amber-200/60 text-xs mt-0.5">
                En attente, litiges ouverts ou remboursements en cours
              </span>
            </span>
          </button>
        )}

        <form
          onSubmit={applySearch}
          className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:flex-wrap"
        >
          <div className="flex-1 min-w-[220px]">
            <label className="text-white/40 text-[11px] uppercase tracking-wide mb-1 block">
              Recherche
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/35" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="N° commande, email, téléphone, transactionId, userId…"
                className="pl-9 bg-white/5 border-white/15 text-white placeholder:text-white/30"
              />
            </div>
          </div>
          <div>
            <label className="text-white/40 text-[11px] uppercase tracking-wide mb-1 block">
              Statut
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="h-10 rounded-md border border-white/15 bg-white/5 px-3 text-sm text-white min-w-[140px]"
            >
              <option value="all">Tous</option>
              <option value="pending">En attente</option>
              <option value="paid">Payée</option>
              <option value="failed">Échouée</option>
              <option value="cancelled">Annulée</option>
              <option value="refunded">Remboursée</option>
              <option value="refund_pending">Remb. en cours</option>
              <option value="partially_refunded">Remb. partiel</option>
            </select>
          </div>
          <div>
            <label className="text-white/40 text-[11px] uppercase tracking-wide mb-1 block">
              Paiement
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="h-10 rounded-md border border-white/15 bg-white/5 px-3 text-sm text-white min-w-[140px]"
            >
              <option value="all">Toutes</option>
              <option value="orange_money">Orange Money</option>
              <option value="mtn_momo">MTN MoMo</option>
              <option value="wave">Wave</option>
              <option value="flooz">Moov Flooz</option>
              <option value="card">Carte</option>
            </select>
          </div>
          <div>
            <label className="text-white/40 text-[11px] uppercase tracking-wide mb-1 block">
              Litige
            </label>
            <select
              value={disputeStatus}
              onChange={(e) => setDisputeStatus(e.target.value)}
              className="h-10 rounded-md border border-white/15 bg-white/5 px-3 text-sm text-white min-w-[120px]"
            >
              <option value="all">Tous</option>
              <option value="open">Ouvert</option>
              <option value="closed">Clôturé</option>
              <option value="none">Aucun</option>
            </select>
          </div>
          <div>
            <label className="text-white/40 text-[11px] uppercase tracking-wide mb-1 block">
              Du
            </label>
            <Input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="bg-white/5 border-white/15 text-white h-10"
            />
          </div>
          <div>
            <label className="text-white/40 text-[11px] uppercase tracking-wide mb-1 block">
              Au
            </label>
            <Input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="bg-white/5 border-white/15 text-white h-10"
            />
          </div>
          <div>
            <label className="text-white/40 text-[11px] uppercase tracking-wide mb-1 block">
              Event ID
            </label>
            <Input
              value={eventId}
              onChange={(e) => setEventId(e.target.value.replace(/\D/g, ""))}
              placeholder="ex. 12"
              className="bg-white/5 border-white/15 text-white h-10 w-28"
            />
          </div>
          <div>
            <label className="text-white/40 text-[11px] uppercase tracking-wide mb-1 block">
              Orga ID
            </label>
            <Input
              value={organizerId}
              onChange={(e) => setOrganizerId(e.target.value.replace(/\D/g, ""))}
              placeholder="ex. 3"
              className="bg-white/5 border-white/15 text-white h-10 w-28"
            />
          </div>
          <Button type="submit" className="bg-[#FF6B00] hover:bg-[#FF6B00]/90 text-white h-10">
            Filtrer
          </Button>
          <Button
            type="button"
            variant="outline"
            className="border-white/15 text-white/70 h-10"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            Actualiser
          </Button>
        </form>

        <div className="rounded-xl border border-white/10 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-white/[0.03] text-white/45 text-xs uppercase tracking-wide">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Commande</th>
                  <th className="text-left font-medium px-4 py-3">Titulaire</th>
                  <th className="text-left font-medium px-4 py-3">Statut</th>
                  <th className="text-left font-medium px-4 py-3">Montant</th>
                  <th className="text-left font-medium px-4 py-3">Événement</th>
                  <th className="text-left font-medium px-4 py-3">Date</th>
                  <th className="text-right font-medium px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {isLoading && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-white/40">
                      Chargement…
                    </td>
                  </tr>
                )}
                {isError && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center">
                      <p className="text-red-300 text-sm mb-2">
                        {getAdminOrderApiErrorMessage(error)}
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="border-white/20"
                        onClick={() => refetch()}
                      >
                        Réessayer
                      </Button>
                    </td>
                  </tr>
                )}
                {!isLoading && !isError && (data?.length ?? 0) === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-white/40">
                      Aucune commande trouvée.
                    </td>
                  </tr>
                )}
                {data?.map((order) => (
                  <tr key={order.id} className="border-t border-white/8 hover:bg-white/[0.02]">
                    <td className="px-4 py-3">
                      <p className="text-white font-medium">#{order.id}</p>
                      <p className="text-white/40 text-xs truncate max-w-[140px]">
                        {order.transactionId ?? "—"}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-white">{order.holderName}</p>
                      <p className="text-white/45 text-xs">{order.holderEmail}</p>
                      <p className="text-white/35 text-xs">{order.holderPhone}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {statusBadge(order.status)}
                        {disputeBadge(order)}
                        {order.refundStatus !== "none" && (
                          <span className="text-[11px] px-2 py-0.5 rounded-md border border-sky-500/20 bg-sky-500/10 text-sky-200">
                            Remb. {order.refundStatus}
                          </span>
                        )}
                      </div>
                      <p className="text-white/40 text-[11px] mt-1">
                        {paymentMethodLabel(order.paymentMethod)}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-white/80 whitespace-nowrap">
                      {formatMoney(order.total, order.currency)}
                    </td>
                    <td className="px-4 py-3 text-white/65 text-xs max-w-[180px]">
                      {order.eventTitles.length > 0 ? order.eventTitles.join(", ") : "—"}
                      <p className="text-white/35 mt-0.5">{order.ticketCount} billet(s)</p>
                    </td>
                    <td className="px-4 py-3 text-white/55 text-xs whitespace-nowrap">
                      {new Date(order.createdAt).toLocaleString("fr-FR")}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="border-white/15 text-white/80"
                      >
                        <Link href={`/adminBillet/commandes/${order.id}`}>Fiche</Link>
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
