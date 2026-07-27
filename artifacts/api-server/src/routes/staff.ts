import { Router, type NextFunction, type Request, type Response } from "express";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, eventStaffTable, eventsTable } from "@workspace/db";
import { requireAuth } from "./auth";
import { resolveEventAccess, canValidateTickets, canViewTicketList } from "../lib/eventAccess";
import { parseRouteId } from "../lib/routeParams";
import {
  getEventById,
  getEventTicketSummary,
  listEventPaidTickets,
  validateEventTicket,
} from "../lib/ticketControl";

const router = Router();

async function requireStaffEventAccess(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const userId = (req as any).userId as number;
  const eventId = parseRouteId(req.params.id);
  if (!Number.isFinite(eventId)) {
    res.status(400).json({ error: "Invalid event id" });
    return;
  }

  const access = await resolveEventAccess(userId, eventId);
  if (!access) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  (req as any).eventId = eventId;
  (req as any).eventAccess = access;
  next();
}

router.get("/staff/events", requireAuth, async (req, res) => {
  const userId = (req as any).userId as number;

  const rows = await db
    .select({
      id: eventsTable.id,
      title: eventsTable.title,
      category: eventsTable.category,
      city: eventsTable.city,
      venue: eventsTable.venue,
      date: eventsTable.date,
      imageUrl: eventsTable.imageUrl,
      staffRole: eventStaffTable.role,
    })
    .from(eventStaffTable)
    .innerJoin(eventsTable, eq(eventStaffTable.eventId, eventsTable.id))
    .where(and(eq(eventStaffTable.userId, userId), isNull(eventStaffTable.revokedAt)))
    .orderBy(sql`${eventsTable.date} ASC`);

  const events = await Promise.all(
    rows.map(async (row) => {
      const summary = await getEventTicketSummary(row.id);
      return {
        id: row.id,
        title: row.title,
        category: row.category,
        city: row.city,
        venue: row.venue,
        date: row.date.toISOString(),
        imageUrl: row.imageUrl,
        staffRole: row.staffRole,
        ticketSummary: {
          total: summary.total,
          valid: summary.valid,
          used: summary.used,
        },
      };
    }),
  );

  return res.json(events);
});

router.get("/staff/events/:id/tickets", requireAuth, requireStaffEventAccess, async (req, res) => {
  const eventId = (req as any).eventId as number;
  const access = (req as any).eventAccess;

  const summary = await getEventTicketSummary(eventId);
  const includeList = canViewTicketList(access);
  const tickets = includeList ? await listEventPaidTickets(eventId) : undefined;

  res.set("Cache-Control", "no-store");
  return res.json({
    ...summary,
    ...(includeList ? { tickets } : {}),
  });
});

router.post(
  "/staff/events/:id/tickets/validate",
  requireAuth,
  requireStaffEventAccess,
  async (req, res) => {
    const eventId = (req as any).eventId as number;
    const access = (req as any).eventAccess;
    const { qrCode } = req.body as { qrCode?: string };

    if (!canValidateTickets(access)) {
      return res.status(403).json({ error: "Forbidden", valid: false });
    }

    const event = await getEventById(eventId);
    if (!event) return res.status(404).json({ error: "Event not found", valid: false });

    const result = await validateEventTicket(event, qrCode ?? "");
    const { httpStatus, ...body } = result;
    return res.status(httpStatus).json(body);
  },
);

export default router;
