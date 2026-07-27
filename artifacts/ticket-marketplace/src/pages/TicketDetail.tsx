import { useGetTicket } from "@workspace/api-client-react";
import { getGetTicketQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { QRCodeSVG } from "qrcode.react";
import { formatDateTime } from "@/lib/format";
import { ticketStatusLabel } from "@/lib/labels";
import { Badge } from "@/components/ui/badge";
import { Calendar, MapPin, User, Download, ArrowLeft } from "lucide-react";
import { Link } from "wouter";
import { useState } from "react";
import { downloadTicketPdf } from "@/lib/generateTicketPdf";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

function TicketShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="page-cinematic min-h-screen overflow-x-hidden pb-16 md:pb-24">
      <div className="cinematic-orbs" aria-hidden />
      <div className="page-container max-w-5xl relative z-10 py-8 md:py-12">{children}</div>
    </div>
  );
}

export default function TicketDetail({ params }: { params: { id: string } }) {
  const { user } = useAuth();
  const ticketId = Number(params.id);
  const { data: ticket, isLoading } = useGetTicket(ticketId, {
    query: { enabled: !!ticketId, queryKey: getGetTicketQueryKey(ticketId) },
  });

  const { toast } = useToast();
  const [isDownloading, setIsDownloading] = useState(false);

  const handleDownloadPdf = async () => {
    if (!ticket) return;
    setIsDownloading(true);
    try {
      await downloadTicketPdf(ticket);
      toast({ title: "Billet téléchargé", description: "Votre billet PDF a été enregistré." });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Échec du téléchargement";
      toast({ title: "Échec du téléchargement", description: message, variant: "destructive" });
    } finally {
      setIsDownloading(false);
    }
  };

  if (isLoading) {
    return (
      <TicketShell>
        <p className="text-center text-[#A0A0A0] py-16">Chargement du billet...</p>
      </TicketShell>
    );
  }

  if (!ticket) {
    return (
      <TicketShell>
        <p className="text-center text-[#A0A0A0] py-16">Billet introuvable</p>
      </TicketShell>
    );
  }

  const isValid = ticket.status === "valid";

  return (
    <TicketShell>
      <Button
        variant="ghost"
        className="mb-6 -ml-2 text-[#A0A0A0] hover:text-white hover:bg-white/10"
        asChild
      >
        <Link href={user ? "/account/tickets" : "/"}>
          <ArrowLeft className="mr-2 h-4 w-4" /> {user ? "Retour aux billets" : "Retour à l'accueil"}
        </Link>
      </Button>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
        <div className="space-y-6">
          <div className="glass-dark border border-white/10 rounded-3xl overflow-hidden relative flex flex-col h-full">
            {ticket.eventImageUrl && (
              <div className="h-48 w-full bg-black/40">
                <img
                  src={ticket.eventImageUrl}
                  alt={ticket.eventTitle}
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <div className="p-6 md:p-8 flex-1 flex flex-col">
              <div className="flex justify-between items-start mb-6">
                <Badge
                  variant={isValid ? "default" : "destructive"}
                  className={cn(
                    "px-3 py-1 text-sm font-bold border-none",
                    isValid && "bg-[#FF6B00] hover:bg-[#FF6B00]/90 text-white",
                  )}
                >
                  {ticketStatusLabel(ticket.status)}
                </Badge>
                <span className="font-mono text-sm text-[#A0A0A0] border border-white/15 p-1 rounded bg-white/5">
                  #{ticket.id}
                </span>
              </div>

              <h1 className="text-2xl md:text-3xl font-bold tracking-tight mb-2 leading-tight text-white">
                {ticket.eventTitle}
              </h1>
              <p className="text-lg md:text-xl text-[#FF6B00] font-medium mb-8">{ticket.ticketTypeName}</p>

              <div className="space-y-4 mt-auto">
                <div className="flex items-center gap-3">
                  <Calendar className="w-5 h-5 text-[#FF6B00] shrink-0" />
                  <span className="text-white font-medium">{formatDateTime(ticket.eventDate)}</span>
                </div>
                <div className="flex items-center gap-3">
                  <MapPin className="w-5 h-5 text-[#FF6B00] shrink-0" />
                  <span className="text-white font-medium">{ticket.eventVenue}</span>
                </div>
                <div className="flex items-center gap-3">
                  <User className="w-5 h-5 text-[#FF6B00] shrink-0" />
                  <span className="text-white font-medium">{ticket.holderName}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-6 md:space-y-8 flex flex-col">
          <div className="p-6 md:p-8 glass-dark border border-white/10 rounded-3xl flex flex-col items-center justify-center text-center">
            <h3 className="font-bold mb-2 text-lg text-white">Code d&apos;accès</h3>
            <p className="text-xs text-[#A0A0A0] mb-6">
              Identifiant unique — validé uniquement au scan à l&apos;entrée
            </p>
            <div
              className={cn(
                "relative bg-white p-5 rounded-2xl shadow-lg ring-4 ring-[#FF6B00]/30",
                !isValid && "opacity-40 grayscale",
              )}
            >
              <QRCodeSVG
                value={ticket.qrCode}
                size={200}
                level="H"
                bgColor="#FFFFFF"
                fgColor="#121212"
                marginSize={2}
              />
            </div>
            {!isValid && (
              <p className="mt-6 text-red-400 font-bold">
                Ce billet est {ticketStatusLabel(ticket.status).toLowerCase()} et ne peut pas être
                utilisé pour l&apos;entrée.
              </p>
            )}
            {isValid && (
              <p className="mt-6 text-sm text-[#A0A0A0]">
                Présentez ce QR à l&apos;agent de contrôle. Après scan, le billet devient inutilisable.
              </p>
            )}
          </div>

          {isValid && (
            <Button
              size="lg"
              variant="outline"
              className="w-full border-white/20 bg-white/5 text-white hover:bg-white/10 hover:text-white"
              onClick={handleDownloadPdf}
              disabled={isDownloading}
            >
              <Download className="mr-2 h-5 w-5" />
              {isDownloading ? "Génération..." : "Télécharger le PDF"}
            </Button>
          )}
        </div>
      </div>
    </TicketShell>
  );
}
