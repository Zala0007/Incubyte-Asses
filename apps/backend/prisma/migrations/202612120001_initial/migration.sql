CREATE TYPE "Role" AS ENUM ('USER', 'ADMIN');
CREATE TYPE "BookingStatus" AS ENUM ('CONFIRMED', 'CANCELLED');

CREATE TABLE "User" (
  "id" UUID PRIMARY KEY,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "role" "Role" NOT NULL DEFAULT 'USER',
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL
);

CREATE TABLE "Event" (
  "id" UUID PRIMARY KEY,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "venue" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "startsAt" TIMESTAMPTZ(3) NOT NULL,
  "priceMinor" INTEGER NOT NULL CHECK ("priceMinor" >= 0),
  "seatsAvailable" INTEGER NOT NULL CHECK ("seatsAvailable" >= 0),
  "deletedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL
);

CREATE TABLE "Booking" (
  "id" UUID PRIMARY KEY,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "eventId" UUID NOT NULL REFERENCES "Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "tickets" INTEGER NOT NULL CHECK ("tickets" > 0),
  "unitPriceMinor" INTEGER NOT NULL CHECK ("unitPriceMinor" >= 0),
  "totalMinor" BIGINT NOT NULL CHECK ("totalMinor" = "unitPriceMinor"::BIGINT * "tickets"),
  "status" "BookingStatus" NOT NULL DEFAULT 'CONFIRMED',
  "bookedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "cancelledAt" TIMESTAMPTZ(3)
);

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "Event_code_key" ON "Event"("code");
CREATE INDEX "Event_deletedAt_startsAt_id_idx" ON "Event"("deletedAt", "startsAt", "id");
CREATE INDEX "Booking_userId_bookedAt_id_idx" ON "Booking"("userId", "bookedAt", "id");
CREATE INDEX "Booking_eventId_status_idx" ON "Booking"("eventId", "status");
