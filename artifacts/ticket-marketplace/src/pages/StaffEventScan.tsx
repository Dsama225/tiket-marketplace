import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customFetch } from "@workspace/api-client-react";
import { StaffAuthGate } from "@/components/layout/StaffAuthGate";
import { StaffLayout } from "@/components/layout/StaffLayout";
import {
  EventTicketScanPanel,
  type TicketValidateResult,
} from "@/components/organizer/EventTicketScanPanel";

interface EventTicketsSummary {
  eventId: number;
  declaredTotal: number | null;
  remainingForSale: number | null;
  total: number;
  valid: number;
  used: number;
  transferred: number;
}

function useStaffEventTickets(eventId: number) {
  return useQuery<EventTicketsSummary>({
    queryKey: ["staff", "events", eventId, "tickets"],
    queryFn: () => customFetch<EventTicketsSummary>(`/api/staff/events/${eventId}/tickets`),
    enabled: eventId > 0,
    staleTime: 0,
    refetchInterval: 10_000,
    retry: 2,
  });
}

export default function StaffEventScan({ params }: { params: { id: string } }) {
  const eventId = Number(params.id);
  const queryClient = useQueryClient();
  const [qrInput, setQrInput] = useState("");
  const [lastResult, setLastResult] = useState<TicketValidateResult | null>(null);

  const { data: summary, isLoading, isError, refetch } = useStaffEventTickets(eventId);

  const validateMutation = useMutation({
    mutationFn: (qrCode: string) =>
      customFetch<TicketValidateResult>(`/api/staff/events/${eventId}/tickets/validate`, {
        method: "POST",
        body: JSON.stringify({ qrCode }),
      }),
    onSuccess: (data) => {
      setLastResult(data);
      if (data.valid) {
        setQrInput("");
        queryClient.invalidateQueries({ queryKey: ["staff", "events", eventId, "tickets"] });
        queryClient.invalidateQueries({ queryKey: ["staff", "events"] });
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
    <StaffAuthGate message="Connectez-vous pour contrôler les billets.">
      <StaffLayout
        title="Contrôle des billets"
        subtitle="Validez les QR codes à l'entrée"
        badge="Staff · Scanner"
      >
        <EventTicketScanPanel
          layout="volunteer"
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
      </StaffLayout>
    </StaffAuthGate>
  );
}
