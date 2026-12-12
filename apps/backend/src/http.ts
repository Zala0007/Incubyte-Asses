import { Prisma } from "@prisma/client";
import type { Response } from "express";
import { z } from "zod";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function read<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue.path.join(".");
    throw new ApiError(
      400,
      "INVALID_INPUT",
      field ? field + ": " + issue.message : issue.message,
    );
  }
  return result.data;
}

export function isDuplicate(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

export function sendError(res: Response, error: ApiError) {
  res
    .status(error.status)
    .json({ error: { code: error.code, message: error.message } });
}
