import { useGetMe, useListOrders, useUpdateMe } from "@workspace/api-client-react";
import { getGetMeQueryKey, getListOrdersQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuth } from "@/hooks/useAuth";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { orderStatusLabel, paymentMethodLabel } from "@/lib/labels";
import { useState, useEffect } from "react";
import { useToast } from "@/hooks/use-toast";
import { Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { User, ShoppingBag, Settings, LogOut } from "lucide-react";
import { RequireAuth } from "@/components/layout/RequireAuth";

export default function Account() {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: me } = useGetMe({ query: { queryKey: getGetMeQueryKey(), enabled: !!user } });
  const { data: orders } = useListOrders({ query: { queryKey: getListOrdersQueryKey(), enabled: !!user } });
  const updateMe = useUpdateMe();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (me) {
      setName(me.name);
      setPhone(me.phone);
    }
  }, [me]);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateMe.mutateAsync({ data: { name, phone } });
      queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
      toast({ title: "Profil mis à jour." });
      setIsEditing(false);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Échec de la mise à jour.";
      toast({ title: "Échec", description: message, variant: "destructive" });
    }
  };

  return (
    <RequireAuth message="Connectez-vous pour consulter votre profil et votre historique d'achats.">
      {!user ? null : (
    <div className="container py-12 max-w-6xl">
      <div className="flex flex-col md:flex-row gap-8">
        {/* Sidebar */}
        <div className="w-full md:w-64 shrink-0 space-y-4">
          <div className="p-6 border rounded-2xl bg-card flex flex-col items-center text-center space-y-4">
            <Avatar className="w-24 h-24">
              <AvatarImage src={me?.avatarUrl || ""} />
              <AvatarFallback className="text-2xl bg-primary/10 text-primary">{me?.name.charAt(0)}</AvatarFallback>
            </Avatar>
            <div>
              <h2 className="font-bold text-xl">{me?.name}</h2>
              <p className="text-muted-foreground text-sm">{me?.email}</p>
            </div>
          </div>
          
          <nav className="flex flex-col space-y-2 p-4 border rounded-2xl bg-card">
            <Button variant="secondary" className="justify-start text-left" asChild>
              <Link href="/account"><User className="mr-2 w-4 h-4" /> Profil</Link>
            </Button>
            <Button variant="ghost" className="justify-start text-left" asChild>
              <Link href="/account/tickets"><TicketIcon className="mr-2 w-4 h-4" /> Mes billets</Link>
            </Button>
            <Button variant="ghost" className="justify-start text-left" onClick={() => logout()}>
              <LogOut className="mr-2 w-4 h-4 text-destructive" /> <span className="text-destructive">Déconnexion</span>
            </Button>
          </nav>
        </div>

        {/* Main Content */}
        <div className="flex-1 space-y-8">
          <section className="p-8 border rounded-2xl bg-card">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold tracking-tight">Informations personnelles</h2>
              <Button variant="outline" onClick={() => setIsEditing(!isEditing)}>{isEditing ? "Annuler" : "Modifier"}</Button>
            </div>
            
            <form onSubmit={handleUpdateProfile} className="space-y-4 max-w-md">
              <div className="space-y-2">
                <Label>Nom complet</Label>
                <Input value={name} onChange={e => setName(e.target.value)} disabled={!isEditing} />
              </div>
              <div className="space-y-2">
                <Label>E-mail</Label>
                <Input value={me?.email} disabled className="bg-muted" />
              </div>
              <div className="space-y-2">
                <Label>Téléphone</Label>
                <Input value={phone} onChange={e => setPhone(e.target.value)} disabled={!isEditing} />
              </div>
              {isEditing && <Button type="submit" className="mt-4">Enregistrer</Button>}
            </form>
          </section>

          <section className="space-y-4">
            <h2 className="text-2xl font-bold tracking-tight">Commandes récentes</h2>
            {orders?.length === 0 ? (
              <div className="p-8 text-center border rounded-2xl bg-muted/30 border-dashed">
                <p className="text-muted-foreground">Vous n&apos;avez passé aucune commande pour le moment.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {orders?.map(order => (
                  <div key={order.id} className="p-6 border rounded-2xl bg-card flex flex-col md:flex-row md:items-center justify-between gap-4 hover-elevate transition-colors">
                    <div>
                      <div className="flex items-center gap-3 mb-1">
                        <span className="font-bold">Commande #{order.id}</span>
                        <Badge variant={order.status === 'paid' ? 'default' : 'secondary'} className={order.status === 'paid' ? 'bg-success hover:bg-success' : ''}>
                          {orderStatusLabel(order.status)}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">{formatDateTime(order.createdAt)}</p>
                      <p className="text-sm font-medium mt-2">
                        {order.items.length} article{order.items.length > 1 ? "s" : ""} • {paymentMethodLabel(order.paymentMethod)}
                      </p>
                    </div>
                    <div className="flex flex-col md:items-end gap-2">
                      <span className="font-bold text-lg text-primary">{formatCurrency(order.total, order.currency)}</span>
                      {order.status === 'paid' && (
                        <Button variant="outline" size="sm" asChild>
                          <Link href={`/checkout/confirm?orderId=${order.id}`}>Voir le reçu</Link>
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
      )}
    </RequireAuth>
  );
}

// Just an icon proxy
function TicketIcon({className}: {className?: string}) {
  return <ShoppingBag className={className} />;
}
