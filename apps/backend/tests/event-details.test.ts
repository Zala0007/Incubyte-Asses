import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { expect, it } from "vitest";
import { account, api, db, future, header, now } from "./harness.js";

function event(overrides: Partial<Prisma.EventCreateInput> = {}) {
  return db.event.create({
    data: {
      code: randomUUID(),
      name: "Riverfront Live",
      venue: "Riverfront Hall",
      category: "Concert",
      startsAt: future,
      priceMinor: 125050,
      seatsAvailable: 4,
      ...overrides,
    },
  });
}

it("requires authentication for shared event details and calendar links", async () => {
  const row = await event();
  const url = "/api/events/" + row.id;
  await api.get(url).expect(401);
  await api.get(url + "/calendar.ics").expect(401);
});

it.each([
  { seats: 4, started: false, state: "AVAILABLE" },
  { seats: 0, started: false, state: "SOLD_OUT" },
  { seats: 4, started: true, state: "STARTED" },
])(
  "exposes event details with $state booking state",
  async ({ seats, started, state }) => {
    const customer = await account();
    const row = await event({
      seatsAvailable: seats,
      startsAt: started ? now : future,
    });
    const { body } = await api
      .get("/api/events/" + row.id)
      .set(header(customer.token))
      .expect(200);

    expect(body).toEqual({
      event: {
        id: row.id,
        code: row.code,
        name: row.name,
        venue: row.venue,
        category: row.category,
        startsAt: row.startsAt.toISOString(),
        priceMinor: row.priceMinor,
        seatsAvailable: seats,
        coverPhotoKey: null,
      },
      bookingState: state,
      relatedEvents: [],
    });
  },
);

it("shows up to three other upcoming events in the same category, earliest first", async () => {
  const customer = await account();
  const current = await event();
  const related = await Promise.all(
    [3, 1, 4, 2].map((hours) =>
      event({
        category: hours === 2 ? "concert" : "Concert",
        startsAt: new Date(future.getTime() + hours * 3_600_000),
      }),
    ),
  );
  await event({ category: "Sports" });
  await event({ startsAt: now });
  await event({ deletedAt: now });

  const { body } = await api
    .get("/api/events/" + current.id)
    .set(header(customer.token))
    .expect(200);
  expect(body.relatedEvents.map(({ id }: { id: string }) => id)).toEqual([
    related[1].id,
    related[3].id,
    related[0].id,
  ]);
});

it("does not expose deleted events on either details or calendar routes", async () => {
  const customer = await account();
  const row = await event({ deletedAt: now });
  for (const suffix of ["", "/calendar.ics"]) {
    const path = "/api/events/" + row.id + suffix;
    const { body } = await api
      .get(path)
      .set(header(customer.token))
      .expect(404);
    expect(body.error.code).toBe("EVENT_NOT_FOUND");
  }
});

it("downloads a calendar event with a stable UID, UTC time, and correctly folded UTF-8 text", async () => {
  const customer = await account();
  const row = await event({
    name: "Riverfront, live; night\\show\nEncore",
    venue: "અમદાવાદ".repeat(12),
  });
  const res = await api
    .get("/api/events/" + row.id + "/calendar.ics")
    .set(header(customer.token))
    .expect(200)
    .expect("Content-Type", /text\/calendar/)
    .expect("Content-Disposition", /attachment;.*\.ics"?$/);

  const calendar = res.text;
  const unfolded = calendar.replace(/\r\n[ \t]/g, "");
  expect(calendar).toContain("\r\n ");
  expect(
    calendar
      .split("\r\n")
      .every((line: string) => Buffer.byteLength(line) <= 75),
  ).toBe(true);
  expect(unfolded).toContain("BEGIN:VCALENDAR\r\n");
  expect(unfolded).toContain("UID:" + row.id + "@frontrow\r\n");
  expect(unfolded).toContain("DTSTART:20350406T120000Z\r\n");
  expect(unfolded).toContain(
    "SUMMARY:Riverfront\\, live\\; night\\\\show\\nEncore\r\n",
  );
  expect(unfolded).toContain("LOCATION:" + row.venue + "\r\n");
  expect(unfolded.endsWith("END:VCALENDAR\r\n")).toBe(true);
});
