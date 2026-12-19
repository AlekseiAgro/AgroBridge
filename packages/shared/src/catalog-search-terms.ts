import { catalogTextMatches, normalizeCatalogSearchText } from './catalog-locale';
import {
  CATALOG_CATEGORIES,
  CATEGORY_GROUPS,
  categoryMatchIds,
  isLegacyProductCategory,
  type CategoryGroup,
} from './catalog-taxonomy';

/**
 * Category-aware catalog search.
 *
 * A query that equals a localized category or group name returns that family.
 * A query that equals a product head term returns listings whose text contains
 * any term of that set, and does not return the rest of the category.
 * Every other query keeps today's substring match.
 *
 * Georgian and Russian terms are proposals for native-speaker review.
 * Matsoni is not a cheese term: it is fermented milk, and the category guide
 * lists it beside cheese rather than as a cheese.
 */

export type CatalogSearchListing = {
  category?: string | null;
  text: readonly (string | null | undefined)[];
};

export type CatalogSearchLabel = {
  categoryId: string;
  locale: string;
  label: string;
};

export type CatalogSearchGroupLabel = {
  groupId: CategoryGroup;
  locale: string;
  label: string;
};

type ProductTermSet = {
  id: 'cheese' | 'tomato' | 'hazelnut' | 'mandarin';
  /** Queries that expand to every term in the set. */
  heads: readonly string[];
  /** Variety names a head query matches. They do not expand on their own. */
  names: readonly string[];
};

/**
 * Extra queries that mean a whole category when the translated name is longer
 * than the word buyers type. "Dairy Products" is the English category name;
 * "dairy" is the query the catalog has to answer.
 */
const CATEGORY_QUERY_EXTRAS: Readonly<Record<string, readonly string[]>> = {
  dairy: ['dairy'],
};

const CHEESE: ProductTermSet = {
  id: 'cheese',
  heads: [
    'cheese',
    'cheeses',
    'ყველი',
    'ყველის',
    'сыр',
    'сыра',
    'сыру',
    'сыром',
    'сыре',
    'сыры',
    'сыров',
    'сырам',
    'сырами',
    'сырах',
    'Käse',
    'fromage',
    'fromages',
    'formaggio',
    'formaggi',
    'queso',
    'quesos',
  ],
  names: [
    'sulguni',
    'suluguni',
    'სულგუნი',
    'სულგუნის',
    'сулугуни',
    'guda',
    'გუდა',
    'გუდის',
    'гуда',
  ],
};

const TOMATO: ProductTermSet = {
  id: 'tomato',
  heads: [
    'tomato',
    'tomatoes',
    'პომიდორი',
    'პომიდორის',
    'помидор',
    'помидора',
    'помидору',
    'помидором',
    'помидоре',
    'помидоры',
    'помидоров',
    'томат',
    'томата',
    'томату',
    'томатом',
    'томате',
    'томаты',
    'томатов',
    'Tomate',
    'Tomaten',
    'tomate',
    'tomates',
    'pomodoro',
    'pomodori',
  ],
  names: [],
};

const HAZELNUT: ProductTermSet = {
  id: 'hazelnut',
  heads: [
    'hazelnut',
    'hazelnuts',
    'თხილი',
    'თხილის',
    'фундук',
    'фундука',
    'фундуку',
    'фундуком',
    'фундуке',
    'лесной орех',
    'лесного ореха',
    'лесные орехи',
    'Haselnuss',
    'Haselnüsse',
    'noisette',
    'noisettes',
    'nocciola',
    'nocciole',
    'avellana',
    'avellanas',
  ],
  names: [],
};

const MANDARIN: ProductTermSet = {
  id: 'mandarin',
  heads: [
    'mandarin',
    'mandarins',
    'tangerine',
    'tangerines',
    'მანდარინი',
    'მანდარინის',
    'мандарин',
    'мандарина',
    'мандарины',
    'мандаринов',
    'Mandarine',
    'Mandarinen',
    'mandarine',
    'mandarines',
    'mandarino',
    'mandarini',
    'mandarina',
    'mandarinas',
  ],
  names: [],
};

export const CATALOG_PRODUCT_SYNONYM_SETS: readonly ProductTermSet[] = [
  CHEESE,
  TOMATO,
  HAZELNUT,
  MANDARIN,
];

/** Same folding as catalog text search, plus accent marks, so "lácteos" and "lacteos" agree. */
export function normalizeCatalogQuery(value: string): string {
  return normalizeCatalogSearchText(value).normalize('NFD').replace(/\p{M}/gu, '');
}

/** Market words buyers add to a product or category query. They do not match on their own. */
const MARKET_QUERY_WORDS = new Set(
  [
    'georgia',
    'georgian',
    'საქართველო',
    'საქართველოს',
    'грузия',
    'грузии',
    'грузию',
    'georgien',
    'georgie',
  ].map((word) => normalizeCatalogQuery(word)),
);

type IndexedLabel = {
  categoryId: string;
  locale: string;
};

type IndexedGroup = {
  groupId: CategoryGroup;
  locale: string;
};

export type CatalogSearchIndex = {
  labels: ReadonlyMap<string, readonly IndexedLabel[]>;
  extras: ReadonlyMap<string, readonly string[]>;
  groups: ReadonlyMap<string, readonly IndexedGroup[]>;
  products: ReadonlyMap<string, ProductTermSet>;
};

function searchIdsForCategory(categoryId: string): string[] {
  if (isLegacyProductCategory(categoryId)) {
    return [categoryId];
  }
  return categoryMatchIds(categoryId);
}

function searchIdsForGroup(groupId: CategoryGroup): string[] {
  const ids = new Set<string>();
  for (const category of CATALOG_CATEGORIES) {
    if (category.group !== groupId) continue;
    for (const id of categoryMatchIds(category.id)) ids.add(id);
  }
  return [...ids];
}

export function buildCatalogSearchIndex(input: {
  labels: readonly CatalogSearchLabel[];
  groups: readonly CatalogSearchGroupLabel[];
}): CatalogSearchIndex {
  const labels = new Map<string, IndexedLabel[]>();
  const extras = new Map<string, readonly string[]>();
  const groups = new Map<string, IndexedGroup[]>();

  for (const label of input.labels) {
    const key = normalizeCatalogQuery(label.label);
    if (!key) continue;
    const hits = labels.get(key) ?? [];
    if (hits.some((hit) => hit.locale === label.locale && hit.categoryId !== label.categoryId)) {
      throw new Error(
        `Catalog label "${label.label}" is used by two categories in ${label.locale}`,
      );
    }
    if (!hits.some((hit) => hit.locale === label.locale && hit.categoryId === label.categoryId)) {
      hits.push({ categoryId: label.categoryId, locale: label.locale });
    }
    labels.set(key, hits);
  }

  for (const [categoryId, terms] of Object.entries(CATEGORY_QUERY_EXTRAS)) {
    for (const term of terms) {
      const key = normalizeCatalogQuery(term);
      if (!key) continue;
      const ids = searchIdsForCategory(categoryId);
      const existing = extras.get(key);
      if (existing && !existing.every((id) => ids.includes(id))) {
        throw new Error(`Catalog extra "${term}" points at more than one category`);
      }
      extras.set(key, ids);
    }
  }

  for (const group of input.groups) {
    if (!(CATEGORY_GROUPS as readonly string[]).includes(group.groupId)) {
      throw new Error(`Unknown category group "${group.groupId}"`);
    }
    const key = normalizeCatalogQuery(group.label);
    if (!key) continue;
    const hits = groups.get(key) ?? [];
    if (hits.some((hit) => hit.locale === group.locale && hit.groupId !== group.groupId)) {
      throw new Error(`Catalog group label "${group.label}" is ambiguous in ${group.locale}`);
    }
    if (!hits.some((hit) => hit.locale === group.locale && hit.groupId === group.groupId)) {
      hits.push({ groupId: group.groupId, locale: group.locale });
    }
    groups.set(key, hits);
  }

  const products = new Map<string, ProductTermSet>();
  for (const set of CATALOG_PRODUCT_SYNONYM_SETS) {
    for (const head of set.heads) {
      const key = normalizeCatalogQuery(head);
      if (!key) continue;
      const existing = products.get(key);
      if (existing && existing.id !== set.id) {
        throw new Error(`Product term "${head}" belongs to ${existing.id} and ${set.id}`);
      }
      products.set(key, set);
    }
  }

  return { labels, extras, groups, products };
}

function uniqueIds(
  hits: readonly { categoryId: string; locale: string }[],
  locale: string | null,
): string[] | null {
  const chosen = locale ? hits.filter((hit) => hit.locale === locale) : [];
  const pool = chosen.length > 0 ? chosen : hits;
  const ids = [...new Set(pool.map((hit) => hit.categoryId))];
  if (ids.length !== 1) return null;
  return ids;
}

function categoryIdsForQuery(
  key: string,
  locale: string | null,
  index: CatalogSearchIndex,
): readonly string[] | null {
  const labelIds = uniqueIds(index.labels.get(key) ?? [], locale);
  if (labelIds) return searchIdsForCategory(labelIds[0]!);

  if ((index.labels.get(key) ?? []).length === 0) {
    const extra = index.extras.get(key);
    if (extra) return extra;
  }

  const groupHits = index.groups.get(key) ?? [];
  const chosenGroups = locale ? groupHits.filter((hit) => hit.locale === locale) : [];
  const groupPool = chosenGroups.length > 0 ? chosenGroups : groupHits;
  const groupIds = [...new Set(groupPool.map((hit) => hit.groupId))];
  if (groupIds.length === 1 && (index.labels.get(key) ?? []).length === 0) {
    return searchIdsForGroup(groupIds[0]!);
  }
  return null;
}

function wordsOf(value: string): string[] {
  return normalizeCatalogQuery(value).match(/[\p{L}\p{N}]+/gu) ?? [];
}

function wordMatches(word: string, term: string, allowLatinCompound: boolean): boolean {
  if (word === term) return true;
  return (
    allowLatinCompound &&
    /^[a-z]{4,}$/.test(term) &&
    word.length > term.length &&
    word.endsWith(term)
  );
}

function containsTerm(text: string, term: string): boolean {
  const hay = wordsOf(text);
  const needle = wordsOf(term);
  if (needle.length === 0 || hay.length < needle.length) return false;
  const allowLatinCompound = needle.length === 1;
  for (let start = 0; start <= hay.length - needle.length; start += 1) {
    let found = true;
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (!wordMatches(hay[start + offset]!, needle[offset]!, allowLatinCompound)) {
        found = false;
        break;
      }
    }
    if (found) return true;
  }
  return false;
}

function textMatchesSet(
  text: readonly (string | null | undefined)[],
  set: ProductTermSet,
): boolean {
  const terms = [...set.heads, ...set.names];
  return text.some(
    (part) => part != null && part.trim() !== '' && terms.some((term) => containsTerm(part, term)),
  );
}

/**
 * True when a public listing matches a catalog text query.
 * An empty query matches everything. Category and product-term matches are
 * whole-query matches, so "сыр" does not match "сырой".
 */
export function catalogListingMatchesQuery(
  query: string,
  listing: CatalogSearchListing,
  index: CatalogSearchIndex,
  locale?: string | null,
): boolean {
  const key = normalizeCatalogQuery(query);
  if (!key) return true;

  const categoryIds = categoryIdsForQuery(key, locale ?? null, index);
  if (categoryIds) {
    return listing.category != null && categoryIds.includes(listing.category);
  }

  const productSet = index.products.get(key);
  if (productSet) {
    return textMatchesSet(listing.text, productSet);
  }

  const withoutMarket = queryWithoutMarketWords(key);
  if (withoutMarket && withoutMarket !== key) {
    const marketCategoryIds = categoryIdsForQuery(withoutMarket, locale ?? null, index);
    if (marketCategoryIds) {
      return listing.category != null && marketCategoryIds.includes(listing.category);
    }
    const marketProductSet = index.products.get(withoutMarket);
    if (marketProductSet) {
      return textMatchesSet(listing.text, marketProductSet);
    }
  }

  return catalogTextMatches(query, listing.text);
}

function queryWithoutMarketWords(key: string): string | null {
  const words = key.match(/[\p{L}\p{N}]+/gu) ?? [];
  const kept = words.filter((word) => !MARKET_QUERY_WORDS.has(word));
  if (kept.length === 0 || kept.length === words.length) return null;
  return kept.join(' ');
}
