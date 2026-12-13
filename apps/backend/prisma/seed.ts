import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { z } from "zod";

const config = z
  .object({
    ADMIN_EMAIL: z.string().trim().toLowerCase().pipe(z.email()),
    ADMIN_PASSWORD: z
      .string()
      .min(12)
      .refine((value) => Buffer.byteLength(value) <= 72),
  })
  .parse(process.env);
const db = new PrismaClient();
const events = [
  {
    code: "AFTER-HOURS",
    name: "After Hours Festival",
    category: "Concert",
    venue: "Riverfront Grounds, Ahmedabad",
    days: 4,
    priceMinor: 149900,
    seatsAvailable: 124,
  },
  {
    code: "DESIGN-ASSEMBLY",
    name: "The Design Assembly",
    category: "Conference",
    venue: "Natarani Amphitheatre, Ahmedabad",
    days: 7,
    priceMinor: 89900,
    seatsAvailable: 68,
  },
  {
    code: "COURTSIDE-OPEN",
    name: "Courtside Open",
    category: "Sports",
    venue: "Gujarat University Courts, Ahmedabad",
    days: 10,
    priceMinor: 59900,
    seatsAvailable: 36,
  },
  {
    code: "GHOST-LIGHT",
    name: "The Ghost Light",
    category: "Theatre",
    venue: "Scrapyard Theatre, Ahmedabad",
    days: 12,
    priceMinor: 74900,
    seatsAvailable: 18,
  },
  {
    code: "SUNDAY-SESSIONS",
    name: "Sunday Sessions",
    category: "Concert",
    venue: "Topspin Club, Ahmedabad",
    days: 14,
    priceMinor: 99900,
    seatsAvailable: 0,
  },
  {
    code: "MAKERS-TABLE",
    name: "The Makers’ Table",
    category: "Workshop",
    venue: "Studio Wabi, Ahmedabad",
    days: 18,
    priceMinor: 49900,
    seatsAvailable: 24,
  },
];

try {
  const admin = await db.user.upsert({
    where: { email: config.ADMIN_EMAIL },
    update: {},
    create: {
      name: "Frontrow Admin",
      email: config.ADMIN_EMAIL,
      passwordHash: await bcrypt.hash(config.ADMIN_PASSWORD, 12),
      role: "ADMIN",
    },
  });
  if (admin.role !== "ADMIN")
    throw new Error("ADMIN_EMAIL is already in use by a customer.");
  if (process.argv.includes("--admin-only")) {
    console.log("Administrator is ready.");
  } else {
    for (const { days, ...event } of events) {
      const startsAt = new Date();
      startsAt.setUTCDate(startsAt.getUTCDate() + days);
      startsAt.setUTCHours(13, 30, 0, 0);
      await db.event.upsert({
        where: { code: event.code },
        create: { ...event, startsAt },
        update: {},
      });
    }
    console.log("Administrator and sample events are ready.");
  }
} finally {
  await db.$disconnect();
}
