import { readdirSync, readFileSync } from 'fs';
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

  it('uses the minimal Georgian produce still life as the hero image', () => {
    expect(page).toContain('src="/images/hero/georgian-produce-still-life.jpg"');
    expect(readdirSync(join(WEB, 'public/images/hero'))).toEqual(['georgian-produce-still-life.jpg']);
    const jpeg = readFileSync(join(WEB, 'public/images/hero/georgian-produce-still-life.jpg'));
    const sof = jpeg.indexOf(Buffer.from([0xff, 0xc2]));
    expect(sof).toBeGreaterThan(-1);
    expect([jpeg.readUInt16BE(sof + 5), jpeg.readUInt16BE(sof + 7)]).toEqual([2048, 2048]);
    expect(rule(css, '.home-hero__image')).toContain('object-position: 50% 65%;');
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
