import { Link } from "wouter";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/format";
import { CalendarPlus, ListMusic, TrendingUp, Ticket, DollarSign, ShoppingBag, Download } from "lucide-react";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { OrganizerAuthGate } from "@/components/layout/OrganizerAuthGate";
import { OrganizerLayout } from "@/components/layout/OrganizerLayout";

interface OrganizerStats {
  totalEvents: number;
  totalTicketsSold: number;
  totalRevenue: number;
  paidOrders: number;
  totalPdfDownloads: number;
}

function useOrganizerStats() {
  return useQuery<OrganizerStats>({
    queryKey: ["organizer", "stats"],
    queryFn: () => customFetch<OrganizerStats>("/api/organizer/stats"),
  });
}

const FADE_UP = {
  hidden: { opacity: 0, y: 28 },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.1, duration: 0.55, ease: [0.25, 0.46, 0.45, 0.94] },
  }),
};

export default function OrganizerDashboard() {
  const { user } = useAuth();
  const { data: stats, isLoading, isError } = useOrganizerStats();

  return (
    <OrganizerAuthGate>
      <OrganizerLayout
        title={user ? `Bonjour, ${user.name.split(" ")[0]} 👋` : undefined}
        subtitle="Gérez vos événements et suivez vos ventes"
        actions={
          <>
            <Button
              asChild
              variant="outline"
              className="glass border-white/15 text-white hover:bg-white/10 rounded-xl w-full sm:w-auto"
            >
              <Link href="/organizer/events">
                <ListMusic className="w-4 h-4 mr-2 shrink-0" />
                Mes événements
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              className="glass border-white/15 text-white hover:bg-white/10 rounded-xl w-full sm:w-auto"
            >
              <Link href="/organizer/wallet">
                <DollarSign className="w-4 h-4 mr-2 shrink-0" />
                Portefeuille
              </Link>
            </Button>
            <Button
              asChild
              variant="accent"
              className="rounded-xl shadow-lg w-full sm:w-auto"
            >
              <Link href="/organizer/events/new">
                <CalendarPlus className="w-4 h-4 mr-2 shrink-0" />
                Créer un événement
              </Link>
            </Button>
          </>
        }
      >
        {isError && (
          <p className="mb-6 text-sm text-red-300/90 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3">
            Impossible de charger vos statistiques. Vérifiez votre connexion et réessayez.
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4 md:gap-6 mb-8 md:mb-10">
          {[
            {
              label: "Événements créés",
              value: stats?.totalEvents ?? 0,
              format: (v: number) => String(v),
              icon: CalendarPlus,
              color: "from-orange-500/20 to-orange-600/10",
              iconColor: "text-orange-400",
            },
            {
              label: "PDF téléchargés",
              value: stats?.totalPdfDownloads ?? 0,
              format: (v: number) => String(v),
              icon: Download,
              color: "from-pink-500/20 to-pink-600/10",
              iconColor: "text-pink-400",
            },
            {
              label: "Billets vendus",
              value: stats?.totalTicketsSold ?? 0,
              format: (v: number) => String(v),
              icon: Ticket,
              color: "from-blue-500/20 to-blue-600/10",
              iconColor: "text-blue-400",
            },
            {
              label: "Revenu total",
              value: stats?.totalRevenue ?? 0,
              format: (v: number) => formatCurrency(v, "XOF"),
              icon: DollarSign,
              color: "from-green-500/20 to-green-600/10",
              iconColor: "text-green-400",
            },
            {
              label: "Commandes payées",
              value: stats?.paidOrders ?? 0,
              format: (v: number) => String(v),
              icon: ShoppingBag,
              color: "from-purple-500/20 to-purple-600/10",
              iconColor: "text-purple-400",
            },
          ].map((card, i) => (
            <motion.div key={card.label} custom={i} initial="hidden" animate="show" variants={FADE_UP}>
              <div className="glass-stat rounded-2xl p-5 relative overflow-hidden min-w-0">
                <div className={`absolute inset-0 bg-gradient-to-br ${card.color} pointer-events-none`} />
                <div className="relative z-10 min-w-0">
                  <div className="flex items-center justify-between mb-4 gap-2">
                    <card.icon className={`w-5 h-5 shrink-0 ${card.iconColor}`} />
                    <TrendingUp className="w-4 h-4 text-white/20 shrink-0" />
                  </div>
                  {isLoading ? (
                    <Skeleton className="h-9 w-3/4 max-w-full bg-white/10 mb-2" />
                  ) : (
                    <p className="text-xl sm:text-2xl md:text-3xl font-bold text-white leading-tight mb-2 truncate">
                      {card.format(card.value)}
                    </p>
                  )}
                  <p className="text-[#A0A0A0] text-xs leading-snug">{card.label}</p>
                </div>
              </div>
            </motion.div>
          ))}
        </div>

        <section>
          <h2 className="text-[#A0A0A0] text-sm font-semibold uppercase tracking-wider mb-4 md:mb-6">
            Actions rapides
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6">
            {[
              {
                href: "/organizer/events/new",
                icon: CalendarPlus,
                title: "Nouvel événement",
                desc: "Créez un concert, festival ou sport",
                iconColor: "text-orange-400",
                gradient: "from-orange-500/15 to-orange-600/5",
              },
              {
                href: "/organizer/events",
                icon: ListMusic,
                title: "Gérer mes événements",
                desc: "Ventes, statistiques et tendances",
                iconColor: "text-blue-400",
                gradient: "from-blue-500/15 to-blue-600/5",
              },
              {
                href: "/decouvrir",
                icon: Ticket,
                title: "Voir la marketplace",
                desc: "Voir comment vos billets s'affichent",
                iconColor: "text-green-400",
                gradient: "from-green-500/15 to-green-600/5",
              },
            ].map((action) => (
              <Link key={action.href} href={action.href}>
                <div className="glass-stat rounded-2xl p-5 relative overflow-hidden cursor-pointer group hover:scale-[1.01] transition-transform min-w-0">
                  <div className={`absolute inset-0 bg-gradient-to-br ${action.gradient} pointer-events-none`} />
                  <div className="relative z-10 flex items-start gap-4 min-w-0">
                    <div className="glass rounded-xl p-2.5 shrink-0">
                      <action.icon className={`w-5 h-5 ${action.iconColor}`} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-white group-hover:text-[#FF6B00] transition-colors line-clamp-2">
                        {action.title}
                      </h3>
                      <p className="text-[#A0A0A0] text-xs mt-1 leading-relaxed">{action.desc}</p>
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </OrganizerLayout>
    </OrganizerAuthGate>
  );
}
