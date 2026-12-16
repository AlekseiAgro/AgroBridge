-- Additive only: defaults are constants, so PostgreSQL adds these columns without rewriting the tables.
ALTER TABLE "Product" ADD COLUMN "restockExpected" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Product" ADD COLUMN "expectedAvailableAt" TIMESTAMP(3);

ALTER TABLE "Rfq" ADD COLUMN "isPreorder" BOOLEAN NOT NULL DEFAULT false;
