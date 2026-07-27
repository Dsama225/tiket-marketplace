import { useState, useEffect } from "react";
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
  fetchAdminEventDetail,
  getAdminEventApiErrorMessage,
  patchAdminEventFeature,
  patchAdminEventSuspend,
  patchAdminEventSalesBlock,
  patchAdminEventCancel,
  patchAdminEventCorrection,
  patchAdminEventTransfers,
  postAdminEventReport,
  patchAdminEventReportStatus,
  postAdminEventRevokeScanToken,
  postAdminEventRevokeStaff,
} from "@/lib/adminEventsApi";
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

function formatMoney(value: number) {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value);
}

export default function AdminEventDetail() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [reportMessage, setReportMessage] = useState("");
  const [reportType, setReportType] = useState("other");
  const [transferLockHours, setTransferLockHours] = useState("6");

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["admin", "event", id],
    queryFn: () => fetchAdminEventDetail(id),
    enabled: Number.isFinite(id),
  });

  useEffect(() => {
    if (data?.event?.transferLockHours != null) {
      setTransferLockHours(String(data.event.transferLockHours));
    }
  }, [data?.event?.transferLockHours]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "event", id] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "events"] });
  };

  const withReason = reason.trim() || undefined;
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
      description: getAdminEventApiErrorMessage(e),
      variant: "destructive",
    });

  const featureMutation = useMutation({
    mutationFn: (featured: boolean) => patchAdminEventFeature(id, featured, withReason),
    onSuccess: () => {
      toast({ title: "Mise en avant mise à jour" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const suspendMutation = useMutation({
    mutationFn: (suspended: boolean) => patchAdminEventSuspend(id, suspended, withReason),
    onSuccess: () => {
      toast({ title: "Suspension mise à jour" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const salesBlockMutation = useMutation({
    mutationFn: (blocked: boolean) => patchAdminEventSalesBlock(id, blocked, withReason),
    onSuccess: () => {
      toast({ title: "Blocage des ventes mis à jour" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const cancelMutation = useMutation({
    mutationFn: (cancel: boolean) => patchAdminEventCancel(id, cancel, withReason),
    onSuccess: () => {
      toast({ title: "Publication mise à jour" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const correctionMutation = useMutation({
    mutationFn: (request: boolean) => patchAdminEventCorrection(id, request, withReason),
    onSuccess: () => {
      toast({ title: "Demande de correction mise à jour" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const transfersMutation = useMutation({
    mutationFn: (payload: { transfersEnabled?: boolean; transferLockHours?: number }) =>
      patchAdminEventTransfers(id, { ...payload, reason: withReason }),
    onSuccess: () => {
      toast({ title: "Politique de transfert mise à jour" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const reportMutation = useMutation({
    mutationFn: () => postAdminEventReport(id, reportMessage.trim(), reportType),
    onSuccess: () => {
      toast({ title: "Signalement créé" });
      setReportMessage("");
      invalidate();
    },
    onError,
  });

  const reportStatusMutation = useMutation({
    mutationFn: (payload: { reportId: number; status: "open" | "resolved" | "dismissed" }) =>
      patchAdminEventReportStatus(id, payload.reportId, payload.status, withReason),
    onSuccess: () => {
      toast({ title: "Signalement traité" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const revokeTokenMutation = useMutation({
    mutationFn: (tokenId: number) => postAdminEventRevokeScanToken(id, tokenId, withReason),
    onSuccess: () => {
      toast({ title: "Lien de scan révoqué" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const revokeStaffMutation = useMutation({
    mutationFn: (staffId: number) => postAdminEventRevokeStaff(id, staffId, withReason),
    onSuccess: () => {
      toast({ title: "Accès staff révoqué" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const ev = data?.event;
  const org = data?.organizer;

  return (
    <AdminAuthGate>
      <AdminLayout
        title={ev ? ev.title : "Fiche événement"}
        subtitle={ev ? `${ev.city} · ${ev.category}` : "Infos, ventes, scans, modération"}
      >
        <div className="mb-4 flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm" className="border-white/15 text-white/70">
            <Link href="/adminBillet/evenements">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Retour à la liste
            </Link>
          </Button>
          {org && (
            <Button asChild variant="outline" size="sm" className="border-white/15 text-white/70">
              <Link href={`/adminBillet/organisateurs/${org.id}`}>Fiche organisateur</Link>
            </Button>
          )}
          {ev && !ev.isSuspended && ev.publicationStatus === "published" && (
            <Button asChild variant="outline" size="sm" className="border-white/15 text-white/70">
              <Link href={`/events/${ev.id}`}>Aperçu public</Link>
            </Button>
          )}
        </div>

        {isLoading && <p className="text-white/40 text-sm">Chargement…</p>}
        {isError && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            <p className="mb-2">{getAdminEventApiErrorMessage(error)}</p>
            <Button type="button" size="sm" variant="outline" className="border-white/20" onClick={() => refetch()}>
              Réessayer
            </Button>
          </div>
        )}

        {ev && data && (
          <>
            <Section title="Stats commerciales & terrain">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Stat label="Billets vendus" value={data.stats.ticketsSold} />
                <Stat label="CA" value={formatMoney(data.stats.revenue)} />
                <Stat
                  label="Places restantes"
                  value={data.stats.remainingSeats ?? "—"}
                />
                <Stat label="Remboursements" value={data.stats.refundsCount} />
                <Stat label="Scans" value={data.stats.scans.used} />
                <Stat label="À scanner" value={data.stats.scans.valid} />
                <Stat label="Staff actifs" value={data.stats.activeStaff} />
                <Stat label="Liens scan" value={data.stats.activeScanTokens} />
              </div>
            </Section>

            <Section title="Informations">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-white/40 text-xs">Titre</p>
                  <p className="text-white">{ev.title}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Date</p>
                  <p className="text-white">{new Date(ev.date).toLocaleString("fr-FR")}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Lieu</p>
                  <p className="text-white">
                    {ev.venue}, {ev.city}
                  </p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Catégorie</p>
                  <p className="text-white">{ev.category}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Publication</p>
                  <p className="text-white capitalize">{ev.publicationStatus}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Seats</p>
                  <p className="text-white">
                    {ev.remainingSeats ?? "—"} / {ev.totalSeats ?? "—"}
                  </p>
                </div>
                <div className="sm:col-span-2 flex flex-wrap gap-2 pt-1">
                  {ev.isFeatured && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md border border-[#FF6B00]/30 text-[#FF6B00]">
                      Featured
                    </span>
                  )}
                  {ev.isSuspended && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md border border-amber-500/25 text-amber-300">
                      Suspendu
                    </span>
                  )}
                  {ev.salesBlocked && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md border border-orange-500/25 text-orange-300">
                      Ventes bloquées
                    </span>
                  )}
                  {ev.transfersEnabled === false && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md border border-sky-500/25 text-sky-300">
                      Transferts désactivés
                    </span>
                  )}
                  {ev.correctionRequestedAt && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md border border-violet-500/25 text-violet-300">
                      Correction demandée
                    </span>
                  )}
                </div>
              </div>
            </Section>

            {org && (
              <Section title="Organisateur">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div>
                    <p className="text-white/40 text-xs">Nom</p>
                    <p className="text-white">{org.name}</p>
                  </div>
                  <div>
                    <p className="text-white/40 text-xs">Email</p>
                    <p className="text-white break-all">{org.email}</p>
                  </div>
                  <div>
                    <p className="text-white/40 text-xs">Validation</p>
                    <p className="text-white capitalize">{org.organizerStatus ?? "—"}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 items-end">
                    {org.flaggedDispute && (
                      <span className="text-[11px] px-2 py-0.5 rounded-md border border-amber-500/25 text-amber-300">
                        Litige
                      </span>
                    )}
                    {org.flaggedFraud && (
                      <span className="text-[11px] px-2 py-0.5 rounded-md border border-red-500/25 text-red-300">
                        Fraude
                      </span>
                    )}
                    <Button asChild variant="outline" size="sm" className="border-white/15 text-white/70">
                      <Link href={`/adminBillet/organisateurs/${org.id}`}>Ouvrir fiche</Link>
                    </Button>
                  </div>
                </div>
              </Section>
            )}

            <Section title="Motif (obligatoire pour actions sensibles)">
              <Label htmlFor="admin-reason" className="text-white/50 text-xs">
                Motif / note
              </Label>
              <Input
                id="admin-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ex. contenu non conforme, plainte client…"
                className="mt-1.5 bg-white/5 border-white/15 text-white"
              />
            </Section>

            <Section title="Actions de modération">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="border-white/15"
                  disabled={featureMutation.isPending}
                  onClick={() => featureMutation.mutate(!ev.isFeatured)}
                >
                  {ev.isFeatured ? "Retirer featured" : "Mettre en avant"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="border-amber-500/30 text-amber-200"
                  disabled={suspendMutation.isPending}
                  onClick={() => {
                    if (!ev.isSuspended && !requireReason("suspendre l'événement")) return;
                    suspendMutation.mutate(!ev.isSuspended);
                  }}
                >
                  {ev.isSuspended ? "Lever suspension" : "Suspendre"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="border-orange-500/30 text-orange-200"
                  disabled={salesBlockMutation.isPending}
                  onClick={() => {
                    if (!ev.salesBlocked && !requireReason("bloquer les ventes")) return;
                    salesBlockMutation.mutate(!ev.salesBlocked);
                  }}
                >
                  {ev.salesBlocked ? "Débloquer ventes" : "Bloquer ventes"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="border-violet-500/30 text-violet-200"
                  disabled={correctionMutation.isPending}
                  onClick={() => {
                    if (!ev.correctionRequestedAt && !requireReason("demander une correction")) return;
                    correctionMutation.mutate(!ev.correctionRequestedAt);
                  }}
                >
                  {ev.correctionRequestedAt ? "Lever correction" : "Forcer correction"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="border-red-500/30 text-red-300"
                  disabled={cancelMutation.isPending}
                  onClick={() => {
                    const cancel = ev.publicationStatus !== "cancelled";
                    if (cancel && !requireReason("annuler l'événement")) return;
                    cancelMutation.mutate(cancel);
                  }}
                >
                  {ev.publicationStatus === "cancelled" ? "Republier" : "Annuler (admin)"}
                </Button>
              </div>
            </Section>

            <Section title="Transferts (Ticket-Booker)">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm mb-3">
                <div>
                  <p className="text-white/40 text-xs">Transferts</p>
                  <p className="text-white">
                    {ev.transfersEnabled === false ? "Désactivés" : "Autorisés"}
                  </p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Verrouillage avant l’événement</p>
                  <p className="text-white">{ev.transferLockHours ?? 6} h</p>
                </div>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="border-sky-500/30 text-sky-200"
                  disabled={transfersMutation.isPending}
                  onClick={() => {
                    const currentlyEnabled = ev.transfersEnabled !== false;
                    if (currentlyEnabled && !requireReason("désactiver les transferts")) return;
                    transfersMutation.mutate({ transfersEnabled: !currentlyEnabled });
                  }}
                >
                  {ev.transfersEnabled === false ? "Réactiver transferts" : "Désactiver transferts"}
                </Button>
                <div className="flex items-end gap-2">
                  <div>
                    <Label className="text-white/40 text-[11px]">Heures avant event</Label>
                    <Input
                      value={transferLockHours}
                      onChange={(e) => setTransferLockHours(e.target.value)}
                      className="mt-1 w-24 bg-white/5 border-white/15 text-white h-9"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="border-white/15"
                    disabled={transfersMutation.isPending}
                    onClick={() => {
                      const n = Number(transferLockHours);
                      if (!Number.isFinite(n) || n < 0) {
                        toast({
                          title: "Valeur invalide",
                          description: "Indiquez un nombre d'heures ≥ 0",
                          variant: "destructive",
                        });
                        return;
                      }
                      transfersMutation.mutate({ transferLockHours: Math.floor(n) });
                    }}
                  >
                    Appliquer délai
                  </Button>
                </div>
                <Button asChild variant="outline" size="sm" className="border-white/15">
                  <Link href={`/adminBillet/mobile`}>Voir transferts app</Link>
                </Button>
              </div>
            </Section>

            <Section title="Types de billets (tarifs / quotas)">
              {data.ticketTypes.length === 0 ? (
                <p className="text-white/40 text-sm">Aucun type de billet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-white/40 text-xs uppercase">
                      <tr>
                        <th className="text-left py-2 pr-3">Type</th>
                        <th className="text-left py-2 pr-3">Prix</th>
                        <th className="text-left py-2 pr-3">Quota</th>
                        <th className="text-left py-2 pr-3">Vendus</th>
                        <th className="text-left py-2">CA</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.ticketTypes.map((tt) => (
                        <tr key={tt.id} className="border-t border-white/8">
                          <td className="py-2 pr-3 text-white">{tt.name}</td>
                          <td className="py-2 pr-3 text-white/70">
                            {formatMoney(tt.price)} {tt.currency}
                          </td>
                          <td className="py-2 pr-3 text-white/70">
                            {tt.remainingSeats ?? "—"} / {tt.totalSeats ?? "—"}
                          </td>
                          <td className="py-2 pr-3 text-white/70">{tt.ticketsSold}</td>
                          <td className="py-2 text-white/70">{formatMoney(tt.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Section>

            {data.fraudSignals.length > 0 && (
              <Section title="Alertes scans / fraudes potentielles">
                <ul className="space-y-2">
                  {data.fraudSignals.map((f) => (
                    <li
                      key={f.code}
                      className={cn(
                        "text-sm rounded-lg border px-3 py-2",
                        f.severity === "high" && "border-red-500/30 bg-red-500/10 text-red-200",
                        f.severity === "medium" && "border-amber-500/30 bg-amber-500/10 text-amber-200",
                        f.severity === "low" && "border-white/15 bg-white/5 text-white/70",
                      )}
                    >
                      {f.label}
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            <Section title="Staff">
              {data.staff.length === 0 ? (
                <p className="text-white/40 text-sm">Aucun staff.</p>
              ) : (
                <ul className="space-y-2">
                  {data.staff.map((s) => (
                    <li
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm"
                    >
                      <div>
                        <p className="text-white">{s.userName}</p>
                        <p className="text-white/45 text-xs">
                          {s.userEmail} · {s.role}
                          {!s.active && " · révoqué"}
                        </p>
                      </div>
                      {s.active && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="border-white/15 text-white/70"
                          disabled={revokeStaffMutation.isPending}
                          onClick={() => {
                            if (!requireReason("révoquer le staff")) return;
                            revokeStaffMutation.mutate(s.id);
                          }}
                        >
                          Révoquer
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Liens de scan">
              {data.scanTokens.length === 0 ? (
                <p className="text-white/40 text-sm">Aucun lien de scan.</p>
              ) : (
                <ul className="space-y-2">
                  {data.scanTokens.map((t) => (
                    <li
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm"
                    >
                      <div>
                        <p className="text-white">{t.label || "Lien scan"}</p>
                        <p className="text-white/45 text-xs">
                          {t.tokenPreview} · expire {new Date(t.expiresAt).toLocaleString("fr-FR")}
                          {!t.active && " · inactif"}
                        </p>
                      </div>
                      {t.active && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="border-red-500/25 text-red-300"
                          disabled={revokeTokenMutation.isPending}
                          onClick={() => {
                            if (!requireReason("révoquer le lien de scan")) return;
                            revokeTokenMutation.mutate(t.id);
                          }}
                        >
                          Révoquer
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Commandes récentes">
              {data.orders.length === 0 ? (
                <p className="text-white/40 text-sm">Aucune commande.</p>
              ) : (
                <ul className="space-y-1.5 text-sm max-h-64 overflow-y-auto">
                  {data.orders.map((o) => (
                    <li key={o.id} className="flex justify-between gap-2 border-b border-white/5 py-1.5">
                      <span className="text-white/80">
                        #{o.id} · {o.holderName} · {o.status}
                      </span>
                      <span className="text-white/50 whitespace-nowrap">
                        {formatMoney(o.total)} · {new Date(o.createdAt).toLocaleDateString("fr-FR")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Signalements">
              <div className="space-y-3 mb-4">
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={reportType}
                    onChange={(e) => setReportType(e.target.value)}
                    className="h-10 rounded-md bg-white/5 border border-white/15 text-white/80 text-sm px-3"
                  >
                    <option value="other">Autre</option>
                    <option value="fraud">Fraude</option>
                    <option value="dispute">Litige</option>
                    <option value="content">Contenu</option>
                    <option value="safety">Sécurité</option>
                  </select>
                  <Textarea
                    value={reportMessage}
                    onChange={(e) => setReportMessage(e.target.value)}
                    placeholder="Décrire le signalement…"
                    className="bg-white/5 border-white/15 text-white min-h-[72px]"
                  />
                </div>
                <Button
                  type="button"
                  variant="accent"
                  size="sm"
                  disabled={!reportMessage.trim() || reportMutation.isPending}
                  onClick={() => reportMutation.mutate()}
                >
                  Créer un signalement
                </Button>
              </div>
              {data.reports.length === 0 ? (
                <p className="text-white/40 text-sm">Aucun signalement.</p>
              ) : (
                <ul className="space-y-2">
                  {data.reports.map((r) => (
                    <li
                      key={r.id}
                      className="rounded-lg border border-white/10 px-3 py-2 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-white/90">
                          <span className="text-white/45 text-xs uppercase mr-2">{r.reportType}</span>
                          {r.message}
                        </p>
                        <span
                          className={cn(
                            "text-[11px] px-2 py-0.5 rounded-md border",
                            r.status === "open" && "border-amber-500/25 text-amber-300",
                            r.status === "resolved" && "border-emerald-500/25 text-emerald-300",
                            r.status === "dismissed" && "border-white/15 text-white/45",
                          )}
                        >
                          {r.status}
                        </span>
                      </div>
                      <p className="text-white/35 text-xs mt-1">
                        {new Date(r.createdAt).toLocaleString("fr-FR")}
                      </p>
                      {r.status === "open" && (
                        <div className="flex gap-2 mt-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="border-emerald-500/25 text-emerald-300 h-8"
                            onClick={() =>
                              reportStatusMutation.mutate({ reportId: r.id, status: "resolved" })
                            }
                          >
                            Résoudre
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="border-white/15 text-white/60 h-8"
                            onClick={() =>
                              reportStatusMutation.mutate({ reportId: r.id, status: "dismissed" })
                            }
                          >
                            Ignorer
                          </Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Journal admin">
              {data.auditLogs.length === 0 ? (
                <p className="text-white/40 text-sm">Aucune action tracée.</p>
              ) : (
                <ul className="space-y-2 max-h-72 overflow-y-auto">
                  {data.auditLogs.map((a) => (
                    <li key={a.id} className="text-sm border-b border-white/5 pb-2">
                      <p className="text-white/85">
                        <span className="text-[#FF6B00]/80">{a.action}</span>
                        {" · "}
                        {a.adminEmail}
                      </p>
                      {a.reason && <p className="text-white/50 text-xs mt-0.5">{a.reason}</p>}
                      <p className="text-white/30 text-xs mt-0.5">
                        {new Date(a.createdAt).toLocaleString("fr-FR")}
                      </p>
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
