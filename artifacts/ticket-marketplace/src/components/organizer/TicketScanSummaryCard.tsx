import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Ticket, ScanLine, Clock, AlertCircle, ShoppingBag, Package } from "lucide-react";

export interface TicketScanSummary {
  declaredTotal?: number | null;
  remainingForSale?: number | null;
  total: number;
  valid: number;
  used: number;
  remaining?: number;
  active?: number;
  transferred?: number;
  cancelled?: number;
}

function StatCell({
  label,
  value,
  accent,
}: {
  label: string;
  value: string | number;
  accent?: "violet" | "cyan" | "green" | "amber";
}) {
  const accentClass =
    accent === "violet"
      ? "volunteer-stat-cell--accent-violet"
      : accent === "cyan"
        ? "volunteer-stat-cell--accent-cyan"
        : accent === "green"
          ? "volunteer-stat-cell--accent-green"
          : accent === "amber"
            ? "volunteer-stat-cell--accent-amber"
            : "";

  return (
    <div className={cn("volunteer-stat-cell", accentClass)}>
      <span className="volunteer-stat-label">{label}</span>
      <span className="volunteer-stat-value">{value}</span>
    </div>
  );
}

export function TicketScanSummaryCard({
  summary,
  loading,
  error,
  onRetry,
  variant = "default",
}: {
  summary?: TicketScanSummary;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  variant?: "default" | "volunteer";
}) {
  const declared = summary?.declaredTotal ?? null;
  const paid = summary?.total ?? 0;
  const remainingForSale =
    summary?.remainingForSale ?? (declared != null ? Math.max(0, declared - paid) : null);
  const scanned = summary?.used ?? 0;
  const notScanned = summary?.valid ?? 0;
  const remainingAtGate = summary?.remaining ?? notScanned;
  const salesProgress =
    declared != null && declared > 0 ? Math.round((paid / declared) * 100) : null;
  const entryProgress = paid > 0 ? Math.round((scanned / paid) * 100) : 0;

  if (variant === "volunteer") {
    return (
      <div className="glass-stat rounded-2xl p-3 sm:p-4 border border-white/10">
        <h3 className="font-semibold text-white text-sm mb-0.5">Billetterie</h3>
        <p className="text-[#A0A0A0] text-[0.65rem] sm:text-xs mb-3">Temps réel</p>

        {loading ? (
          <div className="volunteer-stats-grid volunteer-stats-grid--skeleton">
            {Array(6)
              .fill(0)
              .map((_, i) => (
                <Skeleton key={i} className="h-[4.25rem] rounded-xl bg-white/8" />
              ))}
          </div>
        ) : error ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-center space-y-3">
            <AlertCircle className="w-7 h-7 text-red-400 mx-auto" />
            <p className="text-xs text-red-200">Stats indisponibles</p>
            {onRetry && (
              <Button type="button" size="sm" variant="outline" className="rounded-lg h-8 text-xs" onClick={onRetry}>
                Réessayer
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="volunteer-stats-grid" role="group" aria-label="Statistiques billetterie">
              <StatCell
                label="Déclarés"
                value={declared != null ? declared : "—"}
                accent="violet"
              />
              <StatCell label="Vendus" value={paid} accent="violet" />
              <StatCell
                label="À vendre"
                value={remainingForSale != null ? remainingForSale : "—"}
                accent="violet"
              />
              <StatCell label="Scannés" value={scanned} accent="cyan" />
              <StatCell label="En attente" value={notScanned} accent="green" />
              <StatCell label="Rest. entrée" value={remainingAtGate} accent="amber" />
            </div>

            {(salesProgress != null || paid > 0) && (
              <div className="grid grid-cols-1 min-[390px]:grid-cols-2 gap-2">
                {salesProgress != null && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[0.65rem] text-[#A0A0A0]">
                      <span>Ventes</span>
                      <span className="tabular-nums">{salesProgress}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-violet-400 transition-all"
                        style={{ width: `${salesProgress}%` }}
                      />
                    </div>
                  </div>
                )}
                {paid > 0 && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[0.65rem] text-[#A0A0A0]">
                      <span>Entrées</span>
                      <span className="tabular-nums">{entryProgress}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-cyan-400 transition-all"
                        style={{ width: `${entryProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="glass-stat rounded-2xl p-5 border border-white/10">
      <h3 className="font-semibold text-white mb-1 text-sm">Billetterie de l&apos;événement</h3>
      <p className="text-[#A0A0A0] text-xs mb-4">Déclaration organisateur et suivi en direct</p>

      {loading ? (
        <div className="space-y-3">
          {Array(5)
            .fill(0)
            .map((_, i) => (
              <Skeleton key={i} className="h-8 rounded-lg bg-white/8" />
            ))}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-400 mx-auto" />
          <p className="text-sm text-red-200">Impossible de charger les statistiques des billets.</p>
          {onRetry && (
            <Button type="button" size="sm" variant="outline" className="rounded-lg" onClick={onRetry}>
              Réessayer
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-violet-500/25 bg-violet-500/10 p-3 space-y-2.5">
            <p className="text-xs font-semibold text-violet-200 uppercase tracking-wide flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5" />
              Déclaration organisateur
            </p>
            <div className="flex justify-between items-center text-sm">
              <span className="text-[#A0A0A0]">Capacité déclarée</span>
              <span className="font-bold text-white tabular-nums">
                {declared != null ? declared : "—"}
              </span>
            </div>
            <div className="flex justify-between items-center text-sm">
              <span className="flex items-center gap-2 text-[#A0A0A0]">
                <ShoppingBag className="w-3.5 h-3.5 text-violet-300" />
                Vendus (payés)
              </span>
              <span className="font-bold text-violet-300 tabular-nums">{paid}</span>
            </div>
            <div className="flex justify-between items-center text-sm pt-1 border-t border-white/10">
              <span className="text-violet-100">Restants à vendre</span>
              <span className="text-lg font-bold text-violet-200 tabular-nums">
                {remainingForSale != null ? remainingForSale : "—"}
              </span>
            </div>
            {salesProgress != null && (
              <div className="space-y-1 pt-1">
                <div className="flex justify-between text-xs text-[#A0A0A0]">
                  <span>Ventes</span>
                  <span className="tabular-nums">{salesProgress}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-violet-400 transition-all duration-500"
                    style={{ width: `${salesProgress}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-white/10 bg-white/5 p-3 space-y-2.5">
            <p className="text-xs font-semibold text-white/80 uppercase tracking-wide">
              Contrôle à l&apos;entrée
            </p>
            <div className="flex justify-between items-center text-sm">
              <span className="flex items-center gap-2 text-[#A0A0A0]">
                <ScanLine className="w-3.5 h-3.5 text-cyan-400" />
                Scannés (entrés)
              </span>
              <span className="font-bold text-cyan-400 tabular-nums">{scanned}</span>
            </div>
            <div className="flex justify-between items-center text-sm">
              <span className="flex items-center gap-2 text-[#A0A0A0]">
                <Clock className="w-3.5 h-3.5 text-green-400" />
                Non scannés
              </span>
              <span className="font-bold text-green-400 tabular-nums">{notScanned}</span>
            </div>
            <div className="flex justify-between items-center text-sm pt-1 border-t border-white/10">
              <span className="flex items-center gap-2 text-amber-100">
                <Ticket className="w-3.5 h-3.5" />
                Restants à l&apos;entrée
              </span>
              <span className="font-bold text-amber-300 tabular-nums">{remainingAtGate}</span>
            </div>
            {paid > 0 && (
              <div className="space-y-1 pt-1">
                <div className="flex justify-between text-xs text-[#A0A0A0]">
                  <span>Entrées validées</span>
                  <span className="tabular-nums">{entryProgress}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={cn("h-full rounded-full transition-all duration-500 bg-cyan-400")}
                    style={{ width: `${entryProgress}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
