import { selectableCategoriesInGroup } from '@agrobridge/shared';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { getCategoryStillAlt } from '@/lib/category-image-alt';
import { CATEGORY_MEDIA, SHOWCASE_CATEGORIES } from '@/lib/category-media';

const SUPPLY_CATEGORIES = selectableCategoriesInGroup('supplies');

export async function CategoryShowcase() {
  const t = await getTranslations('home');
  const tc = await getTranslations('catalog');

  return (
    <section className="category-showcase" aria-labelledby="category-showcase-title">
      <div className="category-showcase__intro">
        <h2 id="category-showcase-title" className="category-showcase__title">
          {t('categoriesTitle')}
        </h2>
        <p className="category-showcase__lead">{t('categoriesLead')}</p>
      </div>

      <ul className="category-showcase__grid">
        {SHOWCASE_CATEGORIES.map((category) => (
          <li key={category}>
            <Link
              href={`/categories/${category}`}
              className="category-tile"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={CATEGORY_MEDIA[category]}
                alt={getCategoryStillAlt(category, (key) => tc(key as 'categories.fruits'))}
                className={`category-tile__image category-tile__image--${category}`}
                loading="lazy"
                decoding="async"
              />
              <span className="category-tile__veil" aria-hidden />
              <span className="category-tile__label">
                {tc(`categories.${category}`)}
              </span>
            </Link>
          </li>
        ))}
        <li>
          <Link href="/catalog" className="category-tile category-tile--all">
            <span className="category-tile__label home-arrow-link">{t('catalogLink')}</span>
          </Link>
        </li>
      </ul>

      <nav className="category-supplies" aria-labelledby="category-supplies-title">
        <h3 id="category-supplies-title" className="category-supplies__title">
          {tc('categoryGroups.supplies')}
        </h3>
        <ul className="category-supplies__list">
          {SUPPLY_CATEGORIES.map((category) => (
            <li key={category}>
              <Link href={`/categories/${category}`} className="category-supplies__link">
                {tc(`categories.${category}`)}
              </Link>
            </li>
          ))}
          <li>
            <Link href="/products" className="category-supplies__link">
              {tc('allCategories')}
            </Link>
          </li>
        </ul>
      </nav>
    </section>
  );
}
