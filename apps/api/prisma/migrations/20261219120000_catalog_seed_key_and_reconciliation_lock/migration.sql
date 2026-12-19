-- Stable seed identity and a crash-recoverable reconciliation lock.

ALTER TABLE "Product" ADD COLUMN "catalogSeedKey" TEXT;

CREATE TABLE "CatalogReconciliationLock" (
    "id" TEXT NOT NULL,
    "lockedAt" TIMESTAMP(3),
    "lockedBy" TEXT,
    "status" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CatalogReconciliationLock_pkey" PRIMARY KEY ("id")
);
