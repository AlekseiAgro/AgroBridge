import { LocaleCode, MessageTranslationStatus } from '@prisma/client';
import {
  CatalogTranslationService,
  machineTranslationEnabled,
  productSourceHash,
} from './catalog-translation.service';

describe('machine translation gate', () => {
  it('stays off for the mock provider and on for a real provider', () => {
    expect(machineTranslationEnabled('mock')).toBe(false);
    expect(machineTranslationEnabled('openai')).toBe(true);
  });
});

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
      update: jest.fn(),
    },
    farmTranslation: {
      upsert: jest.fn(),
      update: jest.fn(),
    },
  };
  const translation = {
    providerName: 'mock',
    translateText: jest.fn(),
  };

  const service = new CatalogTranslationService(prisma as never, translation as never);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.product.findUnique.mockResolvedValue(product);
    prisma.productTranslation.upsert.mockResolvedValue({});
    prisma.productTranslation.update.mockResolvedValue({});
    translation.translateText.mockResolvedValue({
      translatedText: 'виноград',
      provider: 'mock',
    });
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
});
