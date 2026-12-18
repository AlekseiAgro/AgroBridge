import { readFileSync } from 'fs';
import { join } from 'path';

const WEB_SRC = join(__dirname, '../../../web/src');

function source(path: string): string {
  return readFileSync(join(WEB_SRC, path), 'utf8');
}

function catalogCard(): string {
  const page = source('app/[locale]/catalog/page.tsx');
  expect(page).toContain('<CatalogProductCard');
  return source('components/CatalogProductCard.tsx');
}

describe('general catalog product cards', () => {
  it('do not render the product description, an excerpt, or a placeholder for it', () => {
    const page = source('app/[locale]/catalog/page.tsx');
    const card = source('components/CatalogProductCard.tsx');
    expect(page).not.toContain('catalogDisplayDescription');
    expect(card).not.toContain('catalogDisplayDescription');
    expect(page).not.toMatch(/\.description\b/);
    expect(card).not.toMatch(/\.description\b/);
    expect(page).not.toContain('product-list__desc');
    expect(card).not.toContain('product-list__desc');
    expect(card).not.toMatch(/description|excerpt|line-clamp|lineClamp|truncate/i);
  });

  it('keep every other card field and link', () => {
    const card = catalogCard();
    for (const fragment of [
      'getProductCardImage',
      'className="product-list__media"',
      '<ProductPhotoPlaceholder',
      'href={`/products/${product.id}`} className="product-list__title"',
      'catalogDisplayTitle(product)',
      '<CardOriginalTitle',
      '<FarmLink',
      'product.country',
      '<VerifiedBadge',
      "t(`categories.${product.category as 'fruits'}`)",
      '<HarvestStatusBadge',
      'preorderEnabled={product.preorderEnabled}',
      "listedPrice ?? t('priceOnRequest')",
      '<CertificateBadges',
      "t('sellerRating')",
      'reviewsHref={`/users/${product.owner.id}/reviews`}',
      "t('availableQuantity')",
    ]) {
      expect(card).toContain(fragment);
    }
    expect(card).not.toContain('MarketOpportunityBadge');
    expect(card).not.toContain('QualityScoreChip');
    expect(card).not.toContain('qualityScore');
    expect(card).not.toContain('product.opportunity');
  });

  it('keep the full description on the product detail page', () => {
    const detail = source('app/[locale]/products/[id]/page.tsx');
    expect(detail).toContain('{catalogDisplayDescription(product) || product.description ? (');
    expect(detail).toContain('<h2 className="section-title">{t(\'description\')}</h2>');
    expect(detail).toContain('display={catalogDisplayDescription(product)}');
    expect(detail).toContain('source={product.source?.description ?? product.description}');
    expect(detail).not.toMatch(/description[^\n]*\.(slice|substring)\(/);
  });

  it('keep the description field in the product form', () => {
    const form = source('components/ProductForm.tsx');
    expect(form).toContain("t('description')");
    expect(form).toContain('value={description}');
  });
});
