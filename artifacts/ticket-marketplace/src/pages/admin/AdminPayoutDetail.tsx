import { useState, useRef } from "react";
import { Link, useParams } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { AdminAuthGate } from "@/components/layout/AdminAuthGate";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import {
  fetchAdminPayoutDetail,
  getAdminPayoutApiErrorMessage,
  patchPayoutDefer,
  patchPayoutFail,
  patchPayoutPay,
  patchPayoutReject,
  patchPayoutRequeue,
  postWalletAdjust,
} from "@/lib/adminPayoutsApi";
import { paymentMethodLabel } from "@/lib/labels";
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

function formatMoney(value: number) {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value);
}

const STATUS_LABELS: Record<string, string> = {
  pending: "À payer",
  deferred: "Reporté",
  paid: "Payé",
  rejected: "Refusé",
  failed: "Échoué",
  cancelled: "Annulé",
};

export default function AdminPayoutDetail() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [adjustAmount, setAdjustAmount] = useState("");
  const adjustIdempotencyRef = useRef<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["admin", "payout", id],
    queryFn: () => fetchAdminPayoutDetail(id),
    enabled: Number.isFinite(id),
    refetchOnWindowFocus: true,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "payout", id] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "payouts"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "payouts", "badges"] });
  };

  const requireReason = (label: string) => {
    if (!reason.trim()) {
      toast({
        title: "Motif requis",
        description: `Indiquez un motif pour : ${label}`,
        variant: "destructive",
      });
      return false;
    }
    return true;
  };

  const onError = (e: Error) =>
    toast({
      title: "Erreur",
      description: getAdminPayoutApiErrorMessage(e),
      variant: "destructive",
    });

  const payMutation = useMutation({
    mutationFn: () => patchPayoutPay(id, paymentReference.trim(), reason.trim() || undefined),
    onSuccess: () => {
      toast({ title: "Versement marqué payé" });
      setReason("");
      setPaymentReference("");
      invalidate();
    },
    onError,
  });

  const rejectMutation = useMutation({
    mutationFn: () => patchPayoutReject(id, reason.trim()),
    onSuccess: () => {
      toast({ title: "Versement refusé" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const deferMutation = useMutation({
    mutationFn: () => patchPayoutDefer(id, reason.trim()),
    onSuccess: () => {
      toast({ title: "Versement reporté" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const failMutation = useMutation({
    mutationFn: () => patchPayoutFail(id, reason.trim()),
    onSuccess: () => {
      toast({ title: "Versement marqué échoué" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const requeueMutation = useMutation({
    mutationFn: () => patchPayoutRequeue(id, reason.trim() || undefined),
    onSuccess: () => {
      toast({ title: "Remis en file d'attente" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const adjustMutation = useMutation({
    mutationFn: () => {
      if (!adjustIdempotencyRef.current) {
        adjustIdempotencyRef.current =
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `adj-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      }
      return postWalletAdjust(
        data!.organizer.id,
        Number(adjustAmount),
        reason.trim(),
        adjustIdempotencyRef.current,
      );
    },
    onSuccess: (res) => {
      adjustIdempotencyRef.current = null;
      toast({
        title: "Ajustement enregistré",
        description: `Nouveau solde : ${formatMoney(res.balance)} XOF`,
      });
      setAdjustAmount("");
      setReason("");
      invalidate();
    },
    onError,
  });

  const payout = data?.payout;
  const reco = data?.reconciliation;
  const actionable = payout?.status === "pending" || payout?.status === "deferred";
  const busy =
    payMutation.isPending ||
    rejectMutation.isPending ||
    deferMutation.isPending ||
    failMutation.isPending ||
    requeueMutation.isPending ||
    adjustMutation.isPending;

  return (
    <AdminAuthGate>
      <AdminLayout
        title={payout ? `Versement #${payout.id}` : "Versement"}
        subtitle={payout ? payout.legalName : "Traitement admin"}
      >
        <Link href="/adminBillet/versements">
          <span className="inline-flex items-center gap-1.5 text-sm text-white/50 hover:text-white mb-5">
            <ArrowLeft className="w-4 h-4" />
            Retour à la file
          </span>
        </Link>

        {isLoading && <p className="text-white/40 text-sm">Chargement…</p>}
        {isError && (
          <p className="text-red-300 text-sm">
            {getAdminPayoutApiErrorMessage(error)}{" "}
            <button type="button" className="underline" onClick={() => void refetch()}>
              Réessayer
            </button>
          </p>
        )}

        {payout && data && reco && (
          <>
            <Section title="Demande">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-white/40 text-xs">Organisateur</p>
                  <p className="text-white">{data.organizer.name}</p>
                  <p className="text-white/45 text-xs">{data.organizer.email}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Montant</p>
                  <p className="text-white text-lg font-semibold">
                    {formatMoney(payout.amount)} {payout.currency}
                  </p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Statut</p>
                  <p
                    className={cn(
                      "font-medium",
                      payout.status === "paid" && "text-emerald-400",
                      payout.status === "pending" && "text-amber-400",
                      payout.status === "deferred" && "text-sky-300",
                      (payout.status === "rejected" || payout.status === "failed") &&
                        "text-red-400",
                    )}
                  >
                    {STATUS_LABELS[payout.status] ?? payout.status}
                  </p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Méthode / compte</p>
                  <p className="text-white">{paymentMethodLabel(payout.payoutMethod)}</p>
                  <p className="text-white/70 text-xs font-mono mt-0.5">
                    {payout.accountName} — {payout.accountNumber}
                    {payout.bankName ? ` · ${payout.bankName}` : ""}
                  </p>
                </div>
                {payout.paymentReference && (
                  <div>
                    <p className="text-white/40 text-xs">Référence paiement</p>
                    <p className="text-white font-mono text-xs">{payout.paymentReference}</p>
                  </div>
                )}
                {(payout.rejectionReason || payout.adminNote) && (
                  <div className="sm:col-span-2">
                    <p className="text-white/40 text-xs">Note / motif</p>
                    <p className="text-white/80 text-sm">
                      {payout.rejectionReason || payout.adminNote}
                    </p>
                  </div>
                )}
              </div>
            </Section>

            <Section title="Réconciliation">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                <div className="rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                  <p className="text-white/40 text-[11px]">CA brut</p>
                  <p className="text-white font-medium">{formatMoney(reco.grossSales)}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                  <p className="text-white/40 text-[11px]">
                    Net attendu ({Math.round(reco.commissionRate * 100)}%)
                  </p>
                  <p className="text-white font-medium">{formatMoney(reco.expectedNet)}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                  <p className="text-white/40 text-[11px]">Crédité ledger</p>
                  <p className="text-white font-medium">{formatMoney(reco.saleNetCredited)}</p>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                  <p className="text-white/40 text-[11px]">Solde disponible</p>
                  <p className="text-emerald-400 font-medium">
                    {formatMoney(reco.availableBalance)}
                  </p>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                  <p className="text-white/40 text-[11px]">Ventes en attente</p>
                  <p className="text-amber-200 font-medium">
                    {formatMoney(reco.pendingSalesBalance ?? 0)}
                  </p>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                  <p className="text-white/40 text-[11px]">Hold versement</p>
                  <p className="text-amber-300 font-medium">
                    {formatMoney(reco.pendingPayoutAmount)}
                  </p>
                </div>
                <div className="rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                  <p className="text-white/40 text-[11px]">Déjà payé</p>
                  <p className="text-white font-medium">{formatMoney(reco.paidPayoutAmount)}</p>
                </div>
              </div>
            </Section>

            <Section title="Décision">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                <div>
                  <Label className="text-white/70 text-sm">Motif / note</Label>
                  <Input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="mt-1.5 bg-white/5 border-white/15 text-white rounded-xl"
                    placeholder="Motif (requis pour refus / report / échec)"
                  />
                </div>
                <div>
                  <Label className="text-white/70 text-sm">Référence paiement (MM / virement)</Label>
                  <Input
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    className="mt-1.5 bg-white/5 border-white/15 text-white rounded-xl"
                    placeholder="Ex. OM-TXN-… ou VIR-…"
                  />
                </div>
              </div>
              {actionable && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    className="bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl"
                    disabled={busy || !paymentReference.trim()}
                    onClick={() => payMutation.mutate()}
                  >
                    Marquer payé
                  </Button>
                  {payout.status === "pending" && (
                    <Button
                      variant="outline"
                      className="border-sky-500/40 text-sky-200 rounded-xl"
                      disabled={busy}
                      onClick={() => {
                        if (requireReason("report")) deferMutation.mutate();
                      }}
                    >
                      Reporter
                    </Button>
                  )}
                  {payout.status === "deferred" && (
                    <Button
                      variant="outline"
                      className="border-amber-500/40 text-amber-100 rounded-xl"
                      disabled={busy}
                      onClick={() => requeueMutation.mutate()}
                    >
                      Remettre en file
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    className="border-orange-500/40 text-orange-200 rounded-xl"
                    disabled={busy}
                    onClick={() => {
                      if (requireReason("échec")) failMutation.mutate();
                    }}
                  >
                    Échoué
                  </Button>
                  <Button
                    variant="destructive"
                    className="rounded-xl"
                    disabled={busy}
                    onClick={() => {
                      if (requireReason("refus")) rejectMutation.mutate();
                    }}
                  >
                    Refuser
                  </Button>
                </div>
              )}
            </Section>

            <Section title="Ajustement manuel">
              <p className="text-white/45 text-xs mb-3">
                Crédit (+) ou débit (−) sur le ledger. Motif obligatoire. Audité.
              </p>
              <div className="flex flex-col sm:flex-row gap-3">
                <Input
                  value={adjustAmount}
                  onChange={(e) =>
                    setAdjustAmount(e.target.value.replace(/[^\d-]/g, "").replace(/(?!^)-/g, ""))
                  }
                  placeholder="Ex. 5000 ou -2000"
                  className="sm:max-w-[180px] bg-white/5 border-white/15 text-white rounded-xl"
                />
                <Button
                  variant="outline"
                  className="border-white/20 text-white rounded-xl"
                  disabled={busy || !adjustAmount || !reason.trim()}
                  onClick={() => {
                    if (!requireReason("ajustement")) return;
                    adjustMutation.mutate();
                  }}
                >
                  Appliquer l&apos;ajustement
                </Button>
              </div>
            </Section>

            <Section title="Historique ledger">
              {!data.ledger.length ? (
                <p className="text-white/40 text-sm">Aucune écriture</p>
              ) : (
                <ul className="space-y-2">
                  {data.ledger.map((e) => (
                    <li
                      key={e.id}
                      className="text-xs flex justify-between gap-3 border-b border-white/5 pb-2"
                    >
                      <span className="text-white/70 min-w-0">
                        <span className="text-white/90">{e.entryType}</span>
                        {" · "}
                        {e.description ?? "—"}
                        <span className="block text-white/35">
                          {new Date(e.createdAt).toLocaleString("fr-FR")}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "tabular-nums shrink-0",
                          e.amount >= 0 ? "text-emerald-400" : "text-red-300",
                        )}
                      >
                        {e.amount >= 0 ? "+" : ""}
                        {formatMoney(e.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </>
        )}
      </AdminLayout>
    </AdminAuthGate>
  );
}
