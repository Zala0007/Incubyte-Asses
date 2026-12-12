import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { account, api, db, future, header, now, setClock } from "./harness.js";

const stock = 5;
const unitPriceMinor = 12345;
const makeEvent = (
  overrides: {
    seatsAvailable?: number;
    startsAt?: Date;
    deletedAt?: Date;
    priceMinor?: number;
  } = {},
) =>
  db.event.create({
    data: {
      code: randomUUID(),
      name: "After Hours",
      venue: "Main Stage",
      category: "Concert",
      startsAt: future,
      priceMinor: unitPriceMinor,
      seatsAvailable: stock,
      ...overrides,
    },
  });
const book = (eventId: string, token: string, tickets: unknown = 2) =>
  api
    .post("/api/events/" + eventId + "/book")
    .set(header(token))
    .send({ tickets });
const cancel = (id: string, token: string) =>
  api.post("/api/bookings/" + id + "/cancel").set(header(token));
const add = (id: string, token: string, seats: unknown) =>
  api
    .post("/api/events/" + id + "/add-seats")
    .set(header(token))
    .send({ seats });
const remaining = async (id: string) =>
  (await db.event.findUniqueOrThrow({ where: { id } })).seatsAvailable;

describe("booking and seat inventory", () => {
  it("records the authenticated user, event, quantity, price snapshot and booking time", async () => {
    const user = await account();
    const event = await makeEvent();
    const res = await book(event.id, user.token);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      userId: user.id,
      eventId: event.id,
      tickets: 2,
      unitPriceMinor,
      totalMinor: "24690",
      bookedAt: now.toISOString(),
      status: "CONFIRMED",
    });
    expect(await remaining(event.id)).toBe(3);
    expect(
      await db.booking.findUnique({ where: { id: res.body.id } }),
    ).toMatchObject({
      userId: user.id,
      eventId: event.id,
      tickets: 2,
      totalMinor: 24690n,
      status: "CONFIRMED",
    });
  });

  it.each([0, -1, 1.5, "2", null, 2 ** 53])(
    "rejects invalid ticket count %j without altering inventory",
    async (tickets) => {
      const user = await account();
      const event = await makeEvent();
      expect((await book(event.id, user.token, tickets)).status).toBe(400);
      expect(await remaining(event.id)).toBe(stock);
      expect(await db.booking.count()).toBe(0);
    },
  );

  it("requires a quantity and an authenticated account", async () => {
    const user = await account();
    const event = await makeEvent();
    const path = "/api/events/" + event.id + "/book";
    expect((await api.post(path).send({ tickets: 1 })).status).toBe(401);
    expect((await api.post(path).set(header(user.token)).send({})).status).toBe(
      400,
    );
    expect(await remaining(event.id)).toBe(stock);
  });

  it("allows booking the last seat and rejects quantities exceeding inventory", async () => {
    const user = await account();
    const event = await makeEvent({ seatsAvailable: 1 });
    expect((await book(event.id, user.token, 2)).status).toBe(409);
    expect(await remaining(event.id)).toBe(1);
    expect((await book(event.id, user.token, 1)).status).toBe(201);
    expect((await book(event.id, user.token, 1)).status).toBe(409);
    expect(await remaining(event.id)).toBe(0);
    expect(await db.booking.count()).toBe(1);
  });

  it("rejects missing, deleted, past and just-started events", async () => {
    const user = await account();
    const started = await makeEvent({ startsAt: now });
    const past = await makeEvent({ startsAt: new Date(now.getTime() - 1) });
    const deleted = await makeEvent({ deletedAt: now });
    expect((await book(randomUUID(), user.token)).status).toBe(404);
    expect((await book(deleted.id, user.token)).status).toBe(404);
    expect((await book(started.id, user.token)).status).toBe(409);
    expect((await book(past.id, user.token)).status).toBe(409);
    expect(await remaining(started.id)).toBe(stock);
    expect(await remaining(past.id)).toBe(stock);
    expect(await db.booking.count()).toBe(0);
  });

  it("keeps exact totals for prices and quantities whose product exceeds safe JSON integers", async () => {
    const user = await account();
    const event = await makeEvent({
      priceMinor: 2_000_000_000,
      seatsAvailable: 2_000_000_000,
    });
    const res = await book(event.id, user.token, 2_000_000_000);
    expect(res.status).toBe(201);
    expect(res.body.totalMinor).toBe("4000000000000000000");
  });

  it.each([
    [4, 4, [201, 409], 1],
    [2, 3, [201, 201], 0],
  ] as const)(
    "serializes concurrent requests for %i and %i seats",
    async (one, two, statuses, left) => {
      const event = await makeEvent();
      const first = await account();
      const second = await account();
      const responses = await Promise.all([
        book(event.id, first.token, one),
        book(event.id, second.token, two),
      ]);
      expect(responses.map(({ status }) => status).sort()).toEqual(statuses);
      expect(await remaining(event.id)).toBe(left);
      const saved = await db.booking.findMany({ where: { eventId: event.id } });
      expect(saved.reduce((sum, booking) => sum + booking.tickets, 0)).toBe(
        stock - left,
      );
      expect(saved).toHaveLength(
        statuses.filter((code) => code === 201).length,
      );
    },
  );

  it("rolls back the seat decrement when the booking insertion fails", async () => {
    const user = await account();
    const event = await makeEvent();
    await db.$executeRawUnsafe(
      'ALTER TABLE "Booking" ADD CONSTRAINT "test_reject_insert" CHECK (false)',
    );
    try {
      expect((await book(event.id, user.token)).status).toBe(500);
      expect(await remaining(event.id)).toBe(stock);
      expect(await db.booking.count()).toBe(0);
    } finally {
      await db.$executeRawUnsafe(
        'ALTER TABLE "Booking" DROP CONSTRAINT "test_reject_insert"',
      );
    }
  });
});

describe("booking lifecycle", () => {
  it("cancels once, returns the exact quantity and preserves historical prices", async () => {
    const user = await account();
    const admin = await account("ADMIN");
    const event = await makeEvent();
    const booking = await book(event.id, user.token);
    expect(booking.status).toBe(201);
    await api
      .put("/api/events/" + event.id)
      .set(header(admin.token))
      .send({ priceMinor: 15000 })
      .expect(200);
    const res = await cancel(booking.body.id, user.token);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: "CANCELLED",
      totalMinor: "24690",
      cancelledAt: now.toISOString(),
    });
    expect(await remaining(event.id)).toBe(stock);
    expect((await cancel(booking.body.id, user.token)).status).toBe(409);
    expect(await remaining(event.id)).toBe(stock);
  });

  it("rejects cancellation by other users, including admins, or at and after the start time", async () => {
    const user = await account();
    const other = await account();
    const admin = await account("ADMIN");
    const event = await makeEvent();
    const booking = await book(event.id, user.token);
    expect(booking.status).toBe(201);
    expect((await cancel(booking.body.id, other.token)).status).toBe(403);
    expect((await cancel(booking.body.id, admin.token)).status).toBe(403);
    expect((await cancel(randomUUID(), user.token)).status).toBe(404);
    setClock(future);
    expect((await cancel(booking.body.id, user.token)).status).toBe(409);
    setClock(new Date(future.getTime() + 1));
    expect((await cancel(booking.body.id, user.token)).status).toBe(409);
    expect(await remaining(event.id)).toBe(3);
    expect(
      (await db.booking.findUniqueOrThrow({ where: { id: booking.body.id } }))
        .status,
    ).toBe("CONFIRMED");
  });

  it("restores stock only once under concurrent cancellations", async () => {
    const user = await account();
    const event = await makeEvent();
    const booking = await book(event.id, user.token);
    expect(booking.status).toBe(201);
    const attempts = await Promise.all([
      cancel(booking.body.id, user.token),
      cancel(booking.body.id, user.token),
    ]);
    expect(attempts.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await remaining(event.id)).toBe(stock);
    expect(
      (await db.booking.findUniqueOrThrow({ where: { id: booking.body.id } }))
        .status,
    ).toBe("CANCELLED");
  });

  it("rolls back the booking cancellation if returning stock fails", async () => {
    const user = await account();
    const event = await makeEvent();
    const booking = await book(event.id, user.token);
    expect(booking.status).toBe(201);
    await db.$executeRawUnsafe(
      'ALTER TABLE "Event" ADD CONSTRAINT "test_reject_restore" CHECK ("seatsAvailable" <= 3)',
    );
    try {
      expect((await cancel(booking.body.id, user.token)).status).toBe(500);
      expect(await remaining(event.id)).toBe(3);
      expect(
        (await db.booking.findUniqueOrThrow({ where: { id: booking.body.id } }))
          .status,
      ).toBe("CONFIRMED");
    } finally {
      await db.$executeRawUnsafe(
        'ALTER TABLE "Event" DROP CONSTRAINT "test_reject_restore"',
      );
    }
  });

  it("lists only the customer's bookings, including cancelled bookings and deleted event history", async () => {
    const user = await account();
    const admin = await account("ADMIN");
    const event = await makeEvent();
    const path = "/api/bookings/me";
    expect((await api.get(path).set(header(user.token))).body).toEqual([]);
    const first = await book(event.id, user.token);
    expect(first.status).toBe(201);
    const second = await book(event.id, admin.token, 1);
    expect(second.status).toBe(201);
    expect(
      (await api.delete("/api/events/" + event.id).set(header(admin.token)))
        .status,
    ).toBe(409);
    expect((await cancel(first.body.id, user.token)).status).toBe(200);
    setClock(future);
    expect(
      (await api.delete("/api/events/" + event.id).set(header(admin.token)))
        .status,
    ).toBe(204);
    const firstHistory = await api.get(path).set(header(user.token));
    expect(firstHistory.body).toHaveLength(1);
    expect(firstHistory.body[0]).toMatchObject({
      id: first.body.id,
      status: "CANCELLED",
      totalMinor: "24690",
      event: { name: "After Hours" },
    });
    const adminHistory = await api.get(path).set(header(admin.token));
    expect(adminHistory.body).toHaveLength(1);
    expect(adminHistory.body[0]).toMatchObject({
      id: second.body.id,
      status: "CONFIRMED",
      totalMinor: "12345",
    });
  });
});

describe("adding seats", () => {
  it.each([0, -1, 0.5, "1", null, 2 ** 53])(
    "rejects invalid additions %j without changing seats",
    async (seats) => {
      const admin = await account("ADMIN");
      const event = await makeEvent();
      expect((await add(event.id, admin.token, seats)).status).toBe(400);
      expect(await remaining(event.id)).toBe(stock);
    },
  );

  it("permits only admins, rejects missing events, and adds inventory alongside a booking", async () => {
    const admin = await account("ADMIN");
    const user = await account();
    const event = await makeEvent();
    expect((await add(event.id, user.token, 50)).status).toBe(403);
    expect((await add(randomUUID(), admin.token, 50)).status).toBe(404);
    const [increase, purchase] = await Promise.all([
      add(event.id, admin.token, 50),
      book(event.id, user.token, 3),
    ]);
    expect(increase.status).toBe(200);
    expect(purchase.status).toBe(201);
    expect(await remaining(event.id)).toBe(52);
  });

  it("reserves integer capacity for confirmed tickets to be returned later", async () => {
    const admin = await account("ADMIN");
    const event = await makeEvent({ seatsAvailable: 2147483647 });
    const booking = await book(event.id, admin.token, 1);
    expect(booking.status).toBe(201);
    expect((await add(event.id, admin.token, 1)).status).toBe(409);
    expect(
      (
        await api
          .put("/api/events/" + event.id)
          .set(header(admin.token))
          .send({ seatsAvailable: 2147483647 })
      ).status,
    ).toBe(409);
    expect((await cancel(booking.body.id, admin.token)).status).toBe(200);
    expect(await remaining(event.id)).toBe(2147483647);
  });
});
