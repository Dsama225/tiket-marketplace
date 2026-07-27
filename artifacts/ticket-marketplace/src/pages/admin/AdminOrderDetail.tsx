import { useState } from "react";
import { Link, useParams } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { AdminAuthGate } from "@/components/layout/AdminAuthGate";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  fetchAdminOrderDetail,
  getAdminOrderApiErrorMessage,
  patchAdminOrderNotes,
  patchAdminOrderRefundStatus,
  patchAdminOrderStatus,
  patchAdminOrderTicket,
  postAdminOrderDispute,
  postAdminOrderRefund,
  postAdminOrderSyncPayment,
} from "@/lib/adminOrdersApi";
import {
  orderStatusLabel,
  paymentMethodLabel,
  ticketStatusLabel,
} from "@/lib/labels";
import { cn } from "@/lib/utils";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.02] p-4 md:p-5 mb-4">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-[#FF6B00]/90 mb-3">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-white/10 bg-black/20 px-3 py-2.5">
      <p className="text-white/40 text-[11px] uppercase tracking-wide">{label}</p>
      <p className="text-white text-lg font-medium mt-0.5">{value}</p>
    </div>
  );
}

function formatMoney(value: number, currency = "XOF") {
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value)} ${currency}`;
}

const DISPUTE_CATEGORY_LABELS: Record<string, string> = {
  payment: "Paiement",
  ticket: "Billet",
  fraud: "Fraude",
  support: "Support",
};

export default function AdminOrderDetail() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [statusTarget, setStatusTarget] = useState("paid");
  const [disputeCategory, setDisputeCategory] = useState("support");
  const [escalateDispute, setEscalateDispute] = useState(false);
  const [escalateFraud, setEscalateFraud] = useState(false);
  const [refundAmount, setRefundAmount] = useState("");
  const [notes, setNotes] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["admin", "order", id],
    queryFn: () => fetchAdminOrderDetail(id),
    enabled: Number.isFinite(id),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "order", id] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "orders"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "sales"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "refunds"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "disputes"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "audit-logs"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "ops", "badges"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "orders", "badges"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
  };

  const requireReason = (actionLabel: string) => {
    if (!reason.trim()) {
      toast({
        title: "Motif requis",
        description: `Indiquez un motif pour : ${actionLabel}`,
        variant: "destructive",
      });
      return false;
    }
    return true;
  };

  const onError = (e: Error) =>
    toast({
      title: "Erreur",
      description: getAdminOrderApiErrorMessage(e),
      variant: "destructive",
    });

  const statusMutation = useMutation({
    mutationFn: (status: string) => patchAdminOrderStatus(id, status, reason.trim()),
    onSuccess: () => {
      toast({ title: "Statut commande mis à jour" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const syncMutation = useMutation({
    mutationFn: () => postAdminOrderSyncPayment(id, reason.trim() || "Sync PSP"),
    onSuccess: (res) => {
      toast({ title: "Sync PSP", description: res.message });
      setReason("");
      invalidate();
    },
    onError,
  });

  const disputeMutation = useMutation({
    mutationFn: (action: "open" | "close") =>
      postAdminOrderDispute(id, {
        action,
        reason: reason.trim(),
        category: disputeCategory,
        escalateDispute,
        escalateFraud,
      }),
    onSuccess: (_res, action) => {
      toast({ title: action === "open" ? "Litige ouvert" : "Litige clôturé" });
      setReason("");
      setEscalateDispute(false);
      setEscalateFraud(false);
      invalidate();
    },
    onError,
  });

  const ticketMutation = useMutation({
    mutationFn: (payload: {
      ticketId: number;
      action: "invalidate" | "block" | "reissue" | "restore";
    }) => patchAdminOrderTicket(id, payload.ticketId, payload.action, reason.trim()),
    onSuccess: (_res, vars) => {
      toast({
        title:
          vars.action === "reissue"
            ? "Billet réémis"
            : vars.action === "invalidate"
              ? "Billet invalidé"
              : vars.action === "block"
                ? "Billet bloqué"
                : "Billet restauré",
      });
      setReason("");
      invalidate();
    },
    onError,
  });

  const refundMutation = useMutation({
    mutationFn: (mode: "request" | "complete") =>
      postAdminOrderRefund(id, {
        reason: reason.trim(),
        amount: refundAmount ? Number(refundAmount) : undefined,
        approve: mode === "complete",
        complete: mode === "complete",
      }),
    onSuccess: (res) => {
      toast({
        title: "Remboursement",
        description: `Statut ${res.refundStatus} — suivi via /adminBillet/remboursements`,
      });
      setReason("");
      setRefundAmount("");
      invalidate();
    },
    onError,
  });

  const refundStatusMutation = useMutation({
    mutationFn: (payload: { refundId: number; status: "approved" | "completed" }) =>
      patchAdminOrderRefundStatus(id, payload.refundId, payload.status, reason.trim()),
    onSuccess: () => {
      toast({ title: "Statut remboursement mis à jour" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const notesMutation = useMutation({
    mutationFn: () => patchAdminOrderNotes(id, notes ?? ""),
    onSuccess: () => {
      toast({ title: "Notes enregistrées" });
      invalidate();
    },
    onError,
  });

  const order = data?.order;
  const displayNotes = notes ?? data?.adminNotes ?? "";

  return (
    <AdminAuthGate>
      <AdminLayout
        title={order ? `Commande #${order.id}` : "Fiche commande"}
        subtitle={
          order
            ? `${orderStatusLabel(order.status)} · ${formatMoney(order.total, order.currency)}`
            : "Acheteur, paiement, billets, litiges"
        }
      >
        <div className="mb-4 flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm" className="border-white/15 text-white/70">
            <Link href="/adminBillet/commandes">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Retour à la liste
            </Link>
          </Button>
          {data?.buyer && (
            <Button asChild variant="outline" size="sm" className="border-white/15 text-white/70">
              <Link href={`/adminBillet/utilisateurs/${data.buyer.id}`}>Fiche acheteur</Link>
            </Button>
          )}
          {data?.events[0] && (
            <Button asChild variant="outline" size="sm" className="border-white/15 text-white/70">
              <Link href={`/adminBillet/evenements/${data.events[0].id}`}>Fiche événement</Link>
            </Button>
          )}
          {data?.organizers[0] && (
            <Button asChild variant="outline" size="sm" className="border-white/15 text-white/70">
              <Link href={`/adminBillet/organisateurs/${data.organizers[0].id}`}>
                Fiche organisateur
              </Link>
            </Button>
          )}
          <Button asChild variant="outline" size="sm" className="border-white/15 text-white/70">
            <Link href="/adminBillet/paiements">Module Paiements</Link>
          </Button>
        </div>

        {isLoading && <p className="text-white/40 text-sm">Chargement…</p>}
        {isError && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            <p className="mb-2">{getAdminOrderApiErrorMessage(error)}</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="border-white/20"
              onClick={() => refetch()}
            >
              Réessayer
            </Button>
          </div>
        )}

        {order && data && (
          <>
            <Section title="Résumé">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
                <Stat label="Statut" value={orderStatusLabel(order.status)} />
                <Stat label="Total" value={formatMoney(order.total, order.currency)} />
                <Stat label="Billets" value={data.ticketStats.total} />
                <Stat label="Litige" value={order.disputeStatus} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-white/40 text-xs">Paiement</p>
                  <p className="text-white">{paymentMethodLabel(order.paymentMethod)}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Transaction</p>
                  <p className="text-white font-mono text-xs break-all">
                    {order.transactionId ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Créée le</p>
                  <p className="text-white">{new Date(order.createdAt).toLocaleString("fr-FR")}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Remboursement</p>
                  <p className="text-white">
                    {order.refundStatus}
                    {order.refundAmount != null
                      ? ` · ${formatMoney(order.refundAmount, order.currency)}`
                      : ""}
                  </p>
                </div>
              </div>
            </Section>

            <Section title="Titulaire & acheteur">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-white/40 text-xs mb-1">Titulaire billets</p>
                  <p className="text-white font-medium">{order.holderName}</p>
                  <p className="text-white/60">{order.holderEmail}</p>
                  <p className="text-white/50">{order.holderPhone}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs mb-1">Compte acheteur</p>
                  {data.buyer ? (
                    <>
                      <p className="text-white font-medium">{data.buyer.name}</p>
                      <p className="text-white/60">{data.buyer.email}</p>
                      <p className="text-white/50">{data.buyer.phone}</p>
                      <div className="flex flex-wrap gap-1 mt-2">
                        {data.buyer.flaggedDispute && (
                          <span className="text-[11px] px-2 py-0.5 rounded-md border border-amber-500/25 bg-amber-500/10 text-amber-300">
                            flaggedDispute
                          </span>
                        )}
                        {data.buyer.flaggedFraud && (
                          <span className="text-[11px] px-2 py-0.5 rounded-md border border-red-500/25 bg-red-500/10 text-red-300">
                            flaggedFraud
                          </span>
                        )}
                      </div>
                    </>
                  ) : (
                    <p className="text-white/45">Invité (pas de compte)</p>
                  )}
                </div>
              </div>
            </Section>

            <Section title="Événements & organisateurs">
              <div className="space-y-2 text-sm">
                {data.events.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/8 px-3 py-2"
                  >
                    <div>
                      <p className="text-white">{ev.title}</p>
                      <p className="text-white/40 text-xs">
                        {ev.date ? new Date(ev.date).toLocaleString("fr-FR") : "—"}
                      </p>
                    </div>
                    <Button asChild variant="outline" size="sm" className="border-white/15">
                      <Link href={`/adminBillet/evenements/${ev.id}`}>Ouvrir</Link>
                    </Button>
                  </div>
                ))}
                {data.organizers.map((org) => (
                  <div
                    key={org.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/8 px-3 py-2"
                  >
                    <div>
                      <p className="text-white/40 text-xs">Organisateur</p>
                      <p className="text-white">{org.name}</p>
                      <p className="text-white/50 text-xs">{org.email}</p>
                    </div>
                    <Button asChild variant="outline" size="sm" className="border-white/15">
                      <Link href={`/adminBillet/organisateurs/${org.id}`}>Ouvrir</Link>
                    </Button>
                  </div>
                ))}
                {data.events.length === 0 && (
                  <p className="text-white/40 text-sm">Aucun événement lié.</p>
                )}
              </div>
            </Section>

            <Section title="Lignes (order_items)">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-white/40 text-xs uppercase">
                    <tr>
                      <th className="text-left font-medium py-2 pr-3">Type</th>
                      <th className="text-left font-medium py-2 pr-3">Événement</th>
                      <th className="text-right font-medium py-2 pr-3">Qté</th>
                      <th className="text-right font-medium py-2">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((item) => (
                      <tr key={item.id} className="border-t border-white/8">
                        <td className="py-2 pr-3 text-white">{item.ticketTypeName}</td>
                        <td className="py-2 pr-3 text-white/60">{item.eventTitle}</td>
                        <td className="py-2 pr-3 text-right text-white/70">{item.quantity}</td>
                        <td className="py-2 text-right text-white">
                          {formatMoney(item.lineTotal, item.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>

            <Section title="Billets liés">
              <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-4">
                <Stat label="Valides" value={data.ticketStats.valid} />
                <Stat label="Scannés" value={data.ticketStats.used} />
                <Stat label="Annulés" value={data.ticketStats.cancelled} />
                <Stat label="Bloqués" value={data.ticketStats.blocked} />
                <Stat label="Transférés" value={data.ticketStats.transferred} />
              </div>
              <div className="space-y-2">
                {data.tickets.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-lg border border-white/8 px-3 py-3 text-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-white font-medium">
                          #{t.id} · {t.ticketTypeName}
                        </p>
                        <p className="text-white/50 text-xs">{t.eventTitle}</p>
                        <p className="text-white/40 text-xs mt-1">Billet #{t.id}</p>
                      </div>
                      <span
                        className={cn(
                          "text-[11px] px-2 py-0.5 rounded-md border",
                          t.status === "valid" &&
                            "border-emerald-500/25 bg-emerald-500/15 text-emerald-300",
                          t.status === "used" &&
                            "border-sky-500/25 bg-sky-500/15 text-sky-300",
                          t.status === "cancelled" &&
                            "border-white/15 bg-white/5 text-white/55",
                          t.status === "blocked" &&
                            "border-red-500/25 bg-red-500/15 text-red-300",
                          t.status === "transferred" &&
                            "border-violet-500/25 bg-violet-500/10 text-violet-300",
                        )}
                      >
                        {ticketStatusLabel(t.status)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2 mt-3">
                      {t.status === "valid" && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="border-red-500/30 text-red-300 h-8"
                            disabled={ticketMutation.isPending}
                            onClick={() => {
                              if (!requireReason("invalider le billet")) return;
                              ticketMutation.mutate({ ticketId: t.id, action: "invalidate" });
                            }}
                          >
                            Invalider
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="border-amber-500/30 text-amber-300 h-8"
                            disabled={ticketMutation.isPending}
                            onClick={() => {
                              if (!requireReason("bloquer le billet")) return;
                              ticketMutation.mutate({ ticketId: t.id, action: "block" });
                            }}
                          >
                            Bloquer
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="border-white/15 text-white/70 h-8"
                            disabled={ticketMutation.isPending}
                            onClick={() => {
                              if (!requireReason("réémettre le billet")) return;
                              ticketMutation.mutate({ ticketId: t.id, action: "reissue" });
                            }}
                          >
                            Réémettre
                          </Button>
                        </>
                      )}
                      {(t.status === "blocked" || t.status === "cancelled") && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="border-emerald-500/30 text-emerald-300 h-8"
                          disabled={ticketMutation.isPending}
                          onClick={() => {
                            if (!requireReason("restaurer le billet")) return;
                            ticketMutation.mutate({ ticketId: t.id, action: "restore" });
                          }}
                        >
                          Restaurer
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
                {data.tickets.length === 0 && (
                  <p className="text-white/40 text-sm">Aucun billet émis.</p>
                )}
              </div>
              {data.pdfDownloads.length > 0 && (
                <div className="mt-4">
                  <p className="text-white/40 text-xs uppercase mb-2">Téléchargements PDF</p>
                  <ul className="space-y-1 text-xs text-white/55">
                    {data.pdfDownloads.map((d) => (
                      <li key={d.id}>
                        Billet #{d.ticketId} ·{" "}
                        {new Date(d.downloadedAt).toLocaleString("fr-FR")}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Section>

            <Section title="Actions opérationnelles">
              <div className="space-y-4">
                <div>
                  <Label className="text-white/60">Motif (obligatoire pour actions sensibles)</Label>
                  <Textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Ex. paiement non reçu, abus QR, demande client…"
                    className="mt-1.5 bg-white/5 border-white/15 text-white min-h-[80px]"
                  />
                </div>

                <div className="flex flex-wrap items-end gap-2">
                  <div>
                    <Label className="text-white/60 text-xs">Nouveau statut</Label>
                    <select
                      value={statusTarget}
                      onChange={(e) => setStatusTarget(e.target.value)}
                      className="mt-1 h-10 rounded-md border border-white/15 bg-white/5 px-3 text-sm text-white block"
                    >
                      <option value="pending">pending</option>
                      <option value="paid">paid</option>
                      <option value="failed">failed</option>
                      <option value="cancelled">cancelled</option>
                      <option value="refunded">refunded</option>
                    </select>
                  </div>
                  <Button
                    type="button"
                    className="bg-[#FF6B00] hover:bg-[#FF6B00]/90 h-10"
                    disabled={statusMutation.isPending}
                    onClick={() => {
                      if (!requireReason("changer le statut")) return;
                      statusMutation.mutate(statusTarget);
                    }}
                  >
                    Appliquer le statut
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="border-white/15 text-white/80 h-10"
                    disabled={syncMutation.isPending || !order.transactionId}
                    onClick={() => syncMutation.mutate()}
                  >
                    Sync PSP (transactionId)
                  </Button>
                </div>
              </div>
            </Section>

            <Section title="Litige">
              <div className="flex flex-wrap gap-3 mb-3">
                <div>
                  <Label className="text-white/60 text-xs">Motif litige</Label>
                  <select
                    value={disputeCategory}
                    onChange={(e) => setDisputeCategory(e.target.value)}
                    className="mt-1 h-10 rounded-md border border-white/15 bg-white/5 px-3 text-sm text-white block"
                  >
                    <option value="payment">Paiement</option>
                    <option value="ticket">Billet</option>
                    <option value="fraud">Fraude</option>
                    <option value="support">Support</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 text-sm text-white/70 self-end pb-2">
                  <input
                    type="checkbox"
                    checked={escalateDispute}
                    onChange={(e) => setEscalateDispute(e.target.checked)}
                  />
                  Escalader flaggedDispute
                </label>
                <label className="flex items-center gap-2 text-sm text-white/70 self-end pb-2">
                  <input
                    type="checkbox"
                    checked={escalateFraud}
                    onChange={(e) => setEscalateFraud(e.target.checked)}
                  />
                  Escalader flaggedFraud
                </label>
              </div>
              <div className="flex flex-wrap gap-2 mb-4">
                <Button
                  type="button"
                  variant="outline"
                  className="border-amber-500/30 text-amber-300"
                  disabled={disputeMutation.isPending || order.disputeStatus === "open"}
                  onClick={() => {
                    if (!requireReason("ouvrir un litige")) return;
                    disputeMutation.mutate("open");
                  }}
                >
                  Ouvrir litige
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="border-white/15 text-white/70"
                  disabled={disputeMutation.isPending || order.disputeStatus !== "open"}
                  onClick={() => {
                    if (!requireReason("clôturer le litige")) return;
                    disputeMutation.mutate("close");
                  }}
                >
                  Clôturer litige
                </Button>
              </div>
              <ul className="space-y-2 text-sm">
                {data.disputes.map((d) => (
                  <li key={d.id} className="rounded-lg border border-white/8 px-3 py-2">
                    <p className="text-white">
                      {DISPUTE_CATEGORY_LABELS[d.category] ?? d.category} · {d.status}
                    </p>
                    <p className="text-white/55 text-xs mt-0.5">{d.reason}</p>
                    <p className="text-white/35 text-[11px] mt-1">
                      {d.openedBy} · {new Date(d.createdAt).toLocaleString("fr-FR")}
                    </p>
                  </li>
                ))}
                {data.disputes.length === 0 && (
                  <p className="text-white/40 text-sm">Aucun litige.</p>
                )}
              </ul>
            </Section>

            <Section title="Remboursements">
              <div className="flex flex-wrap items-end gap-2 mb-4">
                <div>
                  <Label className="text-white/60 text-xs">Montant (vide = total)</Label>
                  <Input
                    value={refundAmount}
                    onChange={(e) => setRefundAmount(e.target.value)}
                    placeholder={String(order.total)}
                    className="mt-1 bg-white/5 border-white/15 text-white w-40"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="border-sky-500/30 text-sky-300 h-10"
                  disabled={
                    refundMutation.isPending ||
                    order.status === "refunded" ||
                    order.refundStatus === "completed"
                  }
                  onClick={() => {
                    if (!requireReason("demander un remboursement")) return;
                    refundMutation.mutate("request");
                  }}
                >
                  Demander refund
                </Button>
                <Button
                  type="button"
                  className="bg-sky-600 hover:bg-sky-500 h-10"
                  disabled={
                    refundMutation.isPending ||
                    order.status === "refunded" ||
                    order.refundStatus === "completed"
                  }
                  onClick={() => {
                    if (!requireReason("exécuter le remboursement")) return;
                    refundMutation.mutate("complete");
                  }}
                >
                  Refund immédiat (completed)
                </Button>
              </div>
              <ul className="space-y-2 text-sm">
                {data.refunds.map((r) => (
                  <li
                    key={r.id}
                    className="rounded-lg border border-white/8 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-white">
                        {formatMoney(r.amount, r.currency)} · {r.status}
                      </p>
                      <p className="text-white/45 text-xs">{r.reason}</p>
                    </div>
                    <div className="flex gap-2">
                      {r.status === "requested" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="border-white/15 h-8"
                          disabled={refundStatusMutation.isPending}
                          onClick={() => {
                            if (!requireReason("approuver le refund")) return;
                            refundStatusMutation.mutate({
                              refundId: r.id,
                              status: "approved",
                            });
                          }}
                        >
                          Approuver
                        </Button>
                      )}
                      {(r.status === "requested" || r.status === "approved") && (
                        <Button
                          type="button"
                          size="sm"
                          className="bg-sky-600 hover:bg-sky-500 h-8"
                          disabled={refundStatusMutation.isPending}
                          onClick={() => {
                            if (!requireReason("compléter le refund")) return;
                            refundStatusMutation.mutate({
                              refundId: r.id,
                              status: "completed",
                            });
                          }}
                        >
                          Compléter
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
                {data.refunds.length === 0 && (
                  <p className="text-white/40 text-sm">Aucun remboursement.</p>
                )}
              </ul>
            </Section>

            <Section title="Notes admin">
              <Textarea
                value={displayNotes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notes internes…"
                className="bg-white/5 border-white/15 text-white min-h-[80px]"
              />
              <Button
                type="button"
                variant="outline"
                className="mt-2 border-white/15 text-white/70"
                disabled={notesMutation.isPending}
                onClick={() => notesMutation.mutate()}
              >
                Enregistrer les notes
              </Button>
            </Section>

            <Section title="Timeline">
              <ul className="space-y-2">
                {data.timeline.map((ev, idx) => (
                  <li
                    key={`${ev.at}-${idx}`}
                    className="flex gap-3 text-sm border-l border-white/10 pl-3"
                  >
                    <div className="min-w-0">
                      <p className="text-white/40 text-[11px]">
                        {new Date(ev.at).toLocaleString("fr-FR")}
                      </p>
                      <p className="text-white">{ev.label}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Section>

            <Section title="Journal admin">
              <ul className="space-y-2 text-sm">
                {data.auditLogs.map((log) => (
                  <li key={log.id} className="rounded-lg border border-white/8 px-3 py-2">
                    <p className="text-white">{log.action}</p>
                    <p className="text-white/50 text-xs mt-0.5">
                      {log.adminEmail} · {new Date(log.createdAt).toLocaleString("fr-FR")}
                    </p>
                    {log.reason && (
                      <p className="text-white/40 text-xs mt-1">Motif : {log.reason}</p>
                    )}
                  </li>
                ))}
                {data.auditLogs.length === 0 && (
                  <p className="text-white/40 text-sm">Aucune action admin enregistrée.</p>
                )}
              </ul>
            </Section>
          </>
        )}
      </AdminLayout>
    </AdminAuthGate>
  );
}
