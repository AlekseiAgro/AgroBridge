import { CATEGORY_GROUPS, selectableCategoriesInGroup } from '@agrobridge/shared';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

/**
 * Crawlable links to the dedicated category landing pages.
 * The catalog's existing filters remain unchanged and continue to serve
 * users who want to narrow live results without leaving the catalog.
 */
export async function CatalogCategoryLinks() {
  const t = await getTranslations('catalog');

  return (
    <nav className="catalog-category-links" aria-label={t('category')}>
      {CATEGORY_GROUPS.map((group) => (
        <section key={group} className="catalog-category-links__group">
          <h2>{t(`categoryGroups.${group}`)}</h2>
          <ul>
            {selectableCategoriesInGroup(group).map((category) => (
              <li key={category}>
                <Link href={`/categories/${category}`}>
                  {t(`categories.${category}`)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  );
}
