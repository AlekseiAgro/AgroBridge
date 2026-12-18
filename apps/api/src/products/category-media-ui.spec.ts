import { createHash } from 'crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import {
  LEGACY_PRODUCT_CATEGORIES,
  PRODUCT_CATEGORIES,
  SELECTABLE_PRODUCT_CATEGORIES,
  isSelectableProductCategory,
} from '@agrobridge/shared';
import { INTERNAL_DRAFT_PRODUCT_TITLES } from '@agrobridge/shared';
import {
  CATEGORY_MEDIA,
  SHOWCASE_CATEGORIES,
  getCategoryMediaUrl,
  resolveProductCategory,
} from '../../../web/src/lib/category-media';
import {
  formatCategoryFallbackAlt,
  getProductCardImage,
  getProductCardImageAlt,
} from '../../../web/src/lib/product-image';
import { publicProductWhere } from './public-product.where';

const WEB_SRC = join(__dirname, '../../../web/src');
const WEB_PUBLIC = join(__dirname, '../../../web/public');
const MESSAGES_DIR = join(__dirname, '../../../web/messages');
const LOCALES = ['en', 'ru', 'ka', 'de', 'fr', 'it', 'es'] as const;
const CATEGORY_KEYS = [
  'fruits',
  'vegetables',
  'berries',
  'nuts',
  'wine',
  'dairy',
  'honey',
  'mineralWater',
  'spices',
  'tea',
  'bayLeaf',
  'essentialOils',
  'organic',
  'other',
] as const;

function readWeb(path: string) {
  return readFileSync(join(WEB_SRC, path), 'utf8');
}

function publicFileFor(url: string) {
  return join(WEB_PUBLIC, url.replace(/^\//, ''));
}

function sha256(path: string) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function messages(locale: string) {
  return JSON.parse(readFileSync(join(MESSAGES_DIR, `${locale}.json`), 'utf8')) as {
    catalog: {
      categories: Record<string, string>;
      categoryAlts: Record<string, string>;
      categoryFallbackAlt: string;
      noProductPhoto: string;
      noProductPhotoAlt: string;
    };
  };
}

describe('category media mapping', () => {
  it('maps showcase and legacy category ids to existing public assets', () => {
    for (const url of Object.values(CATEGORY_MEDIA)) {
      expect(url.startsWith('/images/')).toBe(true);
      expect(existsSync(publicFileFor(url))).toBe(true);
    }
    for (const category of [...SELECTABLE_PRODUCT_CATEGORIES, ...LEGACY_PRODUCT_CATEGORIES]) {
      expect(CATEGORY_MEDIA[category]).toBe(`/images/categories/${category}.jpg`);
      expect(getCategoryMediaUrl(category)).toBe(`/images/categories/${category}.jpg`);
      expect(existsSync(publicFileFor(getCategoryMediaUrl(category)))).toBe(true);
    }
  });

  it('resolves images by stable category id, not labels or locale', () => {
    expect(getCategoryMediaUrl('nuts')).toBe('/images/categories/nuts.jpg');
    expect(getCategoryMediaUrl('wine')).toBe('/images/categories/wine.jpg');
    expect(getCategoryMediaUrl('mineralWater')).toBe('/images/categories/mineralWater.jpg');
    expect(getCategoryMediaUrl('Орехи')).toBe('/images/categories/other.jpg');
    expect(getCategoryMediaUrl('nuts.jpg')).toBe('/images/categories/other.jpg');
    expect(getCategoryMediaUrl('nut')).toBe('/images/categories/other.jpg');
    expect(resolveProductCategory('tea')).toBe('tea');
    expect(resolveProductCategory(null)).toBe('other');
    expect(getCategoryMediaUrl('fertilizers')).toBe('/images/categories/fertilizers.jpg');
    expect(resolveProductCategory('bayLeaf')).toBe('bayLeaf');
    expect(SHOWCASE_CATEGORIES).not.toContain('other');
    for (const category of SHOWCASE_CATEGORIES) {
      expect(isSelectableProductCategory(category)).toBe(true);
    }
  });

  it('does not share one image file across unrelated product categories', () => {
    const hashes = SELECTABLE_PRODUCT_CATEGORIES.map((category) => {
      const file = publicFileFor(getCategoryMediaUrl(category));
      return { category, hash: sha256(file), bytes: statSync(file).size };
    });

    const byHash = new Map<string, string[]>();
    for (const row of hashes) {
      byHash.set(row.hash, [...(byHash.get(row.hash) ?? []), row.category]);
    }

    const duplicates = [...byHash.entries()].filter(([, cats]) => cats.length > 1);
    expect(duplicates).toEqual([]);
    expect(byHash.size).toBe(SELECTABLE_PRODUCT_CATEGORIES.length);
    expect(hashes.every((row) => row.bytes > 20_000 && row.bytes < 600_000)).toBe(true);
  });

  it('keeps other on its own still, independent from the home hero', () => {
    const otherHash = sha256(publicFileFor(CATEGORY_MEDIA.other));
    const heroHash = sha256(join(WEB_PUBLIC, 'images/hero/kakheti-valley.svg'));
    expect(CATEGORY_MEDIA.other).toBe('/images/categories/other.jpg');
    expect(otherHash).not.toBe(heroHash);

    for (const category of SELECTABLE_PRODUCT_CATEGORIES) {
      expect(sha256(publicFileFor(getCategoryMediaUrl(category)))).not.toBe(otherHash);
      expect(sha256(publicFileFor(getCategoryMediaUrl(category)))).not.toBe(heroHash);
    }
  });

  it('stores one jpeg per mapped category including other, with no leftover unused files', () => {
    const files = readdirSync(join(WEB_PUBLIC, 'images/categories')).filter((name) =>
      name.endsWith('.jpg'),
    );
    expect(files.sort()).toEqual(
      Object.values(CATEGORY_MEDIA)
        .map((url) => url.replace('/images/categories/', ''))
        .sort(),
    );
  });
});

describe('product image precedence and honest fallback alt', () => {
  it('prefers an uploaded product photo and never uses a category still', () => {
    const image = getProductCardImage({
      category: 'honey',
      images: [{ id: 'img1', url: '/api/uploads/products/p1/a.jpg', sortOrder: 0, isPrimary: true, kind: 'overview' }],
    });
    expect(image).toEqual({ url: '/api/uploads/products/p1/a.jpg' });
  });

  it('does not fall back to a category still when no product photo exists', () => {
    expect(getProductCardImage({ category: 'honey', images: [] })).toBeNull();
    expect(getProductCardImage({ category: 'organic', images: [] })).toBeNull();
    expect(getProductCardImage({ category: 'unknown-group' })).toBeNull();
  });

  it('describes a missing photo as absent, not as a category illustration', () => {
    const fallbackAlt = formatCategoryFallbackAlt('honey', (key, values) => {
      if (key === 'categories.honey') return 'Honey';
      if (key === 'categoryFallbackAlt') return `Category illustration: ${values?.category}`;
      return key;
    });
    expect(fallbackAlt).toBe('Category illustration: Honey');
    expect(getProductCardImageAlt({
      hasProductPhoto: false,
      productTitle: 'Acacia honey 500g',
      noPhotoAlt: 'No product photo available',
    })).toBe('No product photo available');
    expect(getProductCardImageAlt({
      hasProductPhoto: true,
      productTitle: 'Acacia honey 500g',
      noPhotoAlt: 'No product photo available',
    })).toBe('Acacia honey 500g');
  });
});

describe('category localization and catalog surfaces', () => {
  it('has category names, alt text, and fallback copy in all seven locales', () => {
    for (const locale of LOCALES) {
      const catalog = messages(locale).catalog;
      expect(catalog.categoryFallbackAlt).toContain('{category}');
      expect(catalog.noProductPhoto.trim().length).toBeGreaterThan(0);
      expect(catalog.noProductPhotoAlt.trim().length).toBeGreaterThan(0);
      expect(catalog.noProductPhotoAlt.toLowerCase()).not.toContain('category');
      for (const key of PRODUCT_CATEGORIES) {
        expect(catalog.categories[key].trim().length).toBeGreaterThan(0);
      }
      for (const key of CATEGORY_KEYS) {
        expect(catalog.categoryAlts[key].trim().length).toBeGreaterThan(0);
      }
      if (locale !== 'ru') {
        const blob = `${Object.values(catalog.categories).join(' ')} ${Object.values(catalog.categoryAlts).join(' ')} ${catalog.categoryFallbackAlt} ${catalog.noProductPhoto} ${catalog.noProductPhotoAlt}`;
        expect(blob).not.toMatch(/[А-Яа-яЁё]/);
      }
      if (locale !== 'en') {
        expect(catalog.noProductPhoto).not.toBe('No product photo');
        expect(catalog.noProductPhotoAlt).not.toBe('No product photo available');
      }
    }
  });

  it('wires meaningful alts into category tiles and catalog cards', () => {
    const showcase = readWeb('components/CategoryShowcase.tsx');
    const catalog = readWeb('components/CatalogProductCard.tsx');
    expect(readWeb('app/[locale]/catalog/page.tsx')).toContain('<CatalogProductCard');
    const farm = readWeb('components/FarmProfileView.tsx');
    const dashboard = readWeb('app/[locale]/dashboard/products/page.tsx');
    const detail = readWeb('app/[locale]/products/[id]/page.tsx');

    expect(showcase).toContain('categoryAlts.${category}');
    expect(showcase).not.toMatch(/alt=""/);
    expect(catalog).toContain('getProductCardImageAlt');
    expect(catalog).toContain('ProductPhotoPlaceholder');
    expect(catalog).toContain('noProductPhotoAlt');
    expect(catalog).not.toContain('formatCategoryFallbackAlt');
    expect(catalog).not.toMatch(/alt=""/);
    expect(farm).toContain('getProductCardImageAlt');
    expect(farm).toContain('ProductPhotoPlaceholder');
    expect(dashboard).toContain('getProductCardImageAlt');
    expect(dashboard).toContain('ProductPhotoPlaceholder');
    expect(detail).toContain('getRenderableProductImages');
    expect(detail).toContain('ProductPhotoPlaceholder');
    expect(detail).not.toContain('formatCategoryFallbackAlt');
    expect(detail).toContain('productName={productName}');
    const gallery = readWeb('components/ProductImageGallery.tsx');
    expect(gallery).toMatch(/alt=\{productName\}/);
    expect(detail).toContain('catalogDisplayTitle(product)');
  });

  it('does not weaken public product visibility rules', () => {
    expect(publicProductWhere.isPublished).toBe(true);
    expect(publicProductWhere.moderationStatus).toBe('approved');
    expect(INTERNAL_DRAFT_PRODUCT_TITLES).toContain('Новый товар');
    expect(readWeb('app/[locale]/catalog/page.tsx')).not.toContain('isPubliclyListedProduct');
  });

  it('keeps the category section in the existing visual language without overflow-x hidden', () => {
    const css = readWeb('app/globals.css');
    const blockStart = css.indexOf('.category-showcase__intro {');
    const blockEnd = css.indexOf('.home-audience {', blockStart);
    const showcaseCss = css.slice(blockStart, blockEnd);

    expect(blockStart).toBeGreaterThan(-1);
    expect(blockEnd).toBeGreaterThan(blockStart);
    expect(showcaseCss).toContain('aspect-ratio: 4 / 3');
    expect(showcaseCss).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');
    expect(css).toMatch(/\.category-showcase__title \{[^}]*clamp\(1\.6rem, 3vw, 2\.15rem\)/);
    expect(showcaseCss).not.toMatch(/overflow-x:\s*hidden/);
    expect(css).toContain('grid-template-columns: repeat(6, minmax(0, 1fr))');
    expect(css).toContain('@container marketplace (max-width: 40rem)');
  });
});
