import { useGetEvent, useListTicketTypes, useListEventReviews, useAddCartItem } from "@workspace/api-client-react";
import { getGetEventQueryKey, getListTicketTypesQueryKey, getListEventReviewsQueryKey, getGetCartQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Calendar, MapPin, Map, Share2, Star, Ticket as TicketIcon, Flame, ArrowLeft } from "lucide-react";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { categoryLabel } from "@/lib/labels";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Link } from "wouter";
import { cn } from "@/lib/utils";

export default function EventDetail({ params }: { params: { id: string } }) {
  const eventId = Number(params.id);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const {
    data: event,
    isLoading: isLoadingEvent,
    isError: isErrorEvent,
  } = useGetEvent(eventId, {
    query: { enabled: !!eventId, queryKey: getGetEventQueryKey(eventId) }
  });

  const { data: ticketTypes = [], isLoading: isLoadingTickets } = useListTicketTypes(eventId, {
    query: { enabled: !!eventId && !!event, queryKey: getListTicketTypesQueryKey(eventId) }
  });

  const { data: reviews = [], isLoading: isLoadingReviews } = useListEventReviews(eventId, {
    query: { enabled: !!eventId && !!event, queryKey: getListEventReviewsQueryKey(eventId) }
  });

  const showEventLoading = isLoadingEvent;
  const showTicketsLoading = isLoadingTickets;
  const showReviewsLoading = isLoadingReviews;

  const addCartItem = useAddCartItem();
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [isAddingToCart, setIsAddingToCart] = useState(false);

  const handleQuantityChange = (ticketId: number, delta: number, max: number) => {
    const current = quantities[ticketId] || 0;
    const next = Math.max(0, Math.min(current + delta, max));
    setQuantities(prev => ({ ...prev, [ticketId]: next }));
  };

  const handleAddToCart = async (ticketId: number) => {
    const quantity = quantities[ticketId];
    if (!quantity || quantity < 1) return;

    setIsAddingToCart(true);
    try {
      const updatedCart = await addCartItem.mutateAsync({ data: { ticketTypeId: ticketId, quantity } });
      queryClient.setQueryData(getGetCartQueryKey(), updatedCart);
      toast({
        title: "Ajouté au panier",
        description: "Les billets ont été ajoutés à votre panier.",
      });
      setQuantities(prev => ({ ...prev, [ticketId]: 0 }));
    } catch (error: any) {
      toast({
        title: "Erreur",
        description: error?.message || "Impossible d'ajouter les billets au panier.",
        variant: "destructive",
      });
    } finally {
      setIsAddingToCart(false);
    }
  };

  if (showEventLoading) {
    return (
      <div className="page-cinematic min-h-screen overflow-x-hidden">
        <div className="cinematic-orbs" aria-hidden />
        <div className="page-container py-8 md:py-10 space-y-8">
          <Skeleton className="w-full h-[220px] md:h-[280px] rounded-2xl bg-white/10" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-8 space-y-4 min-w-0">
              <Skeleton className="h-8 w-3/4 bg-white/10" />
              <Skeleton className="h-5 w-1/3 bg-white/10" />
              <Skeleton className="h-28 w-full rounded-2xl bg-white/10" />
            </div>
            <div className="lg:col-span-4 min-w-0">
              <Skeleton className="h-56 w-full rounded-2xl bg-white/10" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (isErrorEvent || !event) {
    return (
      <div className="page-cinematic min-h-screen overflow-x-hidden">
        <div className="cinematic-orbs" aria-hidden />
        <div className="page-container py-24 text-center">
          <p className="text-white text-lg font-medium mb-2">
            {isErrorEvent ? "Impossible de charger l'événement" : "Événement introuvable"}
          </p>
          <p className="text-[#A0A0A0] text-sm mb-6">
            {isErrorEvent
              ? "Vérifiez votre connexion puis réessayez."
              : "Cet événement n'existe pas ou n'est plus disponible."}
          </p>
          <Button asChild variant="accent" className="rounded-full">
            <Link href="/decouvrir">Retour au catalogue</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="page-cinematic min-h-screen overflow-x-hidden pb-16 md:pb-24">
      <div className="cinematic-orbs" aria-hidden />

      <section className="page-container pt-4 md:pt-6 pb-6 md:pb-8">
        <Link
          href="/decouvrir"
          className="inline-flex items-center gap-2 text-sm text-[#A0A0A0] hover:text-white transition-colors mb-5"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          Retour au catalogue
        </Link>

        <div className="relative rounded-2xl overflow-hidden h-[200px] sm:h-[240px] md:h-[280px] border border-white/10">
          <img
            src={event.imageUrl}
            alt={event.title}
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#050505] via-[#050505]/50 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-5 md:p-6">
            <Badge className="bg-[#FF6B00] hover:bg-[#FF6B00]/90 text-white border-0 mb-2 text-xs">
              {categoryLabel(event.category)}
            </Badge>
            <h1 className="text-xl sm:text-2xl md:text-3xl font-bold tracking-tight text-white line-clamp-2">
              {event.title}
            </h1>
          </div>
        </div>
      </section>

      <div className="page-container">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
          <div className="lg:col-span-8 min-w-0 space-y-8 md:space-y-10">
            <div className="glass-dark rounded-2xl p-4 md:p-5 flex flex-wrap gap-4 md:gap-6">
              <div className="flex items-center gap-3 min-w-0 flex-1 basis-[200px]">
                <div className="p-2.5 rounded-full bg-[#FF6B00]/15 text-[#FF6B00] shrink-0">
                  <Calendar className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#A0A0A0]">Date & heure</p>
                  <p className="font-semibold text-white text-sm md:text-base truncate">{formatDateTime(event.date)}</p>
                </div>
              </div>
              <div className="hidden md:block w-px bg-white/10 self-stretch" />
              <div className="flex items-center gap-3 min-w-0 flex-1 basis-[200px]">
                <div className="p-2.5 rounded-full bg-white/10 text-[#FF6B00] shrink-0">
                  <MapPin className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#A0A0A0]">Lieu</p>
                  <p className="font-semibold text-white text-sm md:text-base truncate">{event.venue}</p>
                </div>
              </div>
            </div>

            <section>
              <h2 className="text-lg md:text-xl font-bold mb-3 text-white tracking-tight">À propos</h2>
              <div className="text-[#A0A0A0] text-sm md:text-base leading-relaxed whitespace-pre-wrap break-words">
                {event.description}
              </div>
            </section>

            <section>
              <h2 className="text-lg md:text-xl font-bold mb-3 text-white tracking-tight">Localisation</h2>
              <div className="glass-dark rounded-2xl p-4 md:p-5 space-y-4">
                <div className="flex items-start gap-3 min-w-0">
                  <MapPin className="w-4 h-4 text-[#FF6B00] mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold text-white">{event.venue}</p>
                    <p className="text-[#A0A0A0] text-sm break-words">{event.address || event.city}</p>
                  </div>
                </div>
                {event.mapUrl && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="glass border-white/15 text-white hover:bg-white/10 rounded-xl"
                    asChild
                  >
                    <a href={event.mapUrl} target="_blank" rel="noopener noreferrer">
                      <Map className="w-4 h-4 mr-2" /> Voir sur la carte
                    </a>
                  </Button>
                )}
              </div>
            </section>

            <section>
              <div className="flex items-center justify-between gap-4 mb-4 flex-wrap">
                <h2 className="text-lg md:text-xl font-bold tracking-tight text-white">Avis</h2>
                {event.averageRating && (
                  <div className="flex items-center gap-2 text-sm">
                    <Star className="w-4 h-4 fill-[#FF6B00] text-[#FF6B00]" />
                    <span className="font-bold text-white">{event.averageRating.toFixed(1)}</span>
                    <span className="text-[#A0A0A0]">({event.reviewCount} avis)</span>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                {showReviewsLoading ? (
                  <Skeleton className="h-24 w-full rounded-2xl bg-white/10" />
                ) : reviews && reviews.length > 0 ? (
                  reviews.map((review) => (
                    <div key={review.id} className="glass-dark rounded-2xl p-4 md:p-5">
                      <div className="flex items-center justify-between gap-3 mb-2 flex-wrap">
                        <div className="font-semibold text-white text-sm">{review.userName}</div>
                        <div className="flex text-[#FF6B00]">
                          {Array(5).fill(0).map((_, i) => (
                            <Star
                              key={i}
                              className={cn(
                                "w-3.5 h-3.5",
                                i < review.rating ? "fill-[#FF6B00]" : "fill-white/15 text-white/15",
                              )}
                            />
                          ))}
                        </div>
                      </div>
                      <p className="text-[#A0A0A0] text-sm break-words">{review.comment}</p>
                      <p className="text-xs text-[#A0A0A0]/70 mt-3">{formatDate(review.createdAt)}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-[#A0A0A0] text-sm italic">Aucun avis pour cet événement.</p>
                )}
              </div>
            </section>
          </div>

          <div className="lg:col-span-4 min-w-0">
            <div className="lg:sticky lg:top-[calc(var(--navbar-height)+1rem)] space-y-4">
              <div className="glass-dark rounded-2xl p-4 md:p-5 border border-[#FF6B00]/20">
                <div className="flex items-center gap-2 mb-4 pb-3 border-b border-white/10">
                  <TicketIcon className="w-5 h-5 text-[#FF6B00]" />
                  <h3 className="text-base md:text-lg font-bold tracking-tight text-white">Billets</h3>
                </div>

                {showTicketsLoading ? (
                  <div className="space-y-3">
                    <Skeleton className="h-20 w-full rounded-xl bg-white/10" />
                    <Skeleton className="h-20 w-full rounded-xl bg-white/10" />
                  </div>
                ) : ticketTypes && ticketTypes.length > 0 ? (
                  <div className="space-y-3">
                    {ticketTypes.map((ticket) => {
                      const qty = quantities[ticket.id] || 0;
                      const max = ticket.maxPerOrder || 10;
                      const isSoldOut = ticket.remainingSeats === 0;

                      return (
                        <div
                          key={ticket.id}
                          className={cn(
                            "p-3 md:p-4 rounded-xl border",
                            isSoldOut
                              ? "bg-white/5 border-white/5 opacity-60"
                              : "bg-white/5 border-white/10 hover:border-[#FF6B00]/40 transition-colors",
                          )}
                        >
                          <div className="flex justify-between items-start gap-3 mb-2">
                            <div className="min-w-0 flex-1">
                              <h4 className="font-bold text-white text-sm">{ticket.name}</h4>
                              {ticket.description && (
                                <p className="text-xs text-[#A0A0A0] leading-tight mt-1 line-clamp-2">
                                  {ticket.description}
                                </p>
                              )}
                            </div>
                            <div className="font-bold text-sm text-[#FF6B00] shrink-0">
                              {formatCurrency(ticket.price, ticket.currency)}
                            </div>
                          </div>

                          {isSoldOut ? (
                            <Badge variant="destructive" className="mt-2 w-full justify-center text-xs">
                              Complet
                            </Badge>
                          ) : (
                            <div className="flex items-center justify-between gap-2 mt-3 flex-wrap">
                              <div className="flex items-center gap-2 bg-white/10 p-1 rounded-lg">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 rounded-md text-white hover:bg-white/10"
                                  onClick={() => handleQuantityChange(ticket.id, -1, max)}
                                  disabled={qty === 0}
                                >
                                  -
                                </Button>
                                <span className="w-5 text-center font-medium text-white text-sm">{qty}</span>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 rounded-md text-white hover:bg-white/10"
                                  onClick={() => handleQuantityChange(ticket.id, 1, max)}
                                  disabled={qty >= max || (ticket.remainingSeats !== null && qty >= ticket.remainingSeats)}
                                >
                                  +
                                </Button>
                              </div>
                              <Button
                                size="sm"
                                variant="accent"
                                className="rounded-lg shrink-0"
                                onClick={() => handleAddToCart(ticket.id)}
                                disabled={qty === 0 || isAddingToCart}
                              >
                                Ajouter
                              </Button>
                            </div>
                          )}
                          {ticket.remainingSeats !== null && ticket.remainingSeats < 20 && !isSoldOut && (
                            <p className="text-xs text-red-400 mt-2 font-medium flex items-center gap-1">
                              <Flame className="w-3 h-3 shrink-0" /> Plus que {ticket.remainingSeats} places !
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[#A0A0A0] text-sm text-center py-4">
                    Aucun billet disponible pour le moment.
                  </p>
                )}
              </div>

              <Button
                variant="outline"
                size="sm"
                className="w-full glass border-white/15 text-white hover:bg-white/10 rounded-xl"
              >
                <Share2 className="w-4 h-4 mr-2" /> Partager
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
