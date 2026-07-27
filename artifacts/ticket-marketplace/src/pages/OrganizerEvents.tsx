import { useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { CalendarPlus, Trash2, BarChart2, Calendar, MapPin, Ticket, ScanLine, Download, Users } from "lucide-react";
import { motion } from "framer-motion";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { OrganizerAuthGate } from "@/components/layout/OrganizerAuthGate";
import { OrganizerLayout } from "@/components/layout/OrganizerLayout";
import { OrganizerEventStatsDialog } from "@/components/organizer/OrganizerEventStatsDialog";
import { OrganizerEventTeamDialog } from "@/components/organizer/OrganizerEventTeamDialog";
interface OrganizerEventSummary {
  id: number;
  title: string;
  category: string;
  city: string;
  date: string;
  imageUrl: string;
  minPrice: number;
  currency: string;
  totalSeats: number | null;
  remainingSeats: number | null;
  totalTicketsSold: number;
  revenue: number;
  pdfDownloadCount: number;
}

function StatBadge({
  icon: Icon,
  value,
  label,
  className,
}: {
  icon: typeof Ticket;
  value: number;
  label: string;
  className?: string;
}) {
  return (
    <span
      title={label}
      className={`inline-flex items-center gap-1 glass text-xs font-semibold px-2 py-0.5 rounded-full tabular-nums ${className ?? "text-white/90"}`}
    >
      <Icon className="w-3 h-3 shrink-0 opacity-80" />
      {value}
    </span>
  );
}

function useOrganizerEvents() {
  return useQuery<OrganizerEventSummary[]>({
    queryKey: ["organizer", "events"],
    queryFn: () => customFetch<OrganizerEventSummary[]>("/api/organizer/events"),
  });
}

export default function OrganizerEvents() {
  const { data: events, isLoading, isError } = useOrganizerEvents();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [statsEvent, setStatsEvent] = useState<OrganizerEventSummary | null>(null);
  const [teamEvent, setTeamEvent] = useState<OrganizerEventSummary | null>(null);

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      customFetch(`/api/organizer/events/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["organizer"] });
      toast({ title: "Événement supprimé", description: "L'événement a été supprimé avec succès." });
    },
    onError: () => {
      toast({ title: "Erreur", description: "Impossible de supprimer cet événement.", variant: "destructive" });
    },
  });

  return (
    <OrganizerAuthGate message="Connectez-vous pour accéder à vos événements.">
      <OrganizerLayout
        title="Mes événements"
        subtitle="Suivez les ventes et performances de chaque événement"
        actions={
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
        }
      >
        {isLoading ? (
          <div className="space-y-4">
            {Array(3)
              .fill(0)
              .map((_, i) => (
                <Skeleton key={i} className="h-28 w-full rounded-2xl bg-white/8" />
              ))}
          </div>
        ) : isError ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5 }}
            className="glass rounded-3xl p-10 md:p-16 text-center border border-red-500/20"
          >
            <h2 className="text-xl font-bold text-white mb-3">Impossible de charger vos événements</h2>
            <p className="text-white/50 mb-8 max-w-sm mx-auto">
              Une erreur s&apos;est produite. Réessayez dans un instant ou rafraîchissez la page.
            </p>
            <Button
              variant="accent"
              className="rounded-full px-8"
              onClick={() => queryClient.invalidateQueries({ queryKey: ["organizer", "events"] })}
            >
              Réessayer
            </Button>
          </motion.div>
        ) : !events || events.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5 }}
            className="glass rounded-3xl p-10 md:p-16 text-center border border-white/10"
          >
            <CalendarPlus className="w-16 h-16 text-orange-400/50 mx-auto mb-6" />
            <h2 className="text-xl font-bold text-white mb-3">Aucun événement pour l'instant</h2>
            <p className="text-white/50 mb-8 max-w-sm mx-auto">
              Créez votre premier événement et commencez à vendre des billets dès aujourd'hui.
            </p>
            <Button asChild variant="accent" className="rounded-full px-8">
              <Link href="/organizer/events/new">Créer mon premier événement</Link>
            </Button>
          </motion.div>
        ) : (
          <div className="space-y-4">
            {events.map((event, i) => (
              <motion.div
                key={event.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.06, duration: 0.5 }}
                className="glass-stat rounded-2xl group min-w-0"
              >
                <div className="flex flex-col md:flex-row min-w-0">
                  <div className="relative w-full md:w-36 h-40 md:h-auto md:min-h-[8.5rem] shrink-0 overflow-hidden">
                    <img
                      src={event.imageUrl}
                      alt={event.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                    <div className="absolute bottom-2 left-2 right-2 flex flex-wrap gap-1.5">
                      <StatBadge
                        icon={Download}
                        value={event.pdfDownloadCount ?? 0}
                        label="PDF téléchargés"
                        className="text-pink-200 border border-pink-400/25 bg-pink-500/20"
                      />
                      <StatBadge
                        icon={Ticket}
                        value={event.totalTicketsSold}
                        label={
                          event.totalSeats != null
                            ? `${event.totalTicketsSold}/${event.totalSeats} billets vendus · ${
                                event.remainingSeats ??
                                Math.max(0, event.totalSeats - event.totalTicketsSold)
                              } restants`
                            : "Billets vendus"
                        }
                        className="text-blue-200 border border-blue-400/25 bg-blue-500/20"
                      />
                    </div>
                  </div>
                  <div className="flex-1 p-4 md:p-5 min-w-0 flex flex-col gap-4">
                    <div className="min-w-0">
                      <span className="inline-block glass text-[#FF6B00] text-xs font-semibold px-2 py-0.5 rounded-full">
                        {event.category}
                      </span>
                      <h3 className="font-bold text-white text-base line-clamp-2 mt-2 break-words">
                        {event.title}
                      </h3>
                      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 sm:gap-3 mt-2 text-xs text-[#A0A0A0]">
                        <span className="flex items-center gap-1 min-w-0">
                          <Calendar className="w-3 h-3 shrink-0" />
                          <span className="truncate">{formatDateTime(event.date)}</span>
                        </span>
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3 shrink-0" />
                          {event.city}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col gap-4 border-t border-white/8 pt-4 md:border-0 md:pt-0">
                      <div className="flex items-center gap-4 sm:gap-6 shrink-0 flex-wrap">
                        <div className="min-w-0">
                          <p className="text-lg font-bold text-white tabular-nums">
                            {event.totalSeats != null
                              ? `${event.totalTicketsSold}/${event.totalSeats}`
                              : event.totalTicketsSold}
                          </p>
                          <p className="text-[#A0A0A0] text-xs flex items-center gap-1">
                            <Ticket className="w-3 h-3 shrink-0" />
                            {event.totalSeats != null
                              ? `Billets · ${
                                  event.remainingSeats ??
                                  Math.max(0, event.totalSeats - event.totalTicketsSold)
                                } restants`
                              : "Billets vendus"}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="text-lg font-bold text-pink-400 tabular-nums">
                            {event.pdfDownloadCount ?? 0}
                          </p>
                          <p className="text-[#A0A0A0] text-xs flex items-center gap-1">
                            <Download className="w-3 h-3 shrink-0" /> PDF
                          </p>
                        </div>
                        <div className="min-w-0 max-w-[10rem] sm:max-w-none">
                          <p className="text-base sm:text-lg font-bold text-green-400 truncate">
                            {formatCurrency(event.revenue, event.currency)}
                          </p>
                          <p className="text-[#A0A0A0] text-xs">Revenu</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end">
                        <Button
                          size="sm"
                          variant="outline"
                          className="glass border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/15 rounded-lg gap-1.5 flex-1 sm:flex-none min-w-[7.5rem]"
                          title="Contrôle QR à l'entrée"
                          asChild
                        >
                          <Link href={`/organizer/events/${event.id}/scan`}>
                            <ScanLine className="w-4 h-4 shrink-0" />
                            <span className="text-xs">Contrôle</span>
                          </Link>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="glass border-violet-500/40 text-violet-300 hover:bg-violet-500/15 rounded-lg gap-1.5 flex-1 sm:flex-none min-w-[7.5rem]"
                          title="Gérer l'équipe de scan"
                          onClick={() => setTeamEvent(event)}
                        >
                          <Users className="w-4 h-4 shrink-0" />
                          <span className="text-xs">Équipe</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="glass border-white/15 text-white hover:bg-white/10 rounded-lg gap-1.5 flex-1 sm:flex-none min-w-[7.5rem]"
                          title="Statistiques et tendances"
                          onClick={() => setStatsEvent(event)}
                        >
                          <BarChart2 className="w-4 h-4 shrink-0" />
                          <span className="text-xs">Stats</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="glass border-red-500/30 text-red-400 hover:bg-red-500/15 rounded-lg sm:flex-none"
                          title="Supprimer l'événement"
                          onClick={() => {
                            if (confirm(`Supprimer "${event.title}" ?`)) {
                              deleteMutation.mutate(event.id);
                            }
                          }}
                          disabled={deleteMutation.isPending}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
            </div>
        )}
      </OrganizerLayout>

      <OrganizerEventStatsDialog
        event={statsEvent}
        open={statsEvent != null}
        onOpenChange={(open) => !open && setStatsEvent(null)}
      />

      <OrganizerEventTeamDialog
        event={teamEvent}
        open={teamEvent != null}
        onOpenChange={(open) => !open && setTeamEvent(null)}
      />
    </OrganizerAuthGate>
  );
}
