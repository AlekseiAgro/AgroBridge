import { readFileSync } from 'fs';
import { join } from 'path';
import { LOCALES } from '@agrobridge/shared';
import { categoryLandingCopy } from '../../../web/src/lib/category-landing-copy';

const WEB_SRC = join(__dirname, '../../../web/src');

function readWeb(path: string) {
  return readFileSync(join(WEB_SRC, path), 'utf8');
}

describe('fruits category landing page', () => {
  it('uses the requested English title, description, and heading', () => {
    const copy = categoryLandingCopy('en', 'fruits');
    expect(copy.title).toBe('Fresh Fruit from Georgia — Producers & Suppliers | AgroBridge');
    expect(copy.description).toBe(
      'Explore fresh fruit offers from Georgian producers. Discover varieties, check availability and connect with suppliers on AgroBridge.',
    );
    const messages = JSON.parse(
      readFileSync(join(__dirname, '../../../web/messages/en.json'), 'utf8'),
    );
    expect(messages.fruitsCategory.title).toBe('Fresh Fruits from Georgia');
  });

  it('keeps fruits SEO titles distinct across locales and leaves other categories alone', () => {
    const english = categoryLandingCopy('en', 'fruits').title;
    for (const locale of LOCALES) {
      const copy = categoryLandingCopy(locale, 'fruits');
      expect(copy.title).toContain('AgroBridge');
      expect(copy.description.length).toBeGreaterThan(40);
      if (locale !== 'en') expect(copy.title).not.toBe(english);
    }
    expect(categoryLandingCopy('en', 'vegetables').title).not.toBe(english);
  });

  it('renders catalog cards, locked fruits filters, and separate empty and error states', () => {
    const page = readWeb('app/[locale]/categories/[category]/page.tsx');
    const fruits = readWeb('components/FruitsCategoryPage.tsx');
    const card = readWeb('components/CatalogProductCard.tsx');
    const filters = readWeb('components/CatalogFilters.tsx');

    expect(page).toContain("if (category === 'fruits')");
    expect(page).toContain('<FruitsCategoryPage');
    expect(page).toContain('`/catalog?category=${category}`');
    expect(fruits).toContain('<CatalogProductCard');
    expect(fruits).toContain('lockedCategory="fruits"');
    expect(fruits).toContain('resultsPath="/categories/fruits"');
    expect(fruits).toContain('href="/requests/new"');
    expect(fruits).toContain('loadError ? <p className="form-error">');
    expect(fruits).toContain('!loadError && products.length === 0');
    expect(fruits).not.toContain('Fresh Fruits from Georgia');
    expect(card).toContain('DemoListingNotice');
    expect(card).toContain('formatListedPrice(product)');
    expect(card).toContain("t('availableQuantity')");
    expect(filters).toContain("lockedCategory ? resultsPath : '/catalog'");
    expect(readWeb('app/[locale]/catalog/page.tsx')).not.toContain('lockedCategory');
  });
});
