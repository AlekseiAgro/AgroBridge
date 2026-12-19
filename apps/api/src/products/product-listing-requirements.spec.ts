import 'reflect-metadata';
import { readFileSync } from 'fs';
import { join } from 'path';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  LISTING_REQUIRED_FIELDS,
  isListingComplete,
  listingRequirementIssues,
  harvestStatusCategoryConflict,
  harvestStatusUnavailableForCategory,
  harvestStatusUnavailableMessage,
  publishedListingIncompleteMessage,
  publishedListingIssues,
} from '@agrobridge/shared';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

const WEB = join(__dirname, '../../../web');
const LOCALES = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;
const I18N_KEYS = [
  'product.requiredMark',
  'product.requiredToPublish',
  'product.listingRequiredHint',
  'product.listingRequiredHintSupply',
  'product.listingErrors.title',
  'product.listingErrors.category',
  'product.listingErrors.unit',
  'product.listingErrors.priceFrom',
  'product.listingErrors.priceCurrency',
  'product.listingErrors.harvestStatus',
  'product.harvestStatusUnavailable',
  'harvest.statusRequiredHint',
  'harvest.statusMissingPrompt',
  'harvest.availabilityMissingPrompt',
  'harvest.availabilityLabel',
] as const;

type Nested = Record<string, unknown>;

function messages(locale: string): Nested {
  return JSON.parse(readFileSync(join(WEB, 'messages', `${locale}.json`), 'utf8')) as Nested;
}

function read(obj: Nested, path: string): string {
  const value = path.split('.').reduce<unknown>((acc, key) => {
    if (!acc || typeof acc !== 'object') return undefined;
    return (acc as Nested)[key];
  }, obj);
  if (typeof value !== 'string') {
    throw new Error(`Missing string ${path}`);
  }
  return value;
}

const complete = {
  title: 'Kakheti hazelnuts',
  category: 'nuts',
  unit: 'kg',
  priceFrom: 4.2,
  priceCurrency: 'GEL',
  harvestStatus: 'available',
};

describe('listingRequirementIssues', () => {
  it('accepts a complete published listing and allows empty optional fields', () => {
    expect(listingRequirementIssues(complete)).toEqual([]);
    expect(isListingComplete(complete)).toBe(true);
    expect(LISTING_REQUIRED_FIELDS).toEqual([
      'title',
      'category',
      'unit',
      'priceFrom',
      'priceCurrency',
      'harvestStatus',
    ]);
  });

  it('rejects a missing or draft title', () => {
    expect(listingRequirementIssues({ ...complete, title: '' })).toEqual(['title']);
    expect(listingRequirementIssues({ ...complete, title: 'Untitled product' })).toEqual([
      'title',
    ]);
    expect(listingRequirementIssues({ ...complete, title: 'Новый товар' })).toEqual(['title']);
    expect(listingRequirementIssues({ ...complete, title: 'X' })).toEqual(['title']);
  });

  it('rejects a missing price, category, unit, or currency', () => {
    expect(listingRequirementIssues({ ...complete, category: null })).toEqual(['category']);
    expect(listingRequirementIssues({ ...complete, unit: '' })).toEqual(['unit']);
    expect(listingRequirementIssues({ ...complete, priceFrom: null })).toEqual(['priceFrom']);
    expect(listingRequirementIssues({ ...complete, priceFrom: 0 })).toEqual(['priceFrom']);
    expect(listingRequirementIssues({ ...complete, priceCurrency: null })).toEqual([
      'priceCurrency',
    ]);
  });

  it('requires a harvest status allowed for the category', () => {
    expect(listingRequirementIssues({ ...complete, harvestStatus: null })).toEqual([
      'harvestStatus',
    ]);
    expect(listingRequirementIssues({ ...complete, harvestStatus: 'ripe' })).toEqual([
      'harvestStatus',
    ]);
    expect(listingRequirementIssues({ ...complete, harvestStatus: 'growing' })).toEqual([]);
    expect(
      listingRequirementIssues({ ...complete, category: 'seeds', harvestStatus: 'growing' }),
    ).toEqual(['harvestStatus']);
    expect(
      listingRequirementIssues({ ...complete, category: 'packaging', harvestStatus: 'limited' }),
    ).toEqual([]);
  });

  it('does not treat description, quantity, or farm as required', () => {
    expect(
      listingRequirementIssues({
        ...complete,
      }),
    ).toEqual([]);
  });
});

describe('publishedListingIssues', () => {
  it('never blocks draft saves', () => {
    expect(
      publishedListingIssues({
        nextPublished: false,
        next: { title: 'Untitled product' },
      }),
    ).toEqual([]);
  });

  it('requires a complete listing on first publish', () => {
    expect(
      publishedListingIssues({
        nextPublished: true,
        next: { title: 'Hazelnuts' },
        previousPublished: false,
      }),
    ).toEqual(['category', 'unit', 'priceFrom', 'priceCurrency', 'harvestStatus']);
  });

  it('keeps published listings without a harvest status editable and published', () => {
    const { harvestStatus: _omitted, ...withoutStatus } = complete;
    expect(
      publishedListingIssues({
        nextPublished: true,
        next: { ...withoutStatus, priceFrom: 5 },
        previousPublished: true,
        previous: withoutStatus,
      }),
    ).toEqual([]);
    expect(
      publishedListingIssues({
        nextPublished: true,
        next: withoutStatus,
        previousPublished: true,
        previous: complete,
      }),
    ).toEqual(['harvestStatus']);
    expect(
      publishedListingIssues({
        nextPublished: false,
        next: withoutStatus,
        previousPublished: true,
      }),
    ).toEqual([]);
  });

  it('grandfathers already-published incomplete listings unless a field is newly broken', () => {
    const incomplete = { title: 'Hazelnuts' };
    expect(
      publishedListingIssues({
        nextPublished: true,
        next: { ...incomplete, title: 'Updated hazelnuts' },
        previousPublished: true,
        previous: incomplete,
      }),
    ).toEqual([]);
    expect(
      publishedListingIssues({
        nextPublished: true,
        next: { ...complete, title: 'Untitled product', priceFrom: 2 },
        previousPublished: true,
        previous: complete,
      }),
    ).toEqual(['title']);
  });

  it('builds a stable API message', () => {
    expect(publishedListingIncompleteMessage(['title', 'priceFrom'])).toContain('Missing: title, priceFrom');
  });

  it('says a set status is unavailable instead of reporting it missing', () => {
    const next = { category: 'seeds', harvestStatus: 'growing' };
    const message = publishedListingIncompleteMessage(['harvestStatus'], next);
    expect(message).toBe(
      'harvestStatus growing is not available for category seeds. Choose one of: available, limited, soldOut',
    );
    expect(message).not.toContain('Missing');
    expect(publishedListingIncompleteMessage(['priceFrom', 'harvestStatus'], next)).toBe(
      `${publishedListingIncompleteMessage(['priceFrom'])}. ${harvestStatusUnavailableMessage(next)}`,
    );
    expect(
      publishedListingIncompleteMessage(['harvestStatus'], { category: 'seeds', harvestStatus: null }),
    ).toContain('Missing: harvestStatus');
  });
});

describe('harvest status and category compatibility', () => {
  it('flags only a known status the category does not offer', () => {
    expect(harvestStatusUnavailableForCategory({ category: 'seeds', harvestStatus: 'growing' })).toBe(
      true,
    );
    expect(harvestStatusUnavailableForCategory({ category: 'seeds', harvestStatus: 'available' })).toBe(
      false,
    );
    expect(harvestStatusUnavailableForCategory({ category: 'fruits', harvestStatus: 'growing' })).toBe(
      false,
    );
    expect(harvestStatusUnavailableForCategory({ category: 'other', harvestStatus: 'growing' })).toBe(
      true,
    );
    expect(harvestStatusUnavailableForCategory({ category: 'honey', harvestStatus: 'growing' })).toBe(
      true,
    );
    expect(harvestStatusUnavailableForCategory({ category: 'seeds', harvestStatus: null })).toBe(false);
  });

  it('rejects a new pair on create', () => {
    expect(
      harvestStatusCategoryConflict({ next: { category: 'packaging', harvestStatus: 'growing' } }),
    ).toBe(true);
  });

  it('rejects moving a growing listing into a supply category', () => {
    expect(
      harvestStatusCategoryConflict({
        next: { category: 'seeds', harvestStatus: 'growing' },
        previous: { category: 'vegetables', harvestStatus: 'growing' },
      }),
    ).toBe(true);
  });

  it('rejects choosing growing on a supply listing that had no status', () => {
    expect(
      harvestStatusCategoryConflict({
        next: { category: 'seeds', harvestStatus: 'growing' },
        previous: { category: 'seeds', harvestStatus: null },
      }),
    ).toBe(true);
  });

  it('keeps an existing unchanged pair editable', () => {
    expect(
      harvestStatusCategoryConflict({
        next: { category: 'seeds', harvestStatus: 'growing' },
        previous: { category: 'seeds', harvestStatus: 'growing' },
      }),
    ).toBe(false);
  });

  it('allows fixing the status or leaving supplies', () => {
    expect(
      harvestStatusCategoryConflict({
        next: { category: 'seeds', harvestStatus: 'available' },
        previous: { category: 'seeds', harvestStatus: 'growing' },
      }),
    ).toBe(false);
    expect(
      harvestStatusCategoryConflict({
        next: { category: 'vegetables', harvestStatus: 'growing' },
        previous: { category: 'seeds', harvestStatus: 'growing' },
      }),
    ).toBe(false);
  });
});

describe('product form listing requirements', () => {
  const form = readFileSync(join(WEB, 'src/components/ProductForm.tsx'), 'utf8');

  it('reuses the shared listing helper and blocks invalid publish before fetch', () => {
    expect(form).toContain('listingRequirementIssues');
    expect(form).toContain('publishedListingIssues');
    expect(form).toContain("intent === 'publish'");
    expect(form).toContain("t(`listingErrors.${issue}`)");
    expect(form.indexOf('listingRequirementIssues')).toBeLessThan(form.indexOf('await fetch('));
  });

  it('marks existing required fields without adding HTML required on publish-only fields', () => {
    expect(form).toContain("t('requiredMark')");
    expect(form).toContain("t('requiredToPublish')");
    expect(form).toContain("t('listingRequiredHint')");
    expect(form).toContain("t('listingRequiredHintSupply')");
    expect(form).toContain("t('title')");
    expect(form).toContain("t('category')");
    expect(form).toContain("t('priceFrom')");
    expect(form).toContain("t('priceCurrency')");
    expect(form).toMatch(/name="title"[\s\S]*\n\s+required/);
    expect(form).not.toMatch(/name="category"[\s\S]{0,240}\n\s+required\b/);
    expect(form).not.toMatch(/name="unit"[\s\S]{0,240}\n\s+required\b/);
    expect(form).not.toMatch(/name="priceFrom"[\s\S]{0,240}\n\s+required\b/);
    expect(form).toContain('aria-required="true"');
  });
});

describe('product DTO still allows incomplete drafts', () => {
  it('accepts a title-only create and optional listing fields', async () => {
    const createErrors = await validate(plainToInstance(CreateProductDto, { title: 'Hazelnuts' }));
    expect(createErrors).toEqual([]);

    const updateErrors = await validate(
      plainToInstance(UpdateProductDto, { description: 'Optional note' }),
    );
    expect(updateErrors).toEqual([]);
  });

  it('still requires a title string on create at the DTO layer', async () => {
    const errors = await validate(plainToInstance(CreateProductDto, { isPublished: true }));
    expect(errors.some((error) => error.property === 'title')).toBe(true);
  });
});

describe('listing requirement i18n', () => {
  it.each(LOCALES)('%s has listing requirement keys', (locale) => {
    const data = messages(locale);
    for (const key of I18N_KEYS) {
      expect(read(data, key).trim().length).toBeGreaterThan(0);
    }
  });

  it('says a draft still needs a title and leaves other listing fields for later', () => {
    const en = read(messages('en'), 'product.listingRequiredHint').toLowerCase();
    expect(en).toContain('title is required to save a draft');
    expect(en).not.toContain('incomplete draft');

    const ru = read(messages('ru'), 'product.listingRequiredHint');
    expect(ru).toContain('Чтобы сохранить черновик, нужно название');
    expect(ru).toContain('перед публикацией');
    expect(ru.toLowerCase()).not.toContain('котиров');
    expect(ru).not.toContain('Неполную карточку');

    expect(read(messages('en'), 'product.requiredToPublish')).toBe('Required to publish');
    expect(read(messages('ru'), 'product.requiredToPublish')).toBe('Обязательно для публикации');
    expect(read(messages('en'), 'product.publishHint')).toContain('Save keeps a draft');
  });

  it.each(LOCALES)('%s localizes the photo rule and show-original control', (locale) => {
    expect(read(messages(locale), 'product.photoRequiredToPublish').trim().length).toBeGreaterThan(0);
    expect(read(messages(locale), 'catalog.showOriginal').trim().length).toBeGreaterThan(0);
    expect(read(messages(locale), 'catalog.showTranslation').trim().length).toBeGreaterThan(0);
    expect(read(messages(locale), 'catalog.showingOriginalIn')).toContain('{language}');
    expect(read(messages(locale), 'farm.registeredName').trim().length).toBeGreaterThan(0);
  });

  it('links catalog and product pages to the farm profile', () => {
    const catalog = readFileSync(join(WEB, 'src/components/CatalogProductCard.tsx'), 'utf8');
    expect(readFileSync(join(WEB, 'src/app/[locale]/catalog/page.tsx'), 'utf8')).toContain(
      '<CatalogProductCard',
    );
    const product = readFileSync(join(WEB, 'src/app/[locale]/products/[id]/page.tsx'), 'utf8');
    const mobileStack = readFileSync(
      join(__dirname, '../../../mobile/src/navigation/RootStack.tsx'),
      'utf8',
    );
    expect(catalog).toContain('FarmLink');
    expect(catalog).toContain('/farms/');
    expect(product).toContain('FarmLink');
    expect(product).toContain('OriginalToggleButton');
    expect(mobileStack).toContain('FarmDetail');
  });

  it.each(['ka', 'ru', 'de', 'fr', 'it', 'es'] as const)(
    '%s does not leave listing keys in English',
    (locale) => {
      const data = messages(locale);
      const en = messages('en');
      const leftover: string[] = [];
      for (const key of I18N_KEYS) {
        if (key === 'product.requiredMark') continue;
        if (read(data, key) === read(en, key)) leftover.push(key);
      }
      expect(leftover).toEqual([]);
    },
  );
});
