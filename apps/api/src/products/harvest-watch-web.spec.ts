import { readFileSync } from 'fs';
import { join } from 'path';
import { ADMIN_SECTIONS, isAdminSection } from '@agrobridge/shared';
import {
  isWatchNotNeededResponse,
  showWatchSection,
  watchListState,
} from '../../../web/src/lib/harvest-watch-presentation';

const WEB_ROOT = join(__dirname, '../../../web');
const readWeb = (path: string) => readFileSync(join(WEB_ROOT, path), 'utf8');
const LOCALES = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'];

describe('Notify Me block on the product page', () => {
  it.each([
    ['soldOut', 'honey', false, true],
    ['soldOut', 'fertilizers', false, true],
    ['growing', 'vegetables', false, true],
    ['growing', 'honey', false, false],
    ['available', 'vegetables', false, false],
    ['limited', 'vegetables', false, false],
    [null, 'vegetables', false, false],
    ['soldOut', 'vegetables', true, false],
    ['growing', 'vegetables', true, false],
  ])('%s %s pre-order=%s → shown=%s', (harvestStatus, category, preorderEnabled, shown) => {
    expect(showWatchSection({ harvestStatus, category, preorderEnabled })).toBe(shown);
  });

  it('keeps the block for a buyer with an active watch so they can stop it', () => {
    expect(
      showWatchSection({
        harvestStatus: 'available',
        category: 'vegetables',
        preorderEnabled: false,
        watching: true,
      }),
    ).toBe(true);
  });

  it('renders the block only through the eligibility check', () => {
    const page = readWeb('src/app/[locale]/products/[id]/page.tsx');
    expect(page).toMatch(/\{showWatchSection\(product\) \? \(\s*<section id="harvest-alerts"/);
  });

  it('shows the localized "not needed" note for a 409 instead of the API text', () => {
    expect(isWatchNotNeededResponse(409)).toBe(true);
    expect(isWatchNotNeededResponse(400)).toBe(false);
    const button = readWeb('src/components/HarvestWatchButton.tsx');
    expect(button).toContain('if (!watching && isWatchNotNeededResponse(response.status))');
    expect(button).toContain("setError(t('watchNotNeeded'))");
  });
});

describe('watch list delivery states', () => {
  it.each([
    ['armed', { kind: 'active' }],
    ['pending', { kind: 'active' }],
    ['sending', { kind: 'active' }],
    ['failed', { kind: 'failed' }],
    ['skipped', { kind: 'none' }],
  ] as const)('%s', (deliveryStatus, expected) => {
    expect(watchListState({ deliveryStatus, notifiedAt: null })).toEqual(expected);
  });

  it('shows the notification date for a sent watch', () => {
    expect(
      watchListState({ deliveryStatus: 'sent', notifiedAt: '2026-12-17T10:00:00.000Z' }),
    ).toEqual({ kind: 'notified', at: '2026-12-17T10:00:00.000Z' });
  });

  it('shows no delivery line when an older API omits the fields', () => {
    expect(watchListState({})).toEqual({ kind: 'none' });
  });

  it('offers "Notify me again" only when the API says the watch can be re-armed', () => {
    const list = readWeb('src/components/HarvestWatchesList.tsx');
    expect(list).toContain('{item.canRewatch ? (');
    expect(list).toContain("th('watchAgain')");
    expect(list).toContain(
      "th('watchNotifiedOn', { date: formatCabinetDate(delivery.at, locale) })",
    );
    expect(list).toContain('<p className="harvest-watches__delivery" suppressHydrationWarning>');
  });

  it('shows a localized error when re-watching fails, never the raw API message', () => {
    const list = readWeb('src/components/HarvestWatchesList.tsx');
    const rewatch = list.slice(
      list.indexOf('async function rewatch'),
      list.indexOf('if (items.length === 0)'),
    );
    expect(rewatch).not.toContain('data.message');
    expect(rewatch.match(/setError\(th\('watchError'\)\)/g)).toHaveLength(2);
  });
});

describe('admin notification delivery section', () => {
  it('is a registered admin section', () => {
    expect(ADMIN_SECTIONS).toContain('notifications');
    expect(isAdminSection('notifications')).toBe(true);
  });

  it('offers Retry once only where the API allows it and proxies to the admin endpoint', () => {
    const page = readWeb('src/app/[locale]/dashboard/admin/page.tsx');
    expect(page).toContain(
      '{row.retryAllowed ? <AdminWatchRetryButton watchId={row.id} /> : null}',
    );
    const route = readWeb('src/app/api/admin/harvest-watch-delivery/[id]/retry/route.ts');
    expect(route).toContain('/admin/harvest-watch-delivery/${encodeURIComponent(id)}/retry');
    const button = readWeb('src/components/AdminWatchRetryButton.tsx');
    expect(button).toContain('disabled={pending || used}');
  });

  it('tells the admin when delivery is switched off on the server', () => {
    const page = readWeb('src/app/[locale]/dashboard/admin/page.tsx');
    expect(page).toContain('{overview.deliveryDisabled ? (');
    expect(page).toContain("{t('notifications.deliveryDisabled')}");
  });
});

describe('Notify Me strings', () => {
  const keys = {
    harvest: [
      'watchActive',
      'watchNotifiedOn',
      'watchDeliveryFailed',
      'watchAgain',
      'watchNotNeeded',
    ],
  };

  it.each(LOCALES)('%s has every new key', (locale) => {
    const messages = JSON.parse(readWeb(`messages/${locale}.json`));
    for (const key of keys.harvest) {
      expect(typeof messages.harvest[key]).toBe('string');
    }
    expect(messages.harvest.watchNotifiedOn).toContain('{date}');
    expect(typeof messages.admin.sections.notifications).toBe('string');
    expect(typeof messages.admin.notifications.retryOnce).toBe('string');
    expect(typeof messages.admin.notifications.deliveryDisabled).toBe('string');
    expect(Object.keys(messages.admin.notifications.states).sort()).toEqual([
      'failed',
      'pending',
      'sending',
      'sent',
      'skipped',
    ]);
  });

  it('uses the approved Georgian wording', () => {
    const ka = JSON.parse(readWeb('messages/ka.json'));
    expect(ka.harvest.watchAgain).toBe('კვლავ მიიღეთ შეტყობინება');
    expect(ka.admin.notifications.retryOnce).toBe('ხელახლა გაგზავნა');
  });
});
