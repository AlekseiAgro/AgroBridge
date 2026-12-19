import { readFileSync } from 'fs';
import { join } from 'path';
import { CATALOG_CATEGORIES, availabilityProfileOf, restockLabelKey } from '@agrobridge/shared';
import {
  availabilityBadgeParts,
  formatExpectedDate,
} from '../../../web/src/lib/availability-badges';

const WEB_ROOT = join(__dirname, '../../../web');
const readWeb = (path: string) => readFileSync(join(WEB_ROOT, path), 'utf8');
const LOCALES = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;
const messages = (locale: string) => JSON.parse(readWeb(`messages/${locale}.json`));

const NOW = new Date('2026-12-17T12:00:00.000Z');
const FUTURE = '2027-03-01T00:00:00.000Z';
const PAST = '2026-11-01T00:00:00.000Z';

const STATUSES = [null, 'available', 'limited', 'growing', 'soldOut'] as const;
const PROFILE_SAMPLES = {
  crop: 'vegetables',
  produced: 'honey',
  planting: 'seeds',
  supplies: 'fertilizers',
  legacy: 'other',
} as const;

describe('availability badge parts', () => {
  for (const [profile, category] of Object.entries(PROFILE_SAMPLES)) {
    for (const status of STATUSES) {
      for (const preorderEnabled of [false, true]) {
        for (const restockExpected of [false, true]) {
          it(`${profile} ${status} pre-order=${preorderEnabled} restock=${restockExpected}`, () => {
            const parts = availabilityBadgeParts(
              { status, category, preorderEnabled, restockExpected, expectedAvailableAt: FUTURE },
              NOW,
            );
            const growingHidden = status === 'growing' && profile !== 'crop';
            expect(parts.status).toBe(growingHidden ? null : status);
            expect(parts.preorder !== null).toBe(preorderEnabled);
            const shownDate = profile === 'crop' ? null : FUTURE;
            if (parts.preorder) expect(parts.preorder.expectedAt).toBe(shownDate);
            const restockShown = status === 'soldOut' && !preorderEnabled && restockExpected;
            expect(parts.restock !== null).toBe(restockShown);
            if (parts.restock) {
              expect(parts.restock.labelKey).toBe(restockLabelKey(category));
              expect(parts.restock.expectedAt).toBe(shownDate);
            }
          });
        }
      }
    }
  }

  it('drops a past or missing expected date but keeps the lines', () => {
    for (const expectedAvailableAt of [PAST, null, undefined, 'not a date']) {
      const preorder = availabilityBadgeParts(
        { status: 'soldOut', category: 'honey', preorderEnabled: true, expectedAvailableAt },
        NOW,
      );
      expect(preorder.preorder).toEqual({ labelKey: 'preorderLabel.produced', expectedAt: null });
      const restock = availabilityBadgeParts(
        { status: 'soldOut', category: 'honey', restockExpected: true, expectedAvailableAt },
        NOW,
      );
      expect(restock.restock).toEqual({ labelKey: 'restockLabel.produced', expectedAt: null });
    }
  });

  it('shows the stored calendar day in every time zone', () => {
    const day = '2027-03-01T00:00:00.000Z';
    expect(formatExpectedDate(day, 'en')).toBe('Mar 1, 2027');
    expect(formatExpectedDate('not a date', 'en')).toBe('');
    expect(readWeb('src/components/HarvestStatusBadge.tsx')).toContain(
      'formatExpectedDate(expectedAt, locale)',
    );
  });

  it('renders nothing for a listing without status, pre-order or flag', () => {
    expect(availabilityBadgeParts({ status: null, category: 'honey' }, NOW)).toEqual({
      status: null,
      preorder: null,
      restock: null,
    });
  });
});

describe('restock label per profile', () => {
  it.each(CATALOG_CATEGORIES.map((category) => category.id))('%s', (id) => {
    const profile = availabilityProfileOf(id);
    expect(restockLabelKey(id)).toBe(`restockLabel.${profile === 'legacy' ? 'supplies' : profile}`);
  });

  it('uses the supplies wording for legacy and uncategorised listings', () => {
    expect(restockLabelKey('other')).toBe('restockLabel.supplies');
    expect(restockLabelKey('organic')).toBe('restockLabel.supplies');
    expect(restockLabelKey(null)).toBe('restockLabel.supplies');
  });
});

describe('status palette contrast', () => {
  const css = readWeb('src/app/globals.css');
  const token = (name: string) => {
    const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6});`));
    if (!match) throw new Error(`missing token --${name}`);
    return match[1];
  };
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const pageBackground = token('background');

  it.each(['available', 'limited', 'growing', 'soldout'])('%s text is at least 4.5:1', (status) => {
    expect(
      contrast(token(`status-${status}-fg`), token(`status-${status}-bg`)),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('pre-order and "Seller expects…" text is at least 4.5:1 on chip and page', () => {
    expect(contrast(token('preorder-fg'), token('preorder-bg'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('preorder-fg'), pageBackground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token('muted'), pageBackground)).toBeGreaterThanOrEqual(4.5);
  });

  it('each status chip uses its own palette tokens', () => {
    for (const [cls, name] of [
      ['available', 'available'],
      ['limited', 'limited'],
      ['growing', 'growing'],
      ['soldOut', 'soldout'],
    ]) {
      const rule = css.match(new RegExp(`\\.harvest-badge--${cls} \\{([^}]*)\\}`))?.[1] ?? '';
      expect(rule).toContain(`color: var(--status-${name}-fg)`);
      expect(rule).toContain(`background: var(--status-${name}-bg)`);
    }
  });
});

describe('availability strings', () => {
  it.each(LOCALES)('%s has the status, date and restock keys', (locale) => {
    const harvest = messages(locale).harvest;
    for (const status of ['growing', 'available', 'limited', 'soldOut']) {
      expect(typeof harvest.status[status]).toBe('string');
    }
    expect(harvest.expectedFrom).toContain('{date}');
    expect(Object.keys(harvest.restockLabel).sort()).toEqual([
      'crop',
      'planting',
      'produced',
      'supplies',
    ]);
  });

  it('uses the approved status labels', () => {
    expect(messages('en').harvest.status.limited).toBe('Limited stock');
    expect(messages('ru').harvest.status.growing).toBe('Выращивается');
    expect(messages('ru').harvest.status.limited).toBe('Ограниченный объём');
    expect(messages('ka').harvest.status.limited).toBe('შეზღუდული რაოდენობა');
    expect(messages('ka').harvest.status.soldOut).toBe('მარაგი ამოიწურა');
  });

  const HARVEST_WORDS: Record<string, RegExp> = {
    en: /harvest/i,
    ka: /მოსავ/,
    ru: /урож/i,
    de: /ernte/i,
    fr: /récolte/i,
    it: /raccolt/i,
    es: /cosecha/i,
  };

  it.each(LOCALES)(
    '%s: non-crop pre-order and restock lines contain no harvest wording',
    (locale) => {
      const harvest = messages(locale).harvest;
      for (const profile of ['produced', 'planting', 'supplies']) {
        expect(harvest.restockLabel[profile]).not.toMatch(HARVEST_WORDS[locale]);
        expect(harvest.preorderLabel[profile]).not.toMatch(HARVEST_WORDS[locale]);
      }
      expect(harvest.preorderLabel.generic).not.toMatch(HARVEST_WORDS[locale]);
    },
  );

  it.each(['de', 'fr', 'es', 'it'])(
    '%s sold-out subtitle has no leaked developer wording',
    (locale) => {
      expect(messages(locale).harvest.soldOutSubtitle).not.toMatch(
        /bestehende|existantes|ya existen|già esistenti/,
      );
    },
  );

  it('Spanish availability strings use usted', () => {
    const es = messages('es');
    const strings = [
      ...Object.values(es.harvest).filter((value): value is string => typeof value === 'string'),
      es.product.harvestStatusUnavailable,
      es.product.listingErrors.harvestStatus,
    ];
    for (const value of strings) {
      expect(value).not.toMatch(
        /\b(tu|tus|te|puedes|necesitas|suscríbete|elige|indica|añade|inicia|usa)\b/i,
      );
    }
  });
});

describe('status words in notifications', () => {
  it('quote the approved ru and ka badge labels', () => {
    const source = readFileSync(join(__dirname, '../mail/notifications.service.ts'), 'utf8');
    for (const locale of ['ru', 'ka'] as const) {
      const status = messages(locale).harvest.status as Record<string, string>;
      for (const value of Object.values(status)) {
        expect(source).toContain(`'${value.toLocaleLowerCase(locale)}'`);
      }
    }
  });
});

describe('badge wiring', () => {
  it.each([
    'src/components/CatalogProductCard.tsx',
    'src/app/[locale]/products/[id]/page.tsx',
    'src/app/[locale]/dashboard/products/page.tsx',
    'src/components/ProductModerationPreview.tsx',
    'src/components/HarvestWatchesList.tsx',
    'src/components/HarvestPlanSummary.tsx',
  ])('%s passes the restock flag and expected date', (path) => {
    const source = readWeb(path);
    expect(source).toMatch(/restockExpected=\{/);
    expect(source).toMatch(/expectedAvailableAt=\{/);
  });
});
