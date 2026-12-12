import { Prisma, type Event, type PrismaClient } from "@prisma/client";
import { ApiError } from "../http.js";

export const MAX_INVENTORY = 2_147_483_647;
export type Clock = () => Date;

export function withEvent<T>(
  db: PrismaClient,
  id: string,
  operation: (tx: Prisma.TransactionClient, event: Event) => Promise<T>,
  options?: { allowDeleted: boolean },
): Promise<T> {
  return db.$transaction(
    async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Event" WHERE "id" = ${id}::uuid FOR UPDATE
    `;
      if (locked.length === 0)
        throw new ApiError(404, "EVENT_NOT_FOUND", "Event not found.");
      const event = await tx.event.findUniqueOrThrow({ where: { id } });
      if (event.deletedAt && !options?.allowDeleted)
        throw new ApiError(404, "EVENT_NOT_FOUND", "Event not found.");
      return operation(tx, event);
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
  );
}

export async function ensureStockCapacity(
  tx: Prisma.TransactionClient,
  eventId: string,
  available: number,
) {
  const confirmed = await tx.booking.aggregate({
    where: { eventId, status: "CONFIRMED" },
    _sum: { tickets: true },
  });
  if (available + (confirmed._sum.tickets ?? 0) > MAX_INVENTORY) {
    throw new ApiError(
      409,
      "SEAT_CAPACITY_EXCEEDED",
      "The new availability exceeds capacity after accounting for booked seats.",
    );
  }
}
