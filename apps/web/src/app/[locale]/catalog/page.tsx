import type { ProductSummary } from '@agrobridge/shared';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { staticPublicMetadata } from '@/lib/seo-public-metadata';
import { CatalogFilters } from '@/components/CatalogFilters';
import { CatalogCategoryLinks } from '@/components/CatalogCategoryLinks';
import { CatalogProductCard } from '@/components/CatalogProductCard';
import { CatalogPurchaseCta } from '@/components/CatalogPurchaseCta';
import { EmptyState } from '@/components/EmptyState';
import { Link } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    q?: string;
    category?: string;
    region?: string;
    harvestStatus?: string;
    preorder?: string;
    inSeason?: string;
  }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return staticPublicMetadata(locale, 'catalog');
}

export default async function CatalogPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const filters = await searchParams;
  setRequestLocale(locale);

  const t = await getTranslations('catalog');
  const tr = await getTranslations();
  const query = new URLSearchParams();
  if (filters.q) query.set('q', filters.q);
  if (filters.category) query.set('category', filters.category);
  if (filters.region) query.set('region', filters.region);
  if (filters.harvestStatus) query.set('harvestStatus', filters.harvestStatus);
  if (filters.preorder === 'true') query.set('preorder', 'true');
  if (filters.inSeason === 'true') query.set('inSeason', 'true');
  query.set('locale', locale);

  let products: ProductSummary[] = [];
  let loadError: string | null = null;
  try {
    const path = `/products?${query.toString()}`;
    products = await apiRequest<ProductSummary[]>(path);
  } catch {
    loadError = t('loadError');
  }

  const hasFilters = Boolean(
    filters.q ||
      filters.category ||
      filters.region ||
      filters.harvestStatus ||
      filters.preorder === 'true' ||
      filters.inSeason === 'true',
  );

  return (
    <main className="page__main">
      <h1>{t('title')}</h1>
      <p className="page__subtitle">{t('subtitle')}</p>
      <CatalogFilters
        initialQ={filters.q}
        initialCategory={filters.category}
        initialRegion={filters.region}
        initialHarvestStatus={filters.harvestStatus}
        initialPreorder={filters.preorder === 'true'}
        initialInSeason={filters.inSeason === 'true'}
      />
      <CatalogCategoryLinks />

      {loadError ? <p className="form-error">{loadError}</p> : null}

      {!loadError && products.length === 0 ? (
        <EmptyState
          title={hasFilters ? t('emptyFilteredTitle') : t('emptyTitle')}
          body={hasFilters ? t('empty') : t('emptyUnfiltered')}
          actions={
            <>
              {hasFilters ? (
                <Link href="/catalog" className="button button--ghost">
                  {t('emptyReset')}
                </Link>
              ) : null}
              <Link href="/requests/new" className="button button--primary">
                {t('floatingCta')}
              </Link>
            </>
          }
        />
      ) : (
        <ul className="product-list">
          {products.map((product) => (
            <CatalogProductCard key={product.id} product={product} t={t} tr={tr} />
          ))}
        </ul>
      )}
      <CatalogPurchaseCta />
    </main>
  );
}
