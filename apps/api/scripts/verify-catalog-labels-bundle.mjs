/**
 * Fails the API build if compiled category search still reads apps/web/messages.
 * The production runner image does not contain those files.
 */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const distDir = join(import.meta.dirname, '../dist/catalog');
const mainPath = join(distDir, 'catalog-category-labels.js');
const embeddedPath = join(distDir, 'catalog-category-labels.embedded.js');
const main = readFileSync(mainPath, 'utf8');

if (/\breadFileSync\b|\bexistsSync\b|apps\/web\/messages/.test(main)) {
  throw new Error(
    'dist/catalog/catalog-category-labels.js still depends on apps/web/messages at runtime',
  );
}

// Load the compiled files from outside the repo. The previous loader walked
// parent directories for apps/web/messages; that walk cannot succeed here.
const scratch = mkdtempSync(join(tmpdir(), 'catalog-labels-'));
const scratchCatalog = join(scratch, 'catalog');
mkdirSync(scratchCatalog);
cpSync(mainPath, join(scratchCatalog, 'catalog-category-labels.js'));
cpSync(embeddedPath, join(scratchCatalog, 'catalog-category-labels.embedded.js'));
symlinkSync(join(import.meta.dirname, '../node_modules'), join(scratch, 'node_modules'));

const isolatedRequire = createRequire(join(scratchCatalog, 'package.json'));
const { listingMatchesCatalogQuery } = isolatedRequire(
  join(scratchCatalog, 'catalog-category-labels.js'),
);
const { embeddedCatalogCategoryLabels } = isolatedRequire(
  join(scratchCatalog, 'catalog-category-labels.embedded.js'),
);
try {
  const locales = ['ka', 'en', 'ru', 'de', 'fr', 'it', 'es'];
  const labels = embeddedCatalogCategoryLabels.labels;

  for (const locale of locales) {
    for (const categoryId of ['dairy', 'nuts', 'vegetables']) {
      const row = labels.find((item) => item.locale === locale && item.categoryId === categoryId);
      if (!row) {
        throw new Error(`compiled labels are missing ${locale} ${categoryId}`);
      }
      if (!listingMatchesCatalogQuery(row.label, { category: categoryId, text: ['x'] }, locale)) {
        throw new Error(`${locale} category "${row.label}" did not match ${categoryId}`);
      }
      if (listingMatchesCatalogQuery(row.label, { category: 'fertilizers', text: ['x'] }, locale)) {
        throw new Error(`${locale} category "${row.label}" also matched fertilizers`);
      }
    }
  }

  if (listingMatchesCatalogQuery('cheese', { category: 'dairy', text: ['მაწონი'] }, 'ka')) {
    throw new Error('cheese matched matsoni');
  }
  if (!listingMatchesCatalogQuery('cheese', { category: 'dairy', text: ['სულგუნი'] }, 'ka')) {
    throw new Error('cheese missed sulguni');
  }

  console.log(`compiled category search matches ${locales.length} locales without message files`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
