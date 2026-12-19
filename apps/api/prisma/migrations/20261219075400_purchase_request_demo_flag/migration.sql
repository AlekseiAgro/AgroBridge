ALTER TABLE "purchase_requests"
ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;

-- The four seeded buyer accounts are local-only demo identities. Mark their
-- existing sample requests so they cannot be exposed as genuine marketplace demand.
UPDATE "purchase_requests" AS request
SET "isDemo" = true
FROM "users" AS buyer
WHERE buyer."id" = request."buyerId"
  AND buyer."email" IN (
    'buyer-1@agrobridge.local',
    'buyer-2@agrobridge.local',
    'buyer-3@agrobridge.local',
    'buyer-4@agrobridge.local'
  );
