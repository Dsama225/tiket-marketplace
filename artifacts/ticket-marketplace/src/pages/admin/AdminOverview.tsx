import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { AdminAuthGate } from "@/components/layout/AdminAuthGate";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { AdminCountBadge } from "@/components/admin/AdminCountBadge";
import { ADMIN_MODULES } from "@/lib/adminModules";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { useAdminOrganizerBadges } from "@/hooks/useAdminOrganizerBadges";
import { useAdminEventBadges } from "@/hooks/useAdminEventBadges";
import { useAdminOrderBadges } from "@/hooks/useAdminOrderBadges";
import { useAdminOpsBadges } from "@/hooks/useAdminOpsBadges";
import { fetchAdminOverview } from "@/lib/adminOverviewApi";
import { formatCurrency } from "@/lib/format";

export default function AdminOverview() {
  const { admin } = useAdminAuth();
  const { data: organizerBadges } = useAdminOrganizerBadges();
  const { data: eventBadges } = useAdminEventBadges();
  const { data: orderBadges } = useAdminOrderBadges();
  const { data: opsBadges } = useAdminOpsBadges();
  const {
    data: overview,
    isLoading: overviewLoading,
    isError: overviewError,
  } = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: fetchAdminOverview,
  });

  const pendingOrganizers = organizerBadges?.pending ?? 0;
  const eventAttention = eventBadges?.attention ?? 0;
  const orderAttention = orderBadges?.attention ?? 0;
  const modules = ADMIN_MODULES.filter((m) => m.href !== "/adminBillet");

  const kpis = [
    {
      label: `Ventes (${overview?.salesPeriodDays ?? 30} j)`,
      value: overviewLoading
        ? "…"
        : formatCurrency(overview?.salesPeriodTotal ?? 0, overview?.salesCurrency ?? "XOF"),
      href: "/adminBillet/ventes",
    },
    {
      label: "Utilisateurs",
      value: overviewLoading ? "…" : String(overview?.usersCount ?? 0),
      href: "/adminBillet/utilisateurs",
    },
    {
      label: "Clients",
      value: overviewLoading ? "…" : String(overview?.clientsCount ?? 0),
      href: "/adminBillet/utilisateurs?role=client",
    },
    {
      label: "Organisateurs",
      value: overviewLoading ? "…" : String(overview?.organizersCount ?? 0),
      href: "/adminBillet/organisateurs",
    },
    {
      label: "Événements actifs",
      value: overviewLoading ? "…" : String(overview?.activeEventsCount ?? 0),
      href: "/adminBillet/evenements",
    },
    {
      label: "Incidents ouverts",
      value: overviewLoading ? "…" : String(overview?.openIncidents ?? 0),
      href: "/adminBillet/litiges?status=open",
    },
  ];

  return (
    <AdminAuthGate>
      <AdminLayout
        title="Vue d'ensemble"
        subtitle={`Bienvenue, ${admin?.name ?? "Admin"} — pilotage plateforme`}
      >
        {pendingOrganizers > 0 && (
          <Link href="/adminBillet/organisateurs?validation=pending">
            <span className="mb-4 flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 hover:bg-amber-500/15 transition-colors">
              <AdminCountBadge count={pendingOrganizers} pulse />
              <span className="min-w-0 text-sm">
                <span className="block text-amber-200 font-medium">
                  {pendingOrganizers === 1
                    ? "1 demande organisateur en attente"
                    : `${pendingOrganizers} demandes organisateur en attente`}
                </span>
                <span className="block text-amber-200/60 text-xs mt-0.5">
                  Un utilisateur souhaite devenir organisateur — ouvrir pour valider ou rejeter
                </span>
              </span>
            </span>
          </Link>
        )}

        {eventAttention > 0 && (
          <Link href="/adminBillet/evenements?suspended=true">
            <span className="mb-4 flex items-center gap-3 rounded-xl border border-orange-500/30 bg-orange-500/10 px-4 py-3 hover:bg-orange-500/15 transition-colors">
              <AdminCountBadge count={eventAttention} pulse />
              <span className="min-w-0 text-sm">
                <span className="block text-orange-200 font-medium">
                  {eventAttention === 1
                    ? "1 événement nécessite une attention"
                    : `${eventAttention} événements nécessitent une attention`}
                </span>
                <span className="block text-orange-200/60 text-xs mt-0.5">
                  Suspendus, signalements ouverts ou corrections demandées
                </span>
              </span>
            </span>
          </Link>
        )}

        {orderAttention > 0 && (
          <Link href="/adminBillet/litiges?status=open">
            <span className="mb-6 flex items-center gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 hover:bg-sky-500/15 transition-colors">
              <AdminCountBadge count={orderAttention} pulse />
              <span className="min-w-0 text-sm">
                <span className="block text-sky-200 font-medium">
                  {orderAttention === 1
                    ? "1 commande nécessite une attention"
                    : `${orderAttention} commandes nécessitent une attention`}
                </span>
                <span className="block text-sky-200/60 text-xs mt-0.5">
                  En attente, litiges ouverts ou remboursements en cours
                </span>
              </span>
            </span>
          </Link>
        )}

        {overviewError && (
          <p className="mb-4 text-sm text-red-300/90 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3">
            Impossible de charger les KPI. Vérifiez votre session admin et réessayez.
          </p>
        )}

        <section className="mb-8">
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 md:gap-4">
            {kpis.map((kpi) => (
              <Link key={kpi.label} href={kpi.href}>
                <span className="block rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] hover:border-white/20 transition-colors px-4 py-4 h-full">
                  <span className="block text-white/45 text-xs mb-1.5">{kpi.label}</span>
                  <span className="block text-2xl font-semibold text-white tabular-nums">
                    {kpi.value}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-white/80 mb-3 uppercase tracking-wider">
            Modules de gestion
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {modules.map((mod) => {
              const Icon = mod.icon;
              const pending =
                mod.href === "/adminBillet/organisateurs"
                  ? pendingOrganizers
                  : mod.href === "/adminBillet/evenements"
                    ? eventAttention
                    : mod.href === "/adminBillet/commandes"
                      ? orderAttention
                      : mod.href === "/adminBillet/litiges"
                        ? opsBadges?.disputesOpen ?? orderBadges?.disputed ?? 0
                        : mod.href === "/adminBillet/remboursements"
                          ? opsBadges?.refundPending ?? orderBadges?.refundPending ?? 0
                          : 0;
              return (
                <Link key={mod.href} href={mod.href}>
                  <span className="relative flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] hover:border-white/20 transition-colors p-4 min-h-[88px]">
                    <span className="mt-0.5 w-9 h-9 rounded-lg bg-[#FF6B00]/10 border border-[#FF6B00]/20 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 text-[#FF6B00]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="block text-sm font-medium text-white">{mod.label}</span>
                        <AdminCountBadge count={pending} />
                      </span>
                      <span className="block text-xs text-white/45 mt-1 leading-relaxed">
                        {mod.description}
                      </span>
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      </AdminLayout>
    </AdminAuthGate>
  );
}
