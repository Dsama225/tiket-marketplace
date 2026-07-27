import { Router } from "express";
import { db } from "@workspace/db";
import { eventsTable, ordersTable, orderItemsTable, ticketTypesTable, ticketPdfDownloadsTable, eventStaffTable, eventScanTokensTable, usersTable } from "@workspace/db";
import { eq, and, sum, count, sql, gte, inArray, isNull } from "drizzle-orm";
import { requireOrganizer } from "./auth";
import { uploadEventImage } from "../lib/eventImageStorage";
import { getEventTicketSummary, listEventPaidTickets, validateEventTicket } from "../lib/ticketControl";
import { defaultScanTokenExpiry, generateScanTokenValue } from "../lib/scanToken";
import { parseRouteId } from "../lib/routeParams";

const router = Router();
const TREND_DAYS = 7;

function lastNDays(n: number): string[] {
  const dates: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - i);
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

function fillTrendDays<T extends { date: string }>(
  rows: T[],
  days: string[],
  defaults: Omit<T, "date">,
): T[] {
  const byDate = new Map(rows.map((r) => [r.date, r]));
  return days.map((date) => {
    const row = byDate.get(date);
    return row ?? ({ date, ...defaults } as T);
  });
}

router.get("/organizer/stats", requireOrganizer, async (req, res) => {
  const userId = (req as any).userId as number;

  const myEvents = await db
    .select({ id: eventsTable.id })
    .from(eventsTable)
    .where(eq(eventsTable.organizerId, userId));

  const eventIds = myEvents.map((e) => e.id);

  if (eventIds.length === 0) {
    return res.json({ totalEvents: 0, totalTicketsSold: 0, totalRevenue: 0, paidOrders: 0, totalPdfDownloads: 0 });
  }

  const [totalPdfDownloadsResult] = await db
    .select({ totalPdfDownloads: count() })
    .from(ticketPdfDownloadsTable)
    .where(inArray(ticketPdfDownloadsTable.eventId, eventIds));

  const salesResult = await db
    .select({
      totalTicketsSold: sum(orderItemsTable.quantity).mapWith(Number),
      totalRevenue: sum(sql`${orderItemsTable.quantity} * ${orderItemsTable.unitPrice}`).mapWith(Number),
    })
    .from(orderItemsTable)
    .innerJoin(ordersTable, eq(orderItemsTable.orderId, ordersTable.id))
    .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
    .where(
      and(
        sql`${ticketTypesTable.eventId} = ANY(${sql.raw(`ARRAY[${eventIds.join(",")}]::int[]`)})`,
        eq(ordersTable.status, "paid"),
      ),
    );

  const paidOrdersResult = await db
    .select({ paidOrders: count() })
    .from(ordersTable)
    .innerJoin(orderItemsTable, eq(ordersTable.id, orderItemsTable.orderId))
    .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
    .where(
      and(
        sql`${ticketTypesTable.eventId} = ANY(${sql.raw(`ARRAY[${eventIds.join(",")}]::int[]`)})`,
        eq(ordersTable.status, "paid"),
      ),
    );

  return res.json({
    totalEvents: eventIds.length,
    totalTicketsSold: salesResult[0]?.totalTicketsSold ?? 0,
    totalRevenue: salesResult[0]?.totalRevenue ?? 0,
    paidOrders: paidOrdersResult[0]?.paidOrders ?? 0,
    totalPdfDownloads: totalPdfDownloadsResult?.totalPdfDownloads ?? 0,
  });
});

router.get("/organizer/events", requireOrganizer, async (req, res) => {
  const userId = (req as any).userId as number;

  const events = await db
    .select()
    .from(eventsTable)
    .where(eq(eventsTable.organizerId, userId))
    .orderBy(sql`${eventsTable.createdAt} DESC`);

  const eventIds = events.map((e) => e.id);

  const pdfDownloadRows =
    eventIds.length > 0
      ? await db
          .select({ eventId: ticketPdfDownloadsTable.eventId, pdfDownloadCount: count() })
          .from(ticketPdfDownloadsTable)
          .where(inArray(ticketPdfDownloadsTable.eventId, eventIds))
          .groupBy(ticketPdfDownloadsTable.eventId)
      : [];
  const pdfDownloadByEvent = new Map(
    pdfDownloadRows.map((r) => [r.eventId, Number(r.pdfDownloadCount ?? 0)]),
  );

  const enriched = await Promise.all(
    events.map(async (ev) => {
      const types = await db
        .select({ id: ticketTypesTable.id, price: ticketTypesTable.price })
        .from(ticketTypesTable)
        .where(eq(ticketTypesTable.eventId, ev.id));

      const minPrice = types.length > 0 ? Math.min(...types.map((t) => t.price)) : 0;

      const sales = await db
        .select({
          sold: sum(orderItemsTable.quantity).mapWith(Number),
          revenue: sum(sql`${orderItemsTable.quantity} * ${orderItemsTable.unitPrice}`).mapWith(Number),
        })
        .from(orderItemsTable)
        .innerJoin(ordersTable, eq(orderItemsTable.orderId, ordersTable.id))
        .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
        .where(
          and(
            eq(ticketTypesTable.eventId, ev.id),
            eq(ordersTable.status, "paid"),
          ),
        );

      return {
        id: ev.id,
        title: ev.title,
        category: ev.category,
        city: ev.city,
        date: ev.date.toISOString(),
        imageUrl: ev.imageUrl,
        minPrice,
        currency: ev.currency,
        totalSeats: ev.totalSeats,
        remainingSeats: ev.remainingSeats,
        totalTicketsSold: sales[0]?.sold ?? 0,
        revenue: sales[0]?.revenue ?? 0,
        pdfDownloadCount: pdfDownloadByEvent.get(ev.id) ?? 0,
      };
    }),
  );

  return res.json(enriched);
});

router.post("/organizer/events/upload-image", requireOrganizer, async (req, res) => {
  const userId = (req as any).userId as number;
  const { data, mimeType } = req.body as { data?: string; mimeType?: string };

  if (!data || !mimeType) {
    return res.status(400).json({ error: "data et mimeType sont requis" });
  }

  try {
    const imageUrl = await uploadEventImage(userId, data, mimeType);
    return res.json({ imageUrl });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Échec de l'upload";
    return res.status(400).json({ error: message });
  }
});

router.post("/organizer/events", requireOrganizer, async (req, res) => {
  const userId = (req as any).userId as number;
  const {
    title,
    description,
    category,
    city,
    venue,
    address,
    date,
    endDate,
    imageUrl,
    currency,
    totalSeats,
    minPrice,
    requireIdCheck,
  } = req.body;

  if (!title || !description || !category || !city || !venue || !date || !imageUrl || !currency) {
    return res.status(400).json({ error: "Missing required fields" });
  }

  const ticketPrice = minPrice != null && minPrice !== "" ? Number(minPrice) : 5000;
  if (!Number.isFinite(ticketPrice) || ticketPrice < 0) {
    return res.status(400).json({ error: "Invalid minPrice" });
  }

  const [event] = await db
    .insert(eventsTable)
    .values({
      title,
      description,
      category,
      city,
      venue,
      address: address || null,
      date: new Date(date),
      endDate: endDate ? new Date(endDate) : null,
      imageUrl,
      currency,
      totalSeats: totalSeats ? Number(totalSeats) : null,
      remainingSeats: totalSeats ? Number(totalSeats) : null,
      requireIdCheck: Boolean(requireIdCheck),
      organizerId: userId,
      isFeatured: false,
    })
    .returning();

  await db.insert(ticketTypesTable).values({
    eventId: event.id,
    name: "Entrée standard",
    description: "Accès général à l'événement.",
    price: ticketPrice,
    currency: event.currency,
    totalSeats: event.totalSeats,
    remainingSeats: event.remainingSeats,
    maxPerOrder: 10,
  });

  return res.status(201).json({
    id: event.id,
    title: event.title,
    category: event.category,
    city: event.city,
    date: event.date.toISOString(),
    imageUrl: event.imageUrl,
    minPrice: ticketPrice,
    currency: event.currency,
    totalSeats: event.totalSeats,
    remainingSeats: event.remainingSeats,
    totalTicketsSold: 0,
    revenue: 0,
  });
});

router.patch("/organizer/events/:id", requireOrganizer, async (req, res) => {
  const userId = (req as any).userId as number;
  const id = parseRouteId(req.params.id);

  const [existing] = await db.select().from(eventsTable).where(eq(eventsTable.id, id));
  if (!existing) return res.status(404).json({ error: "Event not found" });
  if (existing.organizerId !== userId) return res.status(403).json({ error: "Forbidden" });

  const {
    title,
    description,
    category,
    city,
    venue,
    address,
    date,
    endDate,
    imageUrl,
    currency,
    totalSeats,
    requireIdCheck,
  } = req.body;

  const [updated] = await db
    .update(eventsTable)
    .set({
      ...(title && { title }),
      ...(description && { description }),
      ...(category && { category }),
      ...(city && { city }),
      ...(venue && { venue }),
      address: address ?? existing.address,
      ...(date && { date: new Date(date) }),
      ...(endDate && { endDate: new Date(endDate) }),
      ...(imageUrl && { imageUrl }),
      ...(currency && { currency }),
      ...(totalSeats !== undefined && { totalSeats: Number(totalSeats), remainingSeats: Number(totalSeats) }),
      ...(requireIdCheck !== undefined && { requireIdCheck: Boolean(requireIdCheck) }),
    })
    .where(eq(eventsTable.id, id))
    .returning();

  return res.json({
    id: updated.id,
    title: updated.title,
    category: updated.category,
    city: updated.city,
    date: updated.date.toISOString(),
    imageUrl: updated.imageUrl,
    minPrice: 0,
    currency: updated.currency,
    totalSeats: updated.totalSeats,
    remainingSeats: updated.remainingSeats,
    totalTicketsSold: 0,
    revenue: 0,
  });
});

router.delete("/organizer/events/:id", requireOrganizer, async (req, res) => {
  const userId = (req as any).userId as number;
  const id = parseRouteId(req.params.id);

  const [existing] = await db.select().from(eventsTable).where(eq(eventsTable.id, id));
  if (!existing) return res.status(404).json({ error: "Event not found" });
  if (existing.organizerId !== userId) return res.status(403).json({ error: "Forbidden" });

  await db.delete(eventsTable).where(eq(eventsTable.id, id));
  return res.status(204).send();
});

router.get("/organizer/events/:id/stats", requireOrganizer, async (req, res) => {
  const userId = (req as any).userId as number;
  const id = parseRouteId(req.params.id);

  const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id));
  if (!event) return res.status(404).json({ error: "Event not found" });
  if (event.organizerId !== userId) return res.status(403).json({ error: "Forbidden" });

  const trendStart = new Date();
  trendStart.setUTCHours(0, 0, 0, 0);
  trendStart.setUTCDate(trendStart.getUTCDate() - (TREND_DAYS - 1));

  const types = await db.select().from(ticketTypesTable).where(eq(ticketTypesTable.eventId, id));

  const soldByType = await Promise.all(
    types.map(async (t) => {
      const sales = await db
        .select({
          sold: sum(orderItemsTable.quantity).mapWith(Number),
          revenue: sum(sql`${orderItemsTable.quantity} * ${orderItemsTable.unitPrice}`).mapWith(Number),
        })
        .from(orderItemsTable)
        .innerJoin(ordersTable, eq(orderItemsTable.orderId, ordersTable.id))
        .where(
          and(
            eq(orderItemsTable.ticketTypeId, t.id),
            eq(ordersTable.status, "paid"),
          ),
        );
      return {
        typeId: t.id,
        name: t.name,
        sold: sales[0]?.sold ?? 0,
        revenue: sales[0]?.revenue ?? 0,
      };
    }),
  );

  const totalTicketsSold = soldByType.reduce((a, b) => a + b.sold, 0);
  const revenue = soldByType.reduce((a, b) => a + b.revenue, 0);

  const [paidOrdersResult] = await db
    .select({ paidOrders: sql<number>`count(distinct ${ordersTable.id})::int` })
    .from(ordersTable)
    .innerJoin(orderItemsTable, eq(ordersTable.id, orderItemsTable.orderId))
    .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
    .where(and(eq(ticketTypesTable.eventId, id), eq(ordersTable.status, "paid")));

  const salesTrendRows = await db
    .select({
      day: sql<string>`to_char(date_trunc('day', ${ordersTable.createdAt}), 'YYYY-MM-DD')`,
      tickets: sum(orderItemsTable.quantity).mapWith(Number),
      revenue: sum(sql`${orderItemsTable.quantity} * ${orderItemsTable.unitPrice}`).mapWith(Number),
    })
    .from(orderItemsTable)
    .innerJoin(ordersTable, eq(orderItemsTable.orderId, ordersTable.id))
    .innerJoin(ticketTypesTable, eq(orderItemsTable.ticketTypeId, ticketTypesTable.id))
    .where(
      and(
        eq(ticketTypesTable.eventId, id),
        eq(ordersTable.status, "paid"),
        gte(ordersTable.createdAt, trendStart),
      ),
    )
    .groupBy(sql`date_trunc('day', ${ordersTable.createdAt})`);

  const [pdfDownloadCountResult] = await db
    .select({ pdfDownloadCount: count() })
    .from(ticketPdfDownloadsTable)
    .where(eq(ticketPdfDownloadsTable.eventId, id));

  const pdfDownloadsTrendRows = await db
    .select({
      day: sql<string>`to_char(date_trunc('day', ${ticketPdfDownloadsTable.downloadedAt}), 'YYYY-MM-DD')`,
      downloads: count(),
    })
    .from(ticketPdfDownloadsTable)
    .where(and(eq(ticketPdfDownloadsTable.eventId, id), gte(ticketPdfDownloadsTable.downloadedAt, trendStart)))
    .groupBy(sql`date_trunc('day', ${ticketPdfDownloadsTable.downloadedAt})`);

  const trendDays = lastNDays(TREND_DAYS);
  const pdfDownloadCount = pdfDownloadCountResult?.pdfDownloadCount ?? 0;

  return res.json({
    eventId: id,
    totalTicketsSold,
    revenue,
    pdfDownloadCount,
    paidOrders: paidOrdersResult?.paidOrders ?? 0,
    soldByType,
    salesTrend: fillTrendDays(
      salesTrendRows.map((r) => ({
        date: r.day,
        tickets: r.tickets ?? 0,
        revenue: r.revenue ?? 0,
      })),
      trendDays,
      { tickets: 0, revenue: 0 },
    ),
    pdfDownloadsTrend: fillTrendDays(
      pdfDownloadsTrendRows.map((r) => ({
        date: r.day,
        downloads: Number(r.downloads ?? 0),
      })),
      trendDays,
      { downloads: 0 },
    ),
  });
});

router.get("/organizer/events/:id/tickets", requireOrganizer, async (req, res) => {
  const userId = (req as any).userId as number;
  const id = parseRouteId(req.params.id);

  const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id));
  if (!event) return res.status(404).json({ error: "Event not found" });
  if (event.organizerId !== userId) return res.status(403).json({ error: "Forbidden" });

  const summary = await getEventTicketSummary(id);
  const tickets = await listEventPaidTickets(id);

  res.set("Cache-Control", "no-store");
  return res.json({
    ...summary,
    tickets,
  });
});

router.post("/organizer/events/:id/tickets/validate", requireOrganizer, async (req, res) => {
  const userId = (req as any).userId as number;
  const id = parseRouteId(req.params.id);
  const { qrCode } = req.body as { qrCode?: string };

  const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id));
  if (!event) return res.status(404).json({ error: "Event not found", valid: false });
  if (event.organizerId !== userId) return res.status(403).json({ error: "Forbidden", valid: false });

  const result = await validateEventTicket(event, qrCode ?? "");
  const { httpStatus, ...body } = result;
  return res.status(httpStatus).json(body);
});

router.get("/organizer/events/:id/staff", requireOrganizer, async (req, res) => {
  const userId = (req as any).userId as number;
  const id = parseRouteId(req.params.id);

  const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id));
  if (!event) return res.status(404).json({ error: "Event not found" });
  if (event.organizerId !== userId) return res.status(403).json({ error: "Forbidden" });

  const rows = await db
    .select({
      id: eventStaffTable.id,
      role: eventStaffTable.role,
      createdAt: eventStaffTable.createdAt,
      revokedAt: eventStaffTable.revokedAt,
      userId: usersTable.id,
      name: usersTable.name,
      email: usersTable.email,
    })
    .from(eventStaffTable)
    .innerJoin(usersTable, eq(eventStaffTable.userId, usersTable.id))
    .where(eq(eventStaffTable.eventId, id))
    .orderBy(sql`${eventStaffTable.createdAt} DESC`);

  return res.json(
    rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      name: row.name,
      email: row.email,
      role: row.role,
      active: row.revokedAt == null,
      createdAt: row.createdAt.toISOString(),
      revokedAt: row.revokedAt?.toISOString() ?? null,
    })),
  );
});

router.post("/organizer/events/:id/staff", requireOrganizer, async (req, res) => {
  const userId = (req as any).userId as number;
  const id = parseRouteId(req.params.id);
  const { email, role } = req.body as { email?: string; role?: "scanner" | "manager" };

  if (!email?.trim()) {
    return res.status(400).json({ error: "Email requis" });
  }
  if (role && role !== "scanner" && role !== "manager") {
    return res.status(400).json({ error: "Rôle invalide" });
  }

  const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id));
  if (!event) return res.status(404).json({ error: "Event not found" });
  if (event.organizerId !== userId) return res.status(403).json({ error: "Forbidden" });

  const normalizedEmail = email.trim().toLowerCase();
  const [targetUser] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.email, normalizedEmail))
    .limit(1);

  if (!targetUser) {
    return res.status(404).json({
      error: "Aucun compte trouvé avec cet e-mail. La personne doit d'abord s'inscrire sur BilletCI.",
    });
  }

  if (targetUser.id === userId) {
    return res.status(400).json({ error: "Vous êtes déjà l'organisateur de cet événement." });
  }

  const [existingActive] = await db
    .select()
    .from(eventStaffTable)
    .where(
      and(
        eq(eventStaffTable.eventId, id),
        eq(eventStaffTable.userId, targetUser.id),
        isNull(eventStaffTable.revokedAt),
      ),
    )
    .limit(1);

  if (existingActive) {
    return res.status(409).json({ error: "Cette personne fait déjà partie de l'équipe." });
  }

  const [member] = await db
    .insert(eventStaffTable)
    .values({
      eventId: id,
      userId: targetUser.id,
      role: role ?? "scanner",
      invitedBy: userId,
    })
    .returning();

  return res.status(201).json({
    id: member.id,
    userId: targetUser.id,
    name: targetUser.name,
    email: targetUser.email,
    role: member.role,
    active: true,
    createdAt: member.createdAt.toISOString(),
    revokedAt: null,
  });
});

router.delete("/organizer/events/:id/staff/:staffId", requireOrganizer, async (req, res) => {
  const userId = (req as any).userId as number;
  const eventId = parseRouteId(req.params.id);
  const staffId = parseRouteId(req.params.staffId);

  const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, eventId));
  if (!event) return res.status(404).json({ error: "Event not found" });
  if (event.organizerId !== userId) return res.status(403).json({ error: "Forbidden" });

  const [member] = await db
    .select()
    .from(eventStaffTable)
    .where(and(eq(eventStaffTable.id, staffId), eq(eventStaffTable.eventId, eventId)))
    .limit(1);

  if (!member) return res.status(404).json({ error: "Membre introuvable" });
  if (member.revokedAt) return res.sendStatus(204);

  await db
    .update(eventStaffTable)
    .set({ revokedAt: new Date() })
    .where(eq(eventStaffTable.id, staffId));

  return res.sendStatus(204);
});

router.get("/organizer/events/:id/scan-tokens", requireOrganizer, async (req, res) => {
  const userId = (req as any).userId as number;
  const id = parseRouteId(req.params.id);

  const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id));
  if (!event) return res.status(404).json({ error: "Event not found" });
  if (event.organizerId !== userId) return res.status(403).json({ error: "Forbidden" });

  const tokens = await db
    .select()
    .from(eventScanTokensTable)
    .where(eq(eventScanTokensTable.eventId, id))
    .orderBy(sql`${eventScanTokensTable.createdAt} DESC`);

  return res.json(
    tokens.map((token) => ({
      id: token.id,
      token: token.token,
      label: token.label,
      expiresAt: token.expiresAt.toISOString(),
      revokedAt: token.revokedAt?.toISOString() ?? null,
      active: token.revokedAt == null && token.expiresAt.getTime() > Date.now(),
      createdAt: token.createdAt.toISOString(),
    })),
  );
});

router.post("/organizer/events/:id/scan-tokens", requireOrganizer, async (req, res) => {
  const userId = (req as any).userId as number;
  const id = parseRouteId(req.params.id);
  const { label } = req.body as { label?: string };

  const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, id));
  if (!event) return res.status(404).json({ error: "Event not found" });
  if (event.organizerId !== userId) return res.status(403).json({ error: "Forbidden" });

  const [created] = await db
    .insert(eventScanTokensTable)
    .values({
      eventId: id,
      token: generateScanTokenValue(),
      label: label?.trim() || null,
      createdBy: userId,
      expiresAt: defaultScanTokenExpiry(event),
    })
    .returning();

  return res.status(201).json({
    id: created.id,
    token: created.token,
    label: created.label,
    expiresAt: created.expiresAt.toISOString(),
    revokedAt: null,
    active: true,
    createdAt: created.createdAt.toISOString(),
  });
});

router.delete("/organizer/events/:id/scan-tokens/:tokenId", requireOrganizer, async (req, res) => {
  const userId = (req as any).userId as number;
  const eventId = parseRouteId(req.params.id);
  const tokenId = parseRouteId(req.params.tokenId);

  const [event] = await db.select().from(eventsTable).where(eq(eventsTable.id, eventId));
  if (!event) return res.status(404).json({ error: "Event not found" });
  if (event.organizerId !== userId) return res.status(403).json({ error: "Forbidden" });

  const [scanToken] = await db
    .select()
    .from(eventScanTokensTable)
    .where(and(eq(eventScanTokensTable.id, tokenId), eq(eventScanTokensTable.eventId, eventId)))
    .limit(1);

  if (!scanToken) return res.status(404).json({ error: "Lien introuvable" });
  if (scanToken.revokedAt) return res.sendStatus(204);

  await db
    .update(eventScanTokensTable)
    .set({ revokedAt: new Date() })
    .where(eq(eventScanTokensTable.id, tokenId));

  return res.sendStatus(204);
});

export default router;
