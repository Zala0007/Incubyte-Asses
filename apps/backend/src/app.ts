import express from "express";
import type { PrismaClient } from "@prisma/client";

export interface AppOptions {
  db: PrismaClient;
  jwtSecret: string;
  clock?: () => Date;
  webOrigin?: string;
}

export function createApp(_options: AppOptions) {
  const app = express();
  app.use(express.json({ limit: "16kb" }));
  app.use((_req, res) => {
    res
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "Route not found." } });
  });
  return app;
}
