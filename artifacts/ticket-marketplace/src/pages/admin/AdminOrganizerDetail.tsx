import { useState } from "react";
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
  fetchAdminOrganizerDetail,
  getAdminOrganizerApiErrorMessage,
  patchOrganizerValidation,
  patchOrganizerStatus,
  patchOrganizerCommission,
  patchOrganizerAccess,
  patchOrganizerRevokeRole,
  postOrganizerRevokeStaff,
  patchOrganizerEventSuspend,
} from "@/lib/adminOrganizersApi";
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

export default function AdminOrganizerDetail() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [commissionInput, setCommissionInput] = useState("");

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["admin", "organizer", id],
    queryFn: () => fetchAdminOrganizerDetail(id),
    enabled: Number.isFinite(id),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "organizer", id] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "organizers"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "organizers", "badges"] });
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
      description: getAdminOrganizerApiErrorMessage(e),
      variant: "destructive",
    });

  const validationMutation = useMutation({
    mutationFn: (status: "pending" | "approved" | "rejected") =>
      patchOrganizerValidation(id, status, withReason),
    onSuccess: () => {
      toast({ title: "Validation mise à jour" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const statusMutation = useMutation({
    mutationFn: (action: "suspend" | "reactivate") => patchOrganizerStatus(id, action, withReason),
    onSuccess: () => {
      toast({ title: "Statut organisateur mis à jour" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const commissionMutation = useMutation({
    mutationFn: (rate: number) => patchOrganizerCommission(id, rate, reason.trim()),
    onSuccess: () => {
      toast({ title: "Commission mise à jour" });
      setReason("");
      setCommissionInput("");
      invalidate();
    },
    onError,
  });

  const accessMutation = useMutation({
    mutationFn: (blocked: boolean) => patchOrganizerAccess(id, blocked, withReason),
    onSuccess: () => {
      toast({ title: "Accès organisateur mis à jour" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const revokeRoleMutation = useMutation({
    mutationFn: () => patchOrganizerRevokeRole(id, reason.trim()),
    onSuccess: () => {
      toast({ title: "Rôle organizer révoqué → client" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const revokeStaffMutation = useMutation({
    mutationFn: () => postOrganizerRevokeStaff(id, withReason),
    onSuccess: (res) => {
      toast({ title: "Staff révoqué", description: `${res.revoked} accès retirés` });
      setReason("");
      invalidate();
    },
    onError,
  });

  const eventSuspendMutation = useMutation({
    mutationFn: (payload: { eventId: number; suspended: boolean }) =>
      patchOrganizerEventSuspend(id, payload.eventId, payload.suspended, withReason),
    onSuccess: () => {
      toast({ title: "Événement mis à jour" });
      setReason("");
      invalidate();
    },
    onError,
  });

  const org = data?.organizer;
  const deleted = org?.accountStatus === "deleted";

  return (
    <AdminAuthGate>
      <AdminLayout
        title={org ? org.name : "Fiche organisateur"}
        subtitle={org ? org.email : "Profil, ventes, commission, staff"}
      >
        <div className="mb-4 flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm" className="border-white/15 text-white/70">
            <Link href="/adminBillet/organisateurs">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Retour à la liste
            </Link>
          </Button>
          {org && (
            <Button asChild variant="outline" size="sm" className="border-white/15 text-white/70">
              <Link href={`/adminBillet/utilisateurs/${org.id}`}>Fiche utilisateur</Link>
            </Button>
          )}
        </div>

        {isLoading && <p className="text-white/40 text-sm">Chargement…</p>}
        {isError && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            <p className="mb-2">{getAdminOrganizerApiErrorMessage(error)}</p>
            <Button type="button" size="sm" variant="outline" className="border-white/20" onClick={() => refetch()}>
              Réessayer
            </Button>
          </div>
        )}

        {org && data && (
          <>
            <Section title="Stats synthétiques">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Stat label="Events actifs" value={data.stats.activeEventsCount} />
                <Stat label="Billets vendus" value={data.stats.ticketsSold} />
                <Stat label="CA" value={formatMoney(data.stats.revenue)} />
                <Stat label="Incidents" value={data.stats.incidentsCount} />
              </div>
            </Section>

            <Section title="Profil">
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
                  <p className="text-white/40 text-xs">Téléphone</p>
                  <p className="text-white">{org.phone}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Rôle DB</p>
                  <p className="text-white">{org.role}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Validation</p>
                  <p className="text-white capitalize">{org.organizerStatus ?? "—"}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Compte</p>
                  <p className="text-white capitalize">{org.accountStatus}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Commission</p>
                  <p className="text-white">
                    {Math.round(org.effectiveCommissionRate * 100)}%
                    {org.commissionRate == null && (
                      <span className="text-white/40 text-xs ml-2">(défaut plateforme)</span>
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Inscription</p>
                  <p className="text-white">{new Date(org.createdAt).toLocaleString("fr-FR")}</p>
                </div>
                <div className="sm:col-span-2 flex flex-wrap gap-2 pt-1">
                  {org.organizerAccessBlocked && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md border border-white/20 text-white/60">
                      Accès org. bloqué
                    </span>
                  )}
                  {org.flaggedDispute && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md border border-amber-500/30 text-amber-400">
                      Litige
                    </span>
                  )}
                  {org.flaggedFraud && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md border border-red-500/30 text-red-400">
                      Fraude
                    </span>
                  )}
                </div>
              </div>
            </Section>

            <Section title="Motif (actions sensibles)">
              <Label htmlFor="org-reason" className="text-white/60 text-xs">
                Motif consigné dans le journal admin
              </Label>
              <Input
                id="org-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ex. documents incomplets, abus commercial…"
                className="mt-2 bg-white/5 border-white/15 text-white"
                disabled={deleted}
              />
            </Section>

            {!deleted && (
              <>
                <Section title="Validation & cycle de vie">
                  <div className="flex flex-wrap gap-2 mb-3">
                    <Button
                      type="button"
                      variant="outline"
                      className="border-emerald-500/40 text-emerald-300"
                      disabled={validationMutation.isPending || org.organizerStatus === "approved"}
                      onClick={() => {
                        if (!requireReason("valider")) return;
                        validationMutation.mutate("approved");
                      }}
                    >
                      Valider
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="border-red-500/40 text-red-300"
                      disabled={validationMutation.isPending || org.organizerStatus === "rejected"}
                      onClick={() => {
                        if (!requireReason("rejeter")) return;
                        validationMutation.mutate("rejected");
                      }}
                    >
                      Rejeter
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="border-amber-500/40 text-amber-300"
                      disabled={validationMutation.isPending || org.organizerStatus === "pending"}
                      onClick={() => {
                        if (!requireReason("remettre en attente")) return;
                        validationMutation.mutate("pending");
                      }}
                    >
                      Remettre en attente
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="border-amber-500/40 text-amber-300"
                      disabled={statusMutation.isPending || org.accountStatus === "suspended"}
                      onClick={() => {
                        if (!requireReason("suspendre")) return;
                        statusMutation.mutate("suspend");
                      }}
                    >
                      Suspendre
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="border-emerald-500/40 text-emerald-300"
                      disabled={
                        statusMutation.isPending ||
                        (org.accountStatus === "active" && org.organizerStatus !== "suspended")
                      }
                      onClick={() => statusMutation.mutate("reactivate")}
                    >
                      Réactiver
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="border-red-500/40 text-red-300"
                      disabled={revokeRoleMutation.isPending || org.role !== "organizer"}
                      onClick={() => {
                        if (!requireReason("révoquer le rôle")) return;
                        if (
                          confirm(
                            "Révoquer le rôle organizer → client ? L'historique (events, ventes) est conservé.",
                          )
                        ) {
                          revokeRoleMutation.mutate();
                        }
                      }}
                    >
                      Révoquer rôle → client
                    </Button>
                  </div>
                </Section>

                <Section title="Commercial / frais">
                  <div className="flex flex-col sm:flex-row gap-2 mb-4">
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={commissionInput}
                      onChange={(e) => setCommissionInput(e.target.value)}
                      placeholder={`Commission % (actuel ${Math.round(org.effectiveCommissionRate * 100)})`}
                      className="bg-white/5 border-white/15 text-white"
                    />
                    <Button
                      type="button"
                      variant="accent"
                      className="rounded-xl shrink-0"
                      disabled={commissionMutation.isPending || !commissionInput}
                      onClick={() => {
                        if (!requireReason("changer la commission")) return;
                        const pct = Number(commissionInput);
                        if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
                          toast({
                            title: "Taux invalide",
                            description: "Entrez un pourcentage entre 0 et 100",
                            variant: "destructive",
                          });
                          return;
                        }
                        commissionMutation.mutate(pct / 100);
                      }}
                    >
                      Ajuster commission
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="border-white/20 text-white/80"
                      disabled={accessMutation.isPending}
                      onClick={() => {
                        const next = !org.organizerAccessBlocked;
                        if (next && !requireReason("bloquer l'accès")) return;
                        accessMutation.mutate(next);
                      }}
                    >
                      {org.organizerAccessBlocked
                        ? "Rétablir accès organisateur"
                        : "Bloquer accès organisateur"}
                    </Button>
                  </div>
                </Section>
              </>
            )}

            <Section title="Événements">
              {data.events.length === 0 ? (
                <p className="text-white/40 text-sm">Aucun événement.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {data.events.map((ev) => (
                    <li
                      key={ev.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/8 pb-2"
                    >
                      <div>
                        <p className="text-white/90 font-medium">
                          {ev.title}
                          {ev.isSuspended && (
                            <span className="ml-2 text-[11px] text-amber-400 uppercase">suspendu</span>
                          )}
                        </p>
                        <p className="text-white/40 text-xs">
                          {ev.city} · {new Date(ev.date).toLocaleDateString("fr-FR")} ·{" "}
                          {ev.ticketsSold} billets · CA {formatMoney(ev.revenue)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2 shrink-0">
                        <Button asChild size="sm" variant="outline" className="border-white/15 text-white/70">
                          <Link href={`/adminBillet/evenements/${ev.id}`}>Fiche</Link>
                        </Button>
                        {!deleted && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className={cn(
                              ev.isSuspended
                                ? "border-emerald-500/40 text-emerald-300"
                                : "border-amber-500/40 text-amber-300",
                            )}
                            disabled={eventSuspendMutation.isPending}
                            onClick={() => {
                              if (!ev.isSuspended && !requireReason("suspendre l'événement")) return;
                              eventSuspendMutation.mutate({
                                eventId: ev.id,
                                suspended: !ev.isSuspended,
                              });
                            }}
                          >
                            {ev.isSuspended ? "Rétablir" : "Suspendre"}
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Commandes & remboursements">
              <div className="flex flex-wrap gap-2 mb-3">
                <Link href={`/adminBillet/ventes?organizerId=${id}`}>
                  <Button type="button" variant="outline" size="sm" className="border-white/20 h-8">
                    Ventes orga
                  </Button>
                </Link>
                <Link href={`/adminBillet/commandes?organizerId=${id}`}>
                  <Button type="button" variant="outline" size="sm" className="border-white/20 h-8">
                    Toutes commandes
                  </Button>
                </Link>
                <Link href={`/adminBillet/remboursements?organizerId=${id}`}>
                  <Button type="button" variant="outline" size="sm" className="border-white/20 h-8">
                    Remboursements
                  </Button>
                </Link>
                <Link href={`/adminBillet/litiges?organizerId=${id}&status=all`}>
                  <Button type="button" variant="outline" size="sm" className="border-white/20 h-8">
                    Litiges
                  </Button>
                </Link>
              </div>
              {data.orders.length === 0 ? (
                <p className="text-white/40 text-sm">Aucune commande liée.</p>
              ) : (
                <ul className="space-y-2 text-sm mb-4">
                  {data.orders.map((o) => (
                    <li
                      key={o.id}
                      className="flex flex-wrap justify-between gap-2 border-b border-white/8 pb-2"
                    >
                      <Link href={`/adminBillet/commandes/${o.id}`}>
                        <span className="text-white/80 hover:text-[#FF6B00]">
                          #{o.id} — {o.status} — {formatMoney(o.total)} {o.currency}
                          <span className="text-white/40 text-xs ml-2">{o.holderEmail}</span>
                        </span>
                      </Link>
                      <span className="text-white/40 text-xs">
                        {new Date(o.createdAt).toLocaleString("fr-FR")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {data.refunds.length > 0 && (
                <>
                  <p className="text-xs uppercase tracking-wider text-white/40 mb-2">Remboursements</p>
                  <ul className="space-y-2 text-sm">
                    {data.refunds.map((o) => (
                      <li key={`refund-${o.id}`}>
                        <Link href={`/adminBillet/commandes/${o.id}`}>
                          <span className="text-amber-300/90 hover:text-amber-200">
                            #{o.id} — {o.status} — {formatMoney(o.total)} {o.currency}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Section>

            <Section title="Staff attaché">
              <div className="flex flex-wrap gap-2 mb-4">
                {!deleted && (
                  <Button
                    type="button"
                    variant="outline"
                    className="border-red-500/40 text-red-300"
                    disabled={revokeStaffMutation.isPending || data.staff.every((s) => s.revokedAt)}
                    onClick={() => {
                      if (!requireReason("révoquer tout le staff")) return;
                      if (confirm("Révoquer tous les accès staff de cet organisateur ?")) {
                        revokeStaffMutation.mutate();
                      }
                    }}
                  >
                    Révocation globale staff
                  </Button>
                )}
                <span className="text-white/40 text-xs self-center">
                  {data.stats.staffCount} actifs · {data.staff.length} au total
                </span>
              </div>
              {data.staff.length === 0 ? (
                <p className="text-white/40 text-sm">Aucun staff.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {data.staff.map((s) => (
                    <li
                      key={s.id}
                      className="flex flex-wrap justify-between gap-2 border-b border-white/8 pb-2"
                    >
                      <span className="text-white/80">
                        {s.userName} ({s.userEmail}) — {s.role} · {s.eventTitle}
                        {s.revokedAt && (
                          <span className="text-white/40 text-xs ml-2">révoqué</span>
                        )}
                      </span>
                      <span className="text-white/40 text-xs">
                        {new Date(s.createdAt).toLocaleDateString("fr-FR")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Litiges / signalements">
              {data.reports.length === 0 ? (
                <p className="text-white/40 text-sm">Aucun signalement.</p>
              ) : (
                <ul className="space-y-3 text-sm">
                  {data.reports.map((r) => (
                    <li key={r.id} className="rounded-lg border border-white/10 p-3">
                      <div className="flex justify-between gap-2 mb-1">
                        <span className="text-[#FF6B00] text-xs uppercase">{r.reportType}</span>
                        <span className="text-xs text-white/40">{r.status}</span>
                      </div>
                      <p className="text-white/80">{r.message}</p>
                      <p className="text-white/35 text-xs mt-1">
                        {new Date(r.createdAt).toLocaleString("fr-FR")}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Journal admin">
              {data.auditLogs.length === 0 ? (
                <p className="text-white/40 text-sm">Aucune action enregistrée.</p>
              ) : (
                <ul className="space-y-3 text-sm">
                  {data.auditLogs.map((log) => (
                    <li key={log.id} className="border-b border-white/8 pb-2">
                      <p className="text-white font-medium">{log.action}</p>
                      <p className="text-white/55 text-xs">
                        Par {log.adminEmail}
                        {log.reason ? ` — ${log.reason}` : ""}
                      </p>
                      <p className="text-white/35 text-xs mt-0.5">
                        {new Date(log.createdAt).toLocaleString("fr-FR")}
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
