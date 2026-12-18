import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { LOCALES } from '@agrobridge/shared';

const WEB = join(__dirname, '../../../web');

function readWeb(path: string) {
  return readFileSync(join(WEB, path), 'utf8');
}

function rule(css: string, selector: string) {
  const start = css.indexOf(`\n${selector} {`);
  expect(start).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('}', start) + 1);
}

describe('homepage visual polish', () => {
  const page = readWeb('src/app/[locale]/page.tsx');
  const css = readWeb('src/app/globals.css');

  it('uses a decorative valley backdrop instead of a separate image panel', () => {
    expect(page).toContain('<div className="home-hero__media" aria-hidden="true" />');
    expect(page).not.toContain('src="/images/hero/');
    const backdrop = rule(css, '.home-hero__media');
    expect(backdrop).toContain('pointer-events: none');
    expect(backdrop).toContain('/images/hero/kakheti-valley.svg');
    expect(existsSync(join(WEB, 'public/images/hero/kakheti-valley.svg'))).toBe(true);
  });

  it('shows four value propositions without the languages item', () => {
    expect(page).toContain("const CAPABILITIES = ['discover', 'transparency', 'connect', 'plan'] as const;");
    for (const locale of LOCALES) {
      const messages = JSON.parse(readWeb(`messages/${locale}.json`)) as {
        home: { capabilities: Record<string, string> };
      };
      expect(Object.keys(messages.home.capabilities)).toEqual(['discover', 'transparency', 'connect', 'plan']);
    }
    expect(rule(css, '.home-capabilities')).toContain('grid-template-columns: repeat(4, minmax(0, 1fr));');
  });

  it('centres the audience introduction above two equal cards', () => {
    const section = rule(css, '.home-audience');
    expect(section).not.toContain('grid-template-columns');
    const intro = rule(css, '.home-audience__intro');
    expect(intro).toContain('text-align: center;');
    expect(intro).toContain('margin: 0 auto;');
    expect(rule(css, '.home-audience__grid')).toContain('grid-template-columns: repeat(2, minmax(0, 1fr));');
  });

  it('keeps the value propositions short', () => {
    for (const locale of LOCALES) {
      const messages = JSON.parse(readWeb(`messages/${locale}.json`)) as {
        home: { capabilities: Record<string, string> };
      };
      for (const value of Object.values(messages.home.capabilities)) {
        expect({ locale, value, words: value.split(/\s+/).length <= 6 }).toEqual({ locale, value, words: true });
      }
    }
  });

  it('centres the homepage how-it-works introduction while steps stay left-aligned', () => {
    expect(css).toContain(
      '\n.home-how .how-it-works__eyebrow,\n.home-how .how-it-works__title,\n.home-how .how-it-works__lead {\n  text-align: center;\n}',
    );
    expect(css).not.toContain('.home-how .how-it-works__lead {\n  margin-left');
    expect(rule(css, '.home-how .how-it-works')).toContain('text-align: left;');
    expect(rule(css, '.how-it-works__title')).not.toContain('text-align');
    expect(rule(css, '.how-it-works__lead')).toContain('margin: 0 auto 2rem;');
  });
});
