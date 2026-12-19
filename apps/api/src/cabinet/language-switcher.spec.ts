import { localeSwitchHref, localeSwitchPathname } from '../../../web/src/lib/locale-switch-href';
import { readFileSync } from 'fs';
import { join } from 'path';

const WEB = join(__dirname, '../../../web/src');
const LOCALES = ['ka', 'en', 'ru', 'de', 'fr', 'it', 'es'] as const;

function readWeb(path: string) {
  return readFileSync(join(WEB, path), 'utf8');
}

describe('route-preserving language switcher', () => {
  it('strips a locale prefix and keeps pathname, dynamic segments, and query', () => {
    expect(localeSwitchPathname('/catalog')).toBe('/catalog');
    expect(localeSwitchPathname('/en/catalog')).toBe('/catalog');
    expect(localeSwitchPathname('/ru/dashboard/quotes')).toBe('/dashboard/quotes');
    expect(localeSwitchPathname('/de/products/prod_123')).toBe('/products/prod_123');
    expect(localeSwitchPathname('/fr/requests/abc')).toBe('/requests/abc');
    expect(localeSwitchPathname('/ka/account/settings')).toBe('/account/settings');
    expect(localeSwitchPathname('/it')).toBe('/');
    expect(localeSwitchPathname('/')).toBe('/');

    expect(localeSwitchHref('/ru/catalog', '?q=honey&region=kakheti')).toBe(
      '/catalog?q=honey&region=kakheti',
    );
    expect(localeSwitchHref('/en/dashboard/purchase-requests', 'status=open')).toBe(
      '/dashboard/purchase-requests?status=open',
    );
    expect(localeSwitchHref('/ka/requests/42', '')).toBe('/requests/42');
    expect(localeSwitchHref('/es/login', '?next=%2Faccount')).toBe('/login?next=%2Faccount');
  });

  it('uses next-intl locale Links instead of sending users home', () => {
    const switcher = readWeb('components/LanguageSwitcher.tsx');
    expect(switcher).toContain("from '@/i18n/navigation'");
    expect(switcher).toContain("from '@/i18n/routing'");
    expect(switcher).toContain('usePathname');
    expect(switcher).toContain('useSearchParams');
    expect(switcher).toContain('localeSwitchHref');
    expect(switcher).toContain('locale={code as Locale}');
    expect(switcher).not.toMatch(/href=["']\/["']/);
    expect(switcher).not.toContain('router.push("/")');
    expect(switcher).toContain('LOCALE_LABELS');
    expect(switcher).toContain('locale.toUpperCase()');
    expect(switcher).not.toMatch(/flag|emoji/i);
  });

  it('keeps one switcher in the public header and moves the cabinet copy to the top bar', () => {
    const header = readWeb('components/SiteHeader.tsx');
    const cabinet = readWeb('components/CabinetShell.tsx');
    const foot = cabinet.slice(
      cabinet.indexOf('cabinet__sidebar-foot'),
      cabinet.indexOf('cabinet__main'),
    );
    const top = cabinet.slice(cabinet.indexOf('cabinet__top-actions'));

    expect(header).toContain('<LanguageSwitcher />');
    expect(header).toContain("href=\"/catalog\">{t('catalog')}");
    expect(header).toContain("href=\"/requests\">{t('purchaseRequests')}");
    expect(header).toContain("href=\"/how-it-works\">{t('howItWorks')}");
    expect(header).toContain("href=\"/login\">{t('login')}");
    expect(header).toContain("href=\"/register\">{t('register')}");
    expect(header).not.toContain('href="/buyers"');
    expect(header).not.toContain('href="/sellers"');

    expect(top).toContain('<LanguageSwitcher />');
    expect(top).toContain('NotificationBell');
    expect(foot).toContain('LogoutButton');
    expect(foot).toContain('CookieSettingsButton');
    expect(foot).not.toContain('LanguageSwitcher');
    expect(cabinet.indexOf('navGroups.account')).toBeLessThan(cabinet.indexOf('cabinet__sidebar-foot'));
    expect(cabinet.indexOf("href=\"/account/settings\"")).toBeLessThan(
      cabinet.indexOf('cabinet__sidebar-foot'),
    );
    expect(cabinet).not.toContain("href=\"/buyers\"");
    expect(cabinet.split('<LanguageSwitcher />').length).toBe(2);
  });

  it('does not add a sidebar Language nav item', () => {
    const cabinet = readWeb('components/CabinetShell.tsx');
    const nav = cabinet.slice(cabinet.indexOf('cabinet__nav'), cabinet.indexOf('cabinet__sidebar-foot'));
    expect(nav).not.toContain('LanguageSwitcher');
    expect(nav).not.toContain("t('language')");
  });

  it('lists every product locale by native name', () => {
    const switcher = readWeb('components/LanguageSwitcher.tsx');
    expect(switcher).toContain('routing.locales.map');
    for (const locale of LOCALES) {
      expect(readWeb(`../messages/${locale}.json`)).toContain('"language"');
    }
  });

  it('keeps the public-header menu as an overlay without changing locale routing', () => {
    const switcher = readWeb('components/LanguageSwitcher.tsx');
    const css = readWeb('app/globals.css');

    expect(switcher).toContain('language-switcher__panel');
    expect(switcher).toContain('localeSwitchHref');
    expect(switcher).toContain('locale={code as Locale}');
    expect(css).toContain('.language-switcher__panel {\n  display: block;\n}');
    expect(css).toMatch(
      /\.language-switcher__menu \{[^}]*position:\s*absolute;[^}]*top:\s*calc\(100% \+ 0\.3rem\);[^}]*right:\s*0;/,
    );
    expect(css).toContain('.site-header .language-switcher__menu {\n    position: absolute;\n    top: calc(100% + 0.3rem);\n    right: 0;');
    expect(css).not.toContain('.site-header .language-switcher {\n    display: flex;\n    flex-direction: column;\n    align-items: flex-end;');
    expect(css).not.toContain('margin-left: calc(0px - min(10rem, calc(100vw - 1.5rem)))');
    expect(css).not.toMatch(/\.site-header \.language-switcher__menu \{[^}]*position:\s*relative/);
    expect(css).not.toMatch(/\.language-switcher__menu \{[^}]*z-index:\s*[5-9]\d/);
    expect(css).not.toMatch(/\.language-switcher \{[^}]*z-index:\s*[5-9]\d/);
  });

  it('flips the menu to open rightwards when it would cross the left viewport edge', () => {
    const switcher = readWeb('components/LanguageSwitcher.tsx');
    const css = readWeb('app/globals.css');

    expect(switcher).toContain('onToggle={handleToggle}');
    expect(switcher).toContain('menu.getBoundingClientRect().left < 0');
    expect(switcher).toContain("'language-switcher language-switcher--align-start'");
    expect(css).toContain(
      '.language-switcher--align-start .language-switcher__menu {\n  right: auto;\n  left: 0;\n}',
    );
    const mobileBlock = css.indexOf('.site-header .language-switcher__option {');
    expect(css.indexOf('.language-switcher--align-start .language-switcher__menu')).toBeGreaterThan(
      mobileBlock,
    );
  });
});
