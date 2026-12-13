import { execFile } from "node:child_process";
import { promisify } from "node:util";
import request from "supertest";
import { expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { api, db, secret, uniqueEmail } from "./harness.js";

it("reports readiness without a session while PostgreSQL is available", async () => {
  const { body } = await api
    .get("/health/ready")
    .expect(200)
    .expect("Cache-Control", "no-store");
  expect(body).toEqual({ status: "ready" });
});

it("reports unavailable without exposing database error details", async () => {
  const query = vi
    .spyOn(db, "$queryRaw")
    .mockRejectedValueOnce(new Error("Internal connection details"));
  try {
    const { body } = await api
      .get("/health/ready")
      .expect(503)
      .expect("Cache-Control", "no-store");
    expect(body).toEqual({ status: "unavailable" });
    expect(query).toHaveBeenCalledOnce();
  } finally {
    query.mockRestore();
  }
});

it("uses the address supplied by the configured proxy for auth throttling", async () => {
  const proxied = request(
    createApp({ db, jwtSecret: secret, trustProxyHops: 1 }),
  );
  const login = (forwarded: string) =>
    proxied.post("/api/auth/login").set("X-Forwarded-For", forwarded).send({});
  for (let attempt = 0; attempt < 50; attempt++) {
    await login("198.51.100.40").expect(400);
  }
  await login("203.0.113.8, 198.51.100.40").expect(429);
  await login("198.51.100.41").expect(400);
});

it("initializes only an administrator when bootstrapping production", async () => {
  const email = uniqueEmail();
  await promisify(execFile)(
    process.execPath,
    ["--import", "tsx", "apps/backend/prisma/seed.ts", "--admin-only"],
    {
      env: {
        ...process.env,
        DATABASE_URL: process.env.TEST_DATABASE_URL,
        ADMIN_EMAIL: email,
        ADMIN_PASSWORD: "test-admin-bootstrap-password",
      },
    },
  );
  expect(
    await db.user.findUnique({ where: { email }, select: { role: true } }),
  ).toEqual({ role: "ADMIN" });
  expect(await db.event.count()).toBe(0);
});
