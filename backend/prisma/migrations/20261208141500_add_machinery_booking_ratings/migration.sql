-- AlterTable: Allow Rating to link to either Job or MachineryBooking
ALTER TABLE "ratings" ALTER COLUMN "jobId" DROP NOT NULL;
ALTER TABLE "ratings" ADD COLUMN IF NOT EXISTS "bookingId" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ratings_bookingId_idx" ON "ratings"("bookingId");
CREATE UNIQUE INDEX IF NOT EXISTS "ratings_bookingId_fromUserId_toUserId_key" ON "ratings"("bookingId", "fromUserId", "toUserId");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ratings_bookingId_fkey'
  ) THEN
    ALTER TABLE "ratings" ADD CONSTRAINT "ratings_bookingId_fkey"
    FOREIGN KEY ("bookingId") REFERENCES "machinery_bookings"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
