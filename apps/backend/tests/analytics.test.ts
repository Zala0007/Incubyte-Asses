import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { account, api, db, future, header, now } from "./harness.js";

const path = "/api/admin/analytics";

function createEvent(
  name: string,
  seatsAvailable: number,
  priceMinor: number,
  startsAt = future,
) {
  return db.event.create({
    data: {
      name,
      venue: "Riverfront Hall",
      category: "Concert",
      code: randomUUID(),
      startsAt,
      seatsAvailable,
      priceMinor,
    },
  });
}

async function book(id: string, token: string, tickets: number) {
  const { body } = await api
    .post("/api/events/" + id + "/book")
    .set(header(token))
    .send({ tickets })
    .expect(201);
  return String(body.id);
}

it("restricts analytics to signed-in administrators", async () => {
  const customer = await account();
  await api.get(path).expect(401);
  await api.get(path).set(header(customer.token)).expect(403);
});

it("returns zeroes and an empty event breakdown on an empty database", async () => {
  const admin = await account("ADMIN");
  const { body } = await api.get(path).set(header(admin.token)).expect(200);

  expect(body.summary).toEqual({
    upcomingEvents: 0,
    confirmedBookings: 0,
    cancelledBookings: 0,
    ticketsBooked: 0,
    totalBookingValueMinor: "0",
  });
  expect(body.occupancy).toEqual([]);
  expect(body.popularEvents).toEqual([]);
  expect(body.activity).toHaveLength(14);
  expect(body.activity[0]).toEqual({
    date: "2035-03-23",
    bookings: 0,
    cancellations: 0,
  });
  expect(body.activity[13]).toEqual({
    date: "2035-04-05",
    bookings: 0,
    cancellations: 0,
  });
});

it("uses confirmed ticket quantities and historical value after cancellations and price changes", async () => {
  const admin = await account("ADMIN");
  const customer = await account();
  const first = await createEvent("Riverfront Live", 10, 125050);
  const second = await createEvent("Courtside Night", 3, 99950);
  await createEvent("Already Started", 10, 100, now);

  await book(first.id, customer.token, 2);
  await book(second.id, customer.token, 1);
  const cancelled = await book(first.id, customer.token, 3);
  await api
    .post("/api/bookings/" + cancelled + "/cancel")
    .set(header(customer.token))
    .expect(200);
  await db.event.update({
    where: { id: first.id },
    data: { priceMinor: 500000 },
  });

  const { body } = await api
    .get(path)
    .set(header(admin.token))
    .expect(200)
    .expect("Cache-Control", "no-store");
  expect(body.summary).toEqual({
    upcomingEvents: 2,
    confirmedBookings: 2,
    cancelledBookings: 1,
    ticketsBooked: 3,
    totalBookingValueMinor: "350050",
  });
  expect(body.occupancy).toHaveLength(2);
  expect(body.occupancy).toEqual(
    expect.arrayContaining([
      {
        eventId: first.id,
        eventName: first.name,
        bookedSeats: 2,
        availableSeats: 8,
        capacity: 10,
        occupancyPercent: 20,
      },
      {
        eventId: second.id,
        eventName: second.name,
        bookedSeats: 1,
        availableSeats: 2,
        capacity: 3,
        occupancyPercent: 33.3,
      },
    ]),
  );
  expect(body.popularEvents).toEqual([
    { eventId: first.id, eventName: first.name, bookedSeats: 2 },
    { eventId: second.id, eventName: second.name, bookedSeats: 1 },
  ]);
  expect(body.activity[13]).toEqual({
    date: "2035-04-05",
    bookings: 3,
    cancellations: 1,
  });
});

it("counts booking creation and cancellation on their separate UTC calendar dates", async () => {
  const admin = await account("ADMIN");
  const event = await createEvent("Riverfront Live", 8, 100);
  await db.booking.create({
    data: {
      userId: admin.id,
      eventId: event.id,
      tickets: 2,
      unitPriceMinor: 100,
      totalMinor: 200n,
      status: "CANCELLED",
      bookedAt: new Date("2035-03-01T09:00:00Z"),
      cancelledAt: new Date("2035-04-03T23:30:00Z"),
    },
  });
  await db.booking.create({
    data: {
      userId: admin.id,
      eventId: event.id,
      tickets: 1,
      unitPriceMinor: 100,
      totalMinor: 100n,
      bookedAt: new Date("2035-04-04T00:30:00Z"),
    },
  });
  const { body } = await api.get(path).set(header(admin.token)).expect(200);
  expect(body.activity.slice(-3)).toEqual([
    { date: "2035-04-03", bookings: 0, cancellations: 1 },
    { date: "2035-04-04", bookings: 1, cancellations: 0 },
    { date: "2035-04-05", bookings: 0, cancellations: 0 },
  ]);
  expect(body.summary).toMatchObject({
    confirmedBookings: 1,
    cancelledBookings: 1,
  });
});
