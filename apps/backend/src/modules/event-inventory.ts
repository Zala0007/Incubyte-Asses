import { Prisma, type Event, type PrismaClient } from "@prisma/client";
import { ApiError } from "../http.js";

export const MAX_INVENTORY = 2_147_483_647;
export type Clock = () => Date;

export function withEvent<T>(
  db: PrismaClient,
  id: string,
  operation: (tx: Prisma.TransactionClient, event: Event) => Promise<T>,
): Promise<T> {
  return db.$transaction(
    async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Event" WHERE "id" = ${id}::uuid FOR UPDATE
    `;
      if (locked.length === 0)
        throw new ApiError(404, "EVENT_NOT_FOUND", "Event not found.");
      const event = await tx.event.findUniqueOrThrow({ where: { id } });
      if (event.deletedAt)
        throw new ApiError(404, "EVENT_NOT_FOUND", "Event not found.");
      return operation(tx, event);
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
  );
}
