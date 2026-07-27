import { ReactNode } from "react";
import { Link } from "wouter";
import { ArrowLeft } from "lucide-react";

export function StaffLayout({
  children,
  title,
  subtitle,
  badge,
  backHref = "/staff",
  backLabel = "Mes événements",
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  badge?: string;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <div className="page-cinematic min-h-[100dvh] overflow-x-hidden">
      <div className="cinematic-orbs" aria-hidden />

      <div className="volunteer-scan-shell relative z-10 max-w-4xl">
        <div className="mb-4 sm:mb-6">
          <Link href={backHref}>
            <span className="inline-flex items-center gap-2 text-sm text-white/50 hover:text-white transition-colors mb-4">
              <ArrowLeft className="w-4 h-4" />
              {backLabel}
            </span>
          </Link>

          {(title || badge) && (
            <header className="space-y-2">
              {badge && (
                <span className="inline-block text-cyan-400 text-xs font-semibold uppercase tracking-wider glass px-2.5 py-1 rounded-full border border-cyan-500/30">
                  {badge}
                </span>
              )}
              {title && (
                <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight break-words">
                  {title}
                </h1>
              )}
              {subtitle && <p className="text-[#A0A0A0] text-sm">{subtitle}</p>}
            </header>
          )}
        </div>

        <main className="min-w-0">{children}</main>
      </div>
    </div>
  );
}
