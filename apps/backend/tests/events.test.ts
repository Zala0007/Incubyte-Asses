import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { account, api, db, future, header, now } from "./harness.js";

const event = {
  name: "Midnight Sessions",
  code: "night-01",
  venue: "Riverfront Arena",
  category: "Concert",
  startsAt: future.toISOString(),
  priceMinor: 149900,
  seatsAvailable: 5,
};

describe("event catalogue and management", () => {
  it("rejects new events that have already started instead of reporting them as published", async () => {
    const admin = header((await account("ADMIN")).token);
    for (const date of [new Date(now.getTime() - 60_000), now]) {
      const result = await api
        .post("/api/events")
        .set(admin)
        .send({ ...event, startsAt: date.toISOString() })
        .expect(400);
      expect(result.body.error.code).toBe("EVENT_START_IN_PAST");
    }
    expect(await db.event.count()).toBe(0);
  });

  it("lets administrators recover started events while customers only see upcoming events", async () => {
    const admin = header((await account("ADMIN")).token);
    const customer = header((await account()).token);
    await db.event.createMany({
      data: [
        { ...event, code: "RECOVER", startsAt: now, createdAt: now },
        {
          ...event,
          code: "UPCOMING",
          startsAt: future,
          createdAt: new Date(now.getTime() + 1_000),
        },
        { ...event, code: "DELETED", startsAt: future, deletedAt: now },
      ],
    });
    await api.get("/api/admin/events").expect(401);
    await api.get("/api/admin/events").set(customer).expect(403);
    const manage = await api.get("/api/admin/events").set(admin).expect(200);
    expect(manage.body.map((row: { code: string }) => row.code)).toEqual([
      "UPCOMING",
      "RECOVER",
    ]);
    const catalogue = await api.get("/api/events").set(customer).expect(200);
    expect(catalogue.body.map((row: { code: string }) => row.code)).toEqual([
      "UPCOMING",
    ]);
    const { id } = manage.body[1];
    await api
      .put("/api/events/" + id)
      .set(admin)
      .send({ startsAt: future.toISOString() })
      .expect(200);
    const updated = await api.get("/api/events").set(customer).expect(200);
    expect(updated.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id, code: "RECOVER" }),
      ]),
    );
  });

  it("publishes an uploaded cover on the catalogue and event details", async () => {
    const auth = header((await account("ADMIN")).token);
    const photo = await readFile("apps/frontend/public/images/concert.webp");
    const created = await api
      .post("/api/events")
      .set(auth)
      .send({ ...event, coverPhoto: photo.toString("base64") })
      .expect(201);
    const { id, coverPhotoKey } = created.body;
    expect(coverPhotoKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(created.body).not.toHaveProperty("coverPhoto");
    const catalogue = await api.get("/api/events").set(auth).expect(200);
    expect(catalogue.body[0]).toMatchObject({ id, coverPhotoKey });
    const details = await api
      .get("/api/events/" + id)
      .set(auth)
      .expect(200);
    expect(details.body.event).toMatchObject({ coverPhotoKey });
    const image = await api
      .get("/api/event-covers/" + coverPhotoKey)
      .expect("Content-Type", /image\/webp/)
      .expect("Cross-Origin-Resource-Policy", "cross-origin")
      .expect(200);
    expect(image.body).toEqual(photo);
  });

  it("validates cover edits and removes replaced, cleared and deleted covers", async () => {
    const auth = header((await account("ADMIN")).token);
    const customer = header((await account()).token);
    const photo = await readFile("apps/frontend/public/images/sports.webp");
    const created = await api
      .post("/api/events")
      .set(auth)
      .send(event)
      .expect(201);
    const path = "/api/events/" + created.body.id;
    expect(created.body.coverPhotoKey).toBeNull();
    await api
      .put(path)
      .set(auth)
      .send({ coverPhoto: "bm90LXdlYnA=" })
      .expect(400);
    await api
      .put(path)
      .set(customer)
      .send({ coverPhoto: photo.toString("base64") })
      .expect(403);
    const upload = () =>
      api
        .put(path)
        .set(auth)
        .send({ coverPhoto: photo.toString("base64") })
        .expect(200);
    const first = (await upload()).body.coverPhotoKey;
    const replacement = (await upload()).body.coverPhotoKey;
    expect(replacement).not.toEqual(first);
    await api.get("/api/event-covers/" + first).expect(404);
    await api.put(path).set(auth).send({ coverPhoto: null }).expect(200);
    await api.get("/api/event-covers/" + replacement).expect(404);
    const last = (await upload()).body.coverPhotoKey;
    await api.delete(path).set(auth).expect(204);
    await api.get("/api/event-covers/" + last).expect(404);
  });

  it("lets only an administrator create an event and normalizes its code", async () => {
    const user = await account();
    const admin = await account("ADMIN");
    const res = await api
      .post("/api/events")
      .set(header(admin.token))
      .send({ ...event, code: " night-01 " });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      ...event,
      code: "NIGHT-01",
      id: expect.any(String),
    });
    expect(
      (await api.post("/api/events").set(header(user.token)).send(event))
        .status,
    ).toBe(403);
  });

  it("rejects code collisions on both create and update and permits retaining an event code", async () => {
    const auth = header((await account("ADMIN")).token);
    const first = await api.post("/api/events").set(auth).send(event);
    const second = await api
      .post("/api/events")
      .set(auth)
      .send({ ...event, code: "NIGHT-02" });
    const id = second.body.id;
    const duplicate = await api
      .post("/api/events")
      .set(auth)
      .send({ ...event, code: " NIGHT-01 " });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("EVENT_CODE_TAKEN");
    const conflicted = await api
      .put("/api/events/" + id)
      .set(auth)
      .send({ code: first.body.code });
    expect(conflicted.status).toBe(409);
    const kept = await api
      .put("/api/events/" + id)
      .set(auth)
      .send({ code: " night-02 ", venue: "Studio 4" });
    expect(kept.status).toBe(200);
    expect(kept.body).toMatchObject({ code: "NIGHT-02", venue: "Studio 4" });
  });

  it.each([
    { name: "" },
    { code: "" },
    { venue: "" },
    { category: "" },
    { startsAt: "tomorrow" },
    { priceMinor: -1 },
    { seatsAvailable: 1.5 },
  ])("validates event field changes %j", async (overrides) => {
    const auth = header((await account("ADMIN")).token);
    const res = await api
      .post("/api/events")
      .set(auth)
      .send({ ...event, ...overrides });
    expect(res.status).toBe(400);
    expect(await db.event.count()).toBe(0);
  });

  it("lists only future, visible events in chronological order and keeps sold-out events visible", async () => {
    const auth = header((await account()).token);
    await db.event.createMany({
      data: [
        {
          ...event,
          code: "LATER",
          startsAt: new Date(future.getTime() + 60_000),
        },
        { ...event, code: "EARLIER", seatsAvailable: 0 },
        { ...event, code: "STARTED", startsAt: now },
        { ...event, code: "DELETED", deletedAt: now },
      ],
    });
    const list = await api.get("/api/events").set(auth);
    expect(list.status).toBe(200);
    expect(list.body.map((row: { code: string }) => row.code)).toEqual([
      "EARLIER",
      "LATER",
    ]);
  });

  it("combines case-insensitive name, venue and category filters with inclusive dates and prices", async () => {
    const auth = header((await account()).token);
    await db.event.createMany({
      data: [
        { ...event, code: "MATCH" },
        { ...event, code: "OTHER-PLACE", venue: "Opera House" },
        { ...event, code: "OTHER-TITLE", name: "Dawn Session" },
        { ...event, code: "OTHER-GENRE", category: "Sports" },
        { ...event, code: "HIGHER-PRICE", priceMinor: 149901 },
        {
          ...event,
          code: "LATER-DATE",
          startsAt: new Date(future.getTime() + 1),
        },
      ],
    });
    const result = await api.get("/api/events/search").set(auth).query({
      name: "MIDNIGHT",
      venue: "riverfront",
      category: "concert",
      from: future.toISOString(),
      to: future.toISOString(),
      minPrice: 149900,
      maxPrice: 149900,
    });
    expect(result.status).toBe(200);
    expect(result.body.map((row: { code: string }) => row.code)).toEqual([
      "MATCH",
    ]);
  });

  it.each([
    { minPrice: 3, maxPrice: 2 },
    { from: future.toISOString(), to: now.toISOString() },
    { minPrice: "" },
  ])("rejects invalid search range %j", async (query) => {
    expect(
      (
        await api
          .get("/api/events/search")
          .set(header((await account()).token))
          .query(query)
      ).status,
    ).toBe(400);
  });

  it("allows only administrators to edit or delete, hides deleted events, and preserves a deleted code", async () => {
    const current = await db.event.create({
      data: { ...event, code: "NIGHT-01" },
    });
    const user = header((await account()).token);
    const admin = header((await account("ADMIN")).token);
    const path = "/api/events/" + current.id;
    expect(
      (await api.put(path).set(user).send({ venue: "Other" })).status,
    ).toBe(403);
    expect((await api.delete(path).set(user)).status).toBe(403);
    expect((await api.delete(path).set(admin)).status).toBe(204);
    expect((await api.get("/api/events").set(user)).body).toEqual([]);
    expect(
      (await api.put(path).set(admin).send({ venue: "Other" })).status,
    ).toBe(404);
    expect((await api.delete(path).set(admin)).status).toBe(404);
    expect(
      (await api.delete("/api/events/" + randomUUID()).set(admin)).status,
    ).toBe(404);
    expect((await api.post("/api/events").set(admin).send(event)).status).toBe(
      409,
    );
  });
});
