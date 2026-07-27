import { useState } from "react";
import { Link } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { OrganizerAuthGate } from "@/components/layout/OrganizerAuthGate";
import { OrganizerLayout } from "@/components/layout/OrganizerLayout";
import {
  EventTicketScanPanel,
  type TicketValidateResult,
} from "@/components/organizer/EventTicketScanPanel";
import { ArrowLeft } from "lucide-react";

interface EventTicketsSummary {
  eventId: number;
  declaredTotal: number | null;
  remainingForSale: number | null;
  total: number;
  valid: number;
  used: number;
  transferred: number;
  requireIdCheck?: boolean;
}

function useEventTickets(eventId: number) {
  return useQuery<EventTicketsSummary>({
    queryKey: ["organizer", "events", eventId, "tickets"],
    queryFn: () => customFetch<EventTicketsSummary>(`/api/organizer/events/${eventId}/tickets`),
    enabled: eventId > 0,
    staleTime: 0,
    refetchInterval: 10_000,
    retry: 2,
  });
}

export default function OrganizerEventScan({ params }: { params: { id: string } }) {
  const eventId = Number(params.id);
  const queryClient = useQueryClient();
  const [qrInput, setQrInput] = useState("");
  const [lastResult, setLastResult] = useState<TicketValidateResult | null>(null);

  const { data: summary, isLoading, isError, refetch } = useEventTickets(eventId);

  const validateMutation = useMutation({
    mutationFn: (qrCode: string) =>
      customFetch<TicketValidateResult>(`/api/organizer/events/${eventId}/tickets/validate`, {
        method: "POST",
        body: JSON.stringify({ qrCode }),
      }),
    onSuccess: (data) => {
      setLastResult(data);
      if (data.valid) {
        setQrInput("");
        queryClient.invalidateQueries({ queryKey: ["organizer", "events", eventId, "tickets"] });
        queryClient.invalidateQueries({ queryKey: ["organizer", "events", eventId, "stats"] });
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

  return (
    <OrganizerAuthGate message="Connectez-vous pour contrôler les billets.">
      <OrganizerLayout
        title="Contrôle à l'entrée"
        subtitle="Scan → vérification serveur → billet marqué utilisé"
        actions={
          <Button
            asChild
            variant="outline"
            className="glass border-white/15 text-white hover:bg-white/10 rounded-xl"
          >
            <Link href="/organizer/events">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Mes événements
            </Link>
          </Button>
        }
      >
        <EventTicketScanPanel
          qrInput={qrInput}
          onQrInputChange={setQrInput}
          onValidate={handleValidate}
          onQrDetected={submitCode}
          isValidating={validateMutation.isPending}
          lastResult={lastResult}
          summary={summary}
          summaryLoading={isLoading}
          summaryError={isError}
          onSummaryRetry={() => refetch()}
          defaultMode="camera"
        />
      </OrganizerLayout>
    </OrganizerAuthGate>
  );
}
