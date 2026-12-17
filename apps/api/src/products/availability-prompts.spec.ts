import { readFileSync } from 'fs';
import { join } from 'path';
import {
  AVAILABILITY_PROMPTS,
  CATALOG_CATEGORIES,
  allowsGrowing,
  availabilityProfileOf,
  availabilityPrompt,
} from '@agrobridge/shared';
import { availabilityPromptStorageKey } from '../../../web/src/lib/availability-prompt-dismissal';

const WEB_ROOT = join(__dirname, '../../../web');
const readWeb = (path: string) => readFileSync(join(WEB_ROOT, path), 'utf8');
const LOCALES = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;
const messages = (locale: string) => JSON.parse(readWeb(`messages/${locale}.json`));

const NOW = new Date('2026-12-17T12:00:00.000Z');
const PAST = '2026-11-01T00:00:00.000Z';
const FUTURE = '2027-03-01T00:00:00.000Z';

const prompt = (listing: Parameters<typeof availabilityPrompt>[0]) =>
  availabilityPrompt(listing, NOW);

describe('availability prompt rules', () => {
  it('asks for a status when none is stored, in every category', () => {
    for (const category of [...CATALOG_CATEGORIES, 'other', 'organic', null]) {
      expect(prompt({ category, harvestStatus: null })).toBe('noStatus');
      expect(prompt({ category, harvestStatus: '' })).toBe('noStatus');
    }
  });

  it('flags stored Growing in every category that does not use it', () => {
    for (const category of [...CATALOG_CATEGORIES, 'other', 'organic']) {
      const expected = allowsGrowing(category) ? null : 'growingNotUsed';
      const result = prompt({
        category,
        harvestStatus: 'growing',
        seasonMonths: [6],
        harvestEndAt: FUTURE,
      });
      expect([category, result]).toEqual([category, expected]);
    }
  });

  it('asks crop sellers to confirm Growing when no plan data is stored', () => {
    expect(prompt({ category: 'vegetables', harvestStatus: 'growing' })).toBe('confirmCultivation');
    for (const plan of [
      { seasonMonths: [7] },
      { harvestStartAt: FUTURE },
      { harvestEndAt: FUTURE },
      { forecastQuantity: 0 },
    ]) {
      expect(prompt({ category: 'vegetables', harvestStatus: 'growing', ...plan })).toBeNull();
    }
    expect(prompt({ category: 'vegetables', harvestStatus: 'growing', seasonMonths: [] })).toBe(
      'confirmCultivation',
    );
  });

  it('asks crop sellers to confirm the status once the harvest window has ended', () => {
    expect(prompt({ category: 'fruits', harvestStatus: 'growing', harvestEndAt: PAST })).toBe(
      'pastHarvestWindow',
    );
    expect(
      prompt({ category: 'fruits', harvestStatus: 'available', harvestEndAt: PAST }),
    ).toBeNull();
  });

  it('flags a past expected date for every status and non-crop profile, but not a future one', () => {
    for (const category of ['honey', 'seeds', 'fertilizers', 'other']) {
      for (const harvestStatus of ['available', 'limited', 'soldOut']) {
        expect(prompt({ category, harvestStatus, expectedAvailableAt: PAST })).toBe(
          'pastExpectedDate',
        );
        expect(prompt({ category, harvestStatus, expectedAvailableAt: FUTURE })).toBeNull();
        expect(prompt({ category, harvestStatus, expectedAvailableAt: new Date(PAST) })).toBe(
          'pastExpectedDate',
        );
      }
    }
    expect(
      prompt({ category: 'honey', harvestStatus: 'available', expectedAvailableAt: 'x' }),
    ).toBeNull();
  });

  it('ignores an expected date on crop listings, which use harvest planning instead', () => {
    for (const harvestStatus of ['available', 'limited', 'soldOut']) {
      expect(
        prompt({ category: 'vegetables', harvestStatus, expectedAvailableAt: PAST }),
      ).toBeNull();
    }
  });

  it('treats a date equal to now as passed, matching what buyers stop seeing', () => {
    expect(
      prompt({
        category: 'honey',
        harvestStatus: 'soldOut',
        expectedAvailableAt: NOW.toISOString(),
      }),
    ).toBe('pastExpectedDate');
  });

  it('returns only the most important prompt per listing', () => {
    expect(prompt({ category: 'honey', harvestStatus: null, expectedAvailableAt: PAST })).toBe(
      'noStatus',
    );
    expect(prompt({ category: 'honey', harvestStatus: 'growing', expectedAvailableAt: PAST })).toBe(
      'growingNotUsed',
    );
    expect(
      prompt({
        category: 'vegetables',
        harvestStatus: 'growing',
        harvestEndAt: PAST,
        expectedAvailableAt: PAST,
      }),
    ).toBe('pastHarvestWindow');
    expect(
      prompt({ category: 'vegetables', harvestStatus: 'growing', expectedAvailableAt: PAST }),
    ).toBe('confirmCultivation');
  });

  it('never prompts a healthy listing in any profile', () => {
    for (const category of CATALOG_CATEGORIES) {
      for (const harvestStatus of ['available', 'limited', 'soldOut']) {
        expect([category, prompt({ category, harvestStatus })]).toEqual([category, null]);
      }
      if (availabilityProfileOf(category) === 'crop') {
        expect(prompt({ category, harvestStatus: 'growing', seasonMonths: [5] })).toBeNull();
      }
    }
  });
});

describe('availability prompts stay private to the seller', () => {
  const service = readFileSync(join(__dirname, 'products.service.ts'), 'utf8');
  const mapper = readFileSync(join(__dirname, 'product-mapper.ts'), 'utf8');

  it('is computed only in the owner listing endpoint', () => {
    expect(service.match(/availabilityPrompt\(/g)).toHaveLength(1);
    const listMine = service.slice(service.indexOf('async listMine('));
    expect(listMine.slice(0, listMine.indexOf('\n  }\n')).includes('availabilityPrompt(')).toBe(
      true,
    );
    expect(mapper).not.toContain('availabilityPrompt');
  });

  it('is never rendered on buyer pages', () => {
    for (const path of [
      'src/app/[locale]/catalog/page.tsx',
      'src/app/[locale]/products/[id]/page.tsx',
      'src/app/[locale]/farms/[id]/page.tsx',
      'src/app/[locale]/page.tsx',
      'src/components/HarvestStatusBadge.tsx',
    ]) {
      const source = readWeb(path);
      expect([path, source.includes('AvailabilityPrompt')]).toEqual([path, false]);
      expect([path, source.includes('prompt.')]).toEqual([path, false]);
    }
  });
});

describe('My Products availability notice', () => {
  const page = readWeb('src/app/[locale]/dashboard/products/page.tsx');
  const notice = readWeb('src/components/AvailabilityPromptNotice.tsx');
  const css = readWeb('src/app/globals.css');

  it('renders one notice per card from the owner payload', () => {
    expect(page).toContain('product.availabilityPrompt ? (');
    expect(page).toContain('prompt={product.availabilityPrompt}');
    expect(page.match(/<AvailabilityPromptNotice/g)).toHaveLength(1);
  });

  it('is a dismissible, labelled note using the shared prompt strings', () => {
    expect(notice).toContain('role="note"');
    expect(notice).toContain('th(`prompt.${prompt}`)');
    expect(notice).toContain("aria-label={tl('close')}");
    expect(notice).toContain('aria-describedby={textId}');
    expect(notice).toContain('<p id={textId}>');
    expect(notice).toContain('dismissAvailabilityPrompt(productId, prompt)');
    // Server render shows the notice; the browser hides it after hydration if dismissed.
    expect(notice).toContain('() => false');
    expect(css).toContain('.availability-prompt__dismiss');
    expect(css).toContain('.availability-prompt__dismiss:focus-visible');
    const dismissRule = css.slice(css.indexOf('.availability-prompt__dismiss {'));
    expect(dismissRule.slice(0, dismissRule.indexOf('}'))).toContain('min-height: 24px');
  });

  it('remembers a dismissal per listing and per prompt only', () => {
    expect(availabilityPromptStorageKey('p1', 'noStatus')).toBe(
      'agrobridge:availability-prompt:p1:noStatus',
    );
    expect(availabilityPromptStorageKey('p1', 'pastExpectedDate')).not.toBe(
      availabilityPromptStorageKey('p1', 'noStatus'),
    );
    expect(availabilityPromptStorageKey('p2', 'noStatus')).not.toBe(
      availabilityPromptStorageKey('p1', 'noStatus'),
    );
  });
});

describe('Mark available quick action', () => {
  const actions = readWeb('src/components/MyProductCardActions.tsx');

  it('is offered whenever the listing is not already Available', () => {
    expect(actions).toContain("const showMarkAvailable = harvestStatus !== 'available'");
    expect(actions).toContain("t('markAvailable')");
    expect(actions).toContain("void setStatus('available')");
  });

  it('updates only the status through the existing PATCH endpoint', () => {
    expect(actions).toContain('JSON.stringify({ harvestStatus })');
    expect(actions.match(/body: JSON\.stringify/g)).toHaveLength(1);
    expect(actions).toContain("method: 'PATCH'");
    expect(actions).toContain("async function setStatus(harvestStatus: 'soldOut' | 'available')");
  });

  it('keeps the sold-out confirmation and adds none for Available', () => {
    const markAvailable = actions.slice(actions.indexOf('showMarkAvailable ? ('));
    expect(markAvailable.slice(0, markAvailable.indexOf(') : null}'))).not.toContain(
      'window.confirm',
    );
    expect(actions).toContain("await setStatus('soldOut')");
    expect(actions.match(/window\.confirm/g)).toHaveLength(1);
  });
});

describe('edit form notices', () => {
  const form = readWeb('src/components/ProductForm.tsx');

  it('uses the same shared rules, only when editing a stored listing', () => {
    expect(form).toContain('const formPrompt = initial\n    ? availabilityPrompt({');
    expect(form).toContain(': null;');
  });

  it('shows status prompts by the status field and the date prompt by the date field', () => {
    expect(form).toContain(
      "formPrompt === 'confirmCultivation' || formPrompt === 'pastHarvestWindow'",
    );
    expect(form).toContain("formPrompt === 'pastExpectedDate'");
    expect(form).toContain("th('prompt.pastExpectedDate')");
    expect(form.match(/field-hint field-hint--notice/g)).toHaveLength(2);
  });
});

describe('availability prompt strings', () => {
  it('exist and are non-empty in all 7 locales', () => {
    for (const locale of LOCALES) {
      const m = messages(locale);
      for (const key of AVAILABILITY_PROMPTS) {
        expect([locale, key, typeof m.harvest.prompt[key]]).toEqual([locale, key, 'string']);
        expect(m.harvest.prompt[key].trim().length).toBeGreaterThan(0);
      }
      expect(Object.keys(m.harvest.prompt).sort()).toEqual([...AVAILABILITY_PROMPTS].sort());
      expect(m.product.markAvailable.trim().length).toBeGreaterThan(0);
    }
  });

  it('are translated, not copied from English', () => {
    const en = messages('en');
    for (const locale of LOCALES.filter((l) => l !== 'en')) {
      const m = messages(locale);
      for (const key of AVAILABILITY_PROMPTS) {
        expect([locale, key, m.harvest.prompt[key] === en.harvest.prompt[key]]).toEqual([
          locale,
          key,
          false,
        ]);
      }
    }
  });

  it('name statuses with the approved status labels', () => {
    for (const locale of LOCALES) {
      const m = messages(locale);
      const labels = m.harvest.status;
      for (const key of ['growingNotUsed', 'confirmCultivation'] as const) {
        const text: string = m.harvest.prompt[key];
        for (const status of ['available', 'limited', 'soldOut']) {
          expect([locale, key, status, text.includes(labels[status])]).toEqual([
            locale,
            key,
            status,
            true,
          ]);
        }
      }
    }
  });
});
