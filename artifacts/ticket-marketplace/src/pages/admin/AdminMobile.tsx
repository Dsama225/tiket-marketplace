import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, ArrowRightLeft, Users, Ticket, Settings2 } from "lucide-react";
import { AdminAuthGate } from "@/components/layout/AdminAuthGate";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import {
  fetchAdminMobileOverview,
  fetchAdminMobileTransfers,
  fetchAdminMobileClients,
  searchAdminMobileTickets,
  fetchAdminMobileConfig,
  patchAdminMobileConfig,
  getAdminMobileApiErrorMessage,
} from "@/lib/adminMobileApi";
import { cn } from "@/lib/utils";

type Tab = "transfers" | "clients" | "search" | "config";

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-white/10 bg-black/20 px-3 py-2.5">
      <p className="text-white/40 text-[11px] uppercase tracking-wide">{label}</p>
      <p className="text-white text-lg font-medium mt-0.5">{value}</p>
    </div>
  );
}

export default function AdminMobile() {
  const { logout, token } = useAdminAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("transfers");

  const [transferQ, setTransferQ] = useState("");
  const [transferSearch, setTransferSearch] = useState("");
  const [clientQ, setClientQ] = useState("");
  const [clientSearch, setClientSearch] = useState("");
  const [clientActivity, setClientActivity] = useState("active");
  const [ticketQ, setTicketQ] = useState("");
  const [ticketSearch, setTicketSearch] = useState("");

  const [minAppVersion, setMinAppVersion] = useState("1.0.0");
  const [forceUpdate, setForceUpdate] = useState(false);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState("");
  const [configReason, setConfigReason] = useState("");

  const overviewQuery = useQuery({
    queryKey: ["admin", "mobile", "overview", token],
    queryFn: fetchAdminMobileOverview,
    enabled: !!token,
  });

  const transfersQuery = useQuery({
    queryKey: ["admin", "mobile", "transfers", transferSearch, token],
    queryFn: () => fetchAdminMobileTransfers({ q: transferSearch || undefined }),
    enabled: !!token && tab === "transfers",
  });

  const clientsQuery = useQuery({
    queryKey: ["admin", "mobile", "clients", clientSearch, clientActivity, token],
    queryFn: () =>
      fetchAdminMobileClients({
        q: clientSearch || undefined,
        activity: clientActivity,
      }),
    enabled: !!token && tab === "clients",
  });

  const searchQuery = useQuery({
    queryKey: ["admin", "mobile", "ticket-search", ticketSearch, token],
    queryFn: () => searchAdminMobileTickets(ticketSearch),
    enabled: !!token && tab === "search" && ticketSearch.length >= 2,
  });

  const configQuery = useQuery({
    queryKey: ["admin", "mobile", "config", token],
    queryFn: fetchAdminMobileConfig,
    enabled: !!token && tab === "config",
  });

  useEffect(() => {
    if (configQuery.data) {
      setMinAppVersion(configQuery.data.minAppVersion);
      setForceUpdate(configQuery.data.forceUpdate);
      setMaintenanceMode(configQuery.data.maintenanceMode);
      setMaintenanceMessage(configQuery.data.maintenanceMessage ?? "");
    }
  }, [configQuery.data]);

  useEffect(() => {
    const err = overviewQuery.error || transfersQuery.error || clientsQuery.error;
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("401")) {
      logout();
      setLocation("/adminBillet/login");
    }
  }, [overviewQuery.error, transfersQuery.error, clientsQuery.error, logout, setLocation]);

  const configMutation = useMutation({
    mutationFn: () =>
      patchAdminMobileConfig({
        minAppVersion,
        forceUpdate,
        maintenanceMode,
        maintenanceMessage: maintenanceMessage || null,
        reason: configReason.trim() || undefined,
      }),
    onSuccess: () => {
      toast({ title: "Config mobile enregistrée" });
      setConfigReason("");
      void queryClient.invalidateQueries({ queryKey: ["admin", "mobile", "config"] });
    },
    onError: (error) => {
      toast({
        title: "Erreur",
        description: getAdminMobileApiErrorMessage(error),
        variant: "destructive",
      });
    },
  });

  const tabs: Array<{ id: Tab; label: string; icon: typeof ArrowRightLeft }> = [
    { id: "transfers", label: "Transferts", icon: ArrowRightLeft },
    { id: "clients", label: "Clients", icon: Users },
    { id: "search", label: "Recherche billet", icon: Ticket },
    { id: "config", label: "Config app", icon: Settings2 },
  ];

  const ov = overviewQuery.data;

  return (
    <AdminAuthGate>
      <AdminLayout
        title="App mobile"
        subtitle="Suivi Ticket-Booker — achats, transferts, destinataires"
      >
        {ov && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
            <Stat label="Clients" value={ov.clientsTotal} />
            <Stat label="Avec billets" value={ov.clientsWithTickets} />
            <Stat label="Billets valides" value={ov.activeTickets} />
            <Stat label="Transferts 7j" value={ov.transfers7d} />
            <Stat label="Achats 7j" value={ov.paidOrders7d} />
            <Stat label="Transferts 24h" value={ov.transfers24h} />
            <Stat label="Transferts total" value={ov.transfersTotal} />
            <Stat label="Commandes payées" value={ov.paidOrdersTotal} />
          </div>
        )}

        <div className="mb-4 flex flex-wrap gap-2">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors",
                  tab === t.id
                    ? "border-[#FF6B00]/40 bg-[#FF6B00]/15 text-[#FF6B00]"
                    : "border-white/10 bg-white/[0.02] text-white/60 hover:text-white/85",
                )}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {tab === "transfers" && (
          <section className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setTransferSearch(transferQ.trim());
              }}
              className="mb-4 flex flex-col sm:flex-row gap-2"
            >
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/35" />
                <Input
                  value={transferQ}
                  onChange={(e) => setTransferQ(e.target.value)}
                  placeholder="Expéditeur, destinataire, QR, événement…"
                  className="pl-9 bg-white/5 border-white/15 text-white"
                />
              </div>
              <Button type="submit" variant="outline" className="border-white/15">
                Filtrer
              </Button>
            </form>

            {transfersQuery.isLoading ? (
              <p className="text-white/40 text-sm">Chargement…</p>
            ) : transfersQuery.isError ? (
              <p className="text-red-300 text-sm">
                {getAdminMobileApiErrorMessage(transfersQuery.error)}
              </p>
            ) : (transfersQuery.data?.length ?? 0) === 0 ? (
              <p className="text-white/40 text-sm">Aucun transfert trouvé.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-white/40 text-[11px] uppercase tracking-wide border-b border-white/10">
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Événement</th>
                      <th className="py-2 pr-3">De</th>
                      <th className="py-2 pr-3">Vers</th>
                      <th className="py-2 pr-3">Billets</th>
                      <th className="py-2">#</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transfersQuery.data!.map((t) => (
                      <tr key={t.id} className="border-b border-white/5 align-top">
                        <td className="py-2.5 pr-3 text-white/55 whitespace-nowrap">
                          {new Date(t.createdAt).toLocaleString("fr-FR")}
                        </td>
                        <td className="py-2.5 pr-3">
                          <Link
                            href={`/adminBillet/evenements/${t.eventId}`}
                            className="text-white hover:text-[#FF6B00]"
                          >
                            {t.eventTitle}
                          </Link>
                          <p className="text-white/35 text-xs">{t.ticketTypeName}</p>
                        </td>
                        <td className="py-2.5 pr-3">
                          <Link
                            href={`/adminBillet/mobile/clients/${t.fromUserId}`}
                            className="text-white hover:text-[#FF6B00]"
                          >
                            {t.fromUserName}
                          </Link>
                          <p className="text-white/35 text-xs break-all">{t.fromUserEmail}</p>
                        </td>
                        <td className="py-2.5 pr-3">
                          <Link
                            href={`/adminBillet/mobile/clients/${t.toUserId}`}
                            className="text-white hover:text-[#FF6B00]"
                          >
                            {t.toUserName ?? t.recipientName}
                          </Link>
                          <p className="text-white/35 text-xs break-all">
                            {t.toUserEmail ?? t.recipientEmail}
                          </p>
                        </td>
                        <td className="py-2.5 pr-3 text-white/60 text-xs">
                          <div>
                            #{t.fromTicketId} → #{t.toTicketId}
                          </div>
                          <div className="text-white/30 font-mono truncate max-w-[140px]">
                            {t.fromQrCode}
                          </div>
                          <Link
                            href={`/adminBillet/commandes/${t.fromOrderId}`}
                            className="text-[#FF6B00]/80 hover:underline"
                          >
                            Cmd #{t.fromOrderId}
                          </Link>
                        </td>
                        <td className="py-2.5 text-white/50">{t.transferIndex}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {tab === "clients" && (
          <section className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setClientSearch(clientQ.trim());
              }}
              className="mb-4 flex flex-col lg:flex-row gap-2 lg:items-end"
            >
              <div className="flex-1">
                <Label className="text-white/40 text-[11px] uppercase">Recherche</Label>
                <div className="relative mt-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/35" />
                  <Input
                    value={clientQ}
                    onChange={(e) => setClientQ(e.target.value)}
                    placeholder="Nom, email, téléphone, id…"
                    className="pl-9 bg-white/5 border-white/15 text-white"
                  />
                </div>
              </div>
              <div>
                <Label className="text-white/40 text-[11px] uppercase">Activité</Label>
                <select
                  value={clientActivity}
                  onChange={(e) => setClientActivity(e.target.value)}
                  className="mt-1 h-10 rounded-md border border-white/15 bg-white/5 px-3 text-sm text-white min-w-[160px]"
                >
                  <option value="active">Actifs (billets/transferts)</option>
                  <option value="buyers">Acheteurs</option>
                  <option value="transferors">Ont transféré</option>
                  <option value="recipients">Ont reçu</option>
                  <option value="all">Tous les clients</option>
                </select>
              </div>
              <Button type="submit" variant="outline" className="border-white/15">
                Filtrer
              </Button>
            </form>

            {clientsQuery.isLoading ? (
              <p className="text-white/40 text-sm">Chargement…</p>
            ) : clientsQuery.isError ? (
              <p className="text-red-300 text-sm">
                {getAdminMobileApiErrorMessage(clientsQuery.error)}
              </p>
            ) : (clientsQuery.data?.length ?? 0) === 0 ? (
              <p className="text-white/40 text-sm">Aucun client trouvé.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-white/40 text-[11px] uppercase tracking-wide border-b border-white/10">
                      <th className="py-2 pr-3">Client</th>
                      <th className="py-2 pr-3">Statut</th>
                      <th className="py-2 pr-3">Achats</th>
                      <th className="py-2 pr-3">Billets</th>
                      <th className="py-2 pr-3">Transferts →</th>
                      <th className="py-2 pr-3">← Reçus</th>
                      <th className="py-2">Fiche</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clientsQuery.data!.map((c) => (
                      <tr key={c.id} className="border-b border-white/5">
                        <td className="py-2.5 pr-3">
                          <p className="text-white">{c.name}</p>
                          <p className="text-white/35 text-xs break-all">{c.email}</p>
                        </td>
                        <td className="py-2.5 pr-3 text-white/55 capitalize">{c.accountStatus}</td>
                        <td className="py-2.5 pr-3 text-white">{c.paidOrders}</td>
                        <td className="py-2.5 pr-3 text-white">
                          {c.validTickets}
                          <span className="text-white/35"> / {c.ticketsOwned}</span>
                        </td>
                        <td className="py-2.5 pr-3 text-white">{c.transfersSent}</td>
                        <td className="py-2.5 pr-3 text-white">{c.transfersReceived}</td>
                        <td className="py-2.5">
                          <Button asChild variant="outline" size="sm" className="border-white/15">
                            <Link href={`/adminBillet/mobile/clients/${c.id}`}>Ouvrir</Link>
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {tab === "search" && (
          <section className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setTicketSearch(ticketQ.trim());
              }}
              className="mb-4 flex flex-col sm:flex-row gap-2"
            >
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/35" />
                <Input
                  value={ticketQ}
                  onChange={(e) => setTicketQ(e.target.value)}
                  placeholder="QR code, id billet, email titulaire…"
                  className="pl-9 bg-white/5 border-white/15 text-white"
                />
              </div>
              <Button type="submit" variant="outline" className="border-white/15">
                Chercher
              </Button>
            </form>

            {!ticketSearch ? (
              <p className="text-white/40 text-sm">Saisissez au moins 2 caractères.</p>
            ) : searchQuery.isLoading ? (
              <p className="text-white/40 text-sm">Recherche…</p>
            ) : searchQuery.isError ? (
              <p className="text-red-300 text-sm">
                {getAdminMobileApiErrorMessage(searchQuery.error)}
              </p>
            ) : (
              <>
                <h3 className="text-xs uppercase tracking-wider text-[#FF6B00]/90 mb-2">
                  Billets ({searchQuery.data?.tickets.length ?? 0})
                </h3>
                {(searchQuery.data?.tickets.length ?? 0) === 0 ? (
                  <p className="text-white/40 text-sm mb-4">Aucun billet.</p>
                ) : (
                  <div className="space-y-2 mb-5">
                    {searchQuery.data!.tickets.map((t) => (
                      <div
                        key={t.id}
                        className="rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-sm"
                      >
                        <div className="flex flex-wrap gap-x-4 gap-y-1 justify-between">
                          <div>
                            <p className="text-white">
                              #{t.id} · {t.eventTitle} · {t.ticketTypeName}
                            </p>
                            <p className="text-white/40 text-xs font-mono">{t.qrCode}</p>
                            <p className="text-white/50 text-xs">
                              {t.holderName} · {t.holderEmail} · statut {t.status} · transferts{" "}
                              {t.transferCount}
                            </p>
                          </div>
                          <div className="flex gap-2">
                            {t.userId && (
                              <Button asChild variant="outline" size="sm" className="border-white/15">
                                <Link href={`/adminBillet/mobile/clients/${t.userId}`}>Client</Link>
                              </Button>
                            )}
                            <Button asChild variant="outline" size="sm" className="border-white/15">
                              <Link href={`/adminBillet/commandes/${t.orderId}`}>Commande</Link>
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <h3 className="text-xs uppercase tracking-wider text-[#FF6B00]/90 mb-2">
                  Lignée transferts ({searchQuery.data?.transfers.length ?? 0})
                </h3>
                {(searchQuery.data?.transfers.length ?? 0) === 0 ? (
                  <p className="text-white/40 text-sm">Pas de transfert lié.</p>
                ) : (
                  <ul className="space-y-1 text-sm text-white/70">
                    {searchQuery.data!.transfers.map((tr) => (
                      <li key={tr.id}>
                        #{tr.fromTicketId} → #{tr.toTicketId} · {tr.recipientName} (
                        {tr.recipientEmail}) ·{" "}
                        {new Date(tr.createdAt).toLocaleString("fr-FR")}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>
        )}

        {tab === "config" && (
          <section className="rounded-xl border border-white/10 bg-white/[0.02] p-4 max-w-xl space-y-4">
            {configQuery.isLoading ? (
              <p className="text-white/40 text-sm">Chargement…</p>
            ) : (
              <>
                <div>
                  <Label className="text-white/50 text-xs">Version minimale app</Label>
                  <Input
                    value={minAppVersion}
                    onChange={(e) => setMinAppVersion(e.target.value)}
                    className="mt-1.5 bg-white/5 border-white/15 text-white"
                  />
                </div>
                <label className="flex items-center gap-2 text-sm text-white/80">
                  <input
                    type="checkbox"
                    checked={forceUpdate}
                    onChange={(e) => setForceUpdate(e.target.checked)}
                  />
                  Forcer la mise à jour
                </label>
                <label className="flex items-center gap-2 text-sm text-white/80">
                  <input
                    type="checkbox"
                    checked={maintenanceMode}
                    onChange={(e) => setMaintenanceMode(e.target.checked)}
                  />
                  Mode maintenance
                </label>
                <div>
                  <Label className="text-white/50 text-xs">Message maintenance</Label>
                  <Textarea
                    value={maintenanceMessage}
                    onChange={(e) => setMaintenanceMessage(e.target.value)}
                    className="mt-1.5 bg-white/5 border-white/15 text-white min-h-[80px]"
                  />
                </div>
                <div>
                  <Label className="text-white/50 text-xs">
                    Motif (obligatoire si force-update / maintenance)
                  </Label>
                  <Input
                    value={configReason}
                    onChange={(e) => setConfigReason(e.target.value)}
                    className="mt-1.5 bg-white/5 border-white/15 text-white"
                  />
                </div>
                {configQuery.data?.updatedAt && (
                  <p className="text-white/35 text-xs">
                    Dernière MAJ : {new Date(configQuery.data.updatedAt).toLocaleString("fr-FR")}
                    {configQuery.data.updatedBy ? ` · ${configQuery.data.updatedBy}` : ""}
                  </p>
                )}
                <Button
                  type="button"
                  disabled={configMutation.isPending}
                  onClick={() => {
                    if ((forceUpdate || maintenanceMode) && !configReason.trim()) {
                      toast({
                        title: "Motif requis",
                        description: "Indiquez un motif pour force-update / maintenance.",
                        variant: "destructive",
                      });
                      return;
                    }
                    configMutation.mutate();
                  }}
                  className="bg-[#FF6B00] hover:bg-[#FF6B00]/90 text-black"
                >
                  Enregistrer
                </Button>
              </>
            )}
          </section>
        )}
      </AdminLayout>
    </AdminAuthGate>
  );
}
