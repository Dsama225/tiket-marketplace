import { Link } from "wouter";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { categoryLabel } from "@/lib/labels";
import type { Event } from "@workspace/api-client-react/src/generated/api.schemas";
import { MapPin, Calendar, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export function EventCard({ event }: { event: Event }) {
  return (
    <Link href={`/events/${event.id}`}>
      <div className="group flex flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-sm hover-elevate transition-all duration-300 h-full">
        <div className="relative aspect-[4/3] w-full overflow-hidden">
          <img 
            src={event.imageUrl} 
            alt={event.title} 
            className="object-cover w-full h-full transition-transform duration-500 group-hover:scale-105"
            loading="lazy"
          />
          <div className="absolute top-3 left-3 flex flex-wrap gap-2">
            <Badge className="bg-primary/90 hover:bg-primary backdrop-blur-sm text-primary-foreground border-none">
              {categoryLabel(event.category)}
            </Badge>
            {event.isFeatured && (
              <Badge variant="secondary" className="bg-secondary/90 hover:bg-secondary backdrop-blur-sm border-none">
                À la une
              </Badge>
            )}
          </div>
          <div className="absolute bottom-3 right-3 bg-background/95 backdrop-blur-sm px-2 py-1 rounded-md text-sm font-bold shadow-sm">
            {formatCurrency(event.minPrice, event.currency)}
          </div>
        </div>
        <div className="flex flex-col p-4 flex-grow">
          <h3 className="font-bold text-lg leading-tight line-clamp-2 mb-2 group-hover:text-primary transition-colors">
            {event.title}
          </h3>
          
          <div className="mt-auto space-y-2 text-sm text-muted-foreground">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-4 h-4 shrink-0 text-primary/70" />
              <span className="line-clamp-1">{formatDateTime(event.date)}</span>
            </div>
            
            <div className="flex items-center gap-1.5">
              <MapPin className="w-4 h-4 shrink-0 text-primary/70" />
              <span className="line-clamp-1">{event.venue}, {event.city}</span>
            </div>
          </div>
          
          {event.averageRating ? (
            <div className="mt-4 flex items-center gap-1 text-sm font-medium">
              <Star className="w-4 h-4 fill-secondary text-secondary" />
              <span>{event.averageRating.toFixed(1)}</span>
              <span className="text-muted-foreground font-normal text-xs">({event.reviewCount})</span>
            </div>
          ) : (
            <div className="mt-4 flex items-center h-5 text-sm text-muted-foreground/60 text-xs">
              Aucun avis pour le moment
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}
