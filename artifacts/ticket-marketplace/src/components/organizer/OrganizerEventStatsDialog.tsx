import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { formatCurrency } from "@/lib/format";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Link } from "wouter";
import {
  BarChart2,
  Ticket,
  DollarSign,
  ShoppingBag,
  TrendingUp,
  ExternalLink,
  Download,
} from "lucide-react";
import { motion } from "framer-motion";

export interface OrganizerEventStatsDetail {
  eventId: number;
  totalTicketsSold: number;
  revenue: number;
  pdfDownloadCount: number;
  paidOrders: number;
  soldByType: Array<{ typeId: number; name: string; sold: number; revenue: number }>;
  salesTrend: Array<{ date: string; tickets: number; revenue: number }>;
  pdfDownloadsTrend: Array<{ date: string; downloads: number }>;
}

interface EventSummary {
  id: number;
  title: string;
  currency: string;
  imageUrl: string;
}

function lastNDays(n: number): string[] {
  const dates: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - i);
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

function emptyTrendDays() {
  return lastNDays(7).map((date) => ({ date, tickets: 0, revenue: 0, downloads: 0 }));
}

function normalizeStats(raw: Partial<OrganizerEventStatsDetail> & Pick<OrganizerEventStatsDetail, "eventId">): OrganizerEventStatsDetail {
  const days = emptyTrendDays();
  const salesByDate = new Map((raw.salesTrend ?? []).map((d) => [d.date, d]));
  const pdfByDate = new Map((raw.pdfDownloadsTrend ?? []).map((d) => [d.date, d]));

  return {
    eventId: raw.eventId,
    totalTicketsSold: raw.totalTicketsSold ?? 0,
    revenue: raw.revenue ?? 0,
    pdfDownloadCount: raw.pdfDownloadCount ?? 0,
    paidOrders: raw.paidOrders ?? 0,
    soldByType: raw.soldByType ?? [],
    salesTrend: days.map((date) => ({
      date,
      tickets: salesByDate.get(date)?.tickets ?? 0,
      revenue: salesByDate.get(date)?.revenue ?? 0,
    })),
    pdfDownloadsTrend: days.map((date) => ({
      date,
      downloads: pdfByDate.get(date)?.downloads ?? 0,
    })),
  };
}

function useEventStats(eventId: number | null, enabled: boolean) {
  return useQuery<OrganizerEventStatsDetail>({
    queryKey: ["organizer", "events", eventId, "stats"],
    queryFn: async () => {
      const raw = await customFetch<Partial<OrganizerEventStatsDetail> & { eventId: number }>(
        `/api/organizer/events/${eventId}/stats`,
      );
      return normalizeStats(raw);
    },
    enabled: enabled && eventId != null,
  });
}

function TrendBars({
  data,
  getValue,
  colorClass,
}: {
  data?: Array<{ date: string }>;
  getValue: (item: { date: string }) => number;
  colorClass: string;
}) {
  const points = data ?? [];
  const max = Math.max(...points.map(getValue), 1);

  if (points.length === 0) {
    return (
      <p className="text-[11px] text-[#A0A0A0] mt-4 text-center py-6">Aucune donnée sur cette période</p>
    );
  }

  return (
    <div className="mt-3">
      <div className="flex items-end gap-1.5 h-28 px-1">
        {points.map((item, i) => {
          const value = getValue(item);
          const height = value > 0 ? Math.max((value / max) * 100, 8) : 2;
          return (
            <motion.div
              key={item.date}
              initial={{ scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ delay: i * 0.05, duration: 0.4 }}
              className="flex-1 flex flex-col items-center justify-end h-full origin-bottom"
            >
              <span className="text-[10px] text-white/50 mb-1 tabular-nums">{value > 0 ? value : ""}</span>
              <div
                className={`w-full rounded-t-lg ${colorClass} opacity-90 transition-opacity hover:opacity-100`}
                style={{ height: `${height}%` }}
              />
            </motion.div>
          );
        })}
      </div>
      <div className="flex gap-1.5 mt-2 px-1">
        {points.map((item) => (
          <span key={item.date} className="flex-1 text-[9px] text-center text-white/35 truncate">
            {new Date(item.date + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "short" })}
          </span>
        ))}
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  icon: Icon,
  gradient,
  iconColor,
  delay,
}: {
  label: string;
  value: string;
  icon: typeof Ticket;
  gradient: string;
  iconColor: string;
  delay: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.35 }}
      className="glass-stat rounded-xl p-4 relative overflow-hidden min-w-0"
    >
      <div className={`absolute inset-0 bg-gradient-to-br ${gradient} pointer-events-none`} />
      <div className="relative z-10">
        <div className="flex items-center justify-between mb-2">
          <Icon className={`w-4 h-4 ${iconColor}`} />
          <TrendingUp className="w-3.5 h-3.5 text-white/15" />
        </div>
        <p className="text-xl font-bold text-white tabular-nums truncate">{value}</p>
        <p className="text-[#A0A0A0] text-[11px] mt-1 leading-snug">{label}</p>
      </div>
    </motion.div>
  );
}

export function OrganizerEventStatsDialog({
  event,
  open,
  onOpenChange,
}: {
  event: EventSummary | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: stats, isLoading, isError } = useEventStats(event?.id ?? null, open);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto glass border-white/15 bg-[#0d0d12]/95 text-white sm:rounded-2xl">
        <DialogHeader>
          <div className="flex items-start gap-4 pr-8">
            {event?.imageUrl && (
              <img
                src={event.imageUrl}
                alt=""
                className="w-14 h-14 rounded-xl object-cover shrink-0 border border-white/10"
              />
            )}
            <div className="min-w-0">
              <DialogTitle className="text-white text-left line-clamp-2">
                {event?.title ?? "Statistiques"}
              </DialogTitle>
              <DialogDescription className="text-[#A0A0A0] text-left">
                Performances et tendances sur les 7 derniers jours
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {isLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-2 gap-3 py-2">
            {Array(5)
              .fill(0)
              .map((_, i) => (
                <Skeleton key={i} className="h-20 rounded-xl bg-white/8" />
              ))}
          </div>
        ) : isError || !stats ? (
          <p className="text-red-400 text-sm py-6 text-center">
            Impossible de charger les statistiques de cet événement.
          </p>
        ) : (
          <div className="space-y-5 py-1">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <KpiCard
                label="Billets vendus"
                value={String(stats.totalTicketsSold)}
                icon={Ticket}
                gradient="from-blue-500/20 to-blue-600/10"
                iconColor="text-blue-400"
                delay={0.05}
              />
              <KpiCard
                label="Revenu total"
                value={formatCurrency(stats.revenue, event?.currency ?? "XOF")}
                icon={DollarSign}
                gradient="from-green-500/20 to-green-600/10"
                iconColor="text-green-400"
                delay={0.1}
              />
              <KpiCard
                label="PDF téléchargés"
                value={String(stats.pdfDownloadCount)}
                icon={Download}
                gradient="from-pink-500/20 to-pink-600/10"
                iconColor="text-pink-400"
                delay={0.12}
              />
              <KpiCard
                label="Commandes payées"
                value={String(stats.paidOrders)}
                icon={ShoppingBag}
                gradient="from-purple-500/20 to-purple-600/10"
                iconColor="text-purple-400"
                delay={0.15}
              />
              <KpiCard
                label="Types de billets"
                value={String(stats.soldByType?.length ?? 0)}
                icon={BarChart2}
                gradient="from-cyan-500/20 to-cyan-600/10"
                iconColor="text-cyan-400"
                delay={0.25}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="glass rounded-2xl p-4 border border-white/8">
                <div className="flex items-center gap-2 mb-1">
                  <Download className="w-4 h-4 text-pink-400" />
                  <h3 className="text-sm font-semibold text-white">Téléchargements PDF</h3>
                </div>
                <p className="text-[11px] text-[#A0A0A0]">Billets PDF générés par les clients</p>
                <TrendBars
                  data={stats.pdfDownloadsTrend}
                  getValue={(d) => (d as { downloads: number }).downloads}
                  colorClass="bg-gradient-to-t from-pink-600 to-pink-400"
                />
              </div>

              <div className="glass rounded-2xl p-4 border border-white/8">
                <div className="flex items-center gap-2 mb-1">
                  <Ticket className="w-4 h-4 text-blue-400" />
                  <h3 className="text-sm font-semibold text-white">Tendance des ventes</h3>
                </div>
                <p className="text-[11px] text-[#A0A0A0]">Billets vendus par jour</p>
                <TrendBars
                  data={stats.salesTrend}
                  getValue={(d) => (d as { tickets: number }).tickets}
                  colorClass="bg-gradient-to-t from-blue-600 to-[#FF6B00]"
                />
              </div>
            </div>

            {(stats.soldByType?.length ?? 0) > 0 && (
              <div className="glass rounded-2xl p-4 border border-white/8">
                <h3 className="text-sm font-semibold text-white mb-3">Répartition par tarif</h3>
                <div className="space-y-2">
                  {stats.soldByType.map((type) => {
                    const maxSold = Math.max(...stats.soldByType.map((t) => t.sold), 1);
                    const width = type.sold > 0 ? Math.max((type.sold / maxSold) * 100, 6) : 0;
                    return (
                      <div key={type.typeId} className="min-w-0">
                        <div className="flex justify-between text-xs mb-1 gap-2">
                          <span className="text-white/80 truncate">{type.name}</span>
                          <span className="text-[#A0A0A0] shrink-0 tabular-nums">
                            {type.sold} · {formatCurrency(type.revenue, event?.currency ?? "XOF")}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-white/8 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#FF6B00] to-orange-400"
                            style={{ width: `${width}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {event && (
              <Button
                asChild
                variant="outline"
                className="w-full glass border-white/15 text-white hover:bg-white/10 rounded-xl"
              >
                <Link href={`/events/${event.id}`}>
                  <ExternalLink className="w-4 h-4 mr-2" />
                  Voir la page publique de l&apos;événement
                </Link>
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
