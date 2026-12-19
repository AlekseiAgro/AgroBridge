import {
  APPROVED_LISTING_RECLASSIFICATIONS,
  CHANGES_COMMITTED,
  CatalogReclassificationAbortError,
  DRY_RUN_FOOTER,
  EXCLUDED_LISTING_IDS,
  NOTHING_COMMITTED,
  ReclassificationAudit,
  ReclassificationPrisma,
  preorderShownInCategory,
  runCatalogReclassification,
  validateApprovedList,
} from './reclassify-listings';
import { PRODUCT_CATEGORIES } from '@agrobridge/shared';

type Row = {
  id: string;
  category: string | null;
  attributes: Record<string, unknown>;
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
  updatedAt: Date;
  imageCount: number;
  videoCount: number;
  certificateCount: number;
};

type Config = { id: string; enabled: boolean; sortOrder: number };

const DB = 'agrobridge_throwaway';

/** In-memory stand-in for the handful of SQL statements the migration issues. */
function fakeDatabase(rows: Row[], configs: Config[]) {
  const products = new Map(rows.map((row) => [row.id, structuredClone(row)]));
  const categoryConfigs = new Map(configs.map((config) => [config.id, { ...config }]));
  const writes: Array<{ sql: string; values: unknown[] }> = [];

  const client = {
    async $queryRawUnsafe(sql: string, ...values: unknown[]) {
      if (sql.includes('FROM "Product" p')) {
        const ids = values[0] as string[];
        return ids.flatMap((id) => (products.has(id) ? [structuredClone(products.get(id))] : []));
      }
      if (sql.includes('current_database()')) {
        return [{ database: DB, address: '127.0.0.1', port: 5432, role: 'migration_test' }];
      }
      if (sql.includes('FROM category_configs')) {
        return [...categoryConfigs.keys()].map((id) => ({ id }));
      }
      if (sql.includes('SELECT id FROM "Product"')) {
        const [id, category] = values as [string, string];
        const row = products.get(id);
        return row && row.category === category ? [{ id }] : [];
      }
      throw new Error(`unexpected query: ${sql}`);
    },
    async $executeRawUnsafe(sql: string, ...values: unknown[]) {
      writes.push({ sql, values });
      if (sql.includes('INSERT INTO category_configs')) {
        const [id, enabled, sortOrder] = values as [string, boolean, number];
        if (categoryConfigs.has(id)) return 0;
        categoryConfigs.set(id, { id, enabled, sortOrder });
        return 1;
      }
      if (sql.includes('UPDATE "Product"')) {
        if (sql.includes('attributes')) throw new Error(`attributes must not be written: ${sql}`);
        const [id, to, expected] = values as [string, string, string];
        const row = products.get(id);
        if (!row || row.category !== expected) return 0;
        row.category = to;
        return 1;
      }
      if (sql.includes('DELETE FROM category_configs')) {
        const [id, enabled, sortOrder] = values as [string, boolean, number];
        const config = categoryConfigs.get(id);
        if (!config || config.enabled !== enabled || config.sortOrder !== sortOrder) return 0;
        categoryConfigs.delete(id);
        return 1;
      }
      throw new Error(`unexpected statement: ${sql}`);
    },
  };

  const prisma: ReclassificationPrisma = {
    $queryRawUnsafe: client.$queryRawUnsafe as ReclassificationPrisma['$queryRawUnsafe'],
    $executeRawUnsafe: client.$executeRawUnsafe,
    async $transaction(fn) {
      const productsBefore = structuredClone([...products]);
      const configsBefore = structuredClone([...categoryConfigs]);
      try {
        return await fn(prisma);
      } catch (error) {
        products.clear();
        productsBefore.forEach(([id, row]) => products.set(id, row));
        categoryConfigs.clear();
        configsBefore.forEach(([id, config]) => categoryConfigs.set(id, config));
        throw error;
      }
    },
  };

  return { prisma, products, categoryConfigs, writes };
}

function listing(id: string, category: string, overrides: Partial<Row> = {}): Row {
  return {
    id,
    category,
    attributes: {},
    ownerUserId: `owner-${id}`,
    unit: 'piece',
    priceFrom: '1.50',
    priceCurrency: 'GEL',
    minQuantity: null,
    maxQuantity: null,
    currentStock: '10',
    harvestStatus: null,
    preorderEnabled: false,
    isPublished: true,
    moderationStatus: 'approved',
    updatedAt: new Date('2026-03-01T10:00:00.000Z'),
    imageCount: 1,
    videoCount: 0,
    certificateCount: 0,
    ...overrides,
  };
}

const ORGANIC_VEGETABLES = 'cmsdawx8y007zp5249lcpyxqn';
const ORGANIC_HONEY = 'cmsdawx9x0089p524j84r6e2i';

function productionLikeRows(): Row[] {
  return [
    ...APPROVED_LISTING_RECLASSIFICATIONS.map((row) =>
      listing(row.id, row.from, {
        attributes:
          row.id === ORGANIC_VEGETABLES
            ? { varietyDetail: 'seasonal' }
            : row.id === ORGANIC_HONEY
              ? { organic: true, fresh: false }
              : {},
      }),
    ),
    listing('cmwfc36dq00k1qr01pdq8nutf', 'fruits'),
    listing('cmweo5l1h00isqr016waqg7bf', 'fruits'),
    listing('cmuy1chhc00gulj01155qy0g1', 'vegetables'),
    listing('cmxkmibyi01hoqr01sqdglmf8', 'vegetables'),
    listing('unpublished-other', 'other', { isPublished: false, moderationStatus: 'draft' }),
  ];
}

const existingConfigs: Config[] = [
  { id: 'fruits', enabled: true, sortOrder: 0 },
  { id: 'wine', enabled: false, sortOrder: 4 },
  { id: 'other', enabled: true, sortOrder: 13 },
];

const AGROPERLITE = 'cmwk9z8z700i2qr015aralfxr';
const NETS = 'cmxhqguwe01g8qr016afb8mr5';

/** Pre-order support as shipped with availability profiles: shown in every category. */
const preorderEverywhere = () => true;

async function applyFresh() {
  const db = fakeDatabase(productionLikeRows(), existingConfigs);
  let audit: ReclassificationAudit | null = null;
  await runCatalogReclassification({
    prisma: db.prisma,
    mode: 'apply',
    confirmDatabase: DB,
    preorderShown: preorderEverywhere,
    saveAudit: (snapshot) => {
      audit = structuredClone(snapshot);
    },
    log: () => undefined,
    now: new Date('2026-12-16T00:00:00.000Z'),
  });
  return { ...db, audit: audit as unknown as ReclassificationAudit };
}

describe('catalog reclassification migration', () => {
  it('approves exactly the 7 agreed listings and never the held-back ones', () => {
    expect(APPROVED_LISTING_RECLASSIFICATIONS.map((row) => [row.id, row.from, row.to])).toEqual([
      ['cmxhqguwe01g8qr016afb8mr5', 'other', 'packaging'],
      ['cmxfvqiax01dvqr01z1oq95w3', 'other', 'eggs'],
      ['cmx516yeg00wuqr01xd7lb8v7', 'other', 'seeds'],
      ['cmwpd4c9m00n1qr01o79wq1ae', 'other', 'preserves'],
      ['cmwk9z8z700i2qr015aralfxr', 'other', 'growingSubstrates'],
      ['cmsdawx9x0089p524j84r6e2i', 'organic', 'honey'],
      ['cmsdawx8y007zp5249lcpyxqn', 'organic', 'vegetables'],
    ]);
    for (const row of APPROVED_LISTING_RECLASSIFICATIONS) {
      expect(Object.keys(row).sort()).toEqual(['from', 'id', 'to']);
    }
    expect(validateApprovedList).not.toThrow();
    expect(() =>
      validateApprovedList([{ id: EXCLUDED_LISTING_IDS[0], from: 'fruits', to: 'driedFruit' }]),
    ).toThrow(CatalogReclassificationAbortError);
  });

  it('dry run reads only and prints the plan', async () => {
    const db = fakeDatabase(productionLikeRows(), existingConfigs);
    const lines: string[] = [];
    await runCatalogReclassification({
      prisma: db.prisma,
      mode: 'dry-run',
      log: (l) => lines.push(l),
    });

    expect(db.writes).toEqual([]);
    const output = lines.join('\n');
    expect(output).toContain('Listings to change: 7');
    expect(output).toContain(DRY_RUN_FOOTER);
    expect(output).toContain('cmsdawx8y007zp5249lcpyxqn: organic → vegetables');
  });

  it('apply changes only the category of the 7 listings', async () => {
    const before = fakeDatabase(productionLikeRows(), existingConfigs).products;
    const { products, writes, categoryConfigs, audit } = await applyFresh();

    const productWrites = writes.filter((write) => write.sql.includes('"Product"'));
    expect(productWrites.map((write) => write.values[0])).toEqual(
      APPROVED_LISTING_RECLASSIFICATIONS.map((row) => row.id),
    );
    for (const write of productWrites) {
      expect(write.sql).toMatch(/WHERE id = \$1 AND category IS NOT DISTINCT FROM \$3/);
      expect(write.sql).not.toMatch(
        /updatedAt|unit|price|isPublished|moderation|owner|attributes|preorder/i,
      );
    }

    for (const row of APPROVED_LISTING_RECLASSIFICATIONS) {
      const after = products.get(row.id)!;
      const { category: _c, ...preserved } = before.get(row.id)!;
      expect(after.category).toBe(row.to);
      expect(after).toMatchObject(preserved);
    }
    expect(products.get(ORGANIC_VEGETABLES)!.attributes).toEqual({ varietyDetail: 'seasonal' });
    expect(products.get(ORGANIC_HONEY)!.attributes).toEqual({ organic: true, fresh: false });

    for (const id of [...EXCLUDED_LISTING_IDS, 'unpublished-other']) {
      expect(products.get(id)).toEqual(before.get(id));
    }

    expect(categoryConfigs.get('wine')).toEqual({ id: 'wine', enabled: false, sortOrder: 4 });
    expect([...categoryConfigs.keys()].sort()).toEqual([...PRODUCT_CATEGORIES].sort());
    expect(audit.listings).toHaveLength(7);
    expect(audit.createdCategoryConfigs.map((config) => config.id)).not.toContain('wine');
  });

  it('is idempotent: a second apply writes nothing and saves no audit', async () => {
    const { prisma } = await applyFresh();
    const db2Writes: unknown[] = [];
    const wrapped: ReclassificationPrisma = {
      ...prisma,
      $executeRawUnsafe: async (sql, ...values) => {
        db2Writes.push(sql);
        return prisma.$executeRawUnsafe(sql, ...values);
      },
    };
    const saveAudit = jest.fn();
    const lines: string[] = [];
    await runCatalogReclassification({
      prisma: wrapped,
      mode: 'apply',
      confirmDatabase: DB,
      saveAudit,
      log: (l) => lines.push(l),
    });

    expect(db2Writes).toEqual([]);
    expect(saveAudit).not.toHaveBeenCalled();
    expect(lines.join('\n')).toContain('Already migrated: 7');
  });

  it('aborts without writing when a listing has an unexpected category or is missing', async () => {
    const rows = productionLikeRows();
    rows.find((row) => row.id === 'cmxfvqiax01dvqr01z1oq95w3')!.category = 'fruits';
    const db = fakeDatabase(
      rows.filter((row) => row.id !== 'cmwpd4c9m00n1qr01o79wq1ae'),
      existingConfigs,
    );
    const saveAudit = jest.fn();

    await expect(
      runCatalogReclassification({
        prisma: db.prisma,
        mode: 'apply',
        confirmDatabase: DB,
        saveAudit,
        log: () => undefined,
      }),
    ).rejects.toMatchObject({
      issues: [
        expect.stringContaining('cmxfvqiax01dvqr01z1oq95w3 has category fruits'),
        'listing cmwpd4c9m00n1qr01o79wq1ae not found',
      ],
    });
    expect(db.writes).toEqual([]);
    expect(saveAudit).not.toHaveBeenCalled();
  });

  it('rolls the whole transaction back when a row changes mid-run', async () => {
    const db = fakeDatabase(productionLikeRows(), existingConfigs);
    const before = structuredClone([...db.products]);
    const racing: ReclassificationPrisma = {
      ...db.prisma,
      $transaction: (fn) =>
        db.prisma.$transaction(async (tx) => {
          db.products.get(ORGANIC_HONEY)!.category = 'spices';
          return fn(tx);
        }),
    };

    await expect(
      runCatalogReclassification({
        prisma: racing,
        mode: 'apply',
        confirmDatabase: DB,
        saveAudit: () => undefined,
        log: () => undefined,
      }),
    ).rejects.toBeInstanceOf(CatalogReclassificationAbortError);
    expect([...db.products]).toEqual(before);
    expect(db.categoryConfigs.size).toBe(existingConfigs.length);
  });

  it('refuses to write when the audit snapshot cannot be saved', async () => {
    const db = fakeDatabase(productionLikeRows(), existingConfigs);
    await expect(
      runCatalogReclassification({
        prisma: db.prisma,
        mode: 'apply',
        confirmDatabase: DB,
        saveAudit: () => {
          throw new Error('EEXIST');
        },
        log: () => undefined,
      }),
    ).rejects.toThrow('EEXIST');
    expect(db.writes).toEqual([]);
  });

  it('verify passes after apply and reports later changes to preserved fields', async () => {
    const { prisma, products, audit } = await applyFresh();
    await expect(
      runCatalogReclassification({ prisma, mode: 'verify', audit, log: () => undefined }),
    ).resolves.toMatchObject({ ok: true, checked: 7 });

    products.get('cmxfvqiax01dvqr01z1oq95w3')!.priceFrom = '0.45';
    products.get(ORGANIC_VEGETABLES)!.updatedAt = new Date('2026-12-17T00:00:00.000Z');
    await expect(
      runCatalogReclassification({ prisma, mode: 'verify', audit, log: () => undefined }),
    ).rejects.toMatchObject({
      issues: [
        'listing cmxfvqiax01dvqr01z1oq95w3 priceFrom changed: 1.50 → 0.45',
        'listing cmsdawx8y007zp5249lcpyxqn updatedAt changed: 2026-03-01T10:00:00.000Z → 2026-12-17T00:00:00.000Z',
      ],
    });
  });

  it('rollback restores untouched rows only and is safe to repeat', async () => {
    const original = fakeDatabase(productionLikeRows(), existingConfigs).products;
    const { prisma, products, categoryConfigs, audit } = await applyFresh();
    products.get('cmx516yeg00wuqr01xd7lb8v7')!.category = 'grains';
    categoryConfigs.get('bayLeaf')!.enabled = false;

    const first = await runCatalogReclassification({
      prisma,
      mode: 'rollback',
      confirmDatabase: DB,
      audit,
      log: () => undefined,
    });
    expect(first).toMatchObject({
      skipped: ['cmx516yeg00wuqr01xd7lb8v7'],
      alreadyRestored: [],
    });
    expect((first as { restored: string[] }).restored).toHaveLength(6);
    expect(products.get(ORGANIC_VEGETABLES)).toEqual(original.get(ORGANIC_VEGETABLES));
    expect(products.get('cmx516yeg00wuqr01xd7lb8v7')!.category).toBe('grains');
    expect([...categoryConfigs.keys()].sort()).toEqual(['bayLeaf', 'fruits', 'other', 'wine']);

    const second = await runCatalogReclassification({
      prisma,
      mode: 'rollback',
      confirmDatabase: DB,
      audit,
      log: () => undefined,
    });
    expect(second).toMatchObject({ restored: [], skipped: ['cmx516yeg00wuqr01xd7lb8v7'] });
    expect((second as { alreadyRestored: string[] }).alreadyRestored).toHaveLength(6);
  });

  it('rollback rejects an audit that names non-approved listings', async () => {
    const { prisma, audit } = await applyFresh();
    const tampered = structuredClone(audit);
    tampered.listings[0].id = EXCLUDED_LISTING_IDS[0];
    await expect(
      runCatalogReclassification({
        prisma,
        mode: 'rollback',
        confirmDatabase: DB,
        audit: tampered,
        log: () => undefined,
      }),
    ).rejects.toBeInstanceOf(CatalogReclassificationAbortError);
  });

  it('prints the connected database in every mode', async () => {
    const db = fakeDatabase(productionLikeRows(), existingConfigs);
    const lines: string[] = [];
    await runCatalogReclassification({
      prisma: db.prisma,
      mode: 'dry-run',
      log: (l) => lines.push(l),
    });
    expect(lines[0]).toBe(`Target database: ${DB} (server 127.0.0.1:5432, role migration_test)`);
  });

  it.each(['apply', 'rollback'] as const)(
    '%s refuses to run without a matching --confirm-database, before reading or writing',
    async (mode) => {
      const { audit } = await applyFresh();
      for (const confirmDatabase of [undefined, null, '', 'agrobridge_production']) {
        const db = fakeDatabase(productionLikeRows(), existingConfigs);
        const saveAudit = jest.fn();
        const error = await runCatalogReclassification({
          prisma: db.prisma,
          mode,
          audit,
          confirmDatabase,
          saveAudit,
          log: () => undefined,
        }).catch((caught: unknown) => caught);
        expect(error).toBeInstanceOf(CatalogReclassificationAbortError);
        expect((error as CatalogReclassificationAbortError).committed).toBe(false);
        expect((error as Error).message).toContain(DB);
        expect((error as Error).message).toContain(NOTHING_COMMITTED);
        expect(db.writes).toEqual([]);
        expect(saveAudit).not.toHaveBeenCalled();
      }
    },
  );

  it('says nothing was committed when the apply transaction rolls back', async () => {
    const db = fakeDatabase(productionLikeRows(), existingConfigs);
    const racing: ReclassificationPrisma = {
      ...db.prisma,
      $transaction: (fn) =>
        db.prisma.$transaction(async (tx) => {
          db.products.get(ORGANIC_HONEY)!.category = 'spices';
          return fn(tx);
        }),
    };
    const error = await runCatalogReclassification({
      prisma: racing,
      mode: 'apply',
      confirmDatabase: DB,
      saveAudit: () => undefined,
      log: () => undefined,
    }).catch((caught: unknown) => caught);
    expect((error as CatalogReclassificationAbortError).committed).toBe(false);
    expect((error as Error).message).toContain(NOTHING_COMMITTED);
    expect((error as Error).message).not.toContain(CHANGES_COMMITTED);
  });

  it('says changes were committed when verification fails after apply', async () => {
    const db = fakeDatabase(productionLikeRows(), existingConfigs);
    const sellerEditsDuringApply: ReclassificationPrisma = {
      ...db.prisma,
      $transaction: async (fn) => {
        const result = await db.prisma.$transaction(fn);
        db.products.get('cmxfvqiax01dvqr01z1oq95w3')!.priceFrom = '0.45';
        return result;
      },
    };
    const lines: string[] = [];
    const error = await runCatalogReclassification({
      prisma: sellerEditsDuringApply,
      mode: 'apply',
      confirmDatabase: DB,
      saveAudit: () => undefined,
      log: (l) => lines.push(l),
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(CatalogReclassificationAbortError);
    expect((error as CatalogReclassificationAbortError).committed).toBe(true);
    const message = (error as Error).message;
    expect(message.startsWith(CHANGES_COMMITTED)).toBe(true);
    expect(message).toContain('priceFrom changed: 1.50 → 0.45');
    expect(message).toContain('--rollback');
    expect(message).not.toContain(NOTHING_COMMITTED);
    expect(lines.join('\n')).toContain('Apply transaction COMMITTED.');
    expect(lines.join('\n')).not.toContain('verification passed');
    expect(db.products.get('cmxfvqiax01dvqr01z1oq95w3')!.category).toBe('eggs');
  });

  it('says changes were committed when verification itself errors after apply', async () => {
    const db = fakeDatabase(productionLikeRows(), existingConfigs);
    let committed = false;
    const flaky: ReclassificationPrisma = {
      ...db.prisma,
      $queryRawUnsafe: (async (sql: string, ...values: unknown[]) => {
        if (committed && sql.includes('FROM "Product" p')) throw new Error('connection reset');
        return db.prisma.$queryRawUnsafe(sql, ...values);
      }) as ReclassificationPrisma['$queryRawUnsafe'],
      $transaction: async (fn) => {
        const result = await db.prisma.$transaction(fn);
        committed = true;
        return result;
      },
    };
    const error = await runCatalogReclassification({
      prisma: flaky,
      mode: 'apply',
      confirmDatabase: DB,
      saveAudit: () => undefined,
      log: () => undefined,
    }).catch((caught: unknown) => caught);
    expect((error as CatalogReclassificationAbortError).committed).toBe(true);
    expect((error as Error).message).toContain('verification could not run: connection reset');
  });

  it('warns in the plan when a kept status is not offered for the target category', async () => {
    const rows = productionLikeRows();
    rows.find((row) => row.id === 'cmx516yeg00wuqr01xd7lb8v7')!.harvestStatus = 'growing';
    rows.find((row) => row.id === 'cmxfvqiax01dvqr01z1oq95w3')!.harvestStatus = 'growing';
    const db = fakeDatabase(rows, existingConfigs);
    const lines: string[] = [];
    await runCatalogReclassification({
      prisma: db.prisma,
      mode: 'dry-run',
      log: (l) => lines.push(l),
    });
    const output = lines.join('\n');
    expect(output).toContain(
      'WARNING: harvestStatus growing is not offered for seeds; it is kept as is',
    );
    expect(output).toContain(
      'WARNING: harvestStatus growing is not offered for eggs; it is kept as is',
    );
    expect(output).toContain('harvestStatus=growing');
    expect(db.writes).toEqual([]);
  });

  describe('pre-order pre-flight', () => {
    const hideInSupplies = (category: string) =>
      !['packaging', 'growingSubstrates', 'seeds'].includes(category);

    function rowsWithPreorder() {
      const rows = productionLikeRows();
      for (const id of [AGROPERLITE, NETS]) {
        rows.find((row) => row.id === id)!.preorderEnabled = true;
      }
      return rows;
    }

    it('keeps a moved pre-order shown only outside supply categories', () => {
      for (const category of ['fruits', 'honey', 'other', 'nuts']) {
        expect(preorderShownInCategory(category)).toBe(true);
      }
      for (const category of ['packaging', 'growingSubstrates', 'seeds', 'fertilizers']) {
        expect(preorderShownInCategory(category)).toBe(false);
      }
    });

    it('fails pre-flight by default when a moved listing has a pre-order, since supplies need a new confirmation', async () => {
      const db = fakeDatabase(rowsWithPreorder(), existingConfigs);
      const lines: string[] = [];
      await runCatalogReclassification({
        prisma: db.prisma,
        mode: 'dry-run',
        log: (l) => lines.push(l),
      });
      const output = lines.join('\n');
      expect(output).toContain('PRE-FLIGHT FAILED');
      expect(output).toContain(`listing ${AGROPERLITE} has pre-order enabled`);
      expect(output).toContain(`listing ${NETS} has pre-order enabled`);
      expect(db.writes).toEqual([]);
    });

    it('uses the build rule by default and fails pre-flight exactly when it hides a moved pre-order', async () => {
      const db = fakeDatabase(rowsWithPreorder(), existingConfigs);
      const lines: string[] = [];
      await runCatalogReclassification({
        prisma: db.prisma,
        mode: 'dry-run',
        log: (l) => lines.push(l),
      });
      const hidden = ['growingSubstrates', 'packaging'].some(
        (category) => !preorderShownInCategory(category),
      );
      expect(lines.join('\n').includes('PRE-FLIGHT FAILED')).toBe(hidden);
      expect(db.writes).toEqual([]);
    });

    it('reports in the dry run when the build would hide a moved pre-order', async () => {
      const db = fakeDatabase(rowsWithPreorder(), existingConfigs);
      const lines: string[] = [];
      await runCatalogReclassification({
        prisma: db.prisma,
        mode: 'dry-run',
        preorderShown: hideInSupplies,
        log: (l) => lines.push(l),
      });
      const output = lines.join('\n');
      expect(output).toContain('PRE-FLIGHT FAILED');
      expect(output).toContain(`listing ${AGROPERLITE} has pre-order enabled`);
      expect(output).toContain(`listing ${NETS} has pre-order enabled`);
      expect(output).toContain('preorder=true');
      expect(db.writes).toEqual([]);
    });

    it('refuses to apply, writing nothing and saving no audit', async () => {
      const db = fakeDatabase(rowsWithPreorder(), existingConfigs);
      const saveAudit = jest.fn();
      await expect(
        runCatalogReclassification({
          prisma: db.prisma,
          mode: 'apply',
          confirmDatabase: DB,
          preorderShown: hideInSupplies,
          saveAudit,
          log: () => undefined,
        }),
      ).rejects.toMatchObject({
        issues: [
          expect.stringContaining(`listing ${NETS} has pre-order enabled`),
          expect.stringContaining(`listing ${AGROPERLITE} has pre-order enabled`),
        ],
      });
      expect(db.writes).toEqual([]);
      expect(saveAudit).not.toHaveBeenCalled();
    });

    it('applies once pre-order is supported everywhere and keeps the pre-order flag', async () => {
      const db = fakeDatabase(rowsWithPreorder(), existingConfigs);
      const lines: string[] = [];
      let audit: ReclassificationAudit | null = null;
      await runCatalogReclassification({
        prisma: db.prisma,
        mode: 'apply',
        confirmDatabase: DB,
        preorderShown: preorderEverywhere,
        saveAudit: (snapshot) => {
          audit = structuredClone(snapshot);
        },
        log: (l) => lines.push(l),
      });
      expect(lines.join('\n')).toContain('Pre-flight: every moved listing keeps its pre-order.');
      expect(db.products.get(AGROPERLITE)).toMatchObject({
        category: 'growingSubstrates',
        preorderEnabled: true,
      });
      expect(db.products.get(NETS)).toMatchObject({ category: 'packaging', preorderEnabled: true });

      db.products.get(AGROPERLITE)!.preorderEnabled = false;
      await expect(
        runCatalogReclassification({
          prisma: db.prisma,
          mode: 'verify',
          audit,
          log: () => undefined,
        }),
      ).rejects.toMatchObject({
        issues: [`listing ${AGROPERLITE} preorderEnabled changed: true → false`],
      });
    });
  });
});
