import { useState } from "react";
import { useGetCart, useCreateOrder, useGetMe } from "@workspace/api-client-react";
import { getGetCartQueryKey, getGetMeQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { formatCurrency } from "@/lib/format";
import { useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { CreditCard, Smartphone } from "lucide-react";
import type { OrderInputPaymentMethod } from "@workspace/api-client-react/src/generated/api.schemas";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";

const PAYMENT_METHODS = [
  { id: "orange_money", label: "Orange Money", icon: Smartphone, color: "bg-orange-500" },
  { id: "mtn_momo", label: "MTN MoMo", icon: Smartphone, color: "bg-yellow-400" },
  { id: "wave", label: "Wave", icon: Smartphone, color: "bg-blue-400" },
  { id: "flooz", label: "Moov Flooz", icon: Smartphone, color: "bg-blue-600" },
  { id: "card", label: "Carte bancaire", icon: CreditCard, color: "bg-slate-800" },
] as const;

export default function Checkout() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: user } = useGetMe({ query: { queryKey: getGetMeQueryKey() } });
  const { data: cart } = useGetCart({ query: { queryKey: getGetCartQueryKey() } });

  const createOrder = useCreateOrder();

  const [holderName, setHolderName] = useState(user?.name || "");
  const [holderEmail, setHolderEmail] = useState(user?.email || "");
  const [holderPhone, setHolderPhone] = useState(user?.phone || "");
  const [paymentMethod, setPaymentMethod] = useState<OrderInputPaymentMethod>("orange_money");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!cart || cart.items.length === 0) {
    setLocation("/cart");
    return null;
  }

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptTerms) {
      toast({
        title: "Erreur",
        description: "Vous devez accepter les conditions générales.",
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const order = await createOrder.mutateAsync({
        data: { paymentMethod, holderName, holderEmail, holderPhone, acceptTerms },
      });

      const apiBase = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, "") ?? "";
      const initiateRes = await fetch(`${apiBase}/api/payments/initiate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          orderId: order.id,
          method: paymentMethod,
          phone: holderPhone,
        }),
      });
      const initiateBody = (await initiateRes.json().catch(() => ({}))) as {
        error?: string;
        transactionId?: string;
      };
      if (!initiateRes.ok || !initiateBody.transactionId) {
        throw new Error(initiateBody.error || "Échec de l'initiation du paiement");
      }

      const verifyRes = await fetch(`${apiBase}/api/payments/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          orderId: order.id,
          transactionId: initiateBody.transactionId,
        }),
      });
      const verifyBody = (await verifyRes.json().catch(() => ({}))) as {
        error?: string;
        claimToken?: string | null;
      };
      if (!verifyRes.ok) {
        throw new Error(verifyBody.error || "Échec de la confirmation du paiement");
      }

      queryClient.invalidateQueries({ queryKey: getGetCartQueryKey() });

      const claimToken = verifyBody.claimToken?.trim();
      if (claimToken) {
        try {
          sessionStorage.setItem(`claim_token_${order.id}`, claimToken);
        } catch {
          // ignore
        }
        setLocation(`/checkout/confirm?orderId=${order.id}&claim=${encodeURIComponent(claimToken)}`);
      } else {
        setLocation(`/checkout/confirm?orderId=${order.id}`);
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Une erreur est survenue.";
      toast({ title: "Paiement échoué", description: message, variant: "destructive" });
      setIsSubmitting(false);
    }
  };

  return (
    <div className="page-cinematic min-h-screen overflow-x-hidden pb-16 md:pb-24">
      <div className="cinematic-orbs" aria-hidden />
      <div className="page-container max-w-6xl relative z-10 py-8 md:py-10">
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-white mb-6">Paiement</h1>

        <form onSubmit={handleCheckout} className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
          <div className="lg:col-span-7 min-w-0 space-y-6">
            <section className="space-y-3">
              <h2 className="text-lg md:text-xl font-bold text-white">Informations du titulaire</h2>
              <div className="glass-dark rounded-2xl p-4 md:p-5 space-y-4 border border-white/10 min-w-0">
                <div className="space-y-2">
                  <Label htmlFor="name" className="text-[#A0A0A0]">
                    Nom complet
                  </Label>
                  <Input
                    id="name"
                    className="glass-input rounded-xl h-10"
                    value={holderName}
                    onChange={(e) => setHolderName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email" className="text-[#A0A0A0]">
                    E-mail
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    className="glass-input rounded-xl h-10"
                    value={holderEmail}
                    onChange={(e) => setHolderEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone" className="text-[#A0A0A0]">
                    Téléphone
                  </Label>
                  <Input
                    id="phone"
                    type="tel"
                    className="glass-input rounded-xl h-10"
                    value={holderPhone}
                    onChange={(e) => setHolderPhone(e.target.value)}
                    required
                  />
                </div>
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg md:text-xl font-bold text-white">Mode de paiement</h2>
              <RadioGroup
                value={paymentMethod}
                onValueChange={(v) => setPaymentMethod(v as OrderInputPaymentMethod)}
                className="space-y-2"
              >
                {PAYMENT_METHODS.map((method) => (
                  <div
                    key={method.id}
                    className={cn(
                      "glass-dark flex items-center space-x-3 p-3 md:p-4 rounded-xl border transition-colors cursor-pointer",
                      paymentMethod === method.id
                        ? "border-[#FF6B00]/50"
                        : "border-white/10 hover:border-white/20",
                    )}
                  >
                    <RadioGroupItem value={method.id} id={method.id} className="border-white/30" />
                    <Label
                      htmlFor={method.id}
                      className="flex flex-1 items-center justify-between cursor-pointer font-medium text-white"
                    >
                      {method.label}
                      <div className={`p-2 rounded-md text-white ${method.color}`}>
                        <method.icon className="h-5 w-5" />
                      </div>
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            </section>
          </div>

          <div className="lg:col-span-5 min-w-0">
            <section className="glass-dark rounded-2xl p-4 md:p-5 border border-[#FF6B00]/20 lg:sticky lg:top-[calc(var(--navbar-height)+1rem)] space-y-4">
              <h3 className="text-base md:text-lg font-bold text-white pb-3 border-b border-white/10">
                Récapitulatif
              </h3>
              <div className="space-y-2 text-sm">
                {cart.items.map((item) => (
                  <div key={item.id} className="flex justify-between gap-3 text-[#A0A0A0] min-w-0">
                    <span className="truncate">
                      {item.quantity}x {item.ticketTypeName}
                    </span>
                    <span className="text-white font-medium shrink-0">
                      {formatCurrency(item.unitPrice * item.quantity, item.currency)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex justify-between font-bold text-base md:text-lg pt-3 border-t border-white/10">
                <span className="text-white">Total</span>
                <span className="text-[#FF6B00]">{formatCurrency(cart.total, cart.currency)}</span>
              </div>

              <div className="pt-3 space-y-4 border-t border-white/10">
                <div className="flex items-start gap-2">
                  <Checkbox
                    id="terms"
                    checked={acceptTerms}
                    onCheckedChange={(c) => setAcceptTerms(c as boolean)}
                    className="border-white/30 data-[state=checked]:bg-[#FF6B00] data-[state=checked]:border-[#FF6B00]"
                  />
                  <Label htmlFor="terms" className="text-sm leading-tight text-[#A0A0A0]">
                    J&apos;accepte les conditions d&apos;utilisation et confirme que les informations ci-dessus
                    sont correctes.
                  </Label>
                </div>
                <Button
                  type="submit"
                  variant="accent"
                  className="w-full rounded-full"
                  disabled={isSubmitting || !acceptTerms}
                >
                  {isSubmitting ? "Traitement..." : `Payer ${formatCurrency(cart.total, cart.currency)}`}
                </Button>
              </div>
            </section>
          </div>
        </form>
      </div>
    </div>
  );
}
