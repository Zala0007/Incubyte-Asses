import { Prisma, type PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { ApiError, read } from "../http.js";
import { requireAdmin } from "./auth.js";
import { withEvent, type Clock } from "./event-inventory.js";
import { readAttendance } from "./gate-attendance.js";

const input = z.strictObject({
  bookingReference: z.string().trim().max(120),
  eventId: z.uuid(),
});
const search = z.strictObject({ q: z.string().trim().max(120).default("") });
const reference = z.uuid();
const eventFields = {
  id: true,
  name: true,
  venue: true,
  category: true,
  startsAt: true,
  coverPhotoKey: true,
} as const;

function eventSummary(
  event: Prisma.EventGetPayload<{ select: typeof eventFields }>,
  now: Date,
) {
  return { ...event, state: event.startsAt <= now ? "STARTED" : "UPCOMING" };
}

async function verify(
  db: Prisma.TransactionClient,
  bookingReference: string,
  eventId: string,
  now: Date,
) {
  const parsed = reference.safeParse(bookingReference);
  if (!parsed.success) return { state: "INVALID_REFERENCE" } as const;
  const booking = await db.booking.findUnique({
    where: { id: parsed.data },
    select: {
      id: true,
      tickets: true,
      status: true,
      event: {
        select: { id: true, name: true, startsAt: true, deletedAt: true },
      },
      admission: { select: { attendees: true, checkedInAt: true } },
    },
  });
  if (!booking) return { state: "INVALID_REFERENCE" } as const;
  if (booking.event.id !== eventId) return { state: "WRONG_EVENT" } as const;
  const result = {
    bookingReference: booking.id,
    event: { id: booking.event.id, name: booking.event.name },
    tickets: booking.tickets,
    admission: booking.admission,
  };
  if (booking.status === "CANCELLED")
    return { state: "CANCELLED", ...result } as const;
  if (booking.admission)
    return { state: "ALREADY_CHECKED_IN", ...result } as const;
  if (booking.event.deletedAt)
    return { state: "EVENT_UNAVAILABLE", ...result } as const;
  if (booking.event.startsAt > now)
    return { state: "EVENT_NOT_STARTED", ...result } as const;
  return { state: "VALID", ...result } as const;
}

export function gateRoutes(db: PrismaClient, clock: Clock) {
  const router = Router();
  router.use(requireAdmin);

  router.post("/tickets/verify", async (req, res) => {
    const { bookingReference, eventId } = read(input, req.body);
    res.json(await verify(db, bookingReference, eventId, clock()));
  });

  router.post("/tickets/check-in", async (req, res) => {
    const { bookingReference, eventId } = read(input, req.body);
    const administratorId = req.user!.id;
    const result = await withEvent(
      db,
      eventId,
      async (tx) => {
        const checkedInAt = clock();
        const decision = await verify(
          tx,
          bookingReference,
          eventId,
          checkedInAt,
        );
        if (decision.state !== "VALID") return decision;
        const admission = await tx.admission.create({
          data: {
            bookingId: decision.bookingReference,
            administratorId,
            attendees: decision.tickets,
            checkedInAt,
          },
          select: {
            attendees: true,
            checkedInAt: true,
            administrator: { select: { id: true, name: true } },
          },
        });
        return { ...decision, state: "ADMITTED" as const, admission };
      },
      { allowDeleted: true },
    );
    res.status(result.state === "ADMITTED" ? 201 : 409).json(result);
  });

  router.get("/gate/events", async (req, res) => {
    const { q } = read(search, req.query);
    const now = clock();
    const where = {
      deletedAt: null,
      name: q
        ? {
            contains: q.replace(/[\\%_]/g, "\\$&"),
            mode: "insensitive" as const,
          }
        : undefined,
    };
    const [started, upcoming] = await Promise.all([
      db.event.findMany({
        where: { ...where, startsAt: { lte: now } },
        select: eventFields,
        orderBy: [{ startsAt: "desc" }, { id: "asc" }],
        take: 20,
      }),
      db.event.findMany({
        where: { ...where, startsAt: { gt: now } },
        select: eventFields,
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        take: 20,
      }),
    ]);
    res.json(
      [...started, ...upcoming].map((event) => eventSummary(event, now)),
    );
  });

  router.get("/gate/events/:id", async (req, res) => {
    const id = read(z.uuid(), req.params.id);
    const event = await db.$transaction(
      async (tx) => {
        const row = await tx.event.findFirst({
          where: { id, deletedAt: null },
          select: eventFields,
        });
        if (!row)
          throw new ApiError(404, "EVENT_NOT_FOUND", "Event not found.");
        const attendance = await readAttendance(tx, id);
        return {
          event: eventSummary(row, clock()),
          attendance: attendance.summary,
          recent: attendance.recent,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    res.json(event);
  });
  return router;
}
