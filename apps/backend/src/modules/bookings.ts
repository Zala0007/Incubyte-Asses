import type { Booking, PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { ApiError, read } from "../http.js";
import { requireAdmin } from "./auth.js";
import {
  ensureStockCapacity,
  MAX_INVENTORY,
  withEvent,
  type Clock,
} from "./event-inventory.js";
import { eventFields } from "./event-view.js";

const count = z.number().int().positive().max(MAX_INVENTORY);
const ticketInput = z.strictObject({ tickets: count });
const seatsInput = z.strictObject({ seats: count });
const withDetails = {
  event: { select: eventFields },
  admission: { select: { checkedInAt: true } },
} as const;

function serialize<T extends Booking>(booking: T) {
  return { ...booking, totalMinor: booking.totalMinor.toString() };
}

function book(
  db: PrismaClient,
  clock: Clock,
  eventId: string,
  userId: string,
  tickets: number,
) {
  return withEvent(db, eventId, async (tx, event) => {
    const bookedAt = clock();
    if (event.startsAt <= bookedAt) {
      throw new ApiError(
        409,
        "EVENT_STARTED",
        "This event has already started.",
      );
    }
    if (tickets > event.seatsAvailable) {
      throw new ApiError(
        409,
        "INSUFFICIENT_SEATS",
        "Only " + event.seatsAvailable + " seats are available.",
      );
    }
    await tx.event.update({
      where: { id: eventId },
      data: { seatsAvailable: { decrement: tickets } },
      select: { id: true },
    });
    return tx.booking.create({
      data: {
        userId,
        eventId,
        tickets,
        unitPriceMinor: event.priceMinor,
        totalMinor: BigInt(event.priceMinor) * BigInt(tickets),
        bookedAt,
      },
      include: withDetails,
    });
  });
}

async function cancel(
  db: PrismaClient,
  clock: Clock,
  id: string,
  userId: string,
) {
  const reference = await db.booking.findUnique({
    where: { id },
    select: { userId: true, eventId: true },
  });
  if (!reference)
    throw new ApiError(404, "BOOKING_NOT_FOUND", "Booking not found.");
  if (reference.userId !== userId)
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Only the booking owner can cancel it.",
    );

  return withEvent(
    db,
    reference.eventId,
    async (tx, event) => {
      // Check the current booking state after acquiring the same event lock used for changes to stock.
      const booking = await tx.booking.findUniqueOrThrow({
        where: { id },
        include: { admission: { select: { id: true } } },
      });
      if (booking.status === "CANCELLED") {
        throw new ApiError(
          409,
          "ALREADY_CANCELLED",
          "This booking has already been cancelled.",
        );
      }
      const cancelledAt = clock();
      if (event.startsAt <= cancelledAt || booking.admission)
        throw new ApiError(
          409,
          "EVENT_STARTED",
          "This event has already started.",
        );
      const updated = await tx.booking.update({
        where: { id },
        data: { status: "CANCELLED", cancelledAt },
      });
      const restoredEvent = await tx.event.update({
        where: { id: event.id },
        data: { seatsAvailable: { increment: booking.tickets } },
        select: eventFields,
      });
      return { ...updated, event: restoredEvent, admission: null };
    },
    { allowDeleted: true },
  );
}

export function bookingRoutes(db: PrismaClient, clock: Clock) {
  const router = Router();

  router.post("/events/:id/book", async (req, res) => {
    const eventId = read(z.uuid(), req.params.id);
    const { tickets } = read(ticketInput, req.body);
    const booking = await book(db, clock, eventId, req.user!.id, tickets);
    res.status(201).json(serialize(booking));
  });

  router.post("/events/:id/add-seats", requireAdmin, async (req, res) => {
    const id = read(z.uuid(), req.params.id);
    const { seats } = read(seatsInput, req.body);
    const event = await withEvent(db, id, async (tx, event) => {
      await ensureStockCapacity(tx, id, event.seatsAvailable + seats);
      return tx.event.update({
        where: { id },
        data: { seatsAvailable: { increment: seats } },
        select: eventFields,
      });
    });
    res.json(event);
  });

  router.get("/bookings/me", async (req, res) => {
    const bookings = await db.booking.findMany({
      where: { userId: req.user!.id },
      orderBy: [{ bookedAt: "desc" }, { id: "desc" }],
      include: withDetails,
    });
    res.json(bookings.map(serialize));
  });

  router.post("/bookings/:id/cancel", async (req, res) => {
    const id = read(z.uuid(), req.params.id);
    res.json(serialize(await cancel(db, clock, id, req.user!.id)));
  });

  return router;
}
