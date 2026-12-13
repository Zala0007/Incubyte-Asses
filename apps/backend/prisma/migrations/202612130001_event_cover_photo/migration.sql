ALTER TABLE "Event"
ADD COLUMN "coverPhotoKey" UUID,
ADD COLUMN "coverPhoto" BYTEA,
ADD CONSTRAINT "Event_coverPhoto_pair" CHECK (
  ("coverPhotoKey" IS NULL AND "coverPhoto" IS NULL)
  OR ("coverPhotoKey" IS NOT NULL AND "coverPhoto" IS NOT NULL
      AND octet_length("coverPhoto") BETWEEN 16 AND 524288)
);

CREATE UNIQUE INDEX "Event_coverPhotoKey_key" ON "Event"("coverPhotoKey");
