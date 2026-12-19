import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  CATALOG_PAGE_SIZE,
  catalogPageHref,
  catalogTotalPages,
  resolveCatalogPage,
  sliceCatalogPage,
} from './catalog-pagination.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('catalog pagination', () => {
  it('uses 10 cards per page', () => {
    assert.equal(CATALOG_PAGE_SIZE, 10);
    assert.equal(catalogTotalPages(0), 1);
    assert.equal(catalogTotalPages(10), 1);
    assert.equal(catalogTotalPages(11), 2);
    assert.equal(catalogTotalPages(38), 4);
  });

  it('resolves invalid page values to page 1', () => {
    for (const raw of [undefined, '', '0', '-1', '1.5', '02', 'abc', 'page']) {
      assert.equal(resolveCatalogPage(raw, 38), 1, String(raw));
    }
  });

  it('resolves pages beyond the available range to the last valid page', () => {
    assert.equal(resolveCatalogPage('4', 38), 4);
    assert.equal(resolveCatalogPage('5', 38), 4);
    assert.equal(resolveCatalogPage('99', 38), 4);
    assert.equal(resolveCatalogPage('3', 0), 1);
  });

  it('slices the already ordered list without reordering it', () => {
    const items = Array.from({ length: 25 }, (_, index) => `item-${index + 1}`);
    assert.deepEqual(sliceCatalogPage(items, 1), items.slice(0, 10));
    assert.deepEqual(sliceCatalogPage(items, 2), items.slice(10, 20));
    assert.deepEqual(sliceCatalogPage(items, 3), items.slice(20, 25));
  });

  it('preserves active search filters and omits page 1', () => {
    const filters = {
      q: 'honey',
      category: 'honey',
      region: 'kakheti',
      harvestStatus: 'available',
      preorder: 'true',
      inSeason: 'true',
    };

    assert.equal(
      catalogPageHref(1, filters),
      '/catalog?q=honey&category=honey&region=kakheti&harvestStatus=available&preorder=true&inSeason=true',
    );
    assert.equal(
      catalogPageHref(2, filters),
      '/catalog?q=honey&category=honey&region=kakheti&harvestStatus=available&preorder=true&inSeason=true&page=2',
    );
    assert.equal(catalogPageHref(1, {}), '/catalog');
    assert.equal(catalogPageHref(2, {}), '/catalog?page=2');
  });

  it('keeps the search form resetting catalog results to the first page', () => {
    const filters = readFileSync(join(root, 'components/CatalogFilters.tsx'), 'utf8');
    assert.match(filters, /router\.push\(query \? `\$\{path\}\?\$\{query\}` : path\)/);
    assert.doesNotMatch(filters, /params\.set\('page'/);
    assert.doesNotMatch(filters, /page=/);
  });
});
