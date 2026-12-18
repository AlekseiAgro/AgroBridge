import { canTrade, type ProductSummary } from '@agrobridge/shared';
import { getTranslations } from 'next-intl/server';
import { CatalogFilters } from '@/components/CatalogFilters';
import { CatalogProductCard } from '@/components/CatalogProductCard';
import { EmptyState } from '@/components/EmptyState';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api';
import { getCategoryMediaUrl } from '@/lib/category-media';
import {
  agriculturalSuppliesCategoryQuery,
  type AgriculturalSupplyFilterInput,
} from '@/lib/agricultural-supply-category-query';
import { getCurrentUser } from '@/lib/session';

const ASSORTMENT_KEYS = ['1', '2', '3', '4', '5', '6'] as const;
const BUYER_KEYS = ['1', '2', '3', '4', '5', '6'] as const;
const PRODUCER_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;

type Props = {
  locale: string;
  filters: AgriculturalSupplyFilterInput;
};

export async function AgriculturalSuppliesCategoryPage({ locale, filters }: Props) {
  const t = await getTranslations('agriculturalSuppliesCategory');
  const tPage = await getTranslations('categoryPage');
  const tc = await getTranslations('catalog');
  const tr = await getTranslations();
  const query = agriculturalSuppliesCategoryQuery(filters);
  const user = await getCurrentUser();
  const offerHref = user && canTrade(user.role) ? '/dashboard/products/new' : '/register';

  let products: ProductSummary[] = [];
  let loadError = false;
  try {
    const params = new URLSearchParams(query.apiQuery);
    params.set('locale', locale);
    products = await apiRequest<ProductSummary[]>(`/products?${params.toString()}`);
  } catch {
    loadError = true;
  }

  return (
    <div className="page">
      <SiteHeader />
      <main className="page__main page__main--wide agricultural-supply-category">
        <section className="agricultural-supply-category__hero">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={getCategoryMediaUrl('agriculturalSupplies')}
            alt=""
            className="agricultural-supply-category__image"
          />
          <div>
            <p className="products-landing__eyebrow">
              <Link href="/products">{tPage('back')}</Link>
            </p>
            <h1>{t('title')}</h1>
            <p className="page__subtitle">{t('intro')}</p>
            <p className="agricultural-supply-category__boundary">{t('boundary')}</p>
            <div className="agricultural-supply-category__actions">
              <a className="button button--primary" href="#agricultural-supply-offers">
                {t('browseOffers')}
              </a>
              <Link href="/requests/new" className="button button--ghost">
                {t('postRequest')}
              </Link>
            </div>
          </div>
        </section>

        <section id="agricultural-supply-offers" className="agricultural-supply-category__offers" aria-labelledby="agricultural-supply-offers-title">
          <h2 id="agricultural-supply-offers-title">{t('offersTitle')}</h2>
          <CatalogFilters
            lockedCategory="agriculturalSupplies"
            resultsPath="/categories/agriculturalSupplies"
            initialQ={query.q}
            initialRegion={query.region}
            initialHarvestStatus={query.harvestStatus}
            initialPreorder={query.preorder}
            initialInSeason={query.inSeason}
          />
          {loadError ? <p className="form-error">{t('loadError')}</p> : null}
          {!loadError && products.length === 0 ? (
            <EmptyState
              title={t('emptyTitle')}
              body={t('emptyBody')}
              actions={
                <>
                  {query.hasFilters ? (
                    <Link href="/categories/agriculturalSupplies" className="button button--ghost">
                      {t('resetFilters')}
                    </Link>
                  ) : null}
                  <Link href="/requests/new" className="button button--primary">
                    {t('postRequest')}
                  </Link>
                </>
              }
            />
          ) : null}
          {!loadError && products.length > 0 ? (
            <ul className="product-list">
              {products.map((product) => (
                <CatalogProductCard key={product.id} product={product} t={tc} tr={tr} />
              ))}
            </ul>
          ) : null}
        </section>

        <section className="agricultural-supply-category__notes" aria-labelledby="agricultural-supply-offers-assortment-title">
          <h2 id="agricultural-supply-offers-assortment-title">{t('assortmentTitle')}</h2>
          <p>{t('assortmentIntro')}</p>
          <ul>
            {ASSORTMENT_KEYS.map((key) => (
              <li key={key}>{t(`assortment.${key}`)}</li>
            ))}
          </ul>
          <p>{t('assortmentNote')}</p>
        </section>

        <section className="agricultural-supply-category__notes" aria-labelledby="agricultural-supply-offers-buyers-title">
          <h2 id="agricultural-supply-offers-buyers-title">{t('buyersTitle')}</h2>
          <p>{t('buyersIntro')}</p>
          <ul>
            {BUYER_KEYS.map((key) => (
              <li key={key}>{t(`buyers.${key}`)}</li>
            ))}
          </ul>
        </section>

        <section className="agricultural-supply-category__notes" aria-labelledby="agricultural-supply-offers-producers-title">
          <h2 id="agricultural-supply-offers-producers-title">{t('producersTitle')}</h2>
          <p>{t('producersIntro')}</p>
          <p>{t('producersLead')}</p>
          <ul>
            {PRODUCER_KEYS.map((key) => (
              <li key={key}>{t(`producers.${key}`)}</li>
            ))}
          </ul>
          <p>
            <Link href={offerHref} className="button button--primary">
              {t('listOffer')}
            </Link>
          </p>
        </section>

        <section className="agricultural-supply-category__request" aria-labelledby="agricultural-supply-offers-request-title">
          <h2 id="agricultural-supply-offers-request-title">{t('requestTitle')}</h2>
          <p>{t('requestBody')}</p>
          <p>
            <Link href="/requests/new" className="button button--primary">
              {t('postRequest')}
            </Link>
          </p>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
