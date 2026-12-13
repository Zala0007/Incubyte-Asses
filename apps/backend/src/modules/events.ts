import type { Prisma, PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { ApiError, isDuplicate, read } from "../http.js";
import { requireAdmin } from "./auth.js";
import { renderCalendarEvent } from "./event-calendar.js";
import { coverFields, coverPhotoInput } from "./event-cover.js";
import {
  ensureStockCapacity,
  MAX_INVENTORY,
  withEvent,
  type Clock,
} from "./event-inventory.js";
import { eventFields } from "./event-view.js";

const eventText = z.string().trim().min(1).max(120);
const quantity = z.number().int().nonnegative().max(MAX_INVENTORY);
const timestamp = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value));
const eventInput = z.strictObject({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^[A-Z0-9][A-Z0-9-]{0,39}$/,
      "Use up to 40 letters, numbers or hyphens.",
    ),
  name: eventText,
  venue: eventText,
  category: eventText,
  startsAt: timestamp,
  priceMinor: quantity,
  seatsAvailable: quantity,
  coverPhoto: coverPhotoInput,
});
const changes = eventInput
  .partial()
  .refine(
    (input) => Object.keys(input).length > 0,
    "Supply at least one event field.",
  );
const priceFilter = z.string().regex(/^\d+$/).transform(Number).pipe(quantity);
const searchInput = z
  .strictObject({
    name: eventText.optional(),
    venue: eventText.optional(),
    category: eventText.optional(),
    from: timestamp.optional(),
    to: timestamp.optional(),
    minPrice: priceFilter.optional(),
    maxPrice: priceFilter.optional(),
  })
  .refine(
    ({ from, to }) => !from || !to || from <= to,
    "From date must precede or match the to date.",
  )
  .refine(
    ({ minPrice, maxPrice }) =>
      minPrice === undefined || maxPrice === undefined || minPrice <= maxPrice,
    "Minimum price must be at most the maximum price.",
  );

const chronological = [
  { startsAt: "asc" },
  { id: "asc" },
] satisfies Prisma.EventOrderByWithRelationInput[];
const literalPattern = (value: string) => value.replace(/[\\%_]/g, "\\$&");

function withUniqueCode(error: unknown): never {
  if (isDuplicate(error))
    throw new ApiError(
      409,
      "EVENT_CODE_TAKEN",
      "An event already uses this code.",
    );
  throw error;
}

async function visibleEvent(db: PrismaClient, id: string) {
  const event = await db.event.findFirst({
    where: { id, deletedAt: null },
    select: eventFields,
  });
  if (!event) throw new ApiError(404, "EVENT_NOT_FOUND", "Event not found.");
  return event;
}

export function adminEventRoutes(db: PrismaClient) {
  const router = Router();
  router.get("/", requireAdmin, async (_req, res) => {
    res.json(
      await db.event.findMany({
        where: { deletedAt: null },
        select: eventFields,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      }),
    );
  });
  return router;
}

export function eventRoutes(db: PrismaClient, clock: Clock) {
  const router = Router();

  router.get("/", async (_req, res) => {
    res.json(
      await db.event.findMany({
        where: { deletedAt: null, startsAt: { gt: clock() } },
        select: eventFields,
        orderBy: chronological,
      }),
    );
  });

  router.get("/search", async (req, res) => {
    const { name, venue, category, from, to, minPrice, maxPrice } = read(
      searchInput,
      req.query,
    );
    res.json(
      await db.event.findMany({
        where: {
          deletedAt: null,
          startsAt: { gt: clock(), gte: from, lte: to },
          name: name
            ? { contains: literalPattern(name), mode: "insensitive" }
            : undefined,
          venue: venue
            ? { contains: literalPattern(venue), mode: "insensitive" }
            : undefined,
          category: category
            ? { equals: category, mode: "insensitive" }
            : undefined,
          priceMinor: { gte: minPrice, lte: maxPrice },
        },
        select: eventFields,
        orderBy: chronological,
      }),
    );
  });

  router.get("/:id", async (req, res) => {
    const event = await visibleEvent(db, read(z.uuid(), req.params.id));
    const now = clock();
    const relatedEvents = await db.event.findMany({
      where: {
        id: { not: event.id },
        deletedAt: null,
        startsAt: { gt: now },
        category: { equals: event.category, mode: "insensitive" },
      },
      orderBy: chronological,
      take: 3,
      select: eventFields,
    });
    const bookingState =
      event.startsAt <= now
        ? "STARTED"
        : event.seatsAvailable === 0
          ? "SOLD_OUT"
          : "AVAILABLE";
    res.json({ event, bookingState, relatedEvents });
  });

  router.get("/:id/calendar.ics", async (req, res) => {
    const event = await visibleEvent(db, read(z.uuid(), req.params.id));
    res
      .attachment("frontrow-event-" + event.id + ".ics")
      .type("text/calendar")
      .send(renderCalendarEvent(event, clock()));
  });

  router.post("/", requireAdmin, async (req, res) => {
    const { coverPhoto, ...fields } = read(eventInput, req.body);
    if (fields.startsAt <= clock()) {
      throw new ApiError(
        400,
        "EVENT_START_IN_PAST",
        "Choose a start date and time in the future to publish this event.",
      );
    }
    const data = { ...fields, ...coverFields(coverPhoto) };
    try {
      res
        .status(201)
        .json(await db.event.create({ data, select: eventFields }));
    } catch (error) {
      withUniqueCode(error);
    }
  });

  router.put("/:id", requireAdmin, async (req, res) => {
    const id = read(z.uuid(), req.params.id);
    const { coverPhoto, ...fields } = read(changes, req.body);
    const data = { ...fields, ...coverFields(coverPhoto) };
    try {
      res.json(
        await withEvent(db, id, async (tx) => {
          if (data.seatsAvailable !== undefined) {
            await ensureStockCapacity(tx, id, data.seatsAvailable);
          }
          return tx.event.update({
            where: { id },
            data,
            select: eventFields,
          });
        }),
      );
    } catch (error) {
      withUniqueCode(error);
    }
  });

  router.delete("/:id", requireAdmin, async (req, res) => {
    const id = read(z.uuid(), req.params.id);
    await withEvent(db, id, async (tx, event) => {
      const now = clock();
      if (
        event.startsAt > now &&
        (await tx.booking.findFirst({
          where: { eventId: id, status: "CONFIRMED" },
          select: { id: true },
        }))
      ) {
        throw new ApiError(
          409,
          "ACTIVE_BOOKINGS",
          "This upcoming event has confirmed bookings.",
        );
      }
      return tx.event.update({
        where: { id },
        data: { deletedAt: now },
        select: { id: true },
      });
    });
    res.status(204).end();
  });

  return router;
}
