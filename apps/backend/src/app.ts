import type { PrismaClient } from "@prisma/client";
import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import { ApiError, sendError } from "./http.js";
import { authenticate, authRoutes } from "./modules/auth.js";
import { adminEventRoutes, eventRoutes } from "./modules/events.js";
import { bookingRoutes } from "./modules/bookings.js";
import { ticketRoutes } from "./modules/tickets.js";
import { analyticsRoutes } from "./modules/analytics.js";
import { eventBodyLimit, eventCoverRoutes } from "./modules/event-cover.js";
import { gateRoutes } from "./modules/gate.js";

export interface AppOptions {
  db: PrismaClient;
  jwtSecret: string;
  clock?: () => Date;
  webOrigin?: string;
  trustProxyHops?: number;
}

const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof ApiError) {
    sendError(res, error);
    return;
  }
  if (
    error?.type === "entity.parse.failed" ||
    error?.type === "entity.too.large"
  ) {
    const oversized = error.type === "entity.too.large";
    sendError(
      res,
      new ApiError(
        oversized ? 413 : 400,
        "INVALID_INPUT",
        oversized
          ? "Request body is too large."
          : "Request body must be valid JSON.",
      ),
    );
    return;
  }
  console.error(
    "Unexpected API error:",
    error instanceof Error ? error.name : typeof error,
  );
  sendError(
    res,
    new ApiError(500, "INTERNAL_ERROR", "Something went wrong. Try again."),
  );
};

export function createApp({
  db,
  jwtSecret,
  webOrigin,
  trustProxyHops = 0,
  clock = () => new Date(),
}: AppOptions) {
  const app = express();
  if (trustProxyHops > 0) app.set("trust proxy", trustProxyHops);
  app.use(helmet());
  app.use(cors({ origin: webOrigin ?? "http://127.0.0.1:5173" }));
  app.get("/health/ready", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      await db.$queryRaw`SELECT 1`;
      res.json({ status: "ready" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });
  const eventJson = express.json({ limit: eventBodyLimit });
  app.post("/api/events", eventJson);
  app.put("/api/events/:id", eventJson);
  app.use(express.json({ limit: "16kb" }));
  app.use("/api/event-covers", eventCoverRoutes(db));
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use("/api/auth", authRoutes(db, jwtSecret));
  app.use("/api", authenticate(db, jwtSecret));
  app.use("/api/events", eventRoutes(db, clock));
  app.use("/api", bookingRoutes(db, clock));
  app.use("/api", ticketRoutes(db));
  app.use("/api", analyticsRoutes(db, clock));
  app.use("/api/admin/events", adminEventRoutes(db));
  app.use("/api/admin", gateRoutes(db, clock));
  app.use((_req, res) =>
    sendError(res, new ApiError(404, "NOT_FOUND", "Route not found.")),
  );
  app.use(handleError);
  return app;
}
