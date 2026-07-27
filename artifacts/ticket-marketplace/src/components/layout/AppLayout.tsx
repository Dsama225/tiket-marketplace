import { ReactNode } from "react";
import { Navbar } from "./Navbar";
import { Link, useLocation } from "wouter";
import { isAdminRoute, isCinematicRoute, isVolunteerScanRoute } from "@/lib/pageTheme";
import { cn } from "@/lib/utils";

export function Footer({ cinematic }: { cinematic?: boolean }) {
  return (
    <footer
      className={cn(
        "mt-24 border-t",
        cinematic
          ? "footer-cinematic"
          : "border-border/40 bg-background/50 backdrop-blur-sm",
      )}
    >
      <div className="page-container pt-16 pb-8 md:pt-20 md:pb-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-10 lg:gap-8">
          <div className="sm:col-span-2 lg:col-span-3">
            <span
              className={cn(
                "text-2xl font-bold tracking-tighter",
                cinematic ? "text-white" : "text-primary",
              )}
            >
              BilletCI
            </span>
            <p
              className={cn(
                "mt-4 text-sm leading-relaxed max-w-xs",
                cinematic ? "text-[#A0A0A0]" : "text-muted-foreground",
              )}
            >
              Le pouls de la scène culturelle de Côte d&apos;Ivoire. Découvrez et réservez les
              meilleurs événements en quelques secondes.
            </p>
          </div>
          <div className="lg:col-span-3">
            <h3 className={cn("font-semibold mb-5", cinematic ? "text-white" : "")}>Explorer</h3>
            <ul className="space-y-3 text-sm text-[#A0A0A0]">
              <li>
                <Link href="/decouvrir" className="hover:text-[#FF6B00] transition-colors">
                  Tous les événements
                </Link>
              </li>
              <li>
                <Link href="/concerts" className="hover:text-[#FF6B00] transition-colors">
                  Concerts
                </Link>
              </li>
              <li>
                <Link href="/festivals" className="hover:text-[#FF6B00] transition-colors">
                  Festivals
                </Link>
              </li>
              <li>
                <Link href="/sports" className="hover:text-[#FF6B00] transition-colors">
                  Sports
                </Link>
              </li>
            </ul>
          </div>
          <div className="lg:col-span-3">
            <h3 className={cn("font-semibold mb-5", cinematic ? "text-white" : "")}>Support</h3>
            <ul
              className={cn(
                "space-y-3 text-sm",
                cinematic ? "text-[#A0A0A0]" : "text-muted-foreground",
              )}
            >
              <li>
                <a href="#" className="hover:text-[#FF6B00] transition-colors">
                  Centre d&apos;aide
                </a>
              </li>
              <li>
                <a href="#" className="hover:text-[#FF6B00] transition-colors">
                  Conditions d&apos;utilisation
                </a>
              </li>
              <li>
                <a href="#" className="hover:text-[#FF6B00] transition-colors">
                  Politique de confidentialité
                </a>
              </li>
              <li>
                <a href="#" className="hover:text-[#FF6B00] transition-colors">
                  Nous contacter
                </a>
              </li>
            </ul>
          </div>
          <div className="lg:col-span-3">
            <h3 className={cn("font-semibold mb-5", cinematic ? "text-white" : "")}>
              Organisateurs
            </h3>
            <ul
              className={cn(
                "space-y-3 text-sm",
                cinematic ? "text-[#A0A0A0]" : "text-muted-foreground",
              )}
            >
              <li>
                <Link href="/organizer" className="hover:text-[#FF6B00] transition-colors">
                  Tableau de bord
                </Link>
              </li>
              <li>
                <Link
                  href="/organizer/events/new"
                  className="hover:text-[#FF6B00] transition-colors"
                >
                  Créer un événement
                </Link>
              </li>
              <li>
                <Link href="/organizer/events" className="hover:text-[#FF6B00] transition-colors">
                  Mes événements
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div
          className={cn(
            "mt-16 pt-8 border-t flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm",
            cinematic ? "border-white/10 text-[#A0A0A0]" : "border-border text-muted-foreground",
          )}
        >
          <p>© {new Date().getFullYear()} BilletCI. Tous droits réservés.</p>
          <p className="font-medium text-white/90">Abidjan, Côte d&apos;Ivoire</p>
        </div>
      </div>
    </footer>
  );
}

export function AppLayout({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const volunteerScan = isVolunteerScanRoute(location);
  const adminShell = isAdminRoute(location);
  const cinematic = isCinematicRoute(location);

  if (volunteerScan || adminShell) {
    return (
      <div className="min-h-[100dvh] flex flex-col font-sans bg-[#050505] text-white overflow-x-hidden">
        <main className="flex-1 flex flex-col min-h-0 overflow-x-hidden">{children}</main>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "min-h-[100dvh] flex flex-col font-sans",
        cinematic && "bg-[#050505]",
      )}
    >
      <Navbar />
      <main className="flex-1 flex flex-col pt-[var(--navbar-height)]">{children}</main>
      <Footer cinematic={cinematic} />
    </div>
  );
}
