import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { PrismaClient, type Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, afterEach, beforeAll } from "vitest";
import { createApp } from "../src/app.js";

if (existsSync(".env")) process.loadEnvFile(".env");
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !new URL(testUrl).pathname.endsWith("_test")) {
  throw new Error(
    "Set TEST_DATABASE_URL to a dedicated PostgreSQL database whose name ends in _test.",
  );
}

export const db = new PrismaClient({ datasourceUrl: testUrl });
export const secret = "integration-signing-key-valid-only-in-tests";
export const password = "a-test-password";
export const future = new Date("2035-04-06T12:00:00Z");
export let now = new Date("2035-04-05T12:00:00Z");
export const setClock = (date: Date) => (now = date);
export const api = request(
  createApp({ db, jwtSecret: secret, clock: () => now }),
);
export const header = (token: string) => ({ Authorization: "Bearer " + token });
export const uniqueEmail = () => randomUUID() + "@example.test";

export async function account(role: Role = "USER") {
  const user = await db.user.create({
    data: {
      name: "Test user",
      email: uniqueEmail(),
      passwordHash: await bcrypt.hash(password, 4),
      role,
    },
  });
  const token = jwt.sign({}, secret, {
    subject: user.id,
    algorithm: "HS256",
    expiresIn: "1h",
  });
  return { ...user, token };
}

beforeAll(async () => {
  await db.$connect();
});
afterEach(async () => {
  await db.admission.deleteMany();
  await db.booking.deleteMany();
  await db.event.deleteMany();
  await db.user.deleteMany();
  setClock(new Date("2035-04-05T12:00:00Z"));
});
afterAll(async () => {
  await db.$disconnect();
});
