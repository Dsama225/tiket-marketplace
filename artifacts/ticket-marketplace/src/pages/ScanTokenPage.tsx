import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { formatDateTime } from "@/lib/format";
import {
  EventTicketScanPanel,
  type TicketValidateResult,
} from "@/components/organizer/EventTicketScanPanel";
import { Calendar, MapPin, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";

interface ScanTokenEvent {
  eventId: number;
  title: string;
  city: string;
  venue: string;
  date: string;
  imageUrl: string;
  expiresAt: string;
  label: string | null;
}

interface TicketSummary {
  declaredTotal: number | null;
  remainingForSale: number | null;
  total: number;
  valid: number;
  used: number;
  remaining: number;
  transferred: number;
}

export default function ScanTokenPage({ params }: { params: { token: string } }) {
  const token = params.token;
  const queryClient = useQueryClient();
  const [qrInput, setQrInput] = useState("");
  const [lastResult, setLastResult] = useState<TicketValidateResult | null>(null);

  const eventQuery = useQuery<ScanTokenEvent>({
    queryKey: ["scan", token],
    queryFn: () => customFetch<ScanTokenEvent>(`/api/scan/${token}`),
    retry: false,
  });

  const summaryQuery = useQuery<TicketSummary>({
    queryKey: ["scan", token, "tickets"],
    queryFn: () => customFetch<TicketSummary>(`/api/scan/${token}/tickets`),
    enabled: !!eventQuery.data,
    staleTime: 0,
    refetchInterval: 10_000,
    retry: 2,
  });

  const validateMutation = useMutation({
    mutationFn: (qrCode: string) =>
      customFetch<TicketValidateResult>(`/api/scan/${token}/validate`, {
        method: "POST",
        body: JSON.stringify({ qrCode }),
      }),
    onSuccess: (data) => {
      setLastResult(data);
      if (data.valid) {
        setQrInput("");
        queryClient.invalidateQueries({ queryKey: ["scan", token, "tickets"] });
      }
    },
    onError: (err: unknown) => {
      const data =
        err && typeof err === "object" && "data" in err
          ? (err as { data: TicketValidateResult }).data
          : undefined;
      if (data) {
        setLastResult(data);
        return;
      }
      setLastResult({
        valid: false,
        error: err instanceof Error ? err.message : "Erreur de validation",
      });
    },
  });

  const submitCode = (code: string) => {
    const trimmed = code.trim();
    if (!trimmed || validateMutation.isPending) return;
    setQrInput(trimmed);
    setLastResult(null);
    validateMutation.mutate(trimmed);
  };

  const handleValidate = (e: React.FormEvent) => {
    e.preventDefault();
    submitCode(qrInput);
  };

  if (eventQuery.isLoading) {
    return (
      <div className="page-cinematic min-h-[100dvh] flex items-center justify-center">
        <div className="cinematic-orbs" aria-hidden />
        <p className="text-white/60 relative z-10 text-sm">Chargement...</p>
      </div>
    );
  }

  if (eventQuery.isError || !eventQuery.data) {
    return (
      <div className="page-cinematic min-h-[100dvh] flex items-center justify-center px-4">
        <div className="cinematic-orbs" aria-hidden />
        <div className="glass-hero-panel rounded-2xl p-8 text-center max-w-sm relative z-10 w-full">
          <ShieldAlert className="w-11 h-11 text-red-400 mx-auto mb-4" />
          <h1 className="text-lg font-bold text-white mb-2">Lien invalide ou expiré</h1>
          <p className="text-[#A0A0A0] text-sm">
            Ce lien de scan n&apos;est plus actif. Demandez un nouveau lien à l&apos;organisateur.
          </p>
        </div>
      </div>
    );
  }

  const event = eventQuery.data;

  return (
    <div className="page-cinematic min-h-[100dvh] overflow-x-hidden">
      <div className="cinematic-orbs" aria-hidden />
      <div className="volunteer-scan-shell relative z-10">
        <header className="mb-3 sm:mb-4 space-y-2">
          <span className="inline-block text-cyan-400 text-[0.65rem] sm:text-xs font-semibold uppercase tracking-wider">
            Contrôle d&apos;accès · Bénévole
          </span>
          <h1 className="text-lg min-[390px]:text-xl min-[412px]:text-2xl font-bold text-white leading-tight line-clamp-2">
            {event.title}
          </h1>
          <div className="grid grid-cols-1 min-[390px]:grid-cols-2 gap-1.5 text-[0.7rem] sm:text-xs text-[#A0A0A0]">
            <span className="flex items-center gap-1.5 min-w-0">
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{formatDateTime(event.date)}</span>
            </span>
            <span className="flex items-center gap-1.5 min-w-0">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {event.venue}, {event.city}
              </span>
            </span>
          </div>
          {event.label && (
            <p className={cn("text-white/50 text-[0.7rem] sm:text-xs truncate")}>
              Poste : {event.label}
            </p>
          )}
        </header>

        <EventTicketScanPanel
          layout="volunteer"
          qrInput={qrInput}
          onQrInputChange={setQrInput}
          onValidate={handleValidate}
          onQrDetected={submitCode}
          isValidating={validateMutation.isPending}
          lastResult={lastResult}
          summary={summaryQuery.data}
          summaryLoading={summaryQuery.isLoading}
          summaryError={summaryQuery.isError}
          onSummaryRetry={() => summaryQuery.refetch()}
          defaultMode="camera"
        />
      </div>
    </div>
  );
}
