import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Wallet,
  Mail,
  Upload,
  Loader2,
  CheckCircle2,
  Clock,
  XCircle,
  ShieldAlert,
  FileText,
} from "lucide-react";
import { OrganizerAuthGate } from "@/components/layout/OrganizerAuthGate";
import { OrganizerLayout } from "@/components/layout/OrganizerLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { formatCurrency } from "@/lib/format";
import { paymentMethodLabel } from "@/lib/labels";
import { cn } from "@/lib/utils";
import {
  fetchOrganizerWallet,
  fetchWalletPayouts,
  fetchWalletTransactions,
  getOrganizerWalletErrorMessage,
  resendWalletEmailVerification,
  requestWalletPayout,
  requestWalletPayoutOtp,
  cancelWalletPayout,
  submitWalletRequest,
  type OrganizerWallet,
  type WalletDocumentType,
  type WalletIdDocumentMode,
  type WalletPayoutMethod,
} from "@/lib/organizerWalletApi";
import {
  uploadWalletDocumentFile,
  validateWalletDocFile,
} from "@/lib/uploadWalletDocument";
import { IdPhotoCameraCapture, IdPhotoFileButton } from "@/components/organizer/IdPhotoCameraCapture";

const PAYOUT_OPTIONS: { value: WalletPayoutMethod; label: string }[] = [
  { value: "orange_money", label: "Orange Money" },
  { value: "mtn_momo", label: "MTN MoMo" },
  { value: "wave", label: "Wave" },
  { value: "flooz", label: "Flooz" },
  { value: "bank", label: "Compte bancaire" },
];

const inputClass =
  "bg-white/5 border-white/15 text-white placeholder:text-white/35 rounded-xl focus-visible:ring-[#FF6B00]/40";
const labelClass = "text-white/70 text-sm";

function ledgerTypeLabel(type: string) {
  const map: Record<string, string> = {
    sale_pending: "Vente en attente (événement)",
    sale_net: "Vente disponible",
    payout_hold: "Versement (en attente)",
    payout_release: "Versement annulé",
    adjustment: "Ajustement",
  };
  return map[type] ?? type;
}

function payoutStatusLabel(status: string) {
  const map: Record<string, string> = {
    pending: "En attente",
    deferred: "En cours de traitement",
    cancelled: "Annulé",
    paid: "Payé",
    rejected: "Refusé",
    failed: "Échoué",
  };
  return map[status] ?? status;
}

function ApprovedWalletPanel({
  wallet,
  minPayoutAmount,
  pendingPayoutId,
  pendingPayoutAmount,
  pendingPayoutStatus,
  onChanged,
}: {
  wallet: OrganizerWallet;
  minPayoutAmount: number;
  pendingPayoutId: number | null;
  pendingPayoutAmount: number;
  pendingPayoutStatus?: string | null;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [amount, setAmount] = useState("");
  const [otp, setOtp] = useState("");
  const [otpStep, setOtpStep] = useState(false);
  const [otpHint, setOtpHint] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const txQuery = useQuery({
    queryKey: ["organizer", "wallet", "transactions"],
    queryFn: fetchWalletTransactions,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  const payoutsQuery = useQuery({
    queryKey: ["organizer", "wallet", "payouts"],
    queryFn: fetchWalletPayouts,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  const otpMutation = useMutation({
    mutationFn: (value: number) => requestWalletPayoutOtp(value),
    onSuccess: (res) => {
      setOtpStep(true);
      setOtp("");
      setOtpHint(
        res.debugCode
          ? `Code (dev) : ${res.debugCode}`
          : `Code envoyé à ${res.maskedEmail}`,
      );
      toast({ title: "Code envoyé", description: res.message });
    },
    onError: (e: Error) =>
      toast({
        title: "Erreur",
        description: getOrganizerWalletErrorMessage(e),
        variant: "destructive",
      }),
  });

  const payoutMutation = useMutation({
    mutationFn: ({ value, code }: { value: number; code: string }) =>
      requestWalletPayout(value, code),
    onSuccess: (res) => {
      toast({ title: "Demande envoyée", description: res.message });
      setAmount("");
      setOtp("");
      setOtpStep(false);
      setOtpHint(null);
      queryClient.setQueryData(
        ["organizer", "wallet", "transactions"],
        (prev: { balance?: number; currency?: string; transactions?: unknown[] } | undefined) =>
          prev
            ? { ...prev, balance: res.balance }
            : { balance: res.balance, currency: "XOF", transactions: [] },
      );
      void queryClient.invalidateQueries({ queryKey: ["organizer", "wallet"] });
      void queryClient.invalidateQueries({ queryKey: ["organizer", "wallet", "transactions"] });
      void queryClient.invalidateQueries({ queryKey: ["organizer", "wallet", "payouts"] });
      onChanged();
    },
    onError: (e: Error) =>
      toast({
        title: "Erreur",
        description: getOrganizerWalletErrorMessage(e),
        variant: "destructive",
      }),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: number) => cancelWalletPayout(id),
    onSuccess: (res) => {
      toast({ title: "Annulé", description: res.message });
      void queryClient.invalidateQueries({ queryKey: ["organizer", "wallet"] });
      void queryClient.invalidateQueries({ queryKey: ["organizer", "wallet", "transactions"] });
      void queryClient.invalidateQueries({ queryKey: ["organizer", "wallet", "payouts"] });
      onChanged();
    },
    onError: (e: Error) =>
      toast({
        title: "Erreur",
        description: getOrganizerWalletErrorMessage(e),
        variant: "destructive",
      }),
  });

  const balance =
    txQuery.data?.availableBalance ?? txQuery.data?.balance ?? wallet.availableBalance;
  const pendingSales =
    txQuery.data?.pendingBalance ?? wallet.pendingBalance ?? 0;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-5 md:p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#FF6B00]/15 border border-[#FF6B00]/30 flex items-center justify-center">
            <Wallet className="w-5 h-5 text-[#FF6B00]" />
          </div>
          <div>
            <h2 className="text-white font-semibold">Portefeuille actif</h2>
            <p className="text-white/50 text-sm">
              Les ventes restent en attente jusqu&apos;à la fin de l&apos;événement
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-white/10 bg-black/20 px-4 py-3">
            <p className="text-white/40 text-[11px] uppercase tracking-wide">
              Solde disponible
            </p>
            <p className="text-white text-xl font-semibold mt-1">
              {formatCurrency(balance)}
            </p>
          </div>
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-3">
            <p className="text-white/40 text-[11px] uppercase tracking-wide">
              Solde en attente
            </p>
            <p className="text-amber-200 text-xl font-semibold mt-1">
              {formatCurrency(pendingSales)}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/20 px-4 py-3">
            <p className="text-white/40 text-[11px] uppercase tracking-wide">CA brut</p>
            <p className="text-white text-xl font-semibold mt-1">
              {formatCurrency(wallet.grossRevenue)}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/20 px-4 py-3">
            <p className="text-white/40 text-[11px] uppercase tracking-wide">Commission</p>
            <p className="text-white text-xl font-semibold mt-1">
              {Math.round(wallet.commissionRate * 100)} %
            </p>
          </div>
        </div>
        <div className="text-sm text-white/55 space-y-1">
          <p>
            Titulaire : <span className="text-white/85">{wallet.legalName}</span>
          </p>
          <p>
            Paiement :{" "}
            <span className="text-white/85">
              {paymentMethodLabel(wallet.payoutMethod)} — {wallet.accountName} (
              {wallet.accountNumber})
            </span>
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-4">
        <h2 className="text-white font-semibold text-sm">Demander un versement</h2>
        <p className="text-white/45 text-xs">
          Minimum {formatCurrency(minPayoutAmount)} sur le solde disponible. Confirmation OTP
          obligatoire. Une seule demande en attente à la fois.
        </p>
        {pendingPayoutId ? (
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-sm text-amber-100 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
            <span>
              {pendingPayoutStatus === "deferred"
                ? "Traitement admin en cours"
                : "Demande en cours"}
              {" : "}
              {formatCurrency(pendingPayoutAmount)}
            </span>
            {pendingPayoutStatus !== "deferred" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="border-amber-500/40 text-amber-50 rounded-xl"
                disabled={cancelMutation.isPending}
                onClick={() => cancelMutation.mutate(pendingPayoutId)}
              >
                {cancelMutation.isPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : null}
                Annuler la demande
              </Button>
            )}
          </div>
        ) : !otpStep ? (
          <form
            className="flex flex-col sm:flex-row gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const value = Number(amount);
              if (!Number.isInteger(value) || value <= 0) {
                toast({
                  title: "Montant invalide",
                  description: "Saisissez un montant entier en XOF.",
                  variant: "destructive",
                });
                return;
              }
              otpMutation.mutate(value);
            }}
          >
            <Input
              type="number"
              min={minPayoutAmount}
              step={1}
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))}
              placeholder={`Ex. ${minPayoutAmount}`}
              className={cn("sm:max-w-xs", inputClass)}
              required
            />
            <Button
              type="submit"
              variant="accent"
              className="rounded-xl"
              disabled={otpMutation.isPending || balance < minPayoutAmount}
            >
              {otpMutation.isPending ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Wallet className="w-4 h-4 mr-2" />
              )}
              Recevoir le code OTP
            </Button>
          </form>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const value = Number(amount);
              if (!/^\d{6}$/.test(otp.trim())) {
                toast({
                  title: "OTP invalide",
                  description: "Saisissez le code à 6 chiffres reçu par e-mail.",
                  variant: "destructive",
                });
                return;
              }
              payoutMutation.mutate({ value, code: otp.trim() });
            }}
          >
            <p className="text-white/55 text-xs">
              Montant : <span className="text-white/85">{formatCurrency(Number(amount) || 0)}</span>
              {otpHint ? ` · ${otpHint}` : null}
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <Input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/[^\d]/g, "").slice(0, 6))}
                placeholder="Code à 6 chiffres"
                className={cn("sm:max-w-xs tracking-[0.3em]", inputClass)}
                required
              />
              <Button
                type="submit"
                variant="accent"
                className="rounded-xl"
                disabled={payoutMutation.isPending}
              >
                {payoutMutation.isPending ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Wallet className="w-4 h-4 mr-2" />
                )}
                Confirmer le versement
              </Button>
              <Button
                type="button"
                variant="outline"
                className="rounded-xl border-white/20 text-white/80"
                disabled={otpMutation.isPending || payoutMutation.isPending}
                onClick={() => {
                  setOtpStep(false);
                  setOtp("");
                  setOtpHint(null);
                }}
              >
                Retour
              </Button>
            </div>
          </form>
        )}
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <h2 className="text-white font-semibold text-sm mb-3">Historique</h2>
        {txQuery.isLoading ? (
          <p className="text-white/40 text-sm">Chargement…</p>
        ) : !txQuery.data?.transactions.length ? (
          <p className="text-white/40 text-sm">Aucune opération pour le moment.</p>
        ) : (
          <ul className="divide-y divide-white/5">
            {txQuery.data.transactions.map((tx) => (
              <li key={tx.id} className="py-2.5 flex items-start justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="text-white/85">{ledgerTypeLabel(tx.entryType)}</p>
                  <p className="text-white/40 text-xs truncate">
                    {tx.description ?? "—"} ·{" "}
                    {new Date(tx.createdAt).toLocaleString("fr-FR")}
                  </p>
                </div>
                <span
                  className={cn(
                    "font-medium tabular-nums shrink-0",
                    tx.amount >= 0 ? "text-emerald-400" : "text-red-300",
                  )}
                >
                  {tx.amount >= 0 ? "+" : ""}
                  {formatCurrency(tx.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <h2 className="text-white font-semibold text-sm mb-3">Versements</h2>
        {payoutsQuery.isLoading ? (
          <p className="text-white/40 text-sm">Chargement…</p>
        ) : !payoutsQuery.data?.payouts.length ? (
          <p className="text-white/40 text-sm">Aucune demande de versement.</p>
        ) : (
          <ul className="divide-y divide-white/5">
            {payoutsQuery.data.payouts.map((p) => (
              <li key={p.id} className="py-2.5 flex items-start justify-between gap-3 text-sm">
                <div>
                  <p className="text-white/85">
                    {formatCurrency(p.amount)} · {payoutStatusLabel(p.status)}
                  </p>
                  <p className="text-white/40 text-xs">
                    {paymentMethodLabel(p.payoutMethod)} ·{" "}
                    {new Date(p.requestedAt).toLocaleString("fr-FR")}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function statusBanner(status: string) {
  if (status === "pending") {
    return {
      icon: Clock,
      title: "Demande en cours d'examen",
      desc: "L'administration vérifie vos documents. Vous serez notifié une fois la décision prise.",
      className: "border-amber-500/30 bg-amber-500/10 text-amber-100",
    };
  }
  if (status === "rejected") {
    return {
      icon: XCircle,
      title: "Demande refusée",
      desc: "Corrigez les informations indiquées et soumettez une nouvelle demande.",
      className: "border-red-500/30 bg-red-500/10 text-red-100",
    };
  }
  if (status === "suspended") {
    return {
      icon: ShieldAlert,
      title: "Portefeuille suspendu",
      desc: "Contactez le support ou attendez la réactivation par l'administration.",
      className: "border-orange-500/30 bg-orange-500/10 text-orange-100",
    };
  }
  return null;
}

function DocUploadField({
  label,
  hint,
  fileName,
  uploading,
  accept,
  acceptHint,
  onPick,
}: {
  label: string;
  hint: string;
  fileName: string | null;
  uploading: boolean;
  accept: string;
  acceptHint: string;
  onPick: (file: File) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div>
      <Label className={labelClass}>{label}</Label>
      <p className="text-white/40 text-xs mt-1 mb-2">{hint}</p>
      <button
        type="button"
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
        className={cn(
          "w-full flex items-center gap-3 rounded-xl border border-dashed px-4 py-3 text-left transition-colors",
          fileName
            ? "border-emerald-500/35 bg-emerald-500/10"
            : "border-white/20 bg-white/5 hover:bg-white/8",
        )}
      >
        {uploading ? (
          <Loader2 className="w-4 h-4 text-[#FF6B00] animate-spin shrink-0" />
        ) : fileName ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
        ) : (
          <Upload className="w-4 h-4 text-white/50 shrink-0" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-white truncate">
            {fileName ?? "Choisir un fichier"}
          </span>
          <span className="block text-[11px] text-white/40">{acceptHint}</span>
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onPick(file);
          e.target.value = "";
        }}
      />
    </div>
  );
}

export default function OrganizerWallet() {
  const { toast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const formSeededRef = useRef(false);

  const { data, isLoading, isError, error, refetch, dataUpdatedAt, isFetching } = useQuery({
    queryKey: ["organizer", "wallet"],
    queryFn: fetchOrganizerWallet,
    refetchOnWindowFocus: true,
    // Poll pendant l'attente admin ou si l'e-mail n'est pas encore vérifié
    refetchInterval: (query) => {
      const d = query.state.data;
      if (!d) return false;
      if (!d.emailVerified) return 15_000;
      if (d.wallet?.status === "pending") return 20_000;
      if (d.canAccess) return 60_000; // solde dynamique
      return false;
    },
  });

  const [legalName, setLegalName] = useState("");
  const [documentType, setDocumentType] = useState<WalletDocumentType>("id_card");
  const [idDocumentMode, setIdDocumentMode] = useState<WalletIdDocumentMode>("photos");
  const [idFrontPath, setIdFrontPath] = useState<string | null>(null);
  const [idFrontName, setIdFrontName] = useState<string | null>(null);
  const [idFrontPreview, setIdFrontPreview] = useState<string | null>(null);
  const [idBackPath, setIdBackPath] = useState<string | null>(null);
  const [idBackName, setIdBackName] = useState<string | null>(null);
  const [idBackPreview, setIdBackPreview] = useState<string | null>(null);
  const [idScanPath, setIdScanPath] = useState<string | null>(null);
  const [idScanName, setIdScanName] = useState<string | null>(null);
  const [companyPath, setCompanyPath] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState<string | null>(null);
  const [uploadingKind, setUploadingKind] = useState<string | null>(null);
  const [payoutMethod, setPayoutMethod] = useState<WalletPayoutMethod>("orange_money");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [bankName, setBankName] = useState("");

  const wallet = data?.wallet ?? null;
  const emailVerified = data?.emailVerified ?? false;
  const canAccess = data?.canAccess ?? false;
  const showForm =
    !wallet || wallet.status === "rejected" || wallet.status === "none";

  // Préremplir le formulaire depuis le profil / la dernière demande (données live)
  useEffect(() => {
    if (!data || !showForm) return;
    if (formSeededRef.current && wallet?.status !== "rejected") return;

    if (wallet && (wallet.status === "rejected" || wallet.status === "none")) {
      setLegalName(wallet.legalName);
      setDocumentType(
        wallet.documentType === "company" ? "company" : "id_card",
      );
      setIdDocumentMode(
        wallet.idDocumentMode === "pdf"
          ? "pdf"
          : wallet.idDocumentMode === "photos"
            ? "photos"
            : "images",
      );
      setPayoutMethod(wallet.payoutMethod);
      setAccountName(wallet.accountName);
      setAccountNumber(wallet.accountNumber);
      setBankName(wallet.bankName ?? "");
      // Documents à re-joindre après refus
      setIdFrontPath(null);
      setIdFrontName(null);
      setIdFrontPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setIdBackPath(null);
      setIdBackName(null);
      setIdBackPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setIdScanPath(null);
      setIdScanName(null);
      setCompanyPath(null);
      setCompanyName(null);
      formSeededRef.current = true;
      return;
    }

    if (!wallet && user) {
      setLegalName((prev) => prev || user.name);
      setAccountName((prev) => prev || user.name);
      formSeededRef.current = true;
    }
  }, [data, showForm, wallet, user]);

  // Reset seed si une nouvelle demande passe en pending (formulaire masqué)
  useEffect(() => {
    if (wallet?.status === "pending" || wallet?.status === "approved") {
      formSeededRef.current = false;
    }
  }, [wallet?.status]);

  const resendMutation = useMutation({
    mutationFn: resendWalletEmailVerification,
    onSuccess: (res) => {
      toast({ title: "E-mail", description: res.message });
      void queryClient.invalidateQueries({ queryKey: ["organizer", "wallet"] });
    },
    onError: (e: Error) =>
      toast({
        title: "Erreur",
        description: getOrganizerWalletErrorMessage(e),
        variant: "destructive",
      }),
  });

  const submitMutation = useMutation({
    mutationFn: () =>
      submitWalletRequest({
        legalName: legalName.trim(),
        documentType,
        idDocumentMode:
          documentType === "id_card"
            ? idDocumentMode === "pdf"
              ? "pdf"
              : idDocumentMode === "images"
                ? "images"
                : "photos"
            : undefined,
        idDocumentFrontPath:
          documentType === "id_card"
            ? idDocumentMode === "pdf"
              ? idScanPath ?? undefined
              : idFrontPath ?? undefined
            : undefined,
        idDocumentBackPath:
          documentType === "id_card" && idDocumentMode === "photos"
            ? idBackPath ?? undefined
            : undefined,
        companyDocumentPath: documentType === "company" ? companyPath ?? undefined : undefined,
        payoutMethod,
        accountName: accountName.trim(),
        accountNumber: accountNumber.trim(),
        bankName: payoutMethod === "bank" ? bankName.trim() : undefined,
      }),
    onSuccess: (res) => {
      toast({ title: "Demande envoyée", description: res.message });
      queryClient.setQueryData(["organizer", "wallet"], (prev: unknown) => {
        const previous = prev as
          | {
              emailVerified?: boolean;
              email?: string;
              canAccess?: boolean;
              canSubmit?: boolean;
            }
          | undefined;
        return {
          wallet: res.wallet,
          emailVerified: previous?.emailVerified ?? true,
          email: previous?.email ?? data?.email ?? "",
          canAccess: false,
          canSubmit: false,
        };
      });
      void queryClient.invalidateQueries({ queryKey: ["organizer", "wallet"] });
    },
    onError: (e: Error) =>
      toast({
        title: "Erreur",
        description: getOrganizerWalletErrorMessage(e),
        variant: "destructive",
      }),
  });

  const idFrontPreviewRef = useRef<string | null>(null);
  const idBackPreviewRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (idFrontPreviewRef.current) URL.revokeObjectURL(idFrontPreviewRef.current);
      if (idBackPreviewRef.current) URL.revokeObjectURL(idBackPreviewRef.current);
    };
  }, []);

  const clearIdFront = () => {
    setIdFrontPath(null);
    setIdFrontName(null);
    setIdFrontPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      idFrontPreviewRef.current = null;
      return null;
    });
  };

  const clearIdBack = () => {
    setIdBackPath(null);
    setIdBackName(null);
    setIdBackPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      idBackPreviewRef.current = null;
      return null;
    });
  };

  const captureIdPhoto = async (
    file: File,
    kind: "id_front" | "id_back",
  ) => {
    const err = validateWalletDocFile(file, "image");
    if (err) {
      toast({ title: "Photo invalide", description: err, variant: "destructive" });
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    if (kind === "id_front") {
      setIdFrontPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        idFrontPreviewRef.current = objectUrl;
        return objectUrl;
      });
      setIdFrontName(file.name);
    } else {
      setIdBackPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        idBackPreviewRef.current = objectUrl;
        return objectUrl;
      });
      setIdBackName(file.name);
    }

    setUploadingKind(kind);
    try {
      const path = await uploadWalletDocumentFile(file, kind);
      if (kind === "id_front") setIdFrontPath(path);
      else setIdBackPath(path);
      toast({ title: "Photo enregistrée" });
    } catch (e) {
      if (kind === "id_front") clearIdFront();
      else clearIdBack();
      toast({
        title: "Échec de l'envoi",
        description: e instanceof Error ? e.message : "Réessayez",
        variant: "destructive",
      });
    } finally {
      setUploadingKind(null);
    }
  };

  const uploadDoc = async (
    file: File,
    kind: "id_scan" | "company",
    setPath: (p: string) => void,
    setName: (n: string) => void,
  ) => {
    const err = validateWalletDocFile(file, "pdf");
    if (err) {
      toast({ title: "Fichier invalide", description: err, variant: "destructive" });
      return;
    }
    setUploadingKind(kind);
    try {
      const path = await uploadWalletDocumentFile(file, kind);
      setPath(path);
      setName(file.name);
      toast({ title: "Document ajouté" });
    } catch (e) {
      toast({
        title: "Échec de l'upload",
        description: e instanceof Error ? e.message : "Réessayez",
        variant: "destructive",
      });
    } finally {
      setUploadingKind(null);
    }
  };

  const banner = wallet ? statusBanner(wallet.status) : null;

  return (
    <OrganizerAuthGate>
      <OrganizerLayout
        title="Portefeuille"
        subtitle="Demandez l'accès pour suivre vos revenus et recevoir vos paiements"
        actions={
          data && !isLoading ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-white/15 text-white/70 hover:bg-white/10 rounded-xl"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              {isFetching ? (
                <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />
              ) : null}
              Actualiser
              {dataUpdatedAt > 0 && (
                <span className="ml-2 text-[10px] text-white/35 font-normal">
                  {new Date(dataUpdatedAt).toLocaleTimeString("fr-FR")}
                </span>
              )}
            </Button>
          ) : undefined
        }
      >
        {isLoading && (
          <div className="flex items-center gap-2 text-white/50 text-sm py-12 justify-center">
            <Loader2 className="w-4 h-4 animate-spin" />
            Chargement…
          </div>
        )}

        {isError && (
          <div className="rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {getOrganizerWalletErrorMessage(error)}
            <Button
              variant="outline"
              size="sm"
              className="mt-3 border-white/20 text-white"
              onClick={() => void refetch()}
            >
              Réessayer
            </Button>
          </div>
        )}

        {!isLoading && !isError && data && (
          <div className="space-y-6">
            {/* E-mail vérifié */}
            <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div
                    className={cn(
                      "w-10 h-10 rounded-xl flex items-center justify-center border shrink-0",
                      emailVerified
                        ? "bg-emerald-500/15 border-emerald-500/30"
                        : "bg-amber-500/15 border-amber-500/30",
                    )}
                  >
                    <Mail
                      className={cn(
                        "w-5 h-5",
                        emailVerified ? "text-emerald-400" : "text-amber-300",
                      )}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-white text-sm font-medium">E-mail vérifié</p>
                    <p className="text-white/50 text-xs truncate">{data.email}</p>
                  </div>
                </div>
                {emailVerified ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-400 text-xs font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Validé
                  </span>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-amber-500/40 text-amber-100 hover:bg-amber-500/10 rounded-xl"
                    disabled={resendMutation.isPending}
                    onClick={() => resendMutation.mutate()}
                  >
                    {resendMutation.isPending ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <Mail className="w-4 h-4 mr-2" />
                    )}
                    Relancer la vérification
                  </Button>
                )}
              </div>
            </section>

            {banner && (
              <div className={cn("rounded-2xl border px-4 py-3", banner.className)}>
                <div className="flex gap-3">
                  <banner.icon className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium text-sm">{banner.title}</p>
                    <p className="text-sm opacity-80 mt-0.5">{banner.desc}</p>
                    {wallet?.rejectionReason && (
                      <p className="text-sm mt-2 opacity-90">
                        Motif : {wallet.rejectionReason}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {canAccess && wallet && (
              <ApprovedWalletPanel
                wallet={wallet}
                minPayoutAmount={data.minPayoutAmount ?? 5000}
                pendingPayoutId={data.pendingPayoutId ?? null}
                pendingPayoutAmount={data.pendingPayoutAmount ?? 0}
                pendingPayoutStatus={data.pendingPayoutStatus ?? null}
                onChanged={() => {
                  void queryClient.invalidateQueries({ queryKey: ["organizer", "wallet"] });
                }}
              />
            )}

            {wallet && wallet.status === "pending" && (
              <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                <h2 className="text-white font-medium text-sm mb-3 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#FF6B00]" />
                  Récapitulatif de votre demande
                </h2>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-white/40 text-xs">Nom / raison sociale</dt>
                    <dd className="text-white mt-0.5">{wallet.legalName}</dd>
                  </div>
                  <div>
                    <dt className="text-white/40 text-xs">Méthode</dt>
                    <dd className="text-white mt-0.5">
                      {paymentMethodLabel(wallet.payoutMethod)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-white/40 text-xs">Compte</dt>
                    <dd className="text-white mt-0.5">
                      {wallet.accountName} — {wallet.accountNumber}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-white/40 text-xs">Soumise le</dt>
                    <dd className="text-white mt-0.5">
                      {new Date(wallet.submittedAt).toLocaleString("fr-FR")}
                    </dd>
                  </div>
                </dl>
              </section>
            )}

            {showForm && (
              <form
                className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 md:p-6 space-y-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!emailVerified) {
                    toast({
                      title: "E-mail requis",
                      description: "Vérifiez votre e-mail avant de soumettre la demande.",
                      variant: "destructive",
                    });
                    return;
                  }
                  submitMutation.mutate();
                }}
              >
                <div>
                  <h2 className="text-white font-semibold">Demande d&apos;accès au portefeuille</h2>
                  <p className="text-white/50 text-sm mt-1">
                    Remplissez le formulaire. L&apos;administration validera manuellement vos
                    informations.
                  </p>
                </div>

                <div>
                  <Label htmlFor="legalName" className={labelClass}>
                    Nom complet / raison sociale
                  </Label>
                  <Input
                    id="legalName"
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    className={cn("mt-1.5", inputClass)}
                    placeholder="Ex. Kouassi Jean ou SARL Events CI"
                    required
                  />
                </div>

                <div>
                  <Label className={labelClass}>Type de document</Label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(
                      [
                        { value: "id_card" as const, label: "Pièce d'identité" },
                        { value: "company" as const, label: "Document d'entreprise" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setDocumentType(opt.value)}
                        className={cn(
                          "px-3 py-2 rounded-xl text-sm border transition-colors",
                          documentType === opt.value
                            ? "bg-[#FF6B00]/20 border-[#FF6B00]/40 text-[#FF6B00]"
                            : "border-white/15 text-white/60 hover:bg-white/5",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {documentType === "id_card" ? (
                  <div className="space-y-4">
                    <div>
                      <Label className={labelClass}>Méthode pour la pièce d&apos;identité</Label>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(
                          [
                            {
                              value: "photos" as const,
                              label: "Caméra recto / verso",
                            },
                            {
                              value: "images" as const,
                              label: "Joindre images (JPG, PNG…)",
                            },
                            {
                              value: "pdf" as const,
                              label: "PDF scanné",
                            },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              setIdDocumentMode(opt.value);
                              clearIdFront();
                              clearIdBack();
                              setIdScanPath(null);
                              setIdScanName(null);
                            }}
                            className={cn(
                              "px-3 py-2 rounded-xl text-sm border transition-colors",
                              idDocumentMode === opt.value
                                ? "bg-[#FF6B00]/20 border-[#FF6B00]/40 text-[#FF6B00]"
                                : "border-white/15 text-white/60 hover:bg-white/5",
                            )}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {idDocumentMode === "photos" ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <IdPhotoCameraCapture
                          label="Recto"
                          hint="Appuyez pour ouvrir la caméra"
                          side="recto"
                          labelClass={labelClass}
                          previewUrl={idFrontPreview}
                          fileLabel={idFrontName}
                          uploading={uploadingKind === "id_front"}
                          onCapture={(file) => void captureIdPhoto(file, "id_front")}
                          onClear={clearIdFront}
                        />
                        <IdPhotoCameraCapture
                          label="Verso"
                          hint="Appuyez pour ouvrir la caméra"
                          side="verso"
                          labelClass={labelClass}
                          previewUrl={idBackPreview}
                          fileLabel={idBackName}
                          uploading={uploadingKind === "id_back"}
                          onCapture={(file) => void captureIdPhoto(file, "id_back")}
                          onClear={clearIdBack}
                        />
                      </div>
                    ) : idDocumentMode === "images" ? (
                      <IdPhotoFileButton
                        label="Image de la pièce"
                        hint="Joignez une seule image (JPG, PNG ou WebP)"
                        labelClass={labelClass}
                        previewUrl={idFrontPreview}
                        fileLabel={idFrontName}
                        uploading={uploadingKind === "id_front"}
                        onPick={(file) => void captureIdPhoto(file, "id_front")}
                        onClear={clearIdFront}
                      />
                    ) : (
                      <DocUploadField
                        label="Pièce d'identité scannée (PDF)"
                        hint="Un seul fichier PDF contenant le recto et le verso"
                        accept="application/pdf"
                        acceptHint="PDF uniquement — max 10 Mo"
                        fileName={idScanName}
                        uploading={uploadingKind === "id_scan"}
                        onPick={(f) =>
                          void uploadDoc(f, "id_scan", setIdScanPath, setIdScanName)
                        }
                      />
                    )}
                  </div>
                ) : (
                  <DocUploadField
                    label="Document d'entreprise"
                    hint="PDF (RCCM, statut, etc.)"
                    accept="application/pdf"
                    acceptHint="PDF uniquement — max 10 Mo"
                    fileName={companyName}
                    uploading={uploadingKind === "company"}
                    onPick={(f) =>
                      void uploadDoc(f, "company", setCompanyPath, setCompanyName)
                    }
                  />
                )}

                <div>
                  <Label className={labelClass}>Informations bancaires / Mobile Money</Label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {PAYOUT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setPayoutMethod(opt.value)}
                        className={cn(
                          "px-3 py-2 rounded-xl text-sm border transition-colors",
                          payoutMethod === opt.value
                            ? "bg-[#FF6B00]/20 border-[#FF6B00]/40 text-[#FF6B00]"
                            : "border-white/15 text-white/60 hover:bg-white/5",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                    <div>
                      <Label htmlFor="accountName" className={labelClass}>
                        Nom du titulaire
                      </Label>
                      <Input
                        id="accountName"
                        value={accountName}
                        onChange={(e) => setAccountName(e.target.value)}
                        className={cn("mt-1.5", inputClass)}
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="accountNumber" className={labelClass}>
                        {payoutMethod === "bank" ? "IBAN / N° de compte" : "N° de téléphone"}
                      </Label>
                      <Input
                        id="accountNumber"
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                        className={cn("mt-1.5", inputClass)}
                        placeholder={payoutMethod === "bank" ? "CI…" : "+225…"}
                        required
                      />
                    </div>
                    {payoutMethod === "bank" && (
                      <div className="sm:col-span-2">
                        <Label htmlFor="bankName" className={labelClass}>
                          Nom de la banque
                        </Label>
                        <Input
                          id="bankName"
                          value={bankName}
                          onChange={(e) => setBankName(e.target.value)}
                          className={cn("mt-1.5", inputClass)}
                          required
                        />
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white/55">
                  Vérification manuelle par l&apos;administration : après envoi, votre demande
                  passera en examen. L&apos;accès au portefeuille ne sera ouvert qu&apos;après
                  validation.
                </div>

                <Button
                  type="submit"
                  variant="accent"
                  className="rounded-xl w-full sm:w-auto"
                  disabled={
                    submitMutation.isPending ||
                    !!uploadingKind ||
                    !emailVerified
                  }
                >
                  {submitMutation.isPending ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <Wallet className="w-4 h-4 mr-2" />
                  )}
                  Soumettre la demande
                </Button>
              </form>
            )}
          </div>
        )}
      </OrganizerLayout>
    </OrganizerAuthGate>
  );
}
