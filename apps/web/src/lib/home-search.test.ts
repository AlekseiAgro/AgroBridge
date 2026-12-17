import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { catalogSearchHref } from './home-search.ts';

describe('homepage catalog search href', () => {
  it('sends a trimmed query to the catalog q parameter', () => {
    assert.equal(catalogSearchHref('  mandarins  '), '/catalog?q=mandarins');
  });

  it('opens the unfiltered catalog for an empty or blank query', () => {
    assert.equal(catalogSearchHref(''), '/catalog');
    assert.equal(catalogSearchHref('   \t '), '/catalog');
  });

  it('encodes spaces, punctuation and non-Latin queries', () => {
    const cases = ['dried apricots', 'თხილი', 'мёд & воск', 'Käse?', 'pêche#1'];
    for (const query of cases) {
      const href = catalogSearchHref(query);
      assert.match(href, /^\/catalog\?q=/);
      assert.doesNotMatch(href.slice('/catalog?'.length), /[\s#&?]/u);
      assert.equal(new URLSearchParams(href.split('?')[1]).get('q'), query);
    }
  });

  it('never adds a locale, so next-intl keeps the current one', () => {
    assert.doesNotMatch(catalogSearchHref('wine'), /^\/(ka|en|ru|de|fr|it|es)\//);
  });
});
