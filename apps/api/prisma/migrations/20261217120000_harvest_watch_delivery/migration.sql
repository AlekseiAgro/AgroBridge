-- CreateEnum
CREATE TYPE "WatchDeliveryStatus" AS ENUM ('armed', 'pending', 'sending', 'sent', 'failed', 'skipped');

-- CreateEnum
CREATE TYPE "WatchEventType" AS ENUM ('available', 'preorder');

-- AlterTable
ALTER TABLE "harvest_watches" ADD COLUMN     "armedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "deliveryStatus" "WatchDeliveryStatus" NOT NULL DEFAULT 'armed',
ADD COLUMN     "eventAt" TIMESTAMP(3),
ADD COLUMN     "eventType" "WatchEventType",
ADD COLUMN     "failedAt" TIMESTAMP(3),
ADD COLUMN     "lastAttemptAt" TIMESTAMP(3),
ADD COLUMN     "lastErrorClass" TEXT,
ADD COLUMN     "manualRetryUsed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "nextAttemptAt" TIMESTAMP(3),
ADD COLUMN     "payload" JSONB,
ADD COLUMN     "providerMessageId" TEXT,
ADD COLUMN     "sentAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "harvest_watches_deliveryStatus_nextAttemptAt_idx" ON "harvest_watches"("deliveryStatus", "nextAttemptAt");

