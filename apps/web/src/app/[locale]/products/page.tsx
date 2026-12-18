import { CATEGORY_GROUPS, selectableCategoriesInGroup } from '@agrobridge/shared';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { Link } from '@/i18n/navigation';
import { getCategoryMediaUrl } from '@/lib/category-media';
import { staticPublicMetadata } from '@/lib/seo-public-metadata';

type Props = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return staticPublicMetadata(locale, 'products');
}

export default async function ProductsLandingPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('productsPage');
  const tc = await getTranslations('catalog');

  return (
    <div className="page">
      <SiteHeader />
      <main className="page__main page__main--wide">
        <header className="products-landing__intro">
          <p className="products-landing__eyebrow">{t('eyebrow')}</p>
          <h1>{t('title')}</h1>
          <p className="page__subtitle">{t('lead')}</p>
        </header>

        {CATEGORY_GROUPS.map((group) => (
          <section key={group} className="products-landing__group" aria-labelledby={`products-${group}`}>
            <h2 id={`products-${group}`}>{tc(`categoryGroups.${group}`)}</h2>
            <ul className="products-landing__grid">
              {selectableCategoriesInGroup(group).map((category) => (
                <li key={category}>
                  <Link href={`/categories/${category}`} className="products-landing__card">
                    <img
                      src={getCategoryMediaUrl(category)}
                      alt=""
                      className="products-landing__image"
                    />
                    <span className="products-landing__card-body">
                      <span className="products-landing__card-title">
                        {tc(`categories.${category}`)}
                      </span>
                      <span className="products-landing__card-text">
                        {tc(`categoryGuide.${category}.description`)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <p className="products-landing__links">
          <Link href="/catalog">{t('catalogLink')}</Link>
          <Link href="/requests">{t('requestsLink')}</Link>
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}
