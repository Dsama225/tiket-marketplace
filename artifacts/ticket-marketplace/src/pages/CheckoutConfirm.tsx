import { useMemo } from "react";
import { useGetOrder } from "@workspace/api-client-react";
import { getGetOrderQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format";
import { orderStatusLabel, paymentMethodLabel } from "@/lib/labels";
import { useAuth } from "@/hooks/useAuth";
import { CheckCircle2, ChevronRight, KeyRound, Ticket } from "lucide-react";
import { Link, useSearch } from "wouter";

function ConfirmShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="page-cinematic min-h-screen overflow-x-hidden pb-16 md:pb-24">
      <div className="cinematic-orbs" aria-hidden />
      <div className="page-container max-w-6xl relative z-10 py-8 md:py-12">{children}</div>
    </div>
  );
}

export default function CheckoutConfirm() {
  const searchString = useSearch();
  const searchParams = new URLSearchParams(searchString);
  const orderId = Number(searchParams.get("orderId"));
  const claimFromQuery = searchParams.get("claim")?.trim() || "";
  const { user } = useAuth();

  const claimToken = useMemo(() => {
    if (claimFromQuery) return claimFromQuery;
    if (!orderId) return "";
    try {
      return sessionStorage.getItem(`claim_token_${orderId}`) ?? "";
    } catch {
      return "";
    }
  }, [claimFromQuery, orderId]);

  const { data: order, isLoading } = useGetOrder(orderId, {
    query: { enabled: !!orderId, queryKey: getGetOrderQueryKey(orderId) },
  });

  if (isLoading) {
    return (
      <ConfirmShell>
        <p className="text-center text-[#A0A0A0] py-16">Chargement de votre commande...</p>
      </ConfirmShell>
    );
  }

  if (!order) {
    return (
      <ConfirmShell>
        <p className="text-center text-[#A0A0A0] py-16">Commande introuvable</p>
      </ConfirmShell>
    );
  }

  const showClaimCta = Boolean(claimToken) && !user;

  return (
    <ConfirmShell>
      <div className="flex flex-col items-center text-center mb-10 md:mb-12">
        <div className="w-20 h-20 bg-green-500/20 text-green-400 rounded-full flex items-center justify-center mb-6 ring-1 ring-green-500/30">
          <CheckCircle2 className="w-10 h-10" />
        </div>
        <h1 className="text-3xl md:text-4xl font-bold tracking-tight mb-2 text-white">
          Paiement réussi !
        </h1>
        <p className="text-[#A0A0A0] text-base md:text-lg max-w-xl">
          Vos billets sont prêts
          {order.holderEmail ? ` pour ${order.holderEmail}` : ""}.
        </p>
      </div>

      {showClaimCta && (
        <div className="mb-8 md:mb-10 glass-dark rounded-2xl border border-[#FF6B00]/40 p-6 md:p-8 text-center space-y-4 max-w-2xl mx-auto">
          <div className="w-12 h-12 rounded-full bg-[#FF6B00]/15 border border-[#FF6B00]/30 flex items-center justify-center mx-auto">
            <KeyRound className="w-6 h-6 text-[#FF6B00]" />
          </div>
          <h2 className="text-xl font-bold text-white">Récupérez vos billets sur l’app</h2>
          <p className="text-sm text-[#A0A0A0] max-w-lg mx-auto">
            Créez un mot de passe avec les informations de votre paiement. Ensuite, connectez-vous
            à l’application pour retrouver vos billets à tout moment.
          </p>
          <Button asChild className="rounded-full bg-[#FF6B00] hover:bg-[#FF6B00]/90">
            <Link href={`/claim/${encodeURIComponent(claimToken)}`}>
              Activer mon compte <ChevronRight className="ml-2 w-4 h-4" />
            </Link>
          </Button>
          <p className="text-xs text-[#A0A0A0]">
            Ce lien est personnel, à usage unique, et expire sous 7 jours.
          </p>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-6 md:gap-8">
        <div className="space-y-6">
          <div className="glass-dark p-6 rounded-2xl border border-white/10">
            <h3 className="font-bold text-lg text-white border-b border-white/10 pb-3 mb-4">
              Détails de la commande
            </h3>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-[#A0A0A0]">N° de commande :</span>
                <span className="text-white">#{order.id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A0A0A0]">Statut :</span>
                <span className="text-green-400 font-medium">{orderStatusLabel(order.status)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A0A0A0]">Mode de paiement :</span>
                <span className="text-white">{paymentMethodLabel(order.paymentMethod)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-white/10 mt-2">
                <span className="text-[#A0A0A0] font-medium">Total payé :</span>
                <span className="font-bold text-[#FF6B00]">
                  {formatCurrency(order.total, order.currency)}
                </span>
              </div>
            </div>
          </div>

          <Button
            asChild
            variant="outline"
            className="w-full rounded-full border-white/20 bg-white/5 text-white hover:bg-white/10 hover:text-white"
          >
            <Link href={user || !showClaimCta ? "/account/tickets" : `/claim/${encodeURIComponent(claimToken)}`}>
              {showClaimCta ? (
                <>
                  Continuer vers l’activation <ChevronRight className="ml-2 w-4 h-4" />
                </>
              ) : (
                <>
                  Voir tous mes billets <ChevronRight className="ml-2 w-4 h-4" />
                </>
              )}
            </Link>
          </Button>
        </div>

        <div className="space-y-4">
          <h3 className="font-bold text-lg text-white">
            Vos billets ({order.tickets?.length || 0})
          </h3>
          <div className="space-y-4">
            {order.tickets?.map((ticket) => (
              <div
                key={ticket.id}
                className="flex gap-4 p-4 glass-dark rounded-xl border border-white/10 hover:border-white/20 transition-colors"
              >
                <div className="w-12 h-12 rounded-xl bg-[#FF6B00]/15 border border-[#FF6B00]/30 flex items-center justify-center shrink-0">
                  <Ticket className="w-5 h-5 text-[#FF6B00]" />
                </div>
                <div className="flex flex-col flex-1 min-w-0">
                  <h4 className="font-bold truncate text-white">{ticket.eventTitle}</h4>
                  <p className="text-sm text-[#A0A0A0] truncate">{ticket.ticketTypeName}</p>
                  <div className="mt-auto flex gap-2">
                    <Button
                      size="sm"
                      variant="accent"
                      className="w-full h-8 text-xs rounded-full"
                      asChild
                    >
                      <Link href={`/account/tickets/${ticket.id}`}>Voir le QR d&apos;accès</Link>
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </ConfirmShell>
  );
}
