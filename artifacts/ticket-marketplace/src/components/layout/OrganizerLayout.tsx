import { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { LayoutDashboard, CalendarPlus, ListMusic, Ticket, ArrowLeft, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { useOrganizerWalletStatus } from "@/hooks/useOrganizerWalletStatus";

const NAV = [
  { href: "/organizer", label: "Tableau de bord", icon: LayoutDashboard, match: "exact" as const },
  { href: "/organizer/events", label: "Mes événements", icon: ListMusic, match: "events-list" as const },
  { href: "/organizer/events/new", label: "Créer un événement", icon: CalendarPlus, match: "prefix" as const },
  { href: "/organizer/wallet", label: "Portefeuille", icon: Wallet, match: "prefix" as const },
];

function isNavActive(location: string, href: string, match: (typeof NAV)[number]["match"]) {
  if (match === "exact") return location === href;
  if (match === "events-list") return location === "/organizer/events";
  return location.startsWith(href);
}

function WalletNavBadge() {
  const { data } = useOrganizerWalletStatus();
  const status = data?.wallet?.status;
  if (!status || status === "none") {
    if (data && !data.wallet) {
      return (
        <span className="ml-auto text-[9px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-white/10 text-white/50">
          Demande
        </span>
      );
    }
    return null;
  }
  const styles: Record<string, string> = {
    pending: "bg-amber-500/20 text-amber-300",
    approved: "bg-emerald-500/20 text-emerald-300",
    rejected: "bg-red-500/20 text-red-300",
    suspended: "bg-orange-500/20 text-orange-300",
  };
  const labels: Record<string, string> = {
    pending: "En attente",
    approved: "Actif",
    rejected: "Refusé",
    suspended: "Suspendu",
  };
  return (
    <span
      className={cn(
        "ml-auto text-[9px] uppercase tracking-wide px-1.5 py-0.5 rounded shrink-0",
        styles[status] ?? "bg-white/10 text-white/50",
      )}
    >
      {labels[status] ?? status}
    </span>
  );
}

export function OrganizerLayout({
  children,
  title,
  subtitle,
  actions,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  const [location] = useLocation();

  return (
    <div className="page-cinematic min-h-screen overflow-x-hidden pb-16 md:pb-24">
      <div className="cinematic-orbs" aria-hidden />

      <div className="page-container relative z-10 pt-8 md:pt-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
          <aside className="lg:col-span-3 shrink-0">
            <nav className="glass-dark rounded-2xl p-3 space-y-1 lg:sticky lg:top-[calc(var(--navbar-height)+1rem)]">
              <p className="text-[#FF6B00] text-xs font-semibold uppercase tracking-wider px-3 py-2">
                Espace organisateur
              </p>
              {NAV.map(({ href, label, icon: Icon, match }) => (
                <Link key={href} href={href}>
                  <span
                    className={cn(
                      "flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors w-full min-w-0",
                      isNavActive(location, href, match)
                        ? "bg-[#FF6B00]/20 text-[#FF6B00] border border-[#FF6B00]/30"
                        : "text-white/70 hover:text-white hover:bg-white/8",
                    )}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{label}</span>
                    {href === "/organizer/wallet" ? <WalletNavBadge /> : null}
                  </span>
                </Link>
              ))}
              <div className="h-px bg-white/10 my-2" />
              <Link href="/decouvrir">
                <span className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-white/50 hover:text-white hover:bg-white/8 transition-colors min-w-0">
                  <Ticket className="w-4 h-4 shrink-0" />
                  <span className="truncate">Voir la marketplace</span>
                </span>
              </Link>
              <Link href="/">
                <span className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-white/50 hover:text-white hover:bg-white/8 transition-colors min-w-0">
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span className="truncate">Retour à l&apos;accueil</span>
                </span>
              </Link>
            </nav>
          </aside>

          <main className="lg:col-span-9 min-w-0">
            {(title || actions) && (
              <header className="flex flex-col gap-4 mb-8 md:mb-10 sm:flex-row sm:items-start sm:justify-between">
                {title && (
                  <div className="min-w-0 flex-1">
                    <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight break-words">
                      {title}
                    </h1>
                    {subtitle && (
                      <p className="text-[#A0A0A0] mt-1.5 text-sm leading-relaxed">{subtitle}</p>
                    )}
                  </div>
                )}
                {actions && (
                  <div className="flex flex-wrap gap-2 sm:gap-3 shrink-0 w-full sm:w-auto sm:justify-end">
                    {actions}
                  </div>
                )}
              </header>
            )}
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
