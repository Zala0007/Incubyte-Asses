import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import {
  account,
  api,
  db,
  header,
  password,
  secret,
  uniqueEmail,
} from "./harness.js";

describe("authentication", () => {
  it("registers an account with a normalized email, a hashed password and a signed session", async () => {
    const email = uniqueEmail();
    const res = await api.post("/api/auth/register").send({
      name: "  Anika Joshi ",
      email: " " + email.toUpperCase() + " ",
      password,
    });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({
      email,
      name: "Anika Joshi",
      role: "USER",
    });
    expect(res.body.user).not.toHaveProperty("passwordHash");
    const saved = await db.user.findUniqueOrThrow({ where: { email } });
    expect(saved.passwordHash).not.toBe(password);
    expect(await bcrypt.compare(password, saved.passwordHash)).toBe(true);
    expect(
      jwt.verify(res.body.token, secret, { algorithms: ["HS256"] }),
    ).toMatchObject({ sub: saved.id });
  });

  it.each([
    { name: "" },
    { email: "invalid" },
    { password: "short" },
    { role: "ADMIN" },
    { password: "é".repeat(37) },
  ])("rejects invalid registration fields %j", async (overrides) => {
    const response = await api
      .post("/api/auth/register")
      .send({ name: "Anika", email: uniqueEmail(), password, ...overrides });
    expect(response.status).toBe(400);
    expect(await db.user.count()).toBe(0);
  });

  it("requires a complete registration body", async () => {
    expect((await api.post("/api/auth/register").send({})).status).toBe(400);
  });

  it("rejects a normalized duplicate email", async () => {
    const user = await account();
    const res = await api
      .post("/api/auth/register")
      .send({ name: "Other", email: user.email.toUpperCase(), password });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("EMAIL_TAKEN");
  });

  it("logs in with the matching credentials", async () => {
    const user = await account("ADMIN");
    const res = await api
      .post("/api/auth/login")
      .send({ email: user.email.toUpperCase(), password });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: user.id, role: "ADMIN" });
    expect(res.body.token).toEqual(expect.any(String));
  });

  it("returns the same authentication error for unknown users and wrong passwords", async () => {
    const user = await account();
    const invalid = await api
      .post("/api/auth/login")
      .send({ email: user.email, password: "incorrect" });
    const unknown = await api
      .post("/api/auth/login")
      .send({ email: uniqueEmail(), password });
    expect(invalid.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(invalid.body).toEqual(unknown.body);
  });

  it("rejects missing, malformed and expired tokens before finding a protected resource", async () => {
    const user = await account();
    const expired = jwt.sign({}, secret, { subject: user.id, expiresIn: -10 });
    for (const credentials of [{}, header("invalid"), header(expired)]) {
      const res = await api.get("/api/events").set(credentials);
      expect(res.status).toBe(401);
    }
  });
});
