/**
 * Approved reclassification of existing listings into the two-group taxonomy.
 *
 * Safety
 * ------
 * - Default mode is a read-only dry run. `--apply`, `--verify` and `--rollback`
 *   are explicit and never run on startup or from `db:seed`.
 * - Only the listing IDs in APPROVED_LISTING_RECLASSIFICATIONS are touched, and
 *   only `Product.category`. Attributes and every other field stay as they are.
 * - Writes use parameterised SQL, not Prisma model updates, so `updatedAt`
 *   is not bumped and no application service (emails, watchers, IndexNow) runs.
 * - Every UPDATE is guarded by the expected current category, so a re-run is a
 *   no-op and a listing a seller changed in the meantime aborts the whole run.
 * - Missing `category_configs` rows are created (enabled, appended order);
 *   existing rows are never modified.
 * - `--apply` saves an audit snapshot before writing. `--rollback` uses it and
 *   only restores rows still in the migrated state.
 * - Every mode prints the database the server reports. `--apply` and
 *   `--rollback` also need `--confirm-database <name>` matching it.
 * - Pre-flight: `--apply` refuses to run while it would hide the pre-order of
 *   a listing it moves. A pre-order moved into a supply category stays hidden
 *   until the seller turns it on again for that category.
 */

import {
  PRODUCT_CATEGORIES,
  isHarvestStatusAllowedForCategory,
  isProductCategory,
  isSupplyCategory,
} from '@agrobridge/shared';

export type ApprovedReclassification = {
  id: string;
  from: string;
  to: string;
};

export const APPROVED_LISTING_RECLASSIFICATIONS: readonly ApprovedReclassification[] = [
  { id: 'cmxhqguwe01g8qr016afb8mr5', from: 'other', to: 'packaging' },
  { id: 'cmxfvqiax01dvqr01z1oq95w3', from: 'other', to: 'eggs' },
  { id: 'cmx516yeg00wuqr01xd7lb8v7', from: 'other', to: 'seeds' },
  { id: 'cmwpd4c9m00n1qr01o79wq1ae', from: 'other', to: 'preserves' },
  { id: 'cmwk9z8z700i2qr015aralfxr', from: 'other', to: 'growingSubstrates' },
  { id: 'cmsdawx9x0089p524j84r6e2i', from: 'organic', to: 'honey' },
  { id: 'cmsdawx8y007zp5249lcpyxqn', from: 'organic', to: 'vegetables' },
];

/** Listings explicitly held back (pending approval or manual review). Never written. */
export const EXCLUDED_LISTING_IDS: readonly string[] = [
  'cmwfc36dq00k1qr01pdq8nutf',
  'cmweo5l1h00isqr016waqg7bf',
  'cmuy1chhc00gulj01155qy0g1',
  'cmxkmibyi01hoqr01sqdglmf8',
];

export const DRY_RUN_FOOTER = 'DRY RUN ONLY — NO DATABASE CHANGES WERE MADE';
export const AUDIT_FORMAT = 'agrobridge.catalog-reclassification.v2';

export const NOTHING_COMMITTED = 'No database changes were committed.';
export const CHANGES_COMMITTED =
  'CHANGES WERE COMMITTED. The database already holds the migrated values; they were NOT rolled back.';

export class CatalogReclassificationAbortError extends Error {
  readonly issues: string[];
  /** True only when the failure happened after the apply transaction committed. */
  readonly committed: boolean;

  constructor(issues: string[], options: { committed?: boolean } = {}) {
    const committed = options.committed ?? false;
    super(
      committed
        ? [
            CHANGES_COMMITTED,
            `Post-apply verification failed:\n- ${issues.join('\n- ')}`,
            'Investigate the listings above, then either re-run --verify with the audit file, or restore with --rollback --audit-file <the audit file written above> --confirm-database <name>.',
          ].join('\n')
        : `Catalog reclassification aborted:\n- ${issues.join('\n- ')}\n${NOTHING_COMMITTED}`,
    );
    this.name = 'CatalogReclassificationAbortError';
    this.issues = issues;
    this.committed = committed;
  }
}

export type DatabaseIdentity = {
  database: string;
  server: string;
  role: string;
};

/** What the connected server reports, not what DATABASE_URL claims. */
export async function loadDatabaseIdentity(sql: SqlClient): Promise<DatabaseIdentity> {
  const [row] = await sql.$queryRawUnsafe<
    Array<{ database: string; address: string | null; port: number | null; role: string }>
  >(
    `SELECT current_database() AS database,
            host(inet_server_addr()) AS address,
            inet_server_port() AS port,
            current_user AS role`,
  );
  return {
    database: row.database,
    server: row.address ? `${row.address}:${row.port ?? '?'}` : 'local socket',
    role: row.role,
  };
}

export function formatDatabaseIdentity(identity: DatabaseIdentity): string {
  return `Target database: ${identity.database} (server ${identity.server}, role ${identity.role})`;
}

export function assertDatabaseConfirmed(
  mode: 'apply' | 'rollback',
  identity: DatabaseIdentity,
  confirmDatabase: string | null | undefined,
): void {
  if (!confirmDatabase) {
    throw new CatalogReclassificationAbortError([
      `--${mode} needs --confirm-database ${identity.database} (the database name shown above)`,
    ]);
  }
  if (confirmDatabase !== identity.database) {
    throw new CatalogReclassificationAbortError([
      `--confirm-database ${confirmDatabase} does not match the connected database ${identity.database}`,
    ]);
  }
}

/** Fields that must be identical before and after the migration. */
export type PreservedFields = {
  ownerUserId: string;
  unit: string | null;
  priceFrom: string | null;
  priceCurrency: string | null;
  minQuantity: string | null;
  maxQuantity: string | null;
  currentStock: string | null;
  harvestStatus: string | null;
  preorderEnabled: boolean;
  isPublished: boolean;
  moderationStatus: string;
  updatedAt: string;
  imageCount: number;
  videoCount: number;
  certificateCount: number;
};

export type ListingSnapshot = PreservedFields & {
  id: string;
  category: string | null;
  attributes: Record<string, unknown>;
};

export type PlannedChange = {
  id: string;
  from: string;
  to: string;
  before: ListingSnapshot;
};

export type ReclassificationPlan = {
  changes: PlannedChange[];
  alreadyMigrated: string[];
  missingCategoryConfigs: string[];
  excluded: Array<{ id: string; category: string | null }>;
};

export type ReclassificationAudit = {
  format: typeof AUDIT_FORMAT;
  createdAt: string;
  createdCategoryConfigs: Array<{ id: string; enabled: boolean; sortOrder: number }>;
  listings: Array<{
    id: string;
    before: ListingSnapshot;
    after: { category: string };
  }>;
};

type SqlClient = {
  $queryRawUnsafe: <T = unknown>(query: string, ...values: unknown[]) => Promise<T>;
  $executeRawUnsafe: (query: string, ...values: unknown[]) => Promise<number>;
};

export type ReclassificationPrisma = SqlClient & {
  $transaction: <T>(fn: (tx: SqlClient) => Promise<T>) => Promise<T>;
};

type ListingRow = Omit<ListingSnapshot, 'updatedAt' | 'attributes'> & {
  updatedAt: Date | string;
  attributes: unknown;
};

const LISTING_SNAPSHOT_SQL = `
SELECT p.id,
       p.category,
       p.attributes,
       p."ownerUserId",
       p.unit,
       p."priceFrom"::text        AS "priceFrom",
       p."priceCurrency"::text    AS "priceCurrency",
       p."minQuantity"::text      AS "minQuantity",
       p."maxQuantity"::text      AS "maxQuantity",
       p."currentStock"::text     AS "currentStock",
       p."harvestStatus"::text    AS "harvestStatus",
       p."preorderEnabled",
       p."isPublished",
       p."moderationStatus"::text AS "moderationStatus",
       p."updatedAt",
       (SELECT COUNT(*) FROM product_images i WHERE i."productId" = p.id)::int       AS "imageCount",
       (SELECT COUNT(*) FROM product_videos v WHERE v."productId" = p.id)::int       AS "videoCount",
       (SELECT COUNT(*) FROM product_certificates c WHERE c."productId" = p.id)::int AS "certificateCount"
FROM "Product" p
WHERE p.id = ANY($1::text[])`;

function asAttributes(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === 'string') {
    try {
      return asAttributes(JSON.parse(value));
    } catch {
      return {};
    }
  }
  return {};
}

function toSnapshot(row: ListingRow): ListingSnapshot {
  return {
    ...row,
    attributes: asAttributes(row.attributes),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export async function loadListingSnapshots(
  sql: SqlClient,
  ids: readonly string[],
): Promise<Map<string, ListingSnapshot>> {
  const rows = await sql.$queryRawUnsafe<ListingRow[]>(LISTING_SNAPSHOT_SQL, [...ids]);
  return new Map(rows.map((row) => [row.id, toSnapshot(row)]));
}

async function loadCategoryConfigIds(sql: SqlClient): Promise<Set<string>> {
  const rows = await sql.$queryRawUnsafe<Array<{ id: string }>>('SELECT id FROM category_configs');
  return new Set(rows.map((row) => row.id));
}

export function validateApprovedList(
  approved: readonly ApprovedReclassification[] = APPROVED_LISTING_RECLASSIFICATIONS,
): void {
  const issues: string[] = [];
  const ids = new Set<string>();
  for (const row of approved) {
    if (ids.has(row.id)) issues.push(`duplicate approved listing id ${row.id}`);
    ids.add(row.id);
    if (!isProductCategory(row.from)) issues.push(`${row.id}: unknown source category ${row.from}`);
    if (!isProductCategory(row.to)) issues.push(`${row.id}: unknown target category ${row.to}`);
    if (EXCLUDED_LISTING_IDS.includes(row.id)) issues.push(`${row.id} is on the excluded list`);
  }
  if (issues.length > 0) throw new CatalogReclassificationAbortError(issues);
}

export function buildReclassificationPlan(args: {
  snapshots: Map<string, ListingSnapshot>;
  configIds: Set<string>;
  excluded?: Map<string, ListingSnapshot>;
  approved?: readonly ApprovedReclassification[];
}): ReclassificationPlan {
  const approved = args.approved ?? APPROVED_LISTING_RECLASSIFICATIONS;
  validateApprovedList(approved);

  const issues: string[] = [];
  const changes: PlannedChange[] = [];
  const alreadyMigrated: string[] = [];

  for (const row of approved) {
    const before = args.snapshots.get(row.id);
    if (!before) {
      issues.push(`listing ${row.id} not found`);
      continue;
    }
    if (before.category === row.to) {
      alreadyMigrated.push(row.id);
      continue;
    }
    if (before.category !== row.from) {
      issues.push(
        `listing ${row.id} has category ${before.category ?? 'null'}, expected ${row.from} (or ${row.to} if already migrated)`,
      );
      continue;
    }
    changes.push({ id: row.id, from: row.from, to: row.to, before });
  }

  if (issues.length > 0) throw new CatalogReclassificationAbortError(issues);

  return {
    changes,
    alreadyMigrated,
    missingCategoryConfigs: PRODUCT_CATEGORIES.filter((id) => !args.configIds.has(id)),
    excluded: EXCLUDED_LISTING_IDS.map((id) => ({
      id,
      category: args.excluded?.get(id)?.category ?? null,
    })),
  };
}

export function buildAudit(plan: ReclassificationPlan, now = new Date()): ReclassificationAudit {
  return {
    format: AUDIT_FORMAT,
    createdAt: now.toISOString(),
    createdCategoryConfigs: plan.missingCategoryConfigs.map((id) => ({
      id,
      enabled: true,
      sortOrder: PRODUCT_CATEGORIES.indexOf(id as never),
    })),
    listings: plan.changes.map((change) => ({
      id: change.id,
      before: change.before,
      after: { category: change.to },
    })),
  };
}

export async function applyReclassification(
  prisma: ReclassificationPrisma,
  plan: ReclassificationPlan,
  audit: ReclassificationAudit,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    for (const config of audit.createdCategoryConfigs) {
      await tx.$executeRawUnsafe(
        `INSERT INTO category_configs (id, enabled, "sortOrder", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, NOW(), NOW())
         ON CONFLICT (id) DO NOTHING`,
        config.id,
        config.enabled,
        config.sortOrder,
      );
    }

    for (const change of plan.changes) {
      const updated = await tx.$executeRawUnsafe(
        `UPDATE "Product"
         SET category = $2
         WHERE id = $1 AND category IS NOT DISTINCT FROM $3`,
        change.id,
        change.to,
        change.before.category,
      );
      if (updated !== 1) {
        throw new CatalogReclassificationAbortError([
          `listing ${change.id} changed while migrating (expected category ${change.before.category}); transaction rolled back`,
        ]);
      }
    }
  });
}

export type VerificationResult = { ok: boolean; problems: string[]; checked: number };

const PRESERVED_KEYS: Array<keyof PreservedFields> = [
  'ownerUserId',
  'unit',
  'priceFrom',
  'priceCurrency',
  'minQuantity',
  'maxQuantity',
  'currentStock',
  'harvestStatus',
  'preorderEnabled',
  'isPublished',
  'moderationStatus',
  'updatedAt',
  'imageCount',
  'videoCount',
  'certificateCount',
];

/**
 * Read-only. Checks the approved listings are in their target category, category
 * configs exist, and — when an audit is given — that no preserved field or
 * attribute changed.
 */
export async function verifyReclassification(
  sql: SqlClient,
  audit?: ReclassificationAudit | null,
): Promise<VerificationResult> {
  const problems: string[] = [];
  const snapshots = await loadListingSnapshots(
    sql,
    APPROVED_LISTING_RECLASSIFICATIONS.map((row) => row.id),
  );
  for (const row of APPROVED_LISTING_RECLASSIFICATIONS) {
    const current = snapshots.get(row.id);
    if (!current) {
      problems.push(`listing ${row.id} not found`);
      continue;
    }
    if (current.category !== row.to) {
      problems.push(
        `listing ${row.id} category is ${current.category ?? 'null'}, expected ${row.to}`,
      );
    }
  }

  const configIds = await loadCategoryConfigIds(sql);
  const missing = PRODUCT_CATEGORIES.filter((id) => !configIds.has(id));
  if (missing.length > 0) problems.push(`category_configs rows missing: ${missing.join(', ')}`);

  for (const entry of audit?.listings ?? []) {
    const current = snapshots.get(entry.id);
    if (!current) continue;
    for (const key of PRESERVED_KEYS) {
      if (current[key] !== entry.before[key]) {
        problems.push(
          `listing ${entry.id} ${key} changed: ${String(entry.before[key])} → ${String(current[key])}`,
        );
      }
    }
    if (
      JSON.stringify(sortKeys(current.attributes)) !==
      JSON.stringify(sortKeys(entry.before.attributes))
    ) {
      problems.push(`listing ${entry.id} attributes changed`);
    }
  }

  return {
    ok: problems.length === 0,
    problems,
    checked: APPROVED_LISTING_RECLASSIFICATIONS.length,
  };
}

function sortKeys(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
}

export type RollbackResult = {
  restored: string[];
  alreadyRestored: string[];
  skipped: string[];
  removedConfigs: string[];
};

/**
 * Restores the category from an audit snapshot. A listing is only restored
 * while it still holds the migrated category; anything a seller changed since
 * is reported and left alone. Config rows created by the migration are removed
 * only if still unchanged.
 */
export async function rollbackReclassification(
  prisma: ReclassificationPrisma,
  audit: ReclassificationAudit,
): Promise<RollbackResult> {
  if (audit.format !== AUDIT_FORMAT) {
    throw new CatalogReclassificationAbortError([
      `unsupported audit format ${String(audit.format)}`,
    ]);
  }
  const approvedIds = new Set(APPROVED_LISTING_RECLASSIFICATIONS.map((row) => row.id));
  const foreign = audit.listings.filter((entry) => !approvedIds.has(entry.id));
  if (foreign.length > 0) {
    throw new CatalogReclassificationAbortError([
      `audit lists non-approved listings: ${foreign.map((entry) => entry.id).join(', ')}`,
    ]);
  }

  return prisma.$transaction(async (tx) => {
    const result: RollbackResult = {
      restored: [],
      alreadyRestored: [],
      skipped: [],
      removedConfigs: [],
    };
    for (const entry of audit.listings) {
      const updated = await tx.$executeRawUnsafe(
        `UPDATE "Product"
         SET category = $2
         WHERE id = $1 AND category = $3`,
        entry.id,
        entry.before.category,
        entry.after.category,
      );
      if (updated === 1) {
        result.restored.push(entry.id);
        continue;
      }
      const unchanged = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM "Product" WHERE id = $1 AND category IS NOT DISTINCT FROM $2`,
        entry.id,
        entry.before.category,
      );
      (unchanged.length === 1 ? result.alreadyRestored : result.skipped).push(entry.id);
    }
    for (const config of audit.createdCategoryConfigs) {
      const removed = await tx.$executeRawUnsafe(
        `DELETE FROM category_configs WHERE id = $1 AND enabled = $2 AND "sortOrder" = $3`,
        config.id,
        config.enabled,
        config.sortOrder,
      );
      if (removed === 1) result.removedConfigs.push(config.id);
    }
    return result;
  });
}

function describeSnapshot(snapshot: ListingSnapshot): string {
  return [
    `category=${snapshot.category ?? 'null'}`,
    `attributes=${JSON.stringify(snapshot.attributes)}`,
    `unit=${snapshot.unit ?? 'null'}`,
    `harvestStatus=${snapshot.harvestStatus ?? 'null'}`,
    `preorder=${snapshot.preorderEnabled}`,
    `published=${snapshot.isPublished}`,
    `moderation=${snapshot.moderationStatus}`,
    `updatedAt=${snapshot.updatedAt}`,
    `media=${snapshot.imageCount} photos/${snapshot.videoCount} videos/${snapshot.certificateCount} certificates`,
  ].join(', ');
}

/**
 * Whether a stored pre-order stays shown after this script moves a listing
 * into `category`. A supply pre-order is shown only once the seller has turned
 * it on for that exact category, and a category change never carries that
 * confirmation over, so a moved pre-order stays shown only outside supplies.
 * The same holds before supply pre-orders exist, when supplies hide them all.
 */
export function preorderShownInCategory(category: string): boolean {
  return !isSupplyCategory(category);
}

/** Moved listings whose pre-order the target category would hide. */
export function preorderPreflightIssues(
  plan: ReclassificationPlan,
  preorderShown: (category: string) => boolean = preorderShownInCategory,
): string[] {
  return plan.changes
    .filter((change) => change.before.preorderEnabled && !preorderShown(change.to))
    .map(
      (change) =>
        `listing ${change.id} has pre-order enabled, but this build hides pre-order in ${change.to}; deploy pre-order support for every category first`,
    );
}

export function formatPlan(plan: ReclassificationPlan): string {
  const lines = [
    'Catalog reclassification plan',
    `Listings to change: ${plan.changes.length}`,
    `Already migrated: ${plan.alreadyMigrated.length}`,
    `category_configs rows to create: ${plan.missingCategoryConfigs.length}${
      plan.missingCategoryConfigs.length ? ` (${plan.missingCategoryConfigs.join(', ')})` : ''
    }`,
  ];
  for (const change of plan.changes) {
    lines.push(
      '',
      `- ${change.id}: ${change.before.category ?? 'null'} → ${change.to}`,
      `  before: ${describeSnapshot(change.before)}`,
    );
    if (
      change.before.harvestStatus &&
      !isHarvestStatusAllowedForCategory(change.before.harvestStatus, change.to)
    ) {
      lines.push(
        `  WARNING: harvestStatus ${change.before.harvestStatus} is not offered for ${change.to}; it is kept as is, and the seller must pick another status when next editing the status or category.`,
      );
    }
  }
  if (plan.alreadyMigrated.length > 0) {
    lines.push('', `Already in target state: ${plan.alreadyMigrated.join(', ')}`);
  }
  lines.push('', 'Held back (not written):');
  for (const row of plan.excluded) {
    lines.push(`- ${row.id}: ${row.category ?? 'not found'}`);
  }
  return lines.join('\n');
}

export async function runCatalogReclassification(options: {
  prisma: ReclassificationPrisma;
  mode: 'dry-run' | 'apply' | 'verify' | 'rollback';
  audit?: ReclassificationAudit | null;
  saveAudit?: (audit: ReclassificationAudit) => void;
  /** Overrides the pre-order support check (tests). */
  preorderShown?: (category: string) => boolean;
  /** Must equal the connected database name for `apply` and `rollback`. */
  confirmDatabase?: string | null;
  log?: (line: string) => void;
  now?: Date;
}): Promise<unknown> {
  const log = options.log ?? console.log;
  const { prisma, mode } = options;

  const identity = await loadDatabaseIdentity(prisma);
  log(formatDatabaseIdentity(identity));
  if (mode === 'apply' || mode === 'rollback') {
    assertDatabaseConfirmed(mode, identity, options.confirmDatabase);
  }

  if (mode === 'verify') {
    const result = await verifyReclassification(prisma, options.audit);
    if (!result.ok) throw new CatalogReclassificationAbortError(result.problems);
    log(`Verification passed for ${result.checked} listings.`);
    return result;
  }

  if (mode === 'rollback') {
    if (!options.audit) {
      throw new CatalogReclassificationAbortError(['--rollback needs --audit-file <path>']);
    }
    const result = await rollbackReclassification(prisma, options.audit);
    log(
      [
        `restored = ${result.restored.length} (${result.restored.join(', ')})`,
        `already restored = ${result.alreadyRestored.length} (${result.alreadyRestored.join(', ')})`,
        `skipped (changed since migration) = ${result.skipped.length} (${result.skipped.join(', ')})`,
        `category_configs removed = ${result.removedConfigs.length}`,
      ].join('\n'),
    );
    return result;
  }

  const ids = APPROVED_LISTING_RECLASSIFICATIONS.map((row) => row.id);
  const [snapshots, excluded, configIds] = await Promise.all([
    loadListingSnapshots(prisma, ids),
    loadListingSnapshots(prisma, EXCLUDED_LISTING_IDS),
    loadCategoryConfigIds(prisma),
  ]);
  const plan = buildReclassificationPlan({ snapshots, configIds, excluded });
  log(formatPlan(plan));
  const preflight = preorderPreflightIssues(plan, options.preorderShown);
  log(
    preflight.length === 0
      ? '\nPre-flight: every moved listing keeps its pre-order.'
      : `\nPRE-FLIGHT FAILED (--apply will refuse to run):\n- ${preflight.join('\n- ')}`,
  );

  if (mode === 'dry-run') {
    log(`\n${DRY_RUN_FOOTER}`);
    return plan;
  }

  if (preflight.length > 0) throw new CatalogReclassificationAbortError(preflight);

  if (plan.changes.length === 0 && plan.missingCategoryConfigs.length === 0) {
    log('\nNothing to apply; already migrated.');
    return plan;
  }
  if (!options.saveAudit) {
    throw new CatalogReclassificationAbortError(['--apply needs an audit file location']);
  }
  const audit = buildAudit(plan, options.now);
  options.saveAudit(audit);
  await applyReclassification(prisma, plan, audit);
  log(
    [
      '',
      'Apply transaction COMMITTED.',
      `updated listings = ${plan.changes.length}`,
      `created category_configs = ${audit.createdCategoryConfigs.length}`,
    ].join('\n'),
  );
  let verification: VerificationResult;
  try {
    verification = await verifyReclassification(prisma, audit);
  } catch (error) {
    throw new CatalogReclassificationAbortError(
      [`verification could not run: ${error instanceof Error ? error.message : String(error)}`],
      { committed: true },
    );
  }
  if (!verification.ok) {
    throw new CatalogReclassificationAbortError(verification.problems, { committed: true });
  }
  log('verification passed');
  return plan;
}
