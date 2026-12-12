import type { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { ApiError, isDuplicate, read, sendError } from "../http.js";

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const password = z
  .string()
  .min(8)
  .refine(
    (value) => Buffer.byteLength(value) <= 72,
    "Use at most 72 UTF-8 bytes.",
  );
const loginInput = z.strictObject({ email, password });
const registrationInput = loginInput.extend({
  name: z.string().trim().min(1).max(100),
});
const userFields = { id: true, name: true, email: true, role: true } as const;
const passwordFields = { ...userFields, passwordHash: true } as const;
const dummyHash = bcrypt.hashSync("timing-only-compare-for-unknown-users", 12);

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
};

declare global {
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

export function authRoutes(db: PrismaClient, secret: string) {
  const router = Router();
  router.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 50,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      handler: (_req, res) =>
        sendError(
          res,
          new ApiError(
            429,
            "RATE_LIMIT",
            "Too many attempts. Try again later.",
          ),
        ),
    }),
  );

  function session(user: SessionUser) {
    return {
      user,
      token: jwt.sign({}, secret, {
        subject: user.id,
        algorithm: "HS256",
        expiresIn: "2h",
      }),
    };
  }

  router.post("/register", async (req, res) => {
    const { name, email, password } = read(registrationInput, req.body);
    try {
      const passwordHash = await bcrypt.hash(password, 12);
      const user = await db.user.create({
        data: { name, email, passwordHash },
        select: userFields,
      });
      res.status(201).json(session(user));
    } catch (error) {
      if (isDuplicate(error))
        throw new ApiError(
          409,
          "EMAIL_TAKEN",
          "An account already uses this email.",
        );
      throw error;
    }
  });

  router.post("/login", async (req, res) => {
    const { email, password } = read(loginInput, req.body);
    const account = await db.user.findUnique({
      where: { email },
      select: passwordFields,
    });
    const matches = await bcrypt.compare(
      password,
      account?.passwordHash ?? dummyHash,
    );
    if (!account || !matches)
      throw new ApiError(
        401,
        "INVALID_CREDENTIALS",
        "Email or password is incorrect.",
      );
    const { id, name, role } = account;
    res.json(session({ id, name, email, role }));
  });

  return router;
}

export function authenticate(db: PrismaClient, secret: string): RequestHandler {
  return async (req, _res, next) => {
    const error = new ApiError(401, "AUTH_REQUIRED", "Sign in to continue.");
    const token = req.get("authorization")?.match(/^Bearer ([^ ]+)$/i)?.[1];
    if (!token) throw error;

    let subject: string | undefined;
    try {
      const payload = jwt.verify(token, secret, { algorithms: ["HS256"] });
      subject =
        typeof payload === "object" && typeof payload.exp === "number"
          ? payload.sub
          : undefined;
    } catch {
      throw error;
    }

    if (!z.uuid().safeParse(subject).success) throw error;
    const user = await db.user.findUnique({
      where: { id: subject },
      select: userFields,
    });
    if (!user) throw error;
    req.user = user;
    next();
  };
}

export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (req.user?.role !== "ADMIN")
    throw new ApiError(403, "FORBIDDEN", "Administrator access is required.");
  next();
};
