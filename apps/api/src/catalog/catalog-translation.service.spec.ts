import { LocaleCode, MessageTranslationStatus } from '@prisma/client';
import {
  CatalogTranslationService,
  farmSourceHash,
  productSourceHash,
} from './catalog-translation.service';

describe('CatalogTranslationService', () => {
  const hash = productSourceHash({
    title: 'ყურძენი',
    description: null,
    variety: null,
    originPlace: null,
  });

  function completed(locale: LocaleCode) {
    return {
      locale,
      status: MessageTranslationStatus.completed,
      sourceHash: hash,
    };
  }

  const product = {
    id: 'p1',
    title: 'ყურძენი',
    description: null,
    variety: null,
    originPlace: null,
    sourceLocale: LocaleCode.ka,
    owner: { locale: LocaleCode.ka },
    translations: [
      completed(LocaleCode.en),
      completed(LocaleCode.ru),
      completed(LocaleCode.de),
      completed(LocaleCode.fr),
      completed(LocaleCode.it),
      completed(LocaleCode.es),
    ],
  };

  const prisma = {
    product: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    productTranslation: {
      upsert: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    purchaseRequest: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    purchaseRequestTranslation: {
      upsert: jest.fn(),
      update: jest.fn(),
    },
    farm: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
    farmTranslation: {
      upsert: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const translation = {
    providerName: 'openai',
    translateText: jest.fn(),
  };

  const service = new CatalogTranslationService(prisma as never, translation as never);

  afterEach(() => {
    jest.useRealTimers();
  });

  let lockOwner: string | null = null;
  let lockFence = 1;

  function sqlText(strings: TemplateStringsArray | string): string {
    return Array.isArray(strings) ? strings.join(' ') : String(strings);
  }

  beforeEach(() => {
    jest.clearAllMocks();
    lockOwner = null;
    lockFence = 1;
    prisma.product.findUnique.mockResolvedValue(product);
    prisma.product.findMany.mockResolvedValue([]);
    prisma.farm.findMany.mockResolvedValue([]);
    prisma.purchaseRequest.findMany.mockResolvedValue([]);
    prisma.$executeRaw = jest.fn().mockResolvedValue(1);
    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma),
    );
    prisma.$queryRaw = jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = sqlText(strings);
      if (sql.includes('RETURNING')) {
        lockOwner = values.find(
          (value) => typeof value === 'string' && value.includes('-'),
        ) as string;
        return [{ fence: lockFence }];
      }
      if (sql.includes('lockedBy')) {
        return [{ fence: lockFence, lockedBy: lockOwner }];
      }
      return [{ status: 'complete', lockedAt: null, stale: false }];
    });
    translation.providerName = 'openai';
    prisma.productTranslation.upsert.mockResolvedValue({});
    prisma.productTranslation.updateMany.mockResolvedValue({ count: 0 });
    prisma.farmTranslation.updateMany.mockResolvedValue({ count: 0 });
    prisma.productTranslation.update.mockResolvedValue({});
    translation.translateText.mockResolvedValue({
      translatedText: 'виноград',
      provider: 'mock',
    });
  });

  it('reconciles legacy product and farm source locales before the mock-provider gate', async () => {
    translation.providerName = 'mock';
    prisma.product.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        id: 'legacy-product',
        title: 'ყურძენი',
        description: 'ქართული პროდუქტი',
        variety: null,
        originPlace: null,
        sourceLocale: LocaleCode.en,
        isPublished: false,
        moderationStatus: 'draft',
        isDemo: false,
        owner: { locale: LocaleCode.en },
      },
    ]);
    prisma.farm.findMany.mockResolvedValue([
      {
        id: 'legacy-farm',
        sourceLocale: LocaleCode.en,
        description: 'Русская семейная ферма',
        history: null,
        ownershipType: null,
        exportMarkets: [],
        owner: { locale: LocaleCode.en },
      },
    ]);

    await service.backfill();

    expect(prisma.product.update).toHaveBeenCalledWith({
      where: { id: 'legacy-product' },
      data: { sourceLocale: 'ka' },
    });
    expect(prisma.productTranslation.updateMany).toHaveBeenCalledWith({
      where: { productId: 'legacy-product' },
      data: {
        status: MessageTranslationStatus.pending,
        sourceHash: null,
        error: null,
      },
    });
    expect(prisma.farm.update).toHaveBeenCalledWith({
      where: { id: 'legacy-farm' },
      data: { sourceLocale: 'ru' },
    });
    expect(prisma.farmTranslation.updateMany).toHaveBeenCalledWith({
      where: { farmId: 'legacy-farm' },
      data: {
        status: MessageTranslationStatus.pending,
        sourceHash: null,
        error: null,
      },
    });
    expect(translation.translateText).not.toHaveBeenCalled();
    expect(prisma.$transaction).toHaveBeenCalled();
    expect(
      (prisma.$queryRaw as jest.Mock).mock.calls.some((call) =>
        sqlText(call[0]).includes('FOR UPDATE'),
      ),
    ).toBe(true);
  });

  it('does not rewrite a valid English source locale when the owner UI locale is German', async () => {
    prisma.product.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        id: 'english-product',
        title: 'Organic apples',
        description: 'Packed for export',
        sourceLocale: LocaleCode.en,
        isPublished: false,
        moderationStatus: 'draft',
        isDemo: false,
        catalogSeedKey: null,
      },
    ]);
    prisma.farm.findMany.mockResolvedValue([
      {
        id: 'english-farm',
        sourceLocale: LocaleCode.en,
        description: 'Family orchard',
        history: null,
        ownershipType: null,
        exportMarkets: [],
      },
    ]);
    translation.providerName = 'mock';

    await service.backfill();

    expect(prisma.product.update).not.toHaveBeenCalled();
    expect(prisma.farm.update).not.toHaveBeenCalled();
  });

  it('does not store mock output as a completed product translation', async () => {
    translation.providerName = 'mock';
    prisma.product.findUnique.mockResolvedValue({
      ...product,
      translations: [],
    });

    await service.syncProduct('p1');

    expect(translation.translateText).not.toHaveBeenCalled();
    expect(prisma.productTranslation.update).not.toHaveBeenCalled();
    expect(prisma.productTranslation.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          status: MessageTranslationStatus.pending,
          provider: 'mock',
        }),
      }),
    );
  });

  it('leaves a real completed translation in place while the provider is mock', async () => {
    translation.providerName = 'mock';
    prisma.product.findUnique.mockResolvedValue({
      ...product,
      translations: product.translations.map((row) => ({ ...row, provider: 'openai' })),
    });

    await service.syncProduct('p1');

    expect(translation.translateText).not.toHaveBeenCalled();
    expect(prisma.productTranslation.upsert).not.toHaveBeenCalled();
  });

  it('rebuilds completed product translations when the detected source locale changes', async () => {
    prisma.product.findUnique.mockResolvedValue({
      ...product,
      sourceLocale: LocaleCode.en,
      owner: { locale: LocaleCode.en },
    });

    await service.syncProduct('p1');

    expect(prisma.product.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { sourceLocale: 'ka' },
    });
    expect(prisma.productTranslation.updateMany).toHaveBeenCalledWith({
      where: { productId: 'p1' },
      data: {
        status: MessageTranslationStatus.pending,
        sourceHash: null,
        error: null,
      },
    });
    expect(translation.translateText).toHaveBeenCalledTimes(6);
  });

  it('rebuilds completed farm translations when the detected source locale changes', async () => {
    const fields = {
      description: 'Русская семейная ферма',
      history: null,
      ownershipType: null,
      exportMarkets: [],
    };
    const farmHash = farmSourceHash(fields);
    prisma.farm.findUnique.mockResolvedValue({
      id: 'legacy-farm',
      description: fields.description,
      history: fields.history,
      ownershipType: fields.ownershipType,
      exportMarkets: fields.exportMarkets,
      sourceLocale: LocaleCode.en,
      owner: { locale: LocaleCode.en },
      translations: [LocaleCode.ka, LocaleCode.de, LocaleCode.fr, LocaleCode.it, LocaleCode.es].map(
        (locale) => ({
          locale,
          status: MessageTranslationStatus.completed,
          sourceHash: farmHash,
        }),
      ),
    });

    await service.syncFarm('legacy-farm');

    expect(prisma.farm.update).toHaveBeenCalledWith({
      where: { id: 'legacy-farm' },
      data: { sourceLocale: 'ru' },
    });
    expect(prisma.farmTranslation.updateMany).toHaveBeenCalledWith({
      where: { farmId: 'legacy-farm' },
      data: {
        status: MessageTranslationStatus.pending,
        sourceHash: null,
        error: null,
      },
    });
    expect(translation.translateText).toHaveBeenCalled();
  });

  it('does not call the provider when completed translations still match the source', async () => {
    await service.syncProduct('p1');
    expect(translation.translateText).not.toHaveBeenCalled();
    expect(prisma.productTranslation.upsert).not.toHaveBeenCalled();
  });

  it('requeues translations when a source field changes', async () => {
    prisma.product.findUnique.mockResolvedValue({
      ...product,
      title: 'ყურძენი აჭარული',
      translations: product.translations.map((row) => ({ ...row, sourceHash: 'stale' })),
    });

    await service.syncProduct('p1');

    expect(translation.translateText).toHaveBeenCalled();
    expect(prisma.productTranslation.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ status: MessageTranslationStatus.pending }),
      }),
    );
    expect(prisma.productTranslation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: MessageTranslationStatus.completed,
          title: 'виноград',
        }),
      }),
    );
  });

  it('keeps variety in the source hash but never sends it to the provider', async () => {
    const withVariety = {
      title: 'ყურძენი',
      description: 'აღწერა',
      variety: 'Киси',
      originPlace: null,
    };
    expect(productSourceHash(withVariety)).not.toBe(
      productSourceHash({ ...withVariety, variety: null }),
    );
    prisma.product.findUnique.mockResolvedValue({
      ...product,
      ...withVariety,
      translations: product.translations.map((row) => ({ ...row, sourceHash: 'stale' })),
    });

    await service.syncProduct('p1');

    const texts = translation.translateText.mock.calls.map((call) => call[0].text);
    expect(texts).toContain('ყურძენი');
    expect(texts).toContain('აღწერა');
    expect(texts).not.toContain('Киси');
    expect(prisma.product.update).not.toHaveBeenCalled();
    expect(prisma.productTranslation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          title: 'виноград',
          variety: null,
          status: MessageTranslationStatus.completed,
        }),
      }),
    );
  });

  it('does not translate a purchase-request variety and stores it as null', async () => {
    prisma.purchaseRequest.findUnique.mockResolvedValue({
      id: 'r1',
      title: 'ყურძენი',
      variety: 'Киси',
      packaging: null,
      destinationCountry: null,
      message: null,
      sourceLocale: LocaleCode.ka,
      buyer: { locale: LocaleCode.ka },
      translations: [],
    });
    prisma.purchaseRequestTranslation.upsert.mockResolvedValue({});
    prisma.purchaseRequestTranslation.update.mockResolvedValue({});

    await service.syncPurchaseRequest('r1');

    const texts = translation.translateText.mock.calls.map((call) => call[0].text);
    expect(texts).toContain('ყურძენი');
    expect(texts).not.toContain('Киси');
    expect(prisma.purchaseRequest.update).not.toHaveBeenCalled();
    expect(prisma.purchaseRequestTranslation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          variety: null,
          title: 'виноград',
        }),
      }),
    );
  });

  it('marks the translation failed and leaves the original product in place when the provider throws', async () => {
    prisma.product.findUnique.mockResolvedValue({
      ...product,
      translations: [],
    });
    translation.translateText.mockRejectedValue(new Error('provider down'));

    await service.syncProduct('p1');

    expect(prisma.product.update).not.toHaveBeenCalled();
    expect(prisma.productTranslation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: MessageTranslationStatus.failed,
          error: 'provider down',
        }),
      }),
    );
  });

  it('translates public farm copy and leaves the farm name untouched', async () => {
    prisma.farm.findUnique.mockResolvedValue({
      id: 'farm1',
      name: 'Kakheti Rosé House',
      description: 'საოჯახო მეურნეობა',
      history: null,
      ownershipType: 'Private farm',
      producerType: 'individual',
      exportMarkets: [],
      sourceLocale: LocaleCode.ka,
      owner: { locale: LocaleCode.ka },
      translations: [],
    });
    prisma.farmTranslation.upsert.mockResolvedValue({});
    prisma.farmTranslation.update.mockResolvedValue({});

    await service.syncFarm('farm1');

    const texts = translation.translateText.mock.calls.map((call) => call[0].text);
    expect(texts).toContain('საოჯახო მეურნეობა');
    expect(texts).not.toContain('Kakheti Rosé House');
    expect(texts).not.toContain('Private farm');
    expect(texts).not.toContain('family');
    expect(texts).not.toContain('individual');
    expect(prisma.farm.update).not.toHaveBeenCalled();
    expect(prisma.farmTranslation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ ownershipType: null }),
      }),
    );
  });

  it('records a failed farm translation without changing the source description', async () => {
    prisma.farm.findUnique.mockResolvedValue({
      id: 'farm1',
      name: 'Kakheti Rosé House',
      description: 'Family farm',
      history: null,
      ownershipType: null,
      exportMarkets: [],
      sourceLocale: LocaleCode.en,
      owner: { locale: LocaleCode.en },
      translations: [],
    });
    prisma.farmTranslation.upsert.mockResolvedValue({});
    prisma.farmTranslation.update.mockResolvedValue({});
    translation.translateText.mockRejectedValue(new Error('provider down'));

    await service.syncFarm('farm1');

    expect(prisma.farm.update).not.toHaveBeenCalled();
    expect(prisma.farmTranslation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: MessageTranslationStatus.failed,
          error: 'provider down',
        }),
      }),
    );
  });

  it.each([LocaleCode.de, LocaleCode.fr, LocaleCode.it, LocaleCode.es])(
    'keeps an English product source locale when syncing for owner locale %s',
    async (ownerLocale) => {
      prisma.product.findUnique.mockResolvedValue({
        ...product,
        title: 'Organic apples',
        description: 'Packed for export',
        sourceLocale: LocaleCode.en,
        owner: { locale: ownerLocale },
        translations: [],
      });

      await service.syncProduct('p1');

      expect(prisma.product.update).not.toHaveBeenCalled();
    },
  );

  it('does not treat a farmer listing as seed copy just because the title matches', async () => {
    prisma.product.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        id: 'farmer-product',
        title: 'Fresh Kakheti peaches',
        description: 'ქართული ატამი',
        sourceLocale: LocaleCode.en,
        isPublished: false,
        moderationStatus: 'draft',
        isDemo: false,
        catalogSeedKey: null,
      },
    ]);
    translation.providerName = 'mock';

    await service.backfill();

    expect(prisma.product.update).toHaveBeenCalledWith({
      where: { id: 'farmer-product' },
      data: { sourceLocale: 'ka' },
    });
  });

  it('keeps a renamed curated seed product identifiable and does not invent a farm language', async () => {
    prisma.product.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        id: 'renamed-seed',
        title: 'Renamed peaches',
        description: 'Seasonal freestone peaches, hand-picked for export.',
        sourceLocale: LocaleCode.en,
        isPublished: false,
        moderationStatus: 'draft',
        isDemo: true,
        catalogSeedKey: 'Fresh Kakheti peaches',
      },
    ]);
    prisma.farm.findMany.mockResolvedValue([
      {
        id: 'empty-farm',
        sourceLocale: LocaleCode.de,
        description: null,
        history: null,
        ownershipType: null,
        exportMarkets: [],
      },
    ]);
    translation.providerName = 'mock';

    await service.backfill();

    expect(prisma.product.update).not.toHaveBeenCalled();
    expect(prisma.farm.update).not.toHaveBeenCalled();
  });

  it('waits when another instance holds the reconciliation lock', async () => {
    prisma.$queryRaw.mockImplementation(async (strings: TemplateStringsArray) => {
      const sql = sqlText(strings);
      if (sql.includes('RETURNING')) return [];
      return [{ status: 'complete', lockedAt: null, stale: false }];
    });

    await service.backfill();

    expect(prisma.product.update).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).toHaveBeenCalled();
  });

  it('reports reconciliation readiness before, during, and after a run', async () => {
    let release: (() => void) | undefined;
    let calls = 0;
    prisma.$queryRaw.mockImplementation((strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = sqlText(strings);
      if (sql.includes('RETURNING')) {
        calls += 1;
        if (calls === 1) {
          return new Promise((resolve) => {
            release = () => {
              lockOwner = values.find(
                (value) => typeof value === 'string' && value.includes('-'),
              ) as string;
              resolve([{ fence: lockFence }]);
            };
          });
        }
        return Promise.resolve([{ fence: lockFence }]);
      }
      if (sql.includes('lockedBy')) {
        return Promise.resolve([{ fence: lockFence, lockedBy: lockOwner }]);
      }
      return Promise.resolve([{ status: 'complete', lockedAt: null, stale: false }]);
    });
    const run = service.backfill();
    await Promise.resolve();
    expect(service.reconciliationStatus()).toBe('running');
    let ready = false;
    const waiting = service
      .whenReady()
      .then(() => {
        ready = true;
      })
      .catch(() => undefined);
    await Promise.resolve();
    expect(ready).toBe(false);
    release?.();
    await run;
    await waiting;
    expect(service.reconciliationStatus()).toBe('complete');
  });

  it('does not apply a critical write when the locked lease fence no longer matches', async () => {
    prisma.product.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        id: 'legacy-product',
        title: 'ყურძენი',
        description: 'ქართული პროდუქტი',
        variety: null,
        originPlace: null,
        sourceLocale: LocaleCode.en,
        isPublished: false,
        moderationStatus: 'draft',
        isDemo: false,
        owner: { locale: LocaleCode.en },
      },
    ]);
    let acquireAttempts = 0;
    prisma.$queryRaw.mockImplementation(
      async (strings: TemplateStringsArray, ...values: unknown[]) => {
        const sql = sqlText(strings);
        if (sql.includes('RETURNING')) {
          acquireAttempts += 1;
          if (acquireAttempts > 1) return [];
          lockOwner = values.find(
            (value) => typeof value === 'string' && value.includes('-'),
          ) as string;
          return [{ fence: lockFence }];
        }
        if (sql.includes('FOR UPDATE')) {
          return [{ fence: lockFence + 1, lockedBy: 'other-instance' }];
        }
        if (sql.includes('lockedBy')) {
          return [{ fence: lockFence, lockedBy: lockOwner }];
        }
        return [{ status: 'complete', lockedAt: null, stale: false }];
      },
    );
    translation.providerName = 'mock';

    await service.backfill();

    expect(prisma.product.update).not.toHaveBeenCalled();
    expect(service.reconciliationStatus()).toBe('complete');
  });

  it('does not mark a failed reconciliation complete', async () => {
    prisma.product.findMany.mockRejectedValue(new Error('catalog read failed'));

    await expect(service.backfill()).rejects.toThrow('catalog read failed');
    expect(service.reconciliationStatus()).toBe('failed');
    await expect(service.whenReady()).rejects.toThrow('catalog read failed');
  });

  it('does not call the mock provider for farm or purchase-request sync', async () => {
    translation.providerName = 'mock';
    prisma.farm.findUnique.mockResolvedValue({
      id: 'farm1',
      description: 'Family orchard',
      history: null,
      ownershipType: null,
      exportMarkets: [],
      sourceLocale: LocaleCode.en,
      owner: { locale: LocaleCode.de },
      translations: [],
    });
    prisma.purchaseRequest.findUnique.mockResolvedValue({
      id: 'r1',
      title: 'Need apples',
      variety: null,
      packaging: null,
      destinationCountry: null,
      message: null,
      sourceLocale: LocaleCode.en,
      status: 'open',
      buyer: { locale: LocaleCode.de },
      translations: [],
    });
    prisma.farmTranslation.upsert.mockResolvedValue({});
    prisma.purchaseRequestTranslation.upsert.mockResolvedValue({});

    await service.syncFarm('farm1');
    await service.syncPurchaseRequest('r1');

    expect(translation.translateText).not.toHaveBeenCalled();
    expect(prisma.farm.update).not.toHaveBeenCalled();
  });

  it.each([LocaleCode.de, LocaleCode.fr, LocaleCode.it, LocaleCode.es])(
    'keeps a correctly stored %s product and farm source locale',
    async (sourceLocale) => {
      prisma.product.findUnique.mockResolvedValue({
        ...product,
        title: 'Organic apples',
        description: 'Packed for export',
        sourceLocale,
        owner: { locale: LocaleCode.en },
        translations: [],
      });
      prisma.farm.findUnique.mockResolvedValue({
        id: 'farm-latin',
        description: 'Family orchard',
        history: null,
        ownershipType: null,
        exportMarkets: [],
        sourceLocale,
        owner: { locale: LocaleCode.en },
        translations: [],
      });
      translation.providerName = 'mock';

      await service.syncProduct('p1');
      await service.syncFarm('farm-latin');

      expect(prisma.product.update).not.toHaveBeenCalled();
      expect(prisma.farm.update).not.toHaveBeenCalled();
    },
  );

  it('keeps an English farm source locale when the owner UI locale changes', async () => {
    prisma.farm.findUnique.mockResolvedValue({
      id: 'farm1',
      description: 'Family orchard',
      history: null,
      ownershipType: null,
      exportMarkets: [],
      sourceLocale: LocaleCode.en,
      owner: { locale: LocaleCode.de },
      translations: [],
    });
    translation.providerName = 'mock';

    await service.syncFarm('farm1');

    expect(prisma.farm.update).not.toHaveBeenCalled();
  });

  it('does not classify a Latin product as Russian because the variety is Cyrillic', async () => {
    prisma.product.findUnique.mockResolvedValue({
      ...product,
      title: 'Apples',
      description: 'Fresh fruit',
      variety: 'Киси',
      sourceLocale: LocaleCode.en,
      owner: { locale: LocaleCode.de },
      translations: [],
    });
    translation.providerName = 'mock';

    await service.syncProduct('p1');

    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('does not treat a farm as seed copy when its name matches a seed product title', async () => {
    prisma.product.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    prisma.farm.findMany.mockResolvedValue([
      {
        id: 'named-farm',
        name: 'Fresh Kakheti peaches',
        sourceLocale: LocaleCode.en,
        description: 'ქართული მეურნეობა',
        history: null,
        ownershipType: null,
        exportMarkets: [],
      },
    ]);
    translation.providerName = 'mock';

    await service.backfill();

    expect(prisma.farm.update).toHaveBeenCalledWith({
      where: { id: 'named-farm' },
      data: { sourceLocale: 'ka' },
    });
  });

  it('retries reconciliation after another instance fails, and takes over a free lock', async () => {
    let acquireAttempts = 0;
    prisma.$queryRaw.mockImplementation(
      async (strings: TemplateStringsArray, ...values: unknown[]) => {
        const sql = sqlText(strings);
        if (sql.includes('RETURNING')) {
          acquireAttempts += 1;
          if (acquireAttempts === 1) return [];
          lockOwner = values.find(
            (value) => typeof value === 'string' && value.includes('-'),
          ) as string;
          return [{ fence: lockFence }];
        }
        if (sql.includes('lockedBy')) {
          return [{ fence: lockFence, lockedBy: lockOwner }];
        }
        return [{ status: 'failed', lockedAt: null, stale: false }];
      },
    );

    await service.backfill();

    expect(service.reconciliationStatus()).toBe('complete');
    expect(acquireAttempts).toBe(2);
  });

  it('keeps waiting past 60 seconds and becomes ready when the other instance completes', async () => {
    jest.useFakeTimers();
    service.configureReconciliationTiming({ lockWaitPollMs: 500 });
    let polls = 0;
    prisma.$queryRaw.mockImplementation(async (strings: TemplateStringsArray) => {
      const sql = sqlText(strings);
      if (sql.includes('RETURNING')) return [];
      polls += 1;
      if (polls < 130) {
        return [{ status: 'running', lockedAt: new Date(), stale: false }];
      }
      return [{ status: 'complete', lockedAt: null, stale: false }];
    });

    const run = service.backfill();
    const ready = service.whenReady();
    await jest.advanceTimersByTimeAsync(70_000);
    await run;
    await ready;

    expect(polls).toBeGreaterThan(120);
    expect(service.reconciliationStatus()).toBe('complete');
    jest.useRealTimers();
  });

  it('refreshes the lease during processing that lasts longer than 10 minutes', async () => {
    jest.useFakeTimers();
    service.configureReconciliationTiming({ lockHeartbeatMs: 30_000, lockStaleMs: 10 * 60 * 1000 });
    let releaseFind: (() => void) | undefined;
    let firstFind = true;
    prisma.product.findMany.mockImplementation(() => {
      if (!firstFind) return Promise.resolve([]);
      firstFind = false;
      return new Promise((resolve) => {
        releaseFind = () => resolve([]);
      });
    });

    const run = service.backfill();
    await Promise.resolve();
    await jest.advanceTimersByTimeAsync(11 * 60 * 1000);
    const heartbeatCalls = (prisma.$executeRaw as jest.Mock).mock.calls.filter((call) =>
      sqlText(call[0]).includes('lockedAt'),
    );
    expect(heartbeatCalls.length).toBeGreaterThan(10);

    releaseFind?.();
    await run;
    expect(service.reconciliationStatus()).toBe('complete');
  });

  it('does not mark the instance failed only because the peer is still reconciling', async () => {
    jest.useFakeTimers();
    let polls = 0;
    prisma.$queryRaw.mockImplementation(async (strings: TemplateStringsArray) => {
      const sql = sqlText(strings);
      if (sql.includes('RETURNING')) return [];
      polls += 1;
      if (polls < 5) {
        return [{ status: 'running', lockedAt: new Date(), stale: false }];
      }
      return [{ status: 'complete', lockedAt: null, stale: false }];
    });

    const run = service.backfill();
    await jest.advanceTimersByTimeAsync(2_000);
    await run;

    expect(service.reconciliationStatus()).toBe('complete');
    await expect(service.whenReady()).resolves.toBeUndefined();
    jest.useRealTimers();
  });

  it('generates real translations after the provider leaves mock', async () => {
    const pending = {
      locale: LocaleCode.en,
      status: MessageTranslationStatus.pending,
      sourceHash: hash,
      provider: 'mock',
    };
    prisma.product.findUnique.mockResolvedValue({
      ...product,
      translations: [pending],
    });
    translation.providerName = 'openai';
    translation.translateText.mockResolvedValue({
      translatedText: 'grapes',
      provider: 'openai',
    });

    await service.syncProduct('p1');

    expect(translation.translateText).toHaveBeenCalled();
    expect(prisma.productTranslation.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: MessageTranslationStatus.completed,
          provider: 'openai',
        }),
      }),
    );
  });
});
