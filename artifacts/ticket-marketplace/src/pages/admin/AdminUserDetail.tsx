import { useState } from "react";
import { Link, useParams } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Copy, KeyRound, ShieldAlert } from "lucide-react";
import { AdminAuthGate } from "@/components/layout/AdminAuthGate";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import {
  fetchAdminUserDetail,
  patchAdminUserStatus,
  postInvalidateSessions,
  patchAdminUserRole,
  postPasswordRecovery,
  patchAdminUserFlags,
  postAnonymizeUser,
  postUserReport,
} from "@/lib/adminUsersApi";
import { cn } from "@/lib/utils";

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.02] p-4 md:p-5 mb-4">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-[#FF6B00]/90 mb-3">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function AdminUserDetail() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [reportMessage, setReportMessage] = useState("");
  const [recoveryLink, setRecoveryLink] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["admin", "user", id],
    queryFn: () => fetchAdminUserDetail(id),
    enabled: Number.isFinite(id),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "user", id] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
  };

  const withReason = reason.trim() || undefined;

  const statusMutation = useMutation({
    mutationFn: (status: "active" | "suspended" | "banned") =>
      patchAdminUserStatus(id, status, withReason),
    onSuccess: () => {
      toast({ title: "Statut mis à jour" });
      setReason("");
      invalidate();
    },
    onError: (e: Error) => toast({ title: "Erreur", description: e.message, variant: "destructive" }),
  });

  const sessionsMutation = useMutation({
    mutationFn: () => postInvalidateSessions(id, withReason),
    onSuccess: () => {
      toast({ title: "Sessions invalidées", description: "L'utilisateur devra se reconnecter." });
      setReason("");
      invalidate();
    },
    onError: (e: Error) => toast({ title: "Erreur", description: e.message, variant: "destructive" }),
  });

  const roleMutation = useMutation({
    mutationFn: (payload: { role: "client" | "organizer"; revokeStaff?: boolean }) =>
      patchAdminUserRole(id, payload.role, { revokeStaff: payload.revokeStaff, reason: withReason }),
    onSuccess: () => {
      toast({ title: "Rôle mis à jour" });
      setReason("");
      invalidate();
    },
    onError: (e: Error) => toast({ title: "Erreur", description: e.message, variant: "destructive" }),
  });

  const recoveryMutation = useMutation({
    mutationFn: () => postPasswordRecovery(id, withReason),
    onSuccess: (res) => {
      setRecoveryLink(res.recoveryLink);
      toast({ title: "Lien de récupération généré" });
      setReason("");
      invalidate();
    },
    onError: (e: Error) => toast({ title: "Erreur", description: e.message, variant: "destructive" }),
  });

  const flagsMutation = useMutation({
    mutationFn: (flags: Parameters<typeof patchAdminUserFlags>[1]) =>
      patchAdminUserFlags(id, flags, withReason),
    onSuccess: () => {
      toast({ title: "Flags mis à jour" });
      setReason("");
      invalidate();
    },
    onError: (e: Error) => toast({ title: "Erreur", description: e.message, variant: "destructive" }),
  });

  const anonymizeMutation = useMutation({
    mutationFn: () => postAnonymizeUser(id, withReason),
    onSuccess: () => {
      toast({ title: "Compte anonymisé" });
      setReason("");
      invalidate();
    },
    onError: (e: Error) => toast({ title: "Erreur", description: e.message, variant: "destructive" }),
  });

  const reportMutation = useMutation({
    mutationFn: () => postUserReport(id, reportMessage.trim(), "admin_note"),
    onSuccess: () => {
      toast({ title: "Signalement enregistré" });
      setReportMessage("");
      invalidate();
    },
    onError: (e: Error) => toast({ title: "Erreur", description: e.message, variant: "destructive" }),
  });

  const user = data?.user;
  const deleted = user?.accountStatus === "deleted";

  return (
    <AdminAuthGate>
      <AdminLayout
        title={user ? user.name : "Fiche utilisateur"}
        subtitle={user ? user.email : "Détail, contrôles d'accès et traçabilité"}
      >
        <div className="mb-4">
          <Button asChild variant="outline" size="sm" className="border-white/15 text-white/70">
            <Link href="/adminBillet/utilisateurs">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Retour à la liste
            </Link>
          </Button>
        </div>

        {isLoading && <p className="text-white/40 text-sm">Chargement…</p>}
        {isError && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            <p className="mb-2">{(error as Error)?.message || "Erreur"}</p>
            <Button type="button" size="sm" variant="outline" className="border-white/20" onClick={() => refetch()}>
              Réessayer
            </Button>
          </div>
        )}

        {user && (
          <>
            <Section title="Profil">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-white/40 text-xs">Nom</p>
                  <p className="text-white">{user.name}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Email</p>
                  <p className="text-white break-all">{user.email}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Téléphone</p>
                  <p className="text-white">{user.phone}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Rôle affiché</p>
                  <p className="text-white">
                    {user.displayRole}
                    <span className="text-white/40 text-xs ml-2">(DB: {user.role})</span>
                  </p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Statut</p>
                  <p className="text-white capitalize">{user.accountStatus}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Inscription</p>
                  <p className="text-white">
                    {new Date(user.createdAt).toLocaleString("fr-FR")}
                  </p>
                </div>
                <div className="sm:col-span-2 flex flex-wrap gap-2 pt-1">
                  {user.flaggedDispute && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md border border-amber-500/30 text-amber-400">
                      Litige
                    </span>
                  )}
                  {user.flaggedFraud && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md border border-red-500/30 text-red-400">
                      Fraude
                    </span>
                  )}
                  {user.purchaseBlocked && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md border border-white/20 text-white/60">
                      Achats bloqués
                    </span>
                  )}
                  {user.organizerAccessBlocked && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md border border-white/20 text-white/60">
                      Accès org. bloqué
                    </span>
                  )}
                </div>
              </div>
            </Section>

            <Section title="Motif (actions admin)">
              <Label htmlFor="reason" className="text-white/60 text-xs">
                Motif consigné dans le journal
              </Label>
              <Input
                id="reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ex. abus signalé, demande support…"
                className="mt-2 bg-white/5 border-white/15 text-white"
                disabled={deleted}
              />
            </Section>

            {!deleted && (
              <>
                <Section title="Contrôle d'accès">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="border-amber-500/40 text-amber-300"
                      disabled={statusMutation.isPending || user.accountStatus === "suspended"}
                      onClick={() => statusMutation.mutate("suspended")}
                    >
                      Suspendre
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="border-red-500/40 text-red-300"
                      disabled={statusMutation.isPending || user.accountStatus === "banned"}
                      onClick={() => statusMutation.mutate("banned")}
                    >
                      Bannir
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="border-emerald-500/40 text-emerald-300"
                      disabled={statusMutation.isPending || user.accountStatus === "active"}
                      onClick={() => statusMutation.mutate("active")}
                    >
                      Réactiver
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="border-white/20 text-white/80"
                      disabled={sessionsMutation.isPending}
                      onClick={() => sessionsMutation.mutate()}
                    >
                      Invalider sessions
                    </Button>
                  </div>

                  <div className="flex flex-wrap gap-2 mt-4">
                    <Button
                      type="button"
                      variant="outline"
                      className="border-white/20 text-white/80"
                      disabled={roleMutation.isPending || user.role === "organizer"}
                      onClick={() => roleMutation.mutate({ role: "organizer" })}
                    >
                      Promouvoir organisateur
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="border-white/20 text-white/80"
                      disabled={roleMutation.isPending || user.role === "client"}
                      onClick={() => roleMutation.mutate({ role: "client" })}
                    >
                      Rétrograder client
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="border-white/20 text-white/80"
                      disabled={roleMutation.isPending || !user.isStaff}
                      onClick={() =>
                        roleMutation.mutate({ role: user.role, revokeStaff: true })
                      }
                    >
                      Retirer accès staff
                    </Button>
                  </div>
                </Section>

                <Section title="Support & sécurité">
                  <div className="flex flex-wrap gap-2 mb-4">
                    <Button
                      type="button"
                      variant="accent"
                      className="rounded-xl"
                      disabled={recoveryMutation.isPending}
                      onClick={() => recoveryMutation.mutate()}
                    >
                      <KeyRound className="w-4 h-4 mr-2" />
                      Lien reset mot de passe
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="border-amber-500/40 text-amber-300"
                      disabled={flagsMutation.isPending}
                      onClick={() =>
                        flagsMutation.mutate({ flaggedDispute: !user.flaggedDispute })
                      }
                    >
                      {user.flaggedDispute ? "Retirer litige" : "Marquer litige"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="border-red-500/40 text-red-300"
                      disabled={flagsMutation.isPending}
                      onClick={() =>
                        flagsMutation.mutate({ flaggedFraud: !user.flaggedFraud })
                      }
                    >
                      {user.flaggedFraud ? "Retirer fraude" : "Marquer fraude"}
                    </Button>
                  </div>
                  {recoveryLink && (
                    <div className="rounded-lg border border-white/15 bg-black/30 p-3 text-xs">
                      <p className="text-white/50 mb-2">Lien de récupération Supabase :</p>
                      <p className="text-white/80 break-all mb-2">{recoveryLink}</p>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="border-white/20"
                        onClick={() => {
                          void navigator.clipboard.writeText(recoveryLink);
                          toast({ title: "Lien copié" });
                        }}
                      >
                        <Copy className="w-3.5 h-3.5 mr-1.5" />
                        Copier
                      </Button>
                    </div>
                  )}
                </Section>

                <Section title="Modération marketplace">
                  <div className="flex flex-wrap gap-2 mb-4">
                    <Button
                      type="button"
                      variant="outline"
                      className="border-white/20 text-white/80"
                      disabled={flagsMutation.isPending}
                      onClick={() =>
                        flagsMutation.mutate({ purchaseBlocked: !user.purchaseBlocked })
                      }
                    >
                      {user.purchaseBlocked ? "Autoriser les achats" : "Bloquer les achats"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="border-white/20 text-white/80"
                      disabled={flagsMutation.isPending}
                      onClick={() =>
                        flagsMutation.mutate({
                          organizerAccessBlocked: !user.organizerAccessBlocked,
                        })
                      }
                    >
                      {user.organizerAccessBlocked
                        ? "Rétablir accès organisateur"
                        : "Bloquer accès organisateur"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="border-red-500/50 text-red-300"
                      disabled={anonymizeMutation.isPending}
                      onClick={() => {
                        if (
                          confirm(
                            "Anonymiser ce compte (soft-delete RGPD) ? Cette action est irréversible.",
                          )
                        ) {
                          anonymizeMutation.mutate();
                        }
                      }}
                    >
                      <ShieldAlert className="w-4 h-4 mr-2" />
                      Soft-delete / anonymiser
                    </Button>
                  </div>
                </Section>
              </>
            )}

            <Section title="Historique commandes">
              {(data.orders.length === 0 && (
                <p className="text-white/40 text-sm">Aucune commande.</p>
              )) || (
                <ul className="space-y-2 text-sm">
                  {data.orders.map((o) => (
                    <li
                      key={o.id}
                      className="flex flex-wrap justify-between gap-2 border-b border-white/8 pb-2"
                    >
                      <span className="text-white/80">
                        #{o.id} — {o.status} — {o.total} {o.currency}
                      </span>
                      <span className="text-white/40 text-xs">
                        {new Date(o.createdAt).toLocaleString("fr-FR")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Billets">
              {(data.tickets.length === 0 && (
                <p className="text-white/40 text-sm">Aucun billet.</p>
              )) || (
                <ul className="space-y-2 text-sm">
                  {data.tickets.map((t) => (
                    <li
                      key={t.id}
                      className="flex flex-wrap justify-between gap-2 border-b border-white/8 pb-2"
                    >
                      <span className="text-white/80">
                        Billet #{t.id} (cmd #{t.orderId}) — {t.status} — {t.holderName}
                      </span>
                      <span className="text-white/40 text-xs">
                        {new Date(t.createdAt).toLocaleString("fr-FR")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Activité récente">
              {(data.activity.length === 0 && (
                <p className="text-white/40 text-sm">Pas d&apos;activité.</p>
              )) || (
                <ul className="space-y-2 text-sm">
                  {data.activity.map((a, i) => (
                    <li key={`${a.at}-${i}`} className="border-b border-white/8 pb-2">
                      <p className="text-white/80">{a.label}</p>
                      <p className="text-white/35 text-xs">
                        {a.type} · {new Date(a.at).toLocaleString("fr-FR")}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Signalements">
              <div className="flex flex-col sm:flex-row gap-2 mb-4">
                <Input
                  value={reportMessage}
                  onChange={(e) => setReportMessage(e.target.value)}
                  placeholder="Nouveau signalement / note admin…"
                  className="bg-white/5 border-white/15 text-white"
                  disabled={deleted}
                />
                <Button
                  type="button"
                  variant="accent"
                  className="rounded-xl shrink-0"
                  disabled={deleted || !reportMessage.trim() || reportMutation.isPending}
                  onClick={() => reportMutation.mutate()}
                >
                  Ajouter
                </Button>
              </div>
              {(data.reports.length === 0 && (
                <p className="text-white/40 text-sm">Aucun signalement.</p>
              )) || (
                <ul className="space-y-3 text-sm">
                  {data.reports.map((r) => (
                    <li key={r.id} className="rounded-lg border border-white/10 p-3">
                      <div className="flex justify-between gap-2 mb-1">
                        <span className="text-[#FF6B00] text-xs uppercase">{r.reportType}</span>
                        <span className={cn("text-xs text-white/40")}>{r.status}</span>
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

            <Section title="Journal des actions admin">
              {(data.auditLogs.length === 0 && (
                <p className="text-white/40 text-sm">Aucune action enregistrée.</p>
              )) || (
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
