import { Prisma, type PrismaClient } from "@prisma/client";
import { Router } from "express";
import { requireAdmin } from "./auth.js";
import type { Clock } from "./event-inventory.js";
import { readAttendance } from "./gate-attendance.js";

const dayMs = 86_400_000;
const activityDays = 14;

type BookingTotals = {
  confirmedBookings: bigint;
  cancelledBookings: bigint;
  ticketsBooked: bigint;
  totalBookingValueMinor: string;
};

type EventTicketCount = {
  eventId: string;
  eventName: string;
  bookedSeats: bigint;
};

type ActivityCount = {
  date: string;
  bookings: bigint;
  cancellations: bigint;
};

function activityPeriod(now: Date) {
  const today = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  return { first: today - (activityDays - 1) * dayMs, after: today + dayMs };
}

function occupancyPercent(booked: number, capacity: number) {
  return capacity === 0 ? 0 : Math.round((booked / capacity) * 1000) / 10;
}

async function readAnalytics(db: PrismaClient, now: Date) {
  const period = activityPeriod(now);
  const from = new Date(period.first);
  const to = new Date(period.after);
  return db.$transaction(
    async (tx) => {
      const [totals] = await tx.$queryRaw<BookingTotals[]>`
      SELECT
        COUNT(*) FILTER (WHERE "status" = 'CONFIRMED') AS "confirmedBookings",
        COUNT(*) FILTER (WHERE "status" = 'CANCELLED') AS "cancelledBookings",
        COALESCE(SUM("tickets") FILTER (WHERE "status" = 'CONFIRMED'), 0) AS "ticketsBooked",
        COALESCE(SUM("totalMinor") FILTER (WHERE "status" = 'CONFIRMED'), 0)::text AS "totalBookingValueMinor"
      FROM "Booking"
    `;
      const upcoming = await tx.$queryRaw<
        (EventTicketCount & { availableSeats: number })[]
      >`
      SELECT
        e."id" AS "eventId", e."name" AS "eventName", e."seatsAvailable" AS "availableSeats",
        COALESCE(SUM(b."tickets"), 0) AS "bookedSeats"
      FROM "Event" e
      LEFT JOIN "Booking" b ON b."eventId" = e."id" AND b."status" = 'CONFIRMED'
      WHERE e."deletedAt" IS NULL AND e."startsAt" > ${now}
      GROUP BY e."id"
      ORDER BY e."startsAt", e."id"
    `;
      const popular = await tx.$queryRaw<EventTicketCount[]>`
      SELECT e."id" AS "eventId", e."name" AS "eventName", SUM(b."tickets") AS "bookedSeats"
      FROM "Booking" b
      JOIN "Event" e ON e."id" = b."eventId"
      WHERE e."deletedAt" IS NULL AND b."status" = 'CONFIRMED'
      GROUP BY e."id"
      ORDER BY "bookedSeats" DESC, e."name", e."id"
      LIMIT 5
    `;
      const activity = await tx.$queryRaw<ActivityCount[]>`
      WITH changes AS (
        SELECT ("bookedAt" AT TIME ZONE 'UTC')::date AS day, 1 AS bookings, 0 AS cancellations
        FROM "Booking"
        WHERE "bookedAt" >= ${from} AND "bookedAt" < ${to}
        UNION ALL
        SELECT ("cancelledAt" AT TIME ZONE 'UTC')::date AS day, 0 AS bookings, 1 AS cancellations
        FROM "Booking"
        WHERE "status" = 'CANCELLED' AND "cancelledAt" >= ${from} AND "cancelledAt" < ${to}
      )
      SELECT TO_CHAR(day, 'YYYY-MM-DD') AS date, SUM(bookings) AS bookings, SUM(cancellations) AS cancellations
      FROM changes
      GROUP BY day
    `;

      const byDay = new Map(activity.map((row) => [row.date, row]));
      return {
        attendance: await readAttendance(tx),
        summary: {
          upcomingEvents: upcoming.length,
          confirmedBookings: Number(totals.confirmedBookings),
          cancelledBookings: Number(totals.cancelledBookings),
          ticketsBooked: Number(totals.ticketsBooked),
          totalBookingValueMinor: totals.totalBookingValueMinor,
        },
        occupancy: upcoming.map(({ bookedSeats, availableSeats, ...event }) => {
          const booked = Number(bookedSeats);
          const capacity = booked + availableSeats;
          return {
            ...event,
            bookedSeats: booked,
            availableSeats,
            capacity,
            occupancyPercent: occupancyPercent(booked, capacity),
          };
        }),
        popularEvents: popular.map(({ bookedSeats, ...event }) => ({
          ...event,
          bookedSeats: Number(bookedSeats),
        })),
        activity: Array.from({ length: activityDays }, (_, index) => {
          const date = new Date(period.first + index * dayMs)
            .toISOString()
            .slice(0, 10);
          const counts = byDay.get(date);
          return {
            date,
            bookings: Number(counts?.bookings ?? 0),
            cancellations: Number(counts?.cancellations ?? 0),
          };
        }),
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}

export function analyticsRoutes(db: PrismaClient, clock: Clock) {
  const router = Router();
  router.get("/admin/analytics", requireAdmin, async (_req, res) => {
    res.json(await readAnalytics(db, clock()));
  });
  return router;
}
