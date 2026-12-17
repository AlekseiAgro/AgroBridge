-- Additive only: a nullable column without a default, so PostgreSQL adds it without rewriting the table.
-- No backfill: existing supply listings keep preorderEnabled but stay hidden until the seller confirms.
ALTER TABLE "Product" ADD COLUMN "supplyPreorderConfirmedCategory" TEXT;
