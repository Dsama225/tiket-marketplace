import { Router, type IRouter } from "express";
import { eq, gte, asc, sql } from "drizzle-orm";
import { db, eventsTable, ticketTypesTable, reviewsTable } from "@workspace/db";
import { ensureDefaultTicketTypes } from "../lib/ticketTypes";
import { isEventPubliclyVisible } from "../lib/eventSaleability";

const router: IRouter = Router();

function formatEvent(
  event: typeof eventsTable.$inferSelect,
  minPrice?: number,
  avgRating?: number | null,
  reviewCount?: number,
  seats?: { totalSeats?: number | null; remainingSeats?: number | null },
) {
  return {
    id: event.id,
    title: event.title,
    description: event.description,
    category: event.category,
    city: event.city,
    venue: event.venue,
    address: event.address ?? null,
    date: event.date.toISOString(),
    endDate: event.endDate?.toISOString() ?? null,
    imageUrl: event.imageUrl,
    minPrice: minPrice ?? 0,
    currency: event.currency,
    totalSeats: seats?.totalSeats ?? event.totalSeats ?? null,
    remainingSeats: seats?.remainingSeats ?? event.remainingSeats ?? null,
    isFeatured: event.isFeatured,
    averageRating: avgRating ?? null,
    reviewCount: reviewCount ?? 0,
    createdAt: event.createdAt.toISOString(),
  };
}

/** Tickets encore disponibles pour un événement (somme des types, ou seats au niveau event). */
async function getAvailableTickets(event: typeof eventsTable.$inferSelect): Promise<{
  minPrice: number;
  totalSeats: number | null;
  remainingSeats: number | null;
}> {
  const types = await db.select().from(ticketTypesTable).where(eq(ticketTypesTable.eventId, event.id));
  const minPrice = types.length > 0 ? Math.min(...types.map((t) => t.price)) : 0;

  if (event.remainingSeats != null || event.totalSeats != null) {
    return {
      minPrice,
      totalSeats: event.totalSeats ?? null,
      remainingSeats: event.remainingSeats ?? null,
    };
  }

  if (types.length === 0) {
    return { minPrice, totalSeats: null, remainingSeats: null };
  }

  const hasRemaining = types.some((t) => t.remainingSeats != null);
  const hasTotal = types.some((t) => t.totalSeats != null);

  return {
    minPrice,
    totalSeats: hasTotal ? types.reduce((sum, t) => sum + (t.totalSeats ?? 0), 0) : null,
    remainingSeats: hasRemaining ? types.reduce((sum, t) => sum + (t.remainingSeats ?? 0), 0) : null,
  };
}

async function getEventStats(eventId: number): Promise<{ avgRating: number | null; reviewCount: number }> {
  const reviews = await db.select().from(reviewsTable).where(eq(reviewsTable.eventId, eventId));
  if (reviews.length === 0) return { avgRating: null, reviewCount: 0 };
  const avg = reviews.reduce((s, r) => s + r.rating, 0) / reviews.length;
  return { avgRating: Math.round(avg * 10) / 10, reviewCount: reviews.length };
}

router.get("/events", async (req, res): Promise<void> => {
  const { q, category, city, dateRange, priceOrder } = req.query as Record<string, string | undefined>;

  let events = await db
    .select()
    .from(eventsTable)
    .orderBy(asc(eventsTable.date));

  events = events.filter(isEventPubliclyVisible);

  // Filter by keyword
  if (q) {
    const lq = q.toLowerCase();
    events = events.filter(
      (e) => e.title.toLowerCase().includes(lq) || e.venue.toLowerCase().includes(lq) || e.city.toLowerCase().includes(lq)
    );
  }
  if (category && category !== "all") {
    events = events.filter((e) => e.category.toLowerCase() === category.toLowerCase());
  }
  if (city) {
    events = events.filter((e) => e.city.toLowerCase().includes(city.toLowerCase()));
  }

  const now = new Date();
  if (dateRange === "today") {
    const end = new Date(now); end.setHours(23, 59, 59, 999);
    events = events.filter((e) => e.date >= now && e.date <= end);
  } else if (dateRange === "weekend") {
    const day = now.getDay();
    const daysToSat = (6 - day + 7) % 7;
    const sat = new Date(now); sat.setDate(now.getDate() + daysToSat); sat.setHours(0, 0, 0, 0);
    const sun = new Date(sat); sun.setDate(sat.getDate() + 1); sun.setHours(23, 59, 59, 999);
    events = events.filter((e) => e.date >= sat && e.date <= sun);
  } else if (dateRange === "month") {
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    events = events.filter((e) => e.date >= now && e.date <= endOfMonth);
  }

  const result = await Promise.all(
    events.map(async (e) => {
      const tickets = await getAvailableTickets(e);
      const stats = await getEventStats(e.id);
      return formatEvent(e, tickets.minPrice, stats.avgRating, stats.reviewCount, tickets);
    })
  );

  // Price sort
  if (priceOrder === "asc") result.sort((a, b) => a.minPrice - b.minPrice);
  if (priceOrder === "desc") result.sort((a, b) => b.minPrice - a.minPrice);

  res.json(result);
});

router.get("/events/featured", async (_req, res): Promise<void> => {
  const events = (
    await db
      .select()
      .from(eventsTable)
      .where(eq(eventsTable.isFeatured, true))
      .orderBy(asc(eventsTable.date))
      .limit(20)
  ).filter(isEventPubliclyVisible).slice(0, 10);
  const result = await Promise.all(
    events.map(async (e) => {
      const tickets = await getAvailableTickets(e);
      const stats = await getEventStats(e.id);
      return formatEvent(e, tickets.minPrice, stats.avgRating, stats.reviewCount, tickets);
    })
  );
  res.json(result);
});

router.get("/events/categories", async (_req, res): Promise<void> => {
  const events = (await db.select({ category: eventsTable.category, isSuspended: eventsTable.isSuspended, publicationStatus: eventsTable.publicationStatus }).from(eventsTable))
    .filter(isEventPubliclyVisible);
  const counts = new Map<string, number>();
  for (const e of events) {
    counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
  }
  const result = Array.from(counts.entries()).map(([name, count]) => ({ name, count, imageUrl: null }));
  res.json(result);
});

router.get("/events/cities", async (_req, res): Promise<void> => {
  const events = (
    await db
      .select({
        city: eventsTable.city,
        isSuspended: eventsTable.isSuspended,
        publicationStatus: eventsTable.publicationStatus,
      })
      .from(eventsTable)
  ).filter(isEventPubliclyVisible);

  const counts = new Map<string, number>();
  for (const e of events) {
    const city = e.city.trim();
    if (!city) continue;
    counts.set(city, (counts.get(city) ?? 0) + 1);
  }

  const result = Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  res.json(result);
});

router.get("/events/upcoming", async (req, res): Promise<void> => {
  const limit = parseInt((req.query.limit as string) ?? "10", 10) || 10;
  const now = new Date();
  const events = (
    await db
      .select()
      .from(eventsTable)
      .where(gte(eventsTable.date, now))
      .orderBy(asc(eventsTable.date))
      .limit(limit * 2)
  )
    .filter(isEventPubliclyVisible)
    .slice(0, limit);
  const result = await Promise.all(
    events.map(async (e) => {
      const tickets = await getAvailableTickets(e);
      const stats = await getEventStats(e.id);
      return formatEvent(e, tickets.minPrice, stats.avgRating, stats.reviewCount, tickets);
    })
  );
  res.json(result);
});

router.get("/events/recommendations", async (_req, res): Promise<void> => {
  const events = (
    await db
      .select()
      .from(eventsTable)
      .orderBy(sql`RANDOM()`)
      .limit(24)
  )
    .filter(isEventPubliclyVisible)
    .slice(0, 6);
  const result = await Promise.all(
    events.map(async (e) => {
      const tickets = await getAvailableTickets(e);
      const stats = await getEventStats(e.id);
      return formatEvent(e, tickets.minPrice, stats.avgRating, stats.reviewCount, tickets);
    })
  );
  res.json(result);
});

router.get("/events/:id", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(raw, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id)).limit(1);
  if (!event || !isEventPubliclyVisible(event)) {
    res.status(404).json({ error: "Event not found" });
    return;
  }

  const ticketTypes = await ensureDefaultTicketTypes(id);
  const tickets = await getAvailableTickets(event);
  const stats = await getEventStats(id);

  res.json({
    ...formatEvent(event, tickets.minPrice, stats.avgRating, stats.reviewCount, tickets),
    mapUrl: event.mapUrl ?? null,
    images: event.images ?? [],
    ticketTypes: ticketTypes.map((t) => ({
      id: t.id,
      eventId: t.eventId,
      name: t.name,
      price: t.price,
      currency: t.currency,
      description: t.description,
      totalSeats: t.totalSeats ?? null,
      remainingSeats: t.remainingSeats ?? null,
      maxPerOrder: t.maxPerOrder,
    })),
  });
});

router.get("/events/:id/ticket-types", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(raw, 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const types = await ensureDefaultTicketTypes(id);
  res.json(types.map((t) => ({
    id: t.id,
    eventId: t.eventId,
    name: t.name,
    price: t.price,
    currency: t.currency,
    description: t.description,
    totalSeats: t.totalSeats ?? null,
    remainingSeats: t.remainingSeats ?? null,
    maxPerOrder: t.maxPerOrder,
  })));
});

export default router;
