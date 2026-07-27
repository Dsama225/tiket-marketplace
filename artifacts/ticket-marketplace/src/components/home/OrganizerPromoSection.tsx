import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { BarChart3, Calendar, Ticket, TrendingUp } from "lucide-react";

export function OrganizerPromoSection() {
  return (
    <section className="py-24 md:py-32">
      <div className="page-container">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          <div className="lg:col-span-5 space-y-6">
            <p className="text-[#FF6B00] text-sm font-semibold tracking-widest uppercase">
              Pour les organisateurs
            </p>
            <h2 className="text-3xl md:text-4xl lg:text-5xl font-bold text-white leading-tight tracking-tight">
              Organisez votre prochain événement
            </h2>
            <p className="text-[#A0A0A0] text-lg leading-relaxed max-w-lg">
              Créez, gérez et vendez des billets pour vos concerts, festivals et événements
              en quelques minutes. Tableau de bord, statistiques et paiements en un seul endroit.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 pt-2">
              <Button
                asChild
                size="lg"
                variant="accent"
                className="rounded-full px-8 h-12 font-semibold shadow-lg glow-primary"
              >
                <Link href="/organizer">Espace Organisateur</Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="rounded-full px-8 h-12 glass border-white/20 text-white hover:bg-white/10 font-medium"
              >
                <Link href="/organizer/events/new">Créer un événement</Link>
              </Button>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div
              className="relative rounded-2xl border border-white/10 bg-[#0F0F0F] p-6 md:p-8 shadow-2xl overflow-hidden"
              aria-hidden
            >
              <div className="absolute inset-0 bg-gradient-to-br from-[#FF6B00]/10 via-transparent to-transparent pointer-events-none" />
              <div className="relative space-y-6">
                <div className="flex items-center justify-between">
                  <span className="text-white/90 font-semibold">Tableau de bord</span>
                  <span className="text-xs text-[#A0A0A0]">Cette semaine</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { icon: Ticket, label: "Billets vendus", value: "1 248" },
                    { icon: TrendingUp, label: "Revenus", value: "4,2M" },
                    { icon: Calendar, label: "Événements", value: "12" },
                    { icon: BarChart3, label: "Taux remplissage", value: "87%" },
                  ].map(({ icon: Icon, label, value }) => (
                    <div
                      key={label}
                      className="glass-stat rounded-xl p-4 border border-white/8"
                    >
                      <Icon className="w-4 h-4 text-[#FF6B00] mb-2" />
                      <p className="text-lg font-bold text-white">{value}</p>
                      <p className="text-[10px] text-[#A0A0A0] mt-0.5 leading-tight">{label}</p>
                    </div>
                  ))}
                </div>
                <div className="rounded-xl bg-white/5 border border-white/8 p-4 h-36 flex items-end gap-1">
                  {[40, 65, 45, 80, 55, 90, 70, 85, 60, 95, 75, 88].map((h, i) => (
                    <div
                      key={i}
                      className="flex-1 rounded-t-sm bg-gradient-to-t from-[#FF6B00]/80 to-[#FF6B00]/30"
                      style={{ height: `${h}%` }}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
