import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { ApiError, read } from "../http.js";

const maxBytes = 512 * 1024;
const maxEncodedLength = Math.ceil(maxBytes / 3) * 4;
export const eventBodyLimit = maxEncodedLength + 16 * 1024;

export const coverPhotoInput = z
  .base64()
  .max(maxEncodedLength)
  .transform((encoded) => Buffer.from(encoded, "base64"))
  .refine(
    (photo) =>
      photo.length >= 16 &&
      photo.length <= maxBytes &&
      photo.toString("latin1", 0, 4) === "RIFF" &&
      photo.readUInt32LE(4) === photo.length - 8 &&
      photo.toString("latin1", 8, 12) === "WEBP" &&
      ["VP8 ", "VP8L", "VP8X"].includes(photo.toString("latin1", 12, 16)),
    "Use a WebP cover photo up to 512 KB.",
  )
  .nullish();

export function coverFields(
  coverPhoto: Buffer<ArrayBuffer> | null | undefined,
) {
  if (coverPhoto === undefined) return {};
  return { coverPhoto, coverPhotoKey: coverPhoto ? randomUUID() : null };
}

export function eventCoverRoutes(db: PrismaClient) {
  const router = Router();
  router.get("/:key", async (req, res) => {
    const coverPhotoKey = read(z.uuid(), req.params.key);
    const event = await db.event.findFirst({
      where: { coverPhotoKey, deletedAt: null },
      select: { coverPhoto: true },
    });
    if (!event?.coverPhoto)
      throw new ApiError(404, "COVER_NOT_FOUND", "Cover photo not found.");
    res
      .set("Cross-Origin-Resource-Policy", "cross-origin")
      .set("Cache-Control", "public, max-age=300")
      .type("image/webp")
      .send(Buffer.from(event.coverPhoto));
  });
  return router;
}
