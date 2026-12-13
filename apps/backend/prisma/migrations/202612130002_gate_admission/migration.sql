CREATE TABLE "Admission" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "administratorId" UUID NOT NULL,
    "attendees" INTEGER NOT NULL,
    "checkedInAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Admission_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Admission_positive_attendees" CHECK ("attendees" > 0),
    CONSTRAINT "Admission_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Admission_administratorId_fkey" FOREIGN KEY ("administratorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Admission_bookingId_key" ON "Admission"("bookingId");
CREATE INDEX "Admission_checkedInAt_id_idx" ON "Admission"("checkedInAt", "id");
CREATE INDEX "Admission_administratorId_idx" ON "Admission"("administratorId");
