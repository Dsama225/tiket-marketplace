import { FormEvent, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  ScanLine,
  CheckCircle2,
  XCircle,
  Ticket,
  User,
  QrCode,
  Camera,
  Keyboard,
  ShieldCheck,
  IdCard,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { QrCameraScanner } from "@/components/organizer/QrCameraScanner";
import { TicketScanSummaryCard } from "@/components/organizer/TicketScanSummaryCard";

export interface TicketScanSummary {
  declaredTotal?: number | null;
  remainingForSale?: number | null;
  total: number;
  valid: number;
  used: number;
  remaining?: number;
  active?: number;
  transferred?: number;
  requireIdCheck?: boolean;
}

export interface TicketValidateResult {
  valid: boolean;
  message?: string;
  error?: string;
  reason?: string;
  holderName?: string;
  ticketTypeName?: string;
  requireIdCheck?: boolean;
  checks?: {
    found: boolean;
    paid: boolean;
    correctEvent: boolean;
    notUsed: boolean;
  };
}

interface EventTicketScanPanelProps {
  qrInput: string;
  onQrInputChange: (value: string) => void;
  onValidate: (e: FormEvent) => void;
  onQrDetected?: (code: string) => void;
  isValidating: boolean;
  lastResult: TicketValidateResult | null;
  summary?: TicketScanSummary;
  summaryLoading?: boolean;
  summaryError?: boolean;
  onSummaryRetry?: () => void;
  defaultMode?: "camera" | "manual";
  layout?: "default" | "volunteer";
}

export function EventTicketScanPanel({
  qrInput,
  onQrInputChange,
  onValidate,
  onQrDetected,
  isValidating,
  lastResult,
  summary,
  summaryLoading,
  summaryError,
  onSummaryRetry,
  defaultMode = "camera",
  layout = "default",
}: EventTicketScanPanelProps) {
  const [mode, setMode] = useState<"camera" | "manual">(defaultMode);
  const isVolunteer = layout === "volunteer";
  const requireId = Boolean(summary?.requireIdCheck || lastResult?.requireIdCheck);

  return (
    <div
      className={cn(
        isVolunteer ? "volunteer-scan-grid" : "grid grid-cols-1 lg:grid-cols-3 gap-6",
      )}
    >
      <div className={cn(isVolunteer ? "space-y-3 min-w-0 volunteer-scan-primary" : "lg:col-span-2 space-y-6")}>
        <div
          className={cn(
            "glass-stat rounded-2xl border border-white/10",
            isVolunteer ? "p-3 sm:p-4" : "p-5 md:p-6",
          )}
        >
          <div className="flex items-center gap-2 mb-1">
            <ScanLine className="w-5 h-5 text-cyan-400 shrink-0" />
            <h3 className="font-semibold text-white text-sm sm:text-base">Contrôle à l&apos;entrée</h3>
          </div>
          <p className="text-[#A0A0A0] text-xs mb-4 leading-relaxed">
            Scannez le QR du billet. Le serveur vérifie le paiement et marque le billet comme utilisé
            immédiatement.
          </p>

          <div className="grid grid-cols-2 gap-2 mb-4">
            <Button
              type="button"
              size="sm"
              variant={mode === "camera" ? "accent" : "outline"}
              className={cn(
                "rounded-xl h-10 text-xs sm:text-sm",
                mode !== "camera" && "glass border-white/15 text-white hover:bg-white/10",
              )}
              onClick={() => setMode("camera")}
            >
              <Camera className="w-4 h-4 mr-1.5 shrink-0" />
              Caméra
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === "manual" ? "accent" : "outline"}
              className={cn(
                "rounded-xl h-10 text-xs sm:text-sm",
                mode !== "manual" && "glass border-white/15 text-white hover:bg-white/10",
              )}
              onClick={() => setMode("manual")}
            >
              <Keyboard className="w-4 h-4 mr-1.5 shrink-0" />
              Manuel
            </Button>
          </div>

          {mode === "camera" ? (
            onQrDetected ? (
              <QrCameraScanner
                onDetect={onQrDetected}
                paused={isValidating}
                viewportClassName={isVolunteer ? "volunteer-scan-camera" : undefined}
              />
            ) : (
              <p className="text-[#A0A0A0] text-sm">
                Le scan caméra n&apos;est pas disponible sur cette page.
              </p>
            )
          ) : (
            <form onSubmit={onValidate} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="qrCode" className="text-white/80">
                  Identifiant du billet
                </Label>
                <Input
                  id="qrCode"
                  value={qrInput}
                  onChange={(e) => onQrInputChange(e.target.value)}
                  placeholder="BILLET-…"
                  className="glass border-white/15 bg-white/5 text-white font-mono text-sm"
                  autoComplete="off"
                  autoFocus
                />
              </div>
              <Button
                type="submit"
                variant="accent"
                className="w-full rounded-xl"
                disabled={!qrInput.trim() || isValidating}
              >
                <QrCode className="w-4 h-4 mr-2" />
                {isValidating ? "Vérification..." : "Valider l'accès"}
              </Button>
            </form>
          )}
        </div>

        <AnimatePresence mode="wait">
          {lastResult && (
            <motion.div
              key={lastResult.valid ? "ok" : lastResult.reason ?? "err"}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={cn(
                "rounded-2xl border flex gap-3 items-start",
                isVolunteer ? "p-3.5 sm:p-4" : "p-5",
                lastResult.valid
                  ? "bg-green-500/10 border-green-500/30"
                  : "bg-red-500/10 border-red-500/30",
              )}
            >
              {lastResult.valid ? (
                <CheckCircle2 className="w-6 h-6 text-green-400 shrink-0" />
              ) : (
                <XCircle className="w-6 h-6 text-red-400 shrink-0" />
              )}
              <div className="min-w-0 space-y-3">
                <div>
                  <p
                    className={cn(
                      "font-bold text-lg",
                      lastResult.valid ? "text-green-400" : "text-red-400",
                    )}
                  >
                    {lastResult.valid
                      ? "Entrée autorisée"
                      : lastResult.reason === "already_used"
                        ? "Billet déjà utilisé"
                        : "Entrée refusée"}
                  </p>
                  <p className="text-white/80 text-sm mt-1">
                    {lastResult.message ?? lastResult.error}
                  </p>
                </div>

                {(lastResult.holderName || lastResult.ticketTypeName) && (
                  <div className="flex flex-wrap gap-4 text-sm text-[#A0A0A0]">
                    {lastResult.holderName && (
                      <span className="flex items-center gap-1.5 text-white/85">
                        <User className="w-3.5 h-3.5" />
                        {lastResult.holderName}
                      </span>
                    )}
                    {lastResult.ticketTypeName && (
                      <span className="flex items-center gap-1.5">
                        <Ticket className="w-3.5 h-3.5" />
                        {lastResult.ticketTypeName}
                      </span>
                    )}
                  </div>
                )}

                {lastResult.checks && (
                  <ul className="text-xs space-y-1 text-white/55">
                    <li className="flex items-center gap-1.5">
                      <ShieldCheck
                        className={cn(
                          "w-3.5 h-3.5",
                          lastResult.checks.paid ? "text-green-400" : "text-red-400",
                        )}
                      />
                      Paiement confirmé
                    </li>
                    <li className="flex items-center gap-1.5">
                      <ShieldCheck
                        className={cn(
                          "w-3.5 h-3.5",
                          lastResult.checks.notUsed && lastResult.valid
                            ? "text-green-400"
                            : lastResult.reason === "already_used"
                              ? "text-red-400"
                              : "text-white/35",
                        )}
                      />
                      {lastResult.reason === "already_used"
                        ? "Déjà scanné auparavant"
                        : "Premier scan"}
                    </li>
                  </ul>
                )}

                {lastResult.valid && (lastResult.requireIdCheck || requireId) && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100 flex items-start gap-2">
                    <IdCard className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Contrôle pièce d&apos;identité requis
                      {lastResult.holderName ? ` pour ${lastResult.holderName}` : ""}.
                    </span>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className={cn(isVolunteer ? "min-w-0 volunteer-scan-stats" : "space-y-4")}>
        <TicketScanSummaryCard
          summary={summary}
          loading={summaryLoading}
          error={summaryError}
          onRetry={onSummaryRetry}
          variant={isVolunteer ? "volunteer" : "default"}
        />
      </div>
    </div>
  );
}
