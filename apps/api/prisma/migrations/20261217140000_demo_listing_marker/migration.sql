-- Demo farms and products are rows owned by prisma/seed.ts accounts.
-- Those accounts use the reserved email domain agrobridge.local.
-- Admin accounts are excluded: the default ADMIN_EMAIL is admin@agrobridge.local.
-- Display names, farm names, and product titles are not used.

ALTER TABLE "Farm" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Product" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Farm" AS farm
SET "isDemo" = true
FROM "User" AS owner
WHERE farm."ownerId" = owner."id"
  AND owner."role" <> 'admin'::"UserRole"
  AND lower(owner."email") LIKE '%@agrobridge.local';

UPDATE "Product" AS product
SET "isDemo" = true
FROM "User" AS owner
WHERE product."ownerUserId" = owner."id"
  AND owner."role" <> 'admin'::"UserRole"
  AND lower(owner."email") LIKE '%@agrobridge.local';

UPDATE "Product" AS product
SET "isDemo" = true
FROM "Farm" AS farm
WHERE product."farmId" = farm."id"
  AND farm."isDemo" = true
  AND product."isDemo" = false;
