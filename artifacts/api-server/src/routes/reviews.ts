import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, reviewsTable, usersTable } from "@workspace/db";
import { getUserIdFromRequest } from "./auth";

const router: IRouter = Router();

router.get("/reviews/events/:eventId", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.eventId) ? req.params.eventId[0] : req.params.eventId;
  const eventId = parseInt(raw, 10);
  if (isNaN(eventId)) { res.status(400).json({ error: "Invalid eventId" }); return; }

  const reviews = await db.select().from(reviewsTable).where(eq(reviewsTable.eventId, eventId));
  const result = await Promise.all(
    reviews.map(async (r) => {
      const [user] = await db.select().from(usersTable).where(eq(usersTable.id, r.userId)).limit(1);
      return {
        id: r.id,
        eventId: r.eventId,
        userId: r.userId,
        userName: user?.name ?? "Anonymous",
        rating: r.rating,
        comment: r.comment,
        createdAt: r.createdAt.toISOString(),
      };
    })
  );
  res.json(result);
});

router.post("/reviews", async (req, res): Promise<void> => {
  const userId = getUserIdFromRequest(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  const { eventId, rating, comment } = req.body as { eventId?: number; rating?: number; comment?: string };
  if (!eventId || !rating || comment == null) {
    res.status(400).json({ error: "eventId, rating, and comment required" });
    return;
  }
  if (rating < 1 || rating > 5) {
    res.status(400).json({ error: "rating must be 1-5" });
    return;
  }

  const [review] = await db.insert(reviewsTable).values({ eventId, userId, rating, comment }).returning();
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);

  res.status(201).json({
    id: review.id,
    eventId: review.eventId,
    userId: review.userId,
    userName: user?.name ?? "Anonymous",
    rating: review.rating,
    comment: review.comment,
    createdAt: review.createdAt.toISOString(),
  });
});

export default router;
