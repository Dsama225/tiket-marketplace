import { ReactNode, useState } from "react";
import { Link, useLocation } from "wouter";
import { Menu, LogOut, Shield } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { ADMIN_MODULES, isAdminModuleActive } from "@/lib/adminModules";
import { useAdminOrganizerBadges } from "@/hooks/useAdminOrganizerBadges";
import { useAdminEventBadges } from "@/hooks/useAdminEventBadges";
import { useAdminOrderBadges } from "@/hooks/useAdminOrderBadges";
import { useAdminWalletBadges } from "@/hooks/useAdminWalletBadges";
import { useAdminPayoutBadges } from "@/hooks/useAdminPayoutBadges";
import { useAdminOpsBadges } from "@/hooks/useAdminOpsBadges";
import { AdminCountBadge } from "@/components/admin/AdminCountBadge";

function AdminSidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const [location, setLocation] = useLocation();
  const { admin, logout } = useAdminAuth();
  const { data: organizerBadges } = useAdminOrganizerBadges();
  const { data: eventBadges } = useAdminEventBadges();
  const { data: orderBadges } = useAdminOrderBadges();
  const { data: walletBadges } = useAdminWalletBadges();
  const { data: payoutBadges } = useAdminPayoutBadges();
  const { data: opsBadges } = useAdminOpsBadges();
  const pendingOrganizers = organizerBadges?.pending ?? 0;
  const eventAttention = eventBadges?.attention ?? 0;
  const orderAttention = orderBadges?.attention ?? 0;
  const pendingWallets = walletBadges?.pending ?? 0;
  const payoutAttention = payoutBadges?.attention ?? 0;
  const refundPending = opsBadges?.refundPending ?? orderBadges?.refundPending ?? 0;
  const disputesOpen = opsBadges?.disputesOpen ?? orderBadges?.disputed ?? 0;

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-4 pt-5 pb-4 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#FF6B00]/15 border border-[#FF6B00]/30 flex items-center justify-center">
            <Shield className="w-5 h-5 text-[#FF6B00]" />
          </div>
          <div className="min-w-0">
            <p className="text-white font-semibold text-sm tracking-tight truncate">
              Admin BilletCI
            </p>
            <p className="text-white/40 text-[11px] truncate">platform_admin</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-0.5">
        <p className="text-[#FF6B00]/80 text-[10px] font-semibold uppercase tracking-wider px-3 py-2">
          Modules
        </p>
        {ADMIN_MODULES.map((mod) => {
          const Icon = mod.icon;
          const active = isAdminModuleActive(location, mod);
          const showOrganizerBadge =
            mod.href === "/adminBillet/organisateurs" && pendingOrganizers > 0;
          const showEventBadge =
            mod.href === "/adminBillet/evenements" && eventAttention > 0;
          const showOrderBadge =
            mod.href === "/adminBillet/commandes" && orderAttention > 0;
          const showRefundBadge =
            mod.href === "/adminBillet/remboursements" && refundPending > 0;
          const showDisputeBadge =
            mod.href === "/adminBillet/litiges" && disputesOpen > 0;
          const showWalletBadge =
            mod.href === "/adminBillet/portefeuilles" && pendingWallets > 0;
          const showPayoutBadge =
            mod.href === "/adminBillet/versements" && payoutAttention > 0;
          return (
            <Link key={mod.href} href={mod.href} onClick={onNavigate}>
              <span
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors w-full min-w-0",
                  active
                    ? "bg-[#FF6B00]/20 text-[#FF6B00] border border-[#FF6B00]/30"
                    : "text-white/65 hover:text-white hover:bg-white/8 border border-transparent",
                )}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate flex-1">{mod.label}</span>
                {showOrganizerBadge && (
                  <AdminCountBadge count={pendingOrganizers} className="shrink-0" />
                )}
                {showWalletBadge && (
                  <AdminCountBadge count={pendingWallets} className="shrink-0" />
                )}
                {showPayoutBadge && (
                  <AdminCountBadge count={payoutAttention} className="shrink-0" />
                )}
                {showRefundBadge && (
                  <AdminCountBadge count={refundPending} className="shrink-0" />
                )}
                {showDisputeBadge && (
                  <AdminCountBadge count={disputesOpen} className="shrink-0" />
                )}
                {showEventBadge && (
                  <AdminCountBadge count={eventAttention} className="shrink-0" />
                )}
                {showOrderBadge && (
                  <AdminCountBadge count={orderAttention} className="shrink-0" />
                )}
              </span>
            </Link>
          );
        })}
      </nav>

      <div className="px-3 py-4 border-t border-white/10 space-y-2">
        {admin && (
          <p className="text-white/40 text-xs px-2 truncate">{admin.email}</p>
        )}
        <Button
          type="button"
          variant="outline"
          className="w-full justify-start rounded-xl border-white/15 text-white/70 hover:text-white hover:bg-white/8 h-10"
          onClick={() => {
            logout();
            setLocation("/adminBillet/login");
          }}
        >
          <LogOut className="w-4 h-4 mr-2" />
          Déconnexion
        </Button>
      </div>
    </div>
  );
}

export function AdminLayout({
  children,
  title,
  subtitle,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-[100dvh] bg-[#07070a] text-white flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-white/10 bg-[#0c0c10]">
        <AdminSidebarNav />
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/60"
            aria-label="Fermer le menu"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute left-0 top-0 bottom-0 w-72 bg-[#0c0c10] border-r border-white/10 flex flex-col shadow-2xl">
            <AdminSidebarNav onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#07070a]/90 backdrop-blur-md">
          <div className="flex items-center gap-3 px-4 md:px-8 h-14">
            <button
              type="button"
              className="lg:hidden p-2 -ml-1 rounded-lg text-white/70 hover:text-white hover:bg-white/8"
              onClick={() => setMobileOpen(true)}
              aria-label="Ouvrir le menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex-1">
              {title && (
                <h1 className="text-base md:text-lg font-semibold tracking-tight truncate">
                  {title}
                </h1>
              )}
              {subtitle && (
                <p className="text-white/45 text-xs truncate hidden sm:block">{subtitle}</p>
              )}
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-[#FF6B00]/90 border border-[#FF6B00]/25 bg-[#FF6B00]/10 px-2.5 py-1 rounded-md">
              Super Admin
            </span>
          </div>
        </header>

        <main className="flex-1 px-4 md:px-8 py-6 md:py-8 max-w-6xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
