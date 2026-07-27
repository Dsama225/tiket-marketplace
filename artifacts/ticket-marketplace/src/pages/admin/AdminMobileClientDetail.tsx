import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { AdminAuthGate } from "@/components/layout/AdminAuthGate";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Button } from "@/components/ui/button";
import {
  fetchAdminMobileClientDetail,
  getAdminMobileApiErrorMessage,
} from "@/lib/adminMobileApi";
import { orderStatusLabel, paymentMethodLabel } from "@/lib/labels";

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

export default function AdminMobileClientDetail() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["admin", "mobile", "client", id],
    queryFn: () => fetchAdminMobileClientDetail(id),
    enabled: Number.isFinite(id),
  });

  return (
    <AdminAuthGate>
      <AdminLayout
        title={data?.user.name ?? "Client mobile"}
        subtitle="Activité Ticket-Booker — billets, achats, transferts"
      >
        <div className="mb-4">
          <Button asChild variant="ghost" size="sm" className="text-white/60 -ml-2">
            <Link href="/adminBillet/mobile">
              <ArrowLeft className="w-4 h-4 mr-1" />
              Retour app mobile
            </Link>
          </Button>
        </div>

        {isLoading && <p className="text-white/40 text-sm">Chargement…</p>}
        {isError && (
          <p className="text-red-300 text-sm">{getAdminMobileApiErrorMessage(error)}</p>
        )}

        {data && (
          <>
            <Section title="Profil">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm mb-4">
                <div>
                  <p className="text-white/40 text-xs">Email</p>
                  <p className="text-white break-all">{data.user.email}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Téléphone</p>
                  <p className="text-white">{data.user.phone || "—"}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Statut</p>
                  <p className="text-white capitalize">{data.user.accountStatus}</p>
                </div>
                <div>
                  <p className="text-white/40 text-xs">Inscription</p>
                  <p className="text-white">
                    {new Date(data.user.createdAt).toLocaleString("fr-FR")}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm" className="border-white/15">
                  <Link href={`/adminBillet/utilisateurs/${data.user.id}`}>
                    Fiche utilisateur admin
                  </Link>
                </Button>
                {data.user.purchaseBlocked && (
                  <span className="text-[11px] px-2 py-0.5 rounded-md border border-red-500/25 text-red-300">
                    Achats bloqués
                  </span>
                )}
              </div>
            </Section>

            <Section title="Résumé">
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <Stat label="Achats" value={data.stats.paidOrders} />
                <Stat label="Billets" value={data.stats.ticketsOwned} />
                <Stat label="Valides" value={data.stats.validTickets} />
                <Stat label="Transférés" value={data.stats.transfersSent} />
                <Stat label="Reçus" value={data.stats.transfersReceived} />
              </div>
            </Section>

            <Section title="Transferts envoyés (vers qui)">
              {data.transfersSent.length === 0 ? (
                <p className="text-white/40 text-sm">Aucun transfert envoyé.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-white/40 text-[11px] uppercase border-b border-white/10">
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 pr-3">Événement</th>
                        <th className="py-2 pr-3">Destinataire</th>
                        <th className="py-2">Billets</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.transfersSent.map((t) => (
                        <tr key={t.id} className="border-b border-white/5">
                          <td className="py-2 pr-3 text-white/55 whitespace-nowrap">
                            {new Date(t.createdAt).toLocaleString("fr-FR")}
                          </td>
                          <td className="py-2 pr-3 text-white">{t.eventTitle}</td>
                          <td className="py-2 pr-3">
                            <Link
                              href={`/adminBillet/mobile/clients/${t.toUserId}`}
                              className="text-white hover:text-[#FF6B00]"
                            >
                              {t.toUserName ?? t.recipientName}
                            </Link>
                            <p className="text-white/35 text-xs">
                              {t.toUserEmail ?? t.recipientEmail}
                            </p>
                          </td>
                          <td className="py-2 text-white/60">
                            #{t.fromTicketId} → #{t.toTicketId}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Section>

            <Section title="Transferts reçus (de qui)">
              {data.transfersReceived.length === 0 ? (
                <p className="text-white/40 text-sm">Aucun transfert reçu.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-white/40 text-[11px] uppercase border-b border-white/10">
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 pr-3">Événement</th>
                        <th className="py-2 pr-3">Expéditeur</th>
                        <th className="py-2">Billets</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.transfersReceived.map((t) => (
                        <tr key={t.id} className="border-b border-white/5">
                          <td className="py-2 pr-3 text-white/55 whitespace-nowrap">
                            {new Date(t.createdAt).toLocaleString("fr-FR")}
                          </td>
                          <td className="py-2 pr-3 text-white">{t.eventTitle}</td>
                          <td className="py-2 pr-3">
                            <Link
                              href={`/adminBillet/mobile/clients/${t.fromUserId}`}
                              className="text-white hover:text-[#FF6B00]"
                            >
                              {t.fromUserName}
                            </Link>
                            <p className="text-white/35 text-xs">{t.fromUserEmail}</p>
                          </td>
                          <td className="py-2 text-white/60">
                            #{t.fromTicketId} → #{t.toTicketId}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Section>

            <Section title="Commandes / achats">
              {data.orders.length === 0 ? (
                <p className="text-white/40 text-sm">Aucune commande.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-white/40 text-[11px] uppercase border-b border-white/10">
                        <th className="py-2 pr-3">#</th>
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 pr-3">Statut</th>
                        <th className="py-2 pr-3">Paiement</th>
                        <th className="py-2 pr-3">Total</th>
                        <th className="py-2">Lien</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.orders.map((o) => (
                        <tr key={o.id} className="border-b border-white/5">
                          <td className="py-2 pr-3 text-white">{o.id}</td>
                          <td className="py-2 pr-3 text-white/55">
                            {new Date(o.createdAt).toLocaleString("fr-FR")}
                          </td>
                          <td className="py-2 pr-3 text-white">{orderStatusLabel(o.status)}</td>
                          <td className="py-2 pr-3 text-white/70">
                            {paymentMethodLabel(o.paymentMethod)}
                          </td>
                          <td className="py-2 pr-3 text-white">
                            {o.total} {o.currency}
                          </td>
                          <td className="py-2">
                            <Link
                              href={`/adminBillet/commandes/${o.id}`}
                              className="text-[#FF6B00] hover:underline"
                            >
                              Ouvrir
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Section>

            <Section title="Billets détenus">
              {data.tickets.length === 0 ? (
                <p className="text-white/40 text-sm">Aucun billet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-white/40 text-[11px] uppercase border-b border-white/10">
                        <th className="py-2 pr-3">#</th>
                        <th className="py-2 pr-3">Événement</th>
                        <th className="py-2 pr-3">Type</th>
                        <th className="py-2 pr-3">Statut</th>
                        <th className="py-2 pr-3">Transferts</th>
                        <th className="py-2">Commande</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.tickets.map((t) => (
                        <tr key={t.id} className="border-b border-white/5">
                          <td className="py-2 pr-3 text-white">{t.id}</td>
                          <td className="py-2 pr-3 text-white">{t.eventTitle}</td>
                          <td className="py-2 pr-3 text-white/70">{t.ticketTypeName}</td>
                          <td className="py-2 pr-3 text-white/70">{t.status}</td>
                          <td className="py-2 pr-3 text-white/70">{t.transferCount}</td>
                          <td className="py-2">
                            <Link
                              href={`/adminBillet/commandes/${t.orderId}`}
                              className="text-[#FF6B00] hover:underline"
                            >
                              #{t.orderId}
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Section>
          </>
        )}
      </AdminLayout>
    </AdminAuthGate>
  );
}
