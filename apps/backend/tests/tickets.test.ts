import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { account, api, db, future, header } from "./harness.js";

async function reserve(tickets = 2) {
  const customer = await account();
  const event = await db.event.create({
    data: {
      code: randomUUID(),
      name: "Riverfront Live",
      venue: "Riverfront Hall",
      category: "Concert",
      startsAt: future,
      priceMinor: 125050,
      seatsAvailable: 8,
    },
  });
  const { body } = await api
    .post("/api/events/" + event.id + "/book")
    .set(header(customer.token))
    .send({ tickets })
    .expect(201);
  const path = "/api/bookings/" + String(body.id) + "/ticket";
  return { id: String(body.id), path, event, customer };
}

it("shows an owner the digital ticket and keeps the original booking price", async () => {
  const { id, path, event, customer } = await reserve();
  await db.event.update({
    where: { id: event.id },
    data: { priceMinor: 200000 },
  });
  const { body } = await api
    .get(path)
    .set(header(customer.token))
    .expect(200)
    .expect("Cache-Control", "no-store");

  expect(body).toEqual({
    bookingReference: id,
    event: {
      name: event.name,
      venue: event.venue,
      startsAt: future.toISOString(),
    },
    customerName: customer.name,
    tickets: 2,
    totalMinor: "250100",
    status: "CONFIRMED",
    admission: null,
    qrCode: expect.stringMatching(/^data:image\/png;base64,/),
  });
});

it("uses a distinct opaque reference for each confirmed booking", async () => {
  const { id, path, event, customer } = await reserve();
  const second = await api
    .post("/api/events/" + event.id + "/book")
    .set(header(customer.token))
    .send({ tickets: 1 })
    .expect(201);
  const [firstTicket, secondTicket] = await Promise.all(
    [path, "/api/bookings/" + String(second.body.id) + "/ticket"].map((url) =>
      api.get(url).set(header(customer.token)).expect(200),
    ),
  );

  expect(firstTicket.body.bookingReference).toBe(id);
  expect(secondTicket.body.bookingReference).toBe(second.body.id);
  expect(firstTicket.body.bookingReference).not.toBe(
    secondTicket.body.bookingReference,
  );
  expect(firstTicket.body.qrCode).not.toBe(secondTicket.body.qrCode);
});

it("keeps both ticket formats private, including from other administrators", async () => {
  const { path } = await reserve();
  const otherUser = await account();
  const admin = await account("ADMIN");

  for (const url of [path, path + ".pdf"]) {
    await api.get(url).expect(401);
    for (const visitor of [otherUser, admin]) {
      const { body } = await api
        .get(url)
        .set(header(visitor.token))
        .expect(404);
      expect(body.error.code).toBe("TICKET_NOT_FOUND");
    }
  }
});

it("blocks ticket generation and PDF downloads after cancellation", async () => {
  const { id, path, customer } = await reserve();
  await api
    .post("/api/bookings/" + id + "/cancel")
    .set(header(customer.token))
    .expect(200);
  for (const url of [path, path + ".pdf"]) {
    const { body } = await api.get(url).set(header(customer.token)).expect(409);
    expect(body.error.code).toBe("TICKET_CANCELLED");
    expect(body).not.toHaveProperty("qrCode");
  }
});

it("downloads a PDF attachment only for the owner of a confirmed booking", async () => {
  const { id, path, customer } = await reserve();
  const { body } = await api
    .get(path + ".pdf")
    .set(header(customer.token))
    .buffer(true)
    .parse((stream, done) => {
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("end", () => done(null, Buffer.concat(chunks)));
      stream.on("error", done);
    })
    .expect(200)
    .expect("Content-Type", /application\/pdf/)
    .expect(
      "Content-Disposition",
      new RegExp(
        '^attachment; filename=("?)frontrow-ticket-' + id + "\\.pdf\\1$",
      ),
    )
    .expect("Cache-Control", "no-store");

  expect(Buffer.isBuffer(body)).toBe(true);
  expect(body.subarray(0, 5).toString("ascii")).toBe("%PDF-");
});
