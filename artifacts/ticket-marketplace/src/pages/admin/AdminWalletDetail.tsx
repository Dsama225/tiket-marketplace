import { useState } from "react";
import { Link, useParams } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink, FileText } from "lucide-react";
import { AdminAuthGate } from "@/components/layout/AdminAuthGate";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import {
  fetchAdminWalletDetail,
  getAdminWalletApiErrorMessage,
  patchWalletValidation,
} from "@/lib/adminWalletsApi";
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

function DocLink({ label, url }: { label: string; url: string | null }) {
  if (!url) {
    return (
      <p className="text-sm text-white/40">
        {label} : <span className="text-white/25">non fourni</span>
      </p>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-2 text-sm text-[#FF6B00] hover:underline"
    >
      <FileText className="w-4 h-4" />
      {label}
      <ExternalLink className="w-3 h-3 opacity-60" />
    </a>
  );
}

export default function AdminWalletDetail() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["admin", "wallet", id],
    queryFn: () => fetchAdminWalletDetail(id),
    enabled: Number.isFinite(id),
    refetchOnWindowFocus: true,
    refetchInterval: (q) =>
      q.state.data?.wallet?.status === "pending" ? 20_000 : false,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "wallet", id] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "wallets"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "wallets", "badges"] });
    // L'organisateur voit le changement au prochain poll / focus
    void queryClient.invalidateQueries({ queryKey: ["organizer", "wallet"] });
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
      description: getAdminWalletApiErrorMessage(e),
      variant: "destructive",
    });

  const validationMutation = useMutation({
    mutationFn: (status: "pending" | "approved" | "rejected" | "suspended") =>
      patchWalletValidation(id, status, reason.trim() || undefined),
    onSuccess: () => {
      toast({ title: "Statut mis à jour" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const wallet = data?.wallet;
  const organizer = data?.organizer;

  return (
    <AdminAuthGate>
      <AdminLayout
        title={wallet ? `Portefeuille #${wallet.id}` : "Portefeuille"}
        subtitle={wallet ? wallet.legalName : "Examen KYC"}
      >
        <Link href="/adminBillet/portefeuilles">
          <span className="inline-flex items-center gap-1.5 text-sm text-white/50 hover:text-white mb-5">
            <ArrowLeft className="w-4 h-4" />
            Retour à la liste
          </span>
        </Link>

        {isLoading && <p className="text-white/40 text-sm">Chargement…</p>}
        {isError && (
          <p className="text-red-300 text-sm">
            {getAdminWalletApiErrorMessage(error)}{" "}
            <button type="button" className="underline" onClick={() => void refetch()}>
              Réessayer
            </button>
          </p>
        )}

        {wallet && organizer && (
          <>
            <Section title="Organisateur">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-white/40 text-xs">Nom</p>
                  <p className="text-white">{organizer.name}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">E-mail</p>
                  <p className="text-white">{organizer.email}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Téléphone</p>
                  <p className="text-white">{organizer.phone}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Statut organisateur</p>
                  <p className="text-white">{organizer.organizerStatus ?? "—"}</p>
                </div>
                <div>
                  <Link href={`/adminBillet/organisateurs/${organizer.id}`}>
                    <span className="text-[#FF6B00] text-xs hover:underline">
                      Voir la fiche organisateur →
                    </span>
                  </Link>
                </div>
              </div>
            </Section>

            <Section title="Demande KYC">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm mb-4">
                <div>
                  <p className="text-white/40 text-xs">Raison sociale</p>
                  <p className="text-white">{wallet.legalName}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Statut</p>
                  <p
                    className={cn(
                      "font-medium",
                      wallet.status === "approved" && "text-emerald-400",
                      wallet.status === "pending" && "text-amber-400",
                      wallet.status === "rejected" && "text-red-400",
                      wallet.status === "suspended" && "text-orange-300",
                    )}
                  >
                    {wallet.status === "approved"
                      ? "Approuvé"
                      : wallet.status === "pending"
                        ? "En attente"
                        : wallet.status === "rejected"
                          ? "Refusé"
                          : wallet.status === "suspended"
                            ? "Suspendu"
                            : wallet.status}
                  </p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Type de document</p>
                  <p className="text-white">
                    {wallet.documentType === "company"
                      ? "Document d'entreprise"
                      : "Pièce d'identité"}
                  </p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">E-mail vérifié à la soumission</p>
                  <p className="text-white">
                    {wallet.emailVerifiedAtSubmit ? "Oui" : "Non"}
                  </p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Méthode de paiement</p>
                  <p className="text-white">{paymentMethodLabel(wallet.payoutMethod)}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Titulaire</p>
                  <p className="text-white">{wallet.accountName}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">N° compte / téléphone</p>
                  <p className="text-white font-mono text-xs">{wallet.accountNumber}</p>
                </div>
                {wallet.bankName && (
                  <div>
                    <p className="text-white/40 text-xs">Banque</p>
                    <p className="text-white">{wallet.bankName}</p>
                  </div>
                )}
                <div>
                  <p className="text-white/40 text-xs">Soumise le</p>
                  <p className="text-white">
                    {new Date(wallet.submittedAt).toLocaleString("fr-FR")}
                  </p>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-white/10">
                <p className="text-white/40 text-xs mb-2">Documents (liens signés 1 h)</p>
                {wallet.documentType === "id_card" && !wallet.documents.idBackUrl ? (
                  <DocLink
                    label={
                      wallet.documents.idFrontUrl?.includes(".pdf")
                        ? "Pièce d'identité scannée (PDF)"
                        : "Image de la pièce d'identité"
                    }
                    url={wallet.documents.idFrontUrl}
                  />
                ) : (
                  <>
                    <DocLink label="Pièce d'identité — recto" url={wallet.documents.idFrontUrl} />
                    <DocLink label="Pièce d'identité — verso" url={wallet.documents.idBackUrl} />
                  </>
                )}
                <DocLink label="Document d'entreprise" url={wallet.documents.companyUrl} />
              </div>
            </Section>

            <Section title="Décision">
              <div className="mb-4">
                <Label htmlFor="reason" className="text-white/70 text-sm">
                  Motif (requis pour refus / suspension / retour pending)
                </Label>
                <Input
                  id="reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="mt-1.5 bg-white/5 border-white/15 text-white rounded-xl"
                  placeholder="Ex. Documents illisibles, compte incohérent…"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  className="bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl"
                  disabled={validationMutation.isPending}
                  onClick={() => validationMutation.mutate("approved")}
                >
                  Approuver
                </Button>
                <Button
                  variant="destructive"
                  className="rounded-xl"
                  disabled={validationMutation.isPending}
                  onClick={() => {
                    if (requireReason("refus")) validationMutation.mutate("rejected");
                  }}
                >
                  Refuser
                </Button>
                <Button
                  variant="outline"
                  className="border-orange-500/40 text-orange-200 rounded-xl"
                  disabled={validationMutation.isPending}
                  onClick={() => {
                    if (requireReason("suspension")) validationMutation.mutate("suspended");
                  }}
                >
                  Suspendre
                </Button>
                <Button
                  variant="outline"
                  className="border-white/20 text-white rounded-xl"
                  disabled={validationMutation.isPending}
                  onClick={() => {
                    if (requireReason("retour en attente"))
                      validationMutation.mutate("pending");
                  }}
                >
                  Remettre en attente
                </Button>
              </div>
              {wallet.rejectionReason && (
                <p className="mt-3 text-sm text-white/50">
                  Dernier motif : {wallet.rejectionReason}
                </p>
              )}
            </Section>

            {data.auditLogs.length > 0 && (
              <Section title="Historique">
                <ul className="space-y-2">
                  {data.auditLogs.map((log) => (
                    <li
                      key={log.id}
                      className="text-xs text-white/55 border-b border-white/5 pb-2"
                    >
                      <span className="text-white/80">{log.action}</span>
                      {" · "}
                      {log.adminEmail}
                      {" · "}
                      {new Date(log.createdAt).toLocaleString("fr-FR")}
                      {log.reason && (
                        <span className="block text-white/40 mt-0.5">Motif : {log.reason}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </>
        )}
      </AdminLayout>
    </AdminAuthGate>
  );
}
