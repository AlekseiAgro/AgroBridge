import { readFileSync } from 'fs';
import { join } from 'path';
import { LOCALES } from '@agrobridge/shared';

const WEB = join(__dirname, '../../../web');

function readWeb(path: string) {
  return readFileSync(join(WEB, 'src', path), 'utf8');
}

type Nested = Record<string, unknown>;

function home(locale: string): Nested {
  const messages = JSON.parse(readFileSync(join(WEB, 'messages', `${locale}.json`), 'utf8')) as Nested;
  return messages.home as Nested;
}

function flatten(node: Nested, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out[path] = value;
    else if (value && typeof value === 'object') Object.assign(out, flatten(value as Nested, path));
  }
  return out;
}

const NEW_HOME_KEYS = [
  'searchLabel',
  'searchPlaceholder',
  'searchHint',
  'ctaSell',
  'capabilitiesLabel',
  'capabilities.moderation',
  'capabilities.verification',
  'capabilities.requests',
  'capabilities.harvest',
  'capabilities.languages',
  'catalogLink',
  'audience.buyers.title',
  'audience.buyers.points.browse',
  'audience.buyers.points.request',
  'audience.buyers.points.quote',
  'audience.buyers.link',
  'audience.sellers.title',
  'audience.sellers.points.publish',
  'audience.sellers.points.respond',
  'audience.sellers.points.harvest',
  'audience.sellers.link',
  'closingTitle',
  'closingText',
  'closingTextSignedIn',
];

describe('homepage stage 5', () => {
  const page = readWeb('app/[locale]/page.tsx');
  const search = readWeb('components/HomeSearch.tsx');
  const href = readWeb('lib/home-search.ts');
  const audience = readWeb('components/HomeAudience.tsx');
  const showcase = readWeb('components/CategoryShowcase.tsx');

  it('sends hero searches to the existing catalog q parameter in the current locale', () => {
    expect(page).toContain('<HomeSearch />');
    expect(search).toContain("import { useRouter } from '@/i18n/navigation';");
    expect(search).toContain('router.push(catalogSearchHref(q));');
    expect(search).toContain('role="search"');
    expect(search).toContain('name="q"');
    expect(search).toContain('type="search"');
    expect(search).toContain('method="get"');
    expect(search).toContain('action={`/${locale}/catalog`}');
    expect(search).toContain("tc('applyFilters')");
    expect(search).toContain("t('searchLabel')");
    expect(search).not.toContain('fetch(');
    expect(search).not.toContain('/products');
    expect(href).toContain('rawQuery.trim()');
    expect(href).toContain("if (!q) return '/catalog';");
    expect(href).toContain('new URLSearchParams({ q })');
  });

  it('links product groups and supplies to existing catalog category filters', () => {
    expect(showcase).toContain('href={`/catalog?category=${category}`}');
    expect(showcase).toContain('SHOWCASE_CATEGORIES.map');
    for (const id of ['fertilizers', 'seeds', 'packaging', 'irrigation', 'agriculturalMachinery']) {
      expect(showcase).toContain(`'${id}'`);
    }
    expect(showcase).toContain("tc('categoryGroups.supplies')");
    expect(audience).toContain("href: '/buyers'");
    expect(audience).toContain("href: '/sellers'");
  });

  it('keeps public market indicators, sponsored slots and invented metrics off the homepage', () => {
    for (const source of [page, search, audience, showcase]) {
      expect(source).not.toMatch(/QualityScoreChip|MarketOpportunityBadge|MarketInsightButton|qualityScore|opportunity/);
      expect(source).not.toMatch(/sponsor/i);
    }
    for (const locale of LOCALES) {
      for (const [key, value] of Object.entries(flatten(home(locale)))) {
        expect({ key, value: value.replace(/B2B/g, '') }).not.toEqual(
          expect.objectContaining({ value: expect.stringMatching(/\d/) }),
        );
      }
    }
  });

  it('keeps homepage copy in message files, not hardcoded in components', () => {
    for (const source of [page, search, audience, showcase]) {
      expect(source).not.toMatch(/>\s*[A-Za-z][^<>{}]*</);
      expect(source).not.toMatch(/(placeholder|aria-label)="[A-Za-z]/);
    }
  });

  it('translates every new homepage string in all seven locales', () => {
    const en = flatten(home('en'));
    expect(LOCALES).toHaveLength(7);
    for (const locale of LOCALES) {
      const strings = flatten(home(locale));
      for (const key of NEW_HOME_KEYS) {
        expect({ locale, key, value: strings[key]?.trim() ?? '' }).toEqual(
          expect.objectContaining({ value: expect.stringMatching(/\S/) }),
        );
        if (locale !== 'en') {
          expect({ locale, key, same: strings[key] === en[key] }).toEqual({ locale, key, same: false });
        }
      }
      expect(Object.keys(strings).sort()).toEqual(Object.keys(en).sort());
    }
  });

  it('preserves homepage metadata and structured data', () => {
    expect(page).toContain("staticPublicMetadata(locale, 'home')");
    expect(page).toContain('buildHomeJsonLd({');
    expect(page).toContain("description: t('subtitle')");
    expect(page).toContain("slogan: t('headline')");
    expect(page.match(/<h1[\s>]/g)).toHaveLength(1);
  });
});
