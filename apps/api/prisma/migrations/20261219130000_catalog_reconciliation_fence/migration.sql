-- Fence token so a previous reconciliation owner cannot keep writing after takeover.

ALTER TABLE "CatalogReconciliationLock" ADD COLUMN "fence" INTEGER NOT NULL DEFAULT 0;
