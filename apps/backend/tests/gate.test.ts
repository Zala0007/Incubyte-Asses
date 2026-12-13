import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { account, api, db, future, header, setClock } from "./harness.js";

async function reserve(tickets = 2) {
  const customer = await account();
  const admin = await account("ADMIN");
  const event = await db.event.create({
    data: {
      code: randomUUID(),
      name: "Monsoon Sessions",
      venue: "Riverfront Hall",
      category: "Concert",
      startsAt: future,
      priceMinor: 75000,
      seatsAvailable: 30,
    },
  });
  const { body } = await api
    .post("/api/events/" + event.id + "/book")
    .set(header(customer.token))
    .send({ tickets })
    .expect(201);
  const input = { bookingReference: String(body.id), eventId: event.id };
  return { customer, admin, event, input, tickets };
}

const verify = "/api/admin/tickets/verify";
const checkIn = "/api/admin/tickets/check-in";
const events = "/api/admin/gate/events";

it("restricts every gate operation to administrators", async () => {
  const { customer, input } = await reserve();
  for (const route of [verify, checkIn]) {
    await api.post(route).send(input).expect(401);
    await api.post(route).set(header(customer.token)).send(input).expect(403);
  }
  for (const route of [events, events + "/" + input.eventId]) {
    await api.get(route).expect(401);
    await api.get(route).set(header(customer.token)).expect(403);
  }
});

it("verifies existing references at the start time without admitting or disclosing customer details", async () => {
  const { admin, input, customer } = await reserve();
  const auth = header(admin.token);
  const early = await api.post(verify).set(auth).send(input).expect(200);
  expect(early.body).toMatchObject({ state: "EVENT_NOT_STARTED", tickets: 2 });
  setClock(future);
  const valid = await api.post(verify).set(auth).send(input).expect(200);
  expect(valid.body).toMatchObject({
    state: "VALID",
    bookingReference: input.bookingReference,
    event: { id: input.eventId, name: "Monsoon Sessions" },
    tickets: 2,
  });
  expect(JSON.stringify(valid.body)).not.toContain(customer.email);
  expect(valid.body).not.toHaveProperty("customerName");
  const ticket = await api
    .get("/api/bookings/" + input.bookingReference + "/ticket")
    .set(header(customer.token))
    .expect(200);
  expect(ticket.body.admission).toBeNull();
  const overview = await api
    .get(events + "/" + input.eventId)
    .set(auth)
    .expect(200);
  expect(overview.body.attendance).toEqual({
    reserved: 2,
    admitted: 0,
    remaining: 2,
    rate: 0,
  });
});

it("rejects malformed and unknown references, wrong events, cancellations and early admission", async () => {
  const { admin, input, event, customer } = await reserve();
  const auth = header(admin.token);
  const other = await db.event.create({
    data: {
      code: randomUUID(),
      name: "Other concert",
      venue: event.venue,
      category: event.category,
      startsAt: future,
      priceMinor: 0,
      seatsAvailable: 4,
    },
  });
  for (const bookingReference of ["not-a-ticket", randomUUID()]) {
    const result = await api
      .post(verify)
      .set(auth)
      .send({ ...input, bookingReference })
      .expect(200);
    expect(result.body.state).toBe("INVALID_REFERENCE");
  }
  const wrong = await api
    .post(verify)
    .set(auth)
    .send({ ...input, eventId: other.id })
    .expect(200);
  expect(wrong.body.state).toBe("WRONG_EVENT");
  expect(
    (await api.post(checkIn).set(auth).send(input).expect(409)).body.state,
  ).toBe("EVENT_NOT_STARTED");
  await api
    .post("/api/bookings/" + input.bookingReference + "/cancel")
    .set(header(customer.token))
    .expect(200);
  setClock(future);
  expect(
    (await api.post(verify).set(auth).send(input).expect(200)).body.state,
  ).toBe("CANCELLED");
  expect(
    (await api.post(checkIn).set(auth).send(input).expect(409)).body.state,
  ).toBe("CANCELLED");
});

it("records one full-group admission under concurrent requests and preserves the reservation and seats", async () => {
  const { admin, customer, input, event, tickets } = await reserve(3);
  const secondAdmin = await account("ADMIN");
  setClock(future);
  const results = await Promise.all(
    [admin, secondAdmin].map((operator) =>
      api.post(checkIn).set(header(operator.token)).send(input),
    ),
  );
  const winner = results.findIndex((result) => result.status === 201);
  expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
  expect(results[winner].body).toMatchObject({
    state: "ADMITTED",
    admission: {
      attendees: tickets,
      checkedInAt: future.toISOString(),
      administrator: { id: [admin, secondAdmin][winner].id },
    },
  });
  expect(results[1 - winner].body.state).toBe("ALREADY_CHECKED_IN");
  const adminAuth = header(admin.token);
  const gate = await api
    .get(events + "/" + input.eventId)
    .set(adminAuth)
    .expect(200);
  expect(gate.body.attendance).toEqual({
    reserved: 3,
    admitted: 3,
    remaining: 0,
    rate: 100,
  });
  expect(gate.body.recent).toHaveLength(1);
  expect(
    (await api.post(verify).set(adminAuth).send(input).expect(200)).body.state,
  ).toBe("ALREADY_CHECKED_IN");
  const booking = await db.booking.findUniqueOrThrow({
    where: { id: input.bookingReference },
  });
  expect(booking).toMatchObject({
    status: "CONFIRMED",
    totalMinor: BigInt(tickets * event.priceMinor),
  });
  expect(
    (await db.event.findUniqueOrThrow({ where: { id: event.id } }))
      .seatsAvailable,
  ).toBe(30 - tickets);
  const ticket = await api
    .get("/api/bookings/" + input.bookingReference + "/ticket")
    .set(header(customer.token))
    .expect(200);
  expect(ticket.body.admission).toEqual({ checkedInAt: future.toISOString() });
  const history = await api
    .get("/api/bookings/me")
    .set(header(customer.token))
    .expect(200);
  expect(history.body[0].admission).toEqual({
    checkedInAt: future.toISOString(),
  });
});

it("rolls back a failed admission insert without changing the booking", async () => {
  const { admin, input } = await reserve();
  const auth = header(admin.token);
  setClock(future);
  // The route check keeps this Red checkpoint independent of the new table.
  await api.post(verify).set(auth).send(input).expect(200);
  await db.$executeRaw`ALTER TABLE "Admission" ADD CONSTRAINT "test_block_admission" CHECK ("attendees" < 1) NOT VALID`;
  try {
    await api.post(checkIn).set(auth).send(input).expect(500);
    expect(
      (await api.post(verify).set(auth).send(input).expect(200)).body.state,
    ).toBe("VALID");
    const gate = await api
      .get(events + "/" + input.eventId)
      .set(auth)
      .expect(200);
    expect(gate.body.recent).toEqual([]);
    expect(gate.body.attendance).toMatchObject({ reserved: 2, admitted: 0 });
  } finally {
    await db.$executeRaw`ALTER TABLE "Admission" DROP CONSTRAINT "test_block_admission"`;
  }
});

it("includes started events and counts attendee quantities while excluding cancellations", async () => {
  const { admin, input, event, customer } = await reserve(3);
  const auth = header(admin.token);
  const { body: active } = await api
    .post("/api/events/" + event.id + "/book")
    .set(header(customer.token))
    .send({ tickets: 2 })
    .expect(201);
  const { body: cancelled } = await api
    .post("/api/events/" + event.id + "/book")
    .set(header(customer.token))
    .send({ tickets: 4 })
    .expect(201);
  await api
    .post("/api/bookings/" + cancelled.id + "/cancel")
    .set(header(customer.token))
    .expect(200);
  const empty = await db.event.create({
    data: {
      code: randomUUID(),
      name: "Empty room",
      venue: event.venue,
      category: event.category,
      startsAt: future,
      priceMinor: 0,
      seatsAvailable: 10,
    },
  });
  setClock(future);
  const selection = await api
    .get(events)
    .query({ q: "monsoon" })
    .set(auth)
    .expect(200);
  expect(selection.body).toEqual([
    expect.objectContaining({ id: event.id, state: "STARTED" }),
  ]);
  await api.post(checkIn).set(auth).send(input).expect(201);
  const overview = await api
    .get(events + "/" + event.id)
    .set(auth)
    .expect(200);
  expect(overview.body.attendance).toEqual({
    reserved: 5,
    admitted: 3,
    remaining: 2,
    rate: 60,
  });
  expect(overview.body.recent[0].bookingReference).toBe(input.bookingReference);
  expect(overview.body.recent[0].bookingReference).not.toBe(active.id);
  const zero = await api
    .get(events + "/" + empty.id)
    .set(auth)
    .expect(200);
  expect(zero.body.attendance).toEqual({
    reserved: 0,
    admitted: 0,
    remaining: 0,
    rate: 0,
  });
  const analytics = await api.get("/api/admin/analytics").set(auth).expect(200);
  expect(analytics.body.attendance).toMatchObject({
    summary: overview.body.attendance,
    events: expect.arrayContaining([
      expect.objectContaining({ eventId: event.id, rate: 60 }),
    ]),
    recent: overview.body.recent,
  });
});
