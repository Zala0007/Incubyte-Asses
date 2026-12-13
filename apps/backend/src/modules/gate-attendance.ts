import { Prisma } from "@prisma/client";

const recentFields = {
  attendees: true,
  checkedInAt: true,
  administrator: { select: { id: true, name: true } },
} satisfies Prisma.AdmissionSelect;

export function attendance(reserved: number, admitted: number) {
  return {
    reserved,
    admitted,
    remaining: reserved - admitted,
    rate: reserved === 0 ? 0 : Math.round((admitted / reserved) * 1000) / 10,
  };
}

export async function readAttendance(
  tx: Prisma.TransactionClient,
  eventId?: string,
) {
  const eventFilter = eventId
    ? Prisma.sql`AND b."eventId" = ${eventId}::uuid`
    : Prisma.empty;
  const groups = await tx.$queryRaw<
    { eventId: string; eventName: string; reserved: bigint; admitted: bigint }[]
  >`
    SELECT e."id" AS "eventId", e."name" AS "eventName",
           SUM(b."tickets") AS "reserved", COALESCE(SUM(a."attendees"), 0) AS "admitted"
    FROM "Booking" b
    JOIN "Event" e ON e."id" = b."eventId"
    LEFT JOIN "Admission" a ON a."bookingId" = b."id"
    WHERE b."status" = 'CONFIRMED' ${eventFilter}
    GROUP BY e."id"
    ORDER BY MAX(e."startsAt") DESC, e."id"
  `;
  const totals = groups.reduce(
    (sum, row) => ({
      reserved: sum.reserved + Number(row.reserved),
      admitted: sum.admitted + Number(row.admitted),
    }),
    { reserved: 0, admitted: 0 },
  );
  const recent = await tx.admission.findMany({
    where: { booking: { eventId, status: "CONFIRMED" } },
    orderBy: [{ checkedInAt: "desc" }, { id: "desc" }],
    take: 10,
    select: {
      ...recentFields,
      bookingId: true,
      booking: { select: { event: { select: { name: true } } } },
    },
  });
  return {
    summary: attendance(totals.reserved, totals.admitted),
    events: groups.map(({ eventId, eventName, reserved, admitted }) => ({
      eventId,
      eventName,
      ...attendance(Number(reserved), Number(admitted)),
    })),
    recent: recent.map(({ bookingId, booking, ...entry }) => ({
      bookingReference: bookingId,
      eventName: booking.event.name,
      ...entry,
    })),
  };
}
