import { useGetCart, useUpdateCartItem, useRemoveCartItem } from "@workspace/api-client-react";
import { getGetCartQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Trash2, ArrowRight, Ticket as TicketIcon } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import { Link } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";

function CartShell({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className="page-cinematic min-h-screen overflow-x-hidden pb-16 md:pb-24">
      <div className="cinematic-orbs" aria-hidden />
      <div className={cn("page-container max-w-6xl relative z-10", className)}>{children}</div>
    </div>
  );
}

export default function Cart() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: cart, isLoading } = useGetCart({
    query: { queryKey: getGetCartQueryKey() },
  });

  const updateCartItem = useUpdateCartItem();
  const removeCartItem = useRemoveCartItem();

  const handleUpdateQuantity = async (id: number, quantity: number) => {
    try {
      await updateCartItem.mutateAsync({ id, data: { quantity } });
      queryClient.invalidateQueries({ queryKey: getGetCartQueryKey() });
    } catch {
      toast({ title: "Erreur", description: "Impossible de mettre à jour la quantité.", variant: "destructive" });
    }
  };

  const handleRemove = async (id: number) => {
    try {
      await removeCartItem.mutateAsync({ id });
      queryClient.invalidateQueries({ queryKey: getGetCartQueryKey() });
    } catch {
      toast({ title: "Erreur", description: "Impossible de retirer l'article.", variant: "destructive" });
    }
  };

  if (isLoading) {
    return (
      <CartShell className="py-8 md:py-10">
        <Skeleton className="h-8 w-40 mb-6 bg-white/10" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
          <div className="lg:col-span-8 space-y-3 min-w-0">
            <Skeleton className="h-24 w-full rounded-2xl bg-white/10" />
            <Skeleton className="h-24 w-full rounded-2xl bg-white/10" />
          </div>
          <Skeleton className="lg:col-span-4 h-56 w-full rounded-2xl bg-white/10" />
        </div>
      </CartShell>
    );
  }

  const items = cart?.items || [];

  if (items.length === 0) {
    return (
      <CartShell className="py-16 md:py-20 flex flex-col items-center text-center max-w-lg">
        <div className="glass rounded-3xl flex flex-col items-center p-8 md:p-10 w-full border border-white/10">
          <div className="glass-dark p-5 rounded-full mb-5">
            <TicketIcon className="h-10 w-10 text-[#FF6B00]" />
          </div>
          <h2 className="text-xl md:text-2xl font-bold text-white mb-3 tracking-tight">Votre panier est vide</h2>
          <p className="text-[#A0A0A0] text-sm md:text-base mb-6 max-w-sm">
            Vous n&apos;avez pas encore ajouté de billets. Parcourez nos événements !
          </p>
          <Button asChild variant="accent" className="rounded-full">
            <Link href="/decouvrir">Parcourir les événements</Link>
          </Button>
        </div>
      </CartShell>
    );
  }

  return (
    <CartShell className="py-8 md:py-10">
      <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-white mb-6">Votre panier</h1>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
        <div className="lg:col-span-8 min-w-0 space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="glass-dark rounded-2xl flex flex-col sm:flex-row gap-3 sm:gap-4 p-3 md:p-4 items-start sm:items-center min-w-0 border border-white/10"
            >
              <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-xl overflow-hidden border border-white/10">
                <img src={item.eventImageUrl} alt={item.eventTitle} className="w-full h-full object-cover" />
              </div>
              <div className="flex-1 min-w-0 space-y-0.5">
                <h3 className="font-semibold text-sm md:text-base leading-tight text-white line-clamp-2">
                  {item.eventTitle}
                </h3>
                <p className="text-[#A0A0A0] text-xs md:text-sm truncate">{item.ticketTypeName}</p>
                <p className="font-semibold text-[#FF6B00] text-sm">
                  {formatCurrency(item.unitPrice, item.currency)}
                </p>
              </div>
              <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end shrink-0 mt-2 sm:mt-0">
                <div className="flex items-center gap-1.5 bg-white/10 p-1 rounded-lg border border-white/10">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-white hover:bg-white/10"
                    onClick={() => handleUpdateQuantity(item.id, item.quantity - 1)}
                    disabled={item.quantity <= 1}
                  >
                    -
                  </Button>
                  <span className="w-5 text-center text-sm font-medium text-white">{item.quantity}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-white hover:bg-white/10"
                    onClick={() => handleUpdateQuantity(item.id, item.quantity + 1)}
                  >
                    +
                  </Button>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-red-400 hover:text-red-300 hover:bg-red-500/10"
                  onClick={() => handleRemove(item.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-4 min-w-0">
          <div className="glass-dark rounded-2xl p-4 md:p-5 border border-[#FF6B00]/20 lg:sticky lg:top-[calc(var(--navbar-height)+1rem)] space-y-4">
            <h3 className="text-base md:text-lg font-bold tracking-tight text-white pb-3 border-b border-white/10">
              Récapitulatif
            </h3>

            <div className="flex justify-between font-bold text-base md:text-lg">
              <span className="text-white">Total</span>
              <span className="text-[#FF6B00]">{formatCurrency(cart?.total ?? 0, cart?.currency ?? "XOF")}</span>
            </div>

            <Button variant="accent" className="w-full mt-2 rounded-full" asChild>
              <Link href="/checkout">
                Passer au paiement <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </CartShell>
  );
}
