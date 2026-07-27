import { useListMyTickets } from "@workspace/api-client-react";
import { getListMyTicketsQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Link } from "wouter";
import { Calendar, MapPin, Ticket as TicketIcon, Search, ChevronRight } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { ticketStatusLabel } from "@/lib/labels";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { RequireAuth } from "@/components/layout/RequireAuth";
import { useAuth } from "@/hooks/useAuth";

export default function AccountTickets() {
  const { user } = useAuth();
  const { data: tickets, isLoading, isError } = useListMyTickets({
    query: { queryKey: getListMyTicketsQueryKey(), enabled: !!user },
  });
  const [searchTerm, setSearchTerm] = useState("");

  const filteredTickets = tickets?.filter(t => 
    t.eventTitle.toLowerCase().includes(searchTerm.toLowerCase()) || 
    t.ticketTypeName.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <RequireAuth message="Connectez-vous pour consulter vos billets achetés.">
    <div className="container py-12 max-w-5xl">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Mes billets</h1>
          <p className="text-muted-foreground">Accédez et gérez tous vos billets achetés ici.</p>
        </div>
        <div className="relative w-full md:w-72">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input 
            placeholder="Rechercher un billet..."
            className="pl-9"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array(6).fill(0).map((_, i) => (
            <Skeleton key={i} className="h-48 w-full rounded-2xl" />
          ))}
        </div>
      ) : isError ? (
        <div className="text-center py-24 border rounded-3xl bg-card/50 border-destructive/30">
          <h2 className="text-2xl font-bold mb-2">Impossible de charger vos billets</h2>
          <p className="text-muted-foreground mb-6">Vérifiez votre connexion puis réessayez.</p>
        </div>
      ) : filteredTickets && filteredTickets.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredTickets.map(ticket => (
            <Link key={ticket.id} href={`/account/tickets/${ticket.id}`}>
              <div className="group relative overflow-hidden flex flex-col p-5 border rounded-2xl bg-card hover-elevate transition-all h-full cursor-pointer shadow-sm">
                <div className="flex justify-between items-start mb-4">
                  <Badge variant={ticket.status === 'valid' ? 'default' : 'secondary'} className="bg-primary/10 text-primary hover:bg-primary/20">
                    {ticketStatusLabel(ticket.status)}
                  </Badge>
                  <ChevronRight className="w-4 h-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
                
                <h3 className="font-bold text-lg mb-1 leading-tight group-hover:text-primary transition-colors line-clamp-2">{ticket.eventTitle}</h3>
                <p className="text-sm font-medium text-muted-foreground mb-4">{ticket.ticketTypeName}</p>
                
                <div className="mt-auto space-y-2 text-sm text-muted-foreground bg-muted/30 p-3 rounded-xl border border-dashed">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-primary/70 shrink-0" />
                    <span className="line-clamp-1">{formatDateTime(ticket.eventDate)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-primary/70 shrink-0" />
                    <span className="line-clamp-1">{ticket.eventVenue}</span>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="text-center py-24 border rounded-3xl bg-card/50 border-dashed">
          <div className="bg-muted w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6">
            <TicketIcon className="h-10 w-10 text-muted-foreground" />
          </div>
          <h2 className="text-2xl font-bold mb-2">Aucun billet trouvé</h2>
          <p className="text-muted-foreground mb-6">
            {searchTerm
              ? "Aucun billet ne correspond à votre recherche."
              : "Vous n'avez pas encore de billets."}
          </p>
          <Button asChild><Link href="/decouvrir">Parcourir les événements</Link></Button>
        </div>
      )}
    </div>
    </RequireAuth>
  );
}
