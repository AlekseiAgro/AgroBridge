import {
  effectivePreorderEnabled,
  isSupplyCategory,
  nextSupplyPreorderConfirmation,
  PRODUCT_CATEGORIES,
} from '@agrobridge/shared';
import { readFileSync } from 'fs';
import { join } from 'path';
import { preorderAwaitsCategorySave } from '../../../web/src/lib/supply-preorder-form';
import { listingWatchEvent } from './harvest-watch-delivery.policy';
import { mapProductSummary, type ProductRowSlice } from './product-mapper';
import { effectivePreorderWhere, ProductsService } from './products.service';

const SUPPLIES = PRODUCT_CATEGORIES.filter((id) => isSupplyCategory(id));
const WEB = join(__dirname, '../../../web');

type Row = {
  category: string | null;
  preorderEnabled: boolean;
  supplyPreorderConfirmedCategory: string | null;
};

/** Evaluates the subset of Prisma where syntax that `effectivePreorderWhere` uses, with SQL null semantics. */
function matches(where: Record<string, unknown>, row: Row): boolean {
  return Object.entries(where).every(([key, condition]) => {
    if (key === 'OR') {
      return (condition as Record<string, unknown>[]).some((branch) => matches(branch, row));
    }
    const value = row[key as keyof Row];
    if (condition === null) return value === null;
    if (typeof condition === 'object' && condition && 'notIn' in condition) {
      return value !== null && !(condition.notIn as unknown[]).includes(value);
    }
    return value === condition;
  });
}

describe('supply pre-order confirmation rule', () => {
  it('keeps crops, produced goods, drafts and unknown ids on the stored flag', () => {
    for (const category of ['nuts', 'fruits', 'honey', 'wine', null, 'unknownCategory']) {
      expect(
        effectivePreorderEnabled({
          category,
          preorderEnabled: true,
          supplyPreorderConfirmedCategory: null,
        }),
      ).toBe(true);
      expect(
        effectivePreorderEnabled({
          category,
          preorderEnabled: false,
          supplyPreorderConfirmedCategory: null,
        }),
      ).toBe(false);
    }
  });

  it('hides a stored supply pre-order that was never confirmed', () => {
    for (const category of SUPPLIES) {
      expect(
        effectivePreorderEnabled({
          category,
          preorderEnabled: true,
          supplyPreorderConfirmedCategory: null,
        }),
      ).toBe(false);
      expect(effectivePreorderEnabled({ category, preorderEnabled: true })).toBe(false);
    }
  });

  it('shows a supply pre-order only while it is confirmed for the exact current category', () => {
    expect(
      effectivePreorderEnabled({
        category: 'fertilizers',
        preorderEnabled: true,
        supplyPreorderConfirmedCategory: 'fertilizers',
      }),
    ).toBe(true);
    expect(
      effectivePreorderEnabled({
        category: 'fertilizers',
        preorderEnabled: false,
        supplyPreorderConfirmedCategory: 'fertilizers',
      }),
    ).toBe(false);
  });

  it('does not let a raw SQL category change carry a confirmation to another category', () => {
    const movedByScript = {
      category: 'packaging',
      preorderEnabled: true,
      supplyPreorderConfirmedCategory: 'fertilizers',
    };
    expect(effectivePreorderEnabled(movedByScript)).toBe(false);
    expect(matches(effectivePreorderWhere() as Record<string, unknown>, movedByScript)).toBe(false);
  });

  it('confirms only an explicit pre-order on a save that keeps the category or creates the listing', () => {
    const unconfirmed = {
      category: 'fertilizers',
      preorderEnabled: true,
      supplyPreorderConfirmedCategory: null,
    };
    const confirmed = { ...unconfirmed, supplyPreorderConfirmedCategory: 'fertilizers' };
    const next = (
      previous: Row | null,
      nextCategory: string | null,
      requested: boolean | undefined,
      nextPreorderEnabled = requested ?? previous?.preorderEnabled ?? false,
    ) =>
      nextSupplyPreorderConfirmation({
        previous,
        nextCategory,
        nextPreorderEnabled,
        requestedPreorderEnabled: requested,
      });

    expect(next(null, 'fertilizers', true)).toBe('fertilizers');
    expect(next(null, 'nuts', true)).toBeNull();
    expect(next(null, null, true)).toBeNull();
    expect(next(unconfirmed, 'fertilizers', true)).toBe('fertilizers');
    expect(next(unconfirmed, 'fertilizers', undefined)).toBeNull();
    expect(next(confirmed, 'fertilizers', undefined)).toBe('fertilizers');
    expect(next(confirmed, 'fertilizers', true)).toBe('fertilizers');
    expect(next(confirmed, 'fertilizers', false)).toBeNull();
    expect(next(confirmed, 'packaging', true)).toBeNull();
    expect(next(confirmed, 'nuts', true)).toBeNull();
    expect(next({ ...unconfirmed, category: 'nuts' }, 'fertilizers', true)).toBeNull();
    expect(next({ ...unconfirmed, category: null }, 'fertilizers', true)).toBeNull();
    expect(next({ ...confirmed, category: 'packaging' }, 'packaging', undefined)).toBeNull();
  });

  it('filters the catalog exactly like the shared rule, including null categories', () => {
    const where = effectivePreorderWhere() as Record<string, unknown>;
    const categories = [
      null,
      'nuts',
      'honey',
      'wine',
      'other',
      'bayLeaf',
      'unknownCategory',
      ...SUPPLIES,
    ];
    const markers = [null, ...SUPPLIES];
    let checked = 0;
    for (const category of categories) {
      for (const supplyPreorderConfirmedCategory of markers) {
        for (const preorderEnabled of [true, false]) {
          const row = { category, preorderEnabled, supplyPreorderConfirmedCategory };
          expect([row, matches(where, row)]).toEqual([row, effectivePreorderEnabled(row)]);
          checked += 1;
        }
      }
    }
    expect(checked).toBe(categories.length * markers.length * 2);
    expect(
      matches(where, {
        category: null,
        preorderEnabled: true,
        supplyPreorderConfirmedCategory: null,
      }),
    ).toBe(true);
  });

  it('maps an unconfirmed supply pre-order as off for buyers and the owner form', () => {
    const base = {
      id: 'p1',
      ownerUserId: 'u1',
      title: 'Listing',
      description: null,
      category: 'fertilizers',
      variety: null,
      country: 'Georgia',
      originPlace: null,
      unit: 'kg',
      minQuantity: null,
      maxQuantity: null,
      currentStock: null,
      monthlyProduction: null,
      maxAnnualProduction: null,
      seasonMonths: [],
      harvestStartAt: null,
      harvestEndAt: null,
      forecastQuantity: null,
      harvestStatus: 'available',
      preorderEnabled: true,
      attributes: {},
      packagingTypes: [],
      packagingWeights: [],
      palletSize: null,
      incoterms: [],
      carriers: [],
      customDelivery: null,
      nearestPort: null,
      deliveryAvailable: false,
      leadTimeDays: null,
      priceFrom: null,
      priceCurrency: null,
      priceNegotiable: false,
      priceDependsOnVolume: false,
      isPublished: true,
      moderationStatus: 'approved',
      moderationNote: null,
      images: [],
      owner: { id: 'u1', displayName: 'Nino' },
      farm: null,
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    } as unknown as ProductRowSlice;
    expect(mapProductSummary(base).preorderEnabled).toBe(false);
    expect(mapProductSummary(base, null, { ownerView: true }).preorderEnabled).toBe(false);
    expect(
      mapProductSummary({ ...base, supplyPreorderConfirmedCategory: 'fertilizers' })
        .preorderEnabled,
    ).toBe(true);
  });
});

describe('ProductsService supply pre-order confirmation', () => {
  const prisma = {
    farm: { findUnique: jest.fn() },
    product: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    productImage: { count: jest.fn() },
    harvestWatch: { findMany: jest.fn() },
  };
  const preorderOpened = jest.fn();
  const watchDelivery = {
    recordListingChange: jest.fn(async (args: Parameters<typeof listingWatchEvent>[0]) => {
      if (listingWatchEvent(args) === 'preorder') preorderOpened(args);
    }),
  };
  const notifications = {
    notifyHarvestAvailable: jest.fn().mockResolvedValue(undefined),
    notifyHarvestPreorderOpen: jest.fn().mockResolvedValue(undefined),
    notifyProductPendingModeration: jest.fn().mockResolvedValue(undefined),
  };
  const ratings = {
    summaryForUser: jest.fn().mockResolvedValue({ average: null, count: 0 }),
    summariesForUsers: jest.fn().mockResolvedValue(new Map()),
  };
  const farmer = {
    id: 'u1',
    email: 'f@example.com',
    role: 'farmer' as const,
    locale: 'en' as const,
    displayName: null,
  };
  const watcher = {
    user: {
      id: 'buyer1',
      email: 'b@example.com',
      locale: 'en',
      displayName: 'Buyer',
      blockedAt: null,
    },
  };

  let service: ProductsService;
  let stored: Record<string, unknown>;

  function listing(overrides: Record<string, unknown> = {}) {
    return {
      id: 'p1',
      ownerUserId: 'u1',
      farmId: null,
      title: 'Kakheti fertilizer',
      description: null,
      category: 'fertilizers',
      variety: null,
      country: 'Georgia',
      originPlace: null,
      unit: 'kg',
      minQuantity: null,
      maxQuantity: null,
      currentStock: null,
      monthlyProduction: null,
      maxAnnualProduction: null,
      seasonMonths: [],
      harvestStartAt: null,
      harvestEndAt: null,
      forecastQuantity: null,
      harvestStatus: 'available',
      preorderEnabled: false,
      supplyPreorderConfirmedCategory: null,
      attributes: {},
      packagingTypes: [],
      packagingWeights: [],
      palletSize: null,
      incoterms: [],
      carriers: [],
      customDelivery: null,
      nearestPort: null,
      deliveryAvailable: false,
      leadTimeDays: null,
      priceFrom: 4.2,
      priceCurrency: 'GEL',
      priceNegotiable: false,
      priceDependsOnVolume: false,
      isPublished: true,
      moderationStatus: 'approved',
      moderationNote: null,
      moderatedAt: null,
      moderatedById: null,
      sourceLocale: 'en',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      owner: { id: 'u1', displayName: 'Nino', email: 'f@example.com' },
      farm: null,
      images: [{ id: 'i1', url: 'https://cdn.example/1.jpg', kind: 'product', sortOrder: 0 }],
      videos: [],
      certificates: [],
      translations: [],
      ...overrides,
    };
  }

  function save(dto: Record<string, unknown>) {
    return service.update(farmer, 'p1', dto as never);
  }

  function lastData(): Record<string, unknown> {
    return prisma.product.update.mock.calls.at(-1)?.[0]?.data ?? {};
  }

  function buyerSees(): boolean {
    return effectivePreorderEnabled(stored as never);
  }

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.productImage.count.mockResolvedValue(1);
    prisma.harvestWatch.findMany.mockResolvedValue([watcher]);
    prisma.product.findUnique.mockImplementation(async () => stored);
    prisma.product.update.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => {
        const written = Object.fromEntries(
          Object.entries(data).filter(([, value]) => value !== undefined),
        );
        stored = { ...stored, ...written };
        return stored;
      },
    );
    service = new ProductsService(
      prisma as never,
      { upload: jest.fn(), delete: jest.fn() } as never,
      ratings as never,
      { enabledIds: jest.fn().mockResolvedValue(null) } as never,
      notifications as never,
      undefined,
      undefined,
      watchDelivery as never,
    );
  });

  it('keeps an existing unconfirmed supply pre-order hidden through partial and mobile saves', async () => {
    stored = listing({ preorderEnabled: true });
    expect(buyerSees()).toBe(false);

    await save({ priceFrom: 5 });
    expect(lastData().preorderEnabled).toBeUndefined();
    expect(lastData().supplyPreorderConfirmedCategory).toBeNull();
    expect(stored.preorderEnabled).toBe(true);
    expect(buyerSees()).toBe(false);
    expect(preorderOpened).not.toHaveBeenCalled();
  });

  it('clears a hidden supply pre-order when the seller saves the form with Pre-order off', async () => {
    stored = listing({ preorderEnabled: true });
    await save({ priceFrom: 5, preorderEnabled: false });
    expect(stored.preorderEnabled).toBe(false);
    expect(stored.supplyPreorderConfirmedCategory).toBeNull();
    expect(buyerSees()).toBe(false);
  });

  it('publishes a supply pre-order once the seller turns it on and tells watchers', async () => {
    stored = listing({ preorderEnabled: true });
    await save({ preorderEnabled: true });
    expect(stored.supplyPreorderConfirmedCategory).toBe('fertilizers');
    expect(buyerSees()).toBe(true);
    expect(preorderOpened).toHaveBeenCalledTimes(1);

    preorderOpened.mockClear();
    await save({ priceFrom: 6 });
    await save({ preorderEnabled: true });
    expect(stored.supplyPreorderConfirmedCategory).toBe('fertilizers');
    expect(buyerSees()).toBe(true);
    expect(preorderOpened).not.toHaveBeenCalled();
  });

  it('records the confirmation when a supply listing is created with Pre-order on', async () => {
    prisma.farm.findUnique.mockResolvedValue(null);
    prisma.product.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) =>
      listing({ ...data, isPublished: false, moderationStatus: 'draft' }),
    );
    const base = {
      title: 'Kakheti fertilizer',
      unit: 'kg',
      priceFrom: 4.2,
      priceCurrency: 'GEL',
      harvestStatus: 'available',
      isPublished: false,
    };
    await service.create(farmer, {
      ...base,
      category: 'fertilizers',
      preorderEnabled: true,
    } as never);
    await service.create(farmer, { ...base, category: 'nuts', preorderEnabled: true } as never);
    await service.create(farmer, { ...base, category: 'fertilizers' } as never);
    const written = prisma.product.create.mock.calls.map(
      ([args]) => args.data.supplyPreorderConfirmedCategory,
    );
    expect(written).toEqual(['fertilizers', null, null]);
  });

  it('needs a second save after moving a pre-order listing into a supply category', async () => {
    stored = listing({ category: 'nuts', preorderEnabled: true });
    expect(buyerSees()).toBe(true);

    await save({ category: 'fertilizers', preorderEnabled: true });
    expect(stored.category).toBe('fertilizers');
    expect(stored.supplyPreorderConfirmedCategory).toBeNull();
    expect(buyerSees()).toBe(false);

    await save({ preorderEnabled: true });
    expect(stored.supplyPreorderConfirmedCategory).toBe('fertilizers');
    expect(buyerSees()).toBe(true);
  });

  it('does not carry a confirmation between supply categories', async () => {
    stored = listing({ preorderEnabled: true, supplyPreorderConfirmedCategory: 'fertilizers' });
    await save({ category: 'packaging', preorderEnabled: true });
    expect(stored.supplyPreorderConfirmedCategory).toBeNull();
    expect(buyerSees()).toBe(false);
  });

  it('does not revive a confirmation when the listing re-enters the same supply category', async () => {
    stored = listing({ preorderEnabled: true, supplyPreorderConfirmedCategory: 'fertilizers' });
    await save({ category: 'nuts', preorderEnabled: true });
    expect(stored.supplyPreorderConfirmedCategory).toBeNull();
    expect(buyerSees()).toBe(true);

    await save({ category: 'fertilizers', preorderEnabled: true });
    expect(stored.supplyPreorderConfirmedCategory).toBeNull();
    expect(buyerSees()).toBe(false);
  });

  it('restores normal crop behavior when a confirmed supply listing moves out', async () => {
    stored = listing({ preorderEnabled: true, supplyPreorderConfirmedCategory: 'fertilizers' });
    await save({ category: 'nuts' });
    expect(stored.preorderEnabled).toBe(true);
    expect(stored.supplyPreorderConfirmedCategory).toBeNull();
    expect(buyerSees()).toBe(true);
  });

  it('does not publish a hidden stored flag when a partial update moves the listing out of supplies', async () => {
    stored = listing({ preorderEnabled: true });
    await save({ category: 'nuts' });
    expect(lastData().preorderEnabled).toBe(false);
    expect(stored.preorderEnabled).toBe(false);
    expect(buyerSees()).toBe(false);
    expect(preorderOpened).not.toHaveBeenCalled();
  });

  it('keeps a crop pre-order stored but hidden when a partial update moves it into supplies', async () => {
    stored = listing({ category: 'nuts', preorderEnabled: true });
    await save({ category: 'fertilizers' });
    expect(stored.preorderEnabled).toBe(true);
    expect(stored.supplyPreorderConfirmedCategory).toBeNull();
    expect(buyerSees()).toBe(false);

    await save({ category: 'nuts' });
    expect(stored.preorderEnabled).toBe(false);
    expect(buyerSees()).toBe(false);
  });

  it('requires a new confirmation after Pre-order is turned off and on again', async () => {
    stored = listing({ preorderEnabled: true, supplyPreorderConfirmedCategory: 'fertilizers' });
    await save({ preorderEnabled: false });
    expect(stored.supplyPreorderConfirmedCategory).toBeNull();
    expect(buyerSees()).toBe(false);

    await save({ priceFrom: 5 });
    expect(buyerSees()).toBe(false);

    await save({ preorderEnabled: true });
    expect(stored.supplyPreorderConfirmedCategory).toBe('fertilizers');
    expect(buyerSees()).toBe(true);
    expect(preorderOpened).toHaveBeenCalledTimes(1);
  });

  it('drops a confirmation left behind by a raw SQL category change on the next save', async () => {
    stored = listing({
      category: 'packaging',
      preorderEnabled: true,
      supplyPreorderConfirmedCategory: 'fertilizers',
    });
    expect(buyerSees()).toBe(false);
    await save({ priceFrom: 5 });
    expect(stored.supplyPreorderConfirmedCategory).toBeNull();
    expect(buyerSees()).toBe(false);
    expect(preorderOpened).not.toHaveBeenCalled();
  });

  it('does not announce an unconfirmed supply pre-order when the listing becomes public', async () => {
    stored = listing({ harvestStatus: 'soldOut', preorderEnabled: true });
    await service.dispatchHarvestWatchNotifications({
      productId: 'p1',
      previousStatus: 'soldOut',
      previousPreorder: false,
      wasPublic: false,
    });
    expect(preorderOpened).not.toHaveBeenCalled();

    stored = listing({
      harvestStatus: 'soldOut',
      preorderEnabled: true,
      supplyPreorderConfirmedCategory: 'fertilizers',
    });
    await service.dispatchHarvestWatchNotifications({
      productId: 'p1',
      previousStatus: 'soldOut',
      previousPreorder: false,
      wasPublic: false,
    });
    expect(preorderOpened).toHaveBeenCalledTimes(1);
  });

  it('filters the catalog and the watch list on the effective pre-order', async () => {
    prisma.product.findMany.mockResolvedValue([]);
    await service.catalog({ preorder: true } as never);
    const and = prisma.product.findMany.mock.calls.at(-1)?.[0]?.where.AND as unknown[];
    expect(and).toEqual(expect.arrayContaining([effectivePreorderWhere()]));
    expect(and).not.toEqual(expect.arrayContaining([{ preorderEnabled: true }]));

    const watchedProduct = (supplyPreorderConfirmedCategory: string | null) => ({
      id: 'w1',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      product: {
        ...listing({ preorderEnabled: true, supplyPreorderConfirmedCategory }),
        owner: { id: 'u1', displayName: 'Nino' },
      },
    });
    prisma.harvestWatch.findMany.mockResolvedValue([watchedProduct(null)]);
    const [hidden] = await service.listMyWatches({ ...farmer, id: 'buyer1', role: 'buyer' });
    expect(hidden?.preorderEnabled).toBe(false);
    const select = prisma.harvestWatch.findMany.mock.calls.at(-1)?.[0]?.include.product.select;
    expect(select.supplyPreorderConfirmedCategory).toBe(true);

    prisma.harvestWatch.findMany.mockResolvedValue([watchedProduct('fertilizers')]);
    const [shown] = await service.listMyWatches({ ...farmer, id: 'buyer1', role: 'buyer' });
    expect(shown?.preorderEnabled).toBe(true);
  });
  it('offers Notify Me again only while the supply pre-order is hidden', async () => {
    const sentWatch = (supplyPreorderConfirmedCategory: string | null) => ({
      id: 'w1',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      deliveryStatus: 'sent',
      sentAt: new Date('2026-01-02T00:00:00.000Z'),
      product: {
        ...listing({
          harvestStatus: 'soldOut',
          preorderEnabled: true,
          supplyPreorderConfirmedCategory,
        }),
        owner: { id: 'u1', displayName: 'Nino' },
      },
    });
    const buyer = { ...farmer, id: 'buyer1', role: 'buyer' as const };

    prisma.harvestWatch.findMany.mockResolvedValue([sentWatch(null)]);
    const [hidden] = await service.listMyWatches(buyer);
    expect(hidden?.preorderEnabled).toBe(false);
    expect(hidden?.canRewatch).toBe(true);

    prisma.harvestWatch.findMany.mockResolvedValue([sentWatch('fertilizers')]);
    const [open] = await service.listMyWatches(buyer);
    expect(open?.preorderEnabled).toBe(true);
    expect(open?.canRewatch).toBe(false);
  });
});

describe('web two-save flow for supply pre-orders', () => {
  const form = readFileSync(join(WEB, 'src/components/ProductForm.tsx'), 'utf8');
  const messages = (locale: string) =>
    JSON.parse(readFileSync(join(WEB, `messages/${locale}.json`), 'utf8')) as {
      harvest: Record<string, string>;
    };

  it('holds Pre-order off only while an edit moves the listing into a supply category', () => {
    const awaits = (mode: 'create' | 'edit', savedCategory: string | null, category: string) =>
      preorderAwaitsCategorySave({ mode, savedCategory, category });
    expect(awaits('edit', 'nuts', 'fertilizers')).toBe(true);
    expect(awaits('edit', 'fertilizers', 'packaging')).toBe(true);
    expect(awaits('edit', null, 'fertilizers')).toBe(true);
    expect(awaits('edit', 'fertilizers', 'fertilizers')).toBe(false);
    expect(awaits('edit', 'fertilizers', 'nuts')).toBe(false);
    expect(awaits('edit', 'nuts', 'honey')).toBe(false);
    expect(awaits('create', null, 'fertilizers')).toBe(false);
  });

  it('sends, shows and disables the checkbox from the held value and explains the second save', () => {
    expect(form).toContain('preorderEnabled: preorderChecked,');
    expect(form).toContain('checked={preorderChecked}');
    expect(form).toContain('disabled={awaitsCategorySave}');
    expect(form).toContain(
      "{awaitsCategorySave ? th('preorderSaveCategoryFirst') : th('preorderHint')}",
    );
  });

  it('uses the approved hint wording', () => {
    expect(messages('en').harvest.preorderSaveCategoryFirst).toBe(
      'To enable pre-orders for this category, save the category first, then turn on Pre-order.',
    );
    expect(messages('ru').harvest.preorderSaveCategoryFirst).toBe(
      'Чтобы включить предзаказ для этой категории, сначала сохраните категорию, затем включите «Предзаказ».',
    );
    expect(messages('ka').harvest.preorderSaveCategoryFirst).toBe(
      'ამ კატეგორიისთვის წინასწარი შეკვეთის ჩასართავად, ჯერ შეინახეთ კატეგორია, შემდეგ კი ჩართეთ „წინასწარი შეკვეთა“.',
    );
    for (const locale of ['de', 'es', 'fr', 'it']) {
      expect(messages(locale).harvest.preorderSaveCategoryFirst).toBeTruthy();
    }
  });
});
