import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StaffAuthGate } from "@/components/layout/StaffAuthGate";
import { StaffLayout } from "@/components/layout/StaffLayout";
import { formatDateTime } from "@/lib/format";
import { Calendar, MapPin, ScanLine, Ticket } from "lucide-react";
import { motion } from "framer-motion";

interface StaffEventSummary {
  id: number;
  title: string;
  category: string;
  city: string;
  venue: string;
  date: string;
  imageUrl: string;
  staffRole: "scanner" | "manager";
  ticketSummary: { total: number; valid: number; used: number };
}

function useStaffEvents() {
  return useQuery<StaffEventSummary[]>({
    queryKey: ["staff", "events"],
    queryFn: () => customFetch<StaffEventSummary[]>("/api/staff/events"),
  });
}

const ROLE_LABELS = {
  scanner: "Scanner",
  manager: "Manager",
} as const;

export default function StaffEvents() {
  const { data: events, isLoading, isError } = useStaffEvents();

  return (
    <StaffAuthGate>
      <StaffLayout
        title="Espace contrôle"
        subtitle="Événements pour lesquels vous pouvez valider les billets"
        badge="Staff"
      >
        {isLoading ? (
          <div className="space-y-4">
            {Array(2)
              .fill(0)
              .map((_, i) => (
                <Skeleton key={i} className="h-32 w-full rounded-2xl bg-white/8" />
              ))}
          </div>
        ) : isError ? (
          <div className="glass rounded-2xl p-8 text-center border border-red-500/20">
            <p className="text-white mb-4">Impossible de charger vos événements.</p>
          </div>
        ) : !events || events.length === 0 ? (
          <div className="glass rounded-3xl p-10 text-center border border-white/10">
            <h2 className="text-xl font-bold text-white mb-3">Aucun événement assigné</h2>
            <p className="text-[#A0A0A0] text-sm max-w-sm mx-auto">
              Vous n&apos;avez pas encore été invité comme membre d&apos;équipe. Demandez à
              l&apos;organisateur de vous ajouter par e-mail.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {events.map((event, i) => (
              <motion.div
                key={event.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                className="glass-stat rounded-2xl overflow-hidden border border-white/10"
              >
                <div className="flex flex-col sm:flex-row min-w-0">
                  <div className="relative w-full sm:w-32 h-32 sm:h-auto shrink-0">
                    <img
                      src={event.imageUrl}
                      alt={event.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 p-4 md:p-5 min-w-0 flex flex-col gap-3">
                    <div>
                      <span className="text-cyan-400 text-xs font-semibold uppercase">
                        {ROLE_LABELS[event.staffRole]}
                      </span>
                      <h3 className="font-bold text-white text-lg line-clamp-2 mt-1">{event.title}</h3>
                      <div className="flex flex-wrap gap-3 mt-2 text-xs text-[#A0A0A0]">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {formatDateTime(event.date)}
                        </span>
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {event.city}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-4 flex-wrap">
                      <div className="flex gap-4 text-sm">
                        <span className="text-green-400 font-semibold tabular-nums">
                          {event.ticketSummary.valid} valides
                        </span>
                        <span className="text-cyan-400 font-semibold tabular-nums flex items-center gap-1">
                          <Ticket className="w-3.5 h-3.5" />
                          {event.ticketSummary.used} entrés
                        </span>
                      </div>
                      <Button asChild variant="accent" size="sm" className="rounded-xl">
                        <Link href={`/staff/events/${event.id}/scan`}>
                          <ScanLine className="w-4 h-4 mr-2" />
                          Ouvrir le scan
                        </Link>
                      </Button>
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </StaffLayout>
    </StaffAuthGate>
  );
}
