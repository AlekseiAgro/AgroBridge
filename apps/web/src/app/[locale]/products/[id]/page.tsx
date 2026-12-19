import {
  categorySeasonality,
  formatListedPrice,
  hasHarvestPlanning,
  hasMarketOpportunity,
  isPubliclyListedProduct,
  LOCALE_ENDONYM,
  type ProductDetail,
} from '@agrobridge/shared';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { CertificateBadges } from '@/components/CertificateBadges';
import { DemoListingNotice } from '@/components/DemoListingNotice';
import { HarvestPlanSummary } from '@/components/HarvestPlanSummary';
import { HarvestStatusBadge } from '@/components/HarvestStatusBadge';
import { HarvestWatchButton } from '@/components/HarvestWatchButton';
import { RecordProductView } from '@/components/RecordProductView';
import { MarketInsightButton } from '@/components/MarketInsightButton';
import { MarketOpportunityBadge } from '@/components/MarketOpportunityBadge';
import { FarmLink } from '@/components/FarmLink';
import {
  OriginalText,
  OriginalToggleButton,
  OriginalToggleFrame,
  TranslationMark,
} from '@/components/OriginalToggle';
import { ProductImageGallery } from '@/components/ProductImageGallery';
import { OpenChatButton } from '@/components/OpenChatButton';
import { ProductQualityWidget } from '@/components/ProductQualityWidget';
import { JsonLd } from '@/components/JsonLd';
import { PublicBreadcrumbs } from '@/components/PublicBreadcrumbs';
import { ProductPhotoPlaceholder } from '@/components/ProductPhotoPlaceholder';
import { RatingStars } from '@/components/RatingStars';
import { RfqRequestForm } from '@/components/RfqRequestForm';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { VerifiedBadge } from '@/components/VerifiedBadge';
import { Link } from '@/i18n/navigation';
import { ApiError, apiRequest } from '@/lib/api';
import { getAuthToken } from '@/lib/auth-cookie';
import { getRenderableProductImages, toPublicMediaUrl } from '@/lib/product-image';
import { ownerProductEditPath } from '@/lib/product-photos';
import { formatProductQuantityRange } from '@/lib/product-quantity';
import { catalogDisplayDescription, catalogDisplayTitle } from '@/lib/catalog-display';
import { renderedProductTranslationDiffers } from '@/lib/product-translation';
import { formatRegionLabel } from '@/lib/region';
import { verifyEmailRedirectHref } from '@/lib/protected-next-path';
import { showWatchSection } from '@/lib/harvest-watch-presentation';
import { apiSupportsPreorderRequests, quoteRequestMode } from '@/lib/quote-request-mode';
import { buildBreadcrumbJsonLd, buildProductPageJsonLd } from '@/lib/seo-jsonld';
import { productPageMetadata } from '@/lib/seo-public-metadata';
import { getCurrentUser } from '@/lib/session';

const loadProduct = cache(async (id: string, token: string | null, locale: string) => {
  return apiRequest<ProductDetail>(`/products/${id}?locale=${encodeURIComponent(locale)}`, {
    token,
  });
});

type Props = {
  params: Promise<{ locale: string; id: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  try {
    const product = await loadProduct(id, await getAuthToken(), locale);
    return productPageMetadata(product, locale);
  } catch {
    return {};
  }
}

export default async function ProductDetailPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('product');
  const tc = await getTranslations('catalog');
  const tBreadcrumbs = await getTranslations('breadcrumbs');
  const th = await getTranslations('harvest');
  const tr = await getTranslations('rfq');
  const tVerify = await getTranslations('verifyEmail');
  const tRoot = await getTranslations();
  const token = await getAuthToken();
  const user = await getCurrentUser();

  let product: ProductDetail;
  try {
    product = await loadProduct(id, token, locale);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      notFound();
    }
    throw error;
  }

  const galleryImages = getRenderableProductImages(product.images);
  const quantityLabel = formatProductQuantityRange(
    product,
    product.unit ? t(`units.${product.unit as 'kg'}`) : null,
  );
  const unitLabel = product.unit ? t(`units.${product.unit as 'kg'}`) : null;
  const listedPrice = formatListedPrice(product);
  const needsEmailVerification = Boolean(user && !user.emailVerified);
  const canRequest = Boolean(user?.emailVerified) && !product.isOwner;
  const productPath = `/products/${product.id}`;
  const verifyProductHref = verifyEmailRedirectHref(productPath);
  const verifyRequestHref = verifyEmailRedirectHref(`${productPath}#request-quote`);
  const verifyWatchHref = verifyEmailRedirectHref(`${productPath}#harvest-alerts`);
  const productName = catalogDisplayTitle(product);
  const varietyValue = product.source?.variety ?? product.variety;
  const sourceLocale = product.source?.locale;
  const originalLanguage = sourceLocale ? LOCALE_ENDONYM[sourceLocale] : sourceLocale;
  const showingSourceLanguage = Boolean(
    product.display &&
      product.display.translationStatus !== 'completed' &&
      product.display.locale !== sourceLocale,
  );
  const breadcrumbJsonLd = isPubliclyListedProduct(product)
    ? buildBreadcrumbJsonLd({
        locale,
        idPath: `/products/${product.id}`,
        items: [
          { name: tBreadcrumbs('home'), path: '' },
          { name: tBreadcrumbs('catalog'), path: '/catalog' },
          { name: productName, path: `/products/${product.id}` },
        ],
      })
    : null;
  const productPageJsonLd = buildProductPageJsonLd(product, locale, breadcrumbJsonLd);
  const soldOut = product.harvestStatus === 'soldOut';
  const supply = !hasHarvestPlanning(product.category);
  const seasonality = categorySeasonality(product.category);
  const editPath = ownerProductEditPath(Boolean(product.isOwner), product.id);
  const requestMode = quoteRequestMode(product);
  const demoListing = product.isDemo === true;

  return (
    <div className="page">
      {productPageJsonLd ? <JsonLd data={productPageJsonLd} /> : null}
      <SiteHeader />
      <RecordProductView productId={product.id} isOwner={Boolean(product.isOwner)} />
      <main className="page__main">
        <OriginalToggleFrame
          differs={renderedProductTranslationDiffers({
            titleDisplay: productName,
            titleSource: product.source?.title ?? product.title,
            originDisplay: product.display?.originPlace ?? product.originPlace,
            originSource: product.source?.originPlace ?? product.originPlace,
            descriptionDisplay: catalogDisplayDescription(product),
            descriptionSource: product.source?.description ?? product.description,
            historyDisplay: product.farm?.display?.history ?? product.farm?.history,
            historySource: product.farm?.source?.history ?? product.farm?.history,
            marketsDisplay: (product.farm?.display?.exportMarkets ?? product.farm?.exportMarkets ?? []).join(
              ', ',
            ),
            marketsSource: (product.farm?.source?.exportMarkets ?? product.farm?.exportMarkets ?? []).join(
              ', ',
            ),
          })}
        >
        <PublicBreadcrumbs
          ariaLabel={tBreadcrumbs('label')}
          items={[
            { href: '/', label: tBreadcrumbs('home') },
            { href: '/catalog', label: tBreadcrumbs('catalog') },
          ]}
          current={productName}
        />
        <div className="product-detail-hero">
          <div className="product-detail-hero__media">
            {galleryImages.length > 0 ? (
              <ProductImageGallery images={galleryImages} productName={productName} />
            ) : (
              <div className="product-gallery">
                <ProductPhotoPlaceholder
                  label={tc('noProductPhoto')}
                  alt={tc('noProductPhotoAlt')}
                  className="product-gallery__image product-gallery__image--primary"
                />
              </div>
            )}
          </div>
          <div className="product-detail-hero__summary">
            <h1 className="farm-title-row">
              <OriginalText
                display={productName}
                source={product.source?.title ?? product.title}
              />
              <HarvestStatusBadge
                status={product.harvestStatus}
                preorderEnabled={product.preorderEnabled}
                category={product.category}
                restockExpected={product.restockExpected}
                expectedAvailableAt={product.expectedAvailableAt}
              />
            </h1>
            {demoListing ? (
              <DemoListingNotice badge={tc('demoBadge')} explanation={tc('demoExplanation')} />
            ) : null}
            <TranslationMark
              display={productName}
              source={product.source?.title ?? product.title}
              translatedLabel={tc('translatedMark')}
              originalLabel={tc('originalMark')}
            />
            {showingSourceLanguage ? (
              <p className="product-list__meta">
                {tc('showingOriginal', { language: originalLanguage ?? '' })}
              </p>
            ) : (
              <OriginalToggleButton
                presentation="single"
                showOriginalLabel={tc('translatedAutomatically')}
                showTranslationLabel={tc('showingOriginal', { language: originalLanguage ?? '' })}
                originalLanguageLabel={tc('originalLanguage', { language: originalLanguage ?? '' })}
              />
            )}
            {product.isOwner && product.opportunity ? (
              <div className="product-opportunity-row">
                <MarketOpportunityBadge opportunity={product.opportunity} />
              </div>
            ) : null}
            {product.country ? <p className="product-detail-fact">{product.country}</p> : null}
            {product.display?.originPlace || product.originPlace ? (
              <p className="product-detail-fact">
                <OriginalText
                  display={product.display?.originPlace ?? product.originPlace}
                  source={product.source?.originPlace ?? product.originPlace}
                />
                <TranslationMark
                  display={product.display?.originPlace ?? product.originPlace}
                  source={product.source?.originPlace ?? product.originPlace}
                  translatedLabel={tc('translatedMark')}
                  originalLabel={tc('originalMark')}
                />
              </p>
            ) : null}
            {!product.isOwner ? (
              <div className="product-detail-header__actions">
                {listedPrice ? (
                  <div className="product-detail-cta-price">
                    <p className="product-detail-cta-price__label">{t('priceFrom')}</p>
                    <p className="product-detail-cta-price__value">{listedPrice}</p>
                  </div>
                ) : null}
                {quantityLabel ? (
                  <p className="product-detail-fact">
                    <span className="product-detail-fact__label">{t('availableQuantity')}</span>
                    {quantityLabel}
                  </p>
                ) : null}
                {product.currentStock != null ? (
                  <p className="product-detail-fact">
                    <span className="product-detail-fact__label">{t('currentStock')}</span>
                    {product.currentStock} {unitLabel}
                  </p>
                ) : null}
                <FarmLink
                  href={product.farm ? `/farms/${product.farm.id}` : `/users/${product.owner.id}`}
                  name={
                    product.farm?.name || product.owner.displayName?.trim() || t('sellerFallback')
                  }
                  place={
                    [
                      product.farm?.region
                        ? formatRegionLabel(product.farm.region, tRoot) ?? product.farm.region
                        : null,
                      product.country,
                    ]
                      .filter(Boolean)
                      .join(', ') || null
                  }
                  badge={
                    product.farm ? (
                      <VerifiedBadge verified={product.farm.verified && !demoListing} />
                    ) : undefined
                  }
                />
                <div className="product-list__rating product-list__rating--detail">
                  <span className="product-list__rating-label">{tc('sellerRating')}</span>
                  <RatingStars
                    value={product.sellerRating?.average ?? null}
                    count={product.sellerRating?.count ?? 0}
                    size="sm"
                    reviewsHref={`/users/${product.owner.id}/reviews`}
                  />
                </div>
                {demoListing ? null : requestMode === 'blocked' ? (
                  needsEmailVerification ? (
                    <Link href={verifyWatchHref} className="button button--ghost">
                      {tVerify('confirm')}
                    </Link>
                  ) : (
                    <a href="#harvest-alerts" className="button button--ghost">
                      {th('notifyWhenAvailable')}
                    </a>
                  )
                ) : needsEmailVerification ? (
                  <Link href={verifyRequestHref} className="button button--primary">
                    {tVerify('confirm')}
                  </Link>
                ) : (
                  <a href="#request-quote" className="button button--primary">
                    {tr('submitRequest')}
                  </a>
                )}
                {demoListing ? (
                  <div className="demo-contact">
                    <button
                      type="button"
                      className="button button--ghost"
                      disabled
                      aria-describedby="demo-contact-note"
                    >
                      {t('messageSeller')}
                    </button>
                    <p id="demo-contact-note" className="demo-contact__note">
                      {tc('demoContactUnavailable')}
                    </p>
                  </div>
                ) : needsEmailVerification ? (
                  <Link href={verifyProductHref} className="button button--ghost">
                    {tVerify('confirm')}
                  </Link>
                ) : user ? (
                  <OpenChatButton
                    farmerId={product.ownerUserId}
                    label={t('messageSeller')}
                    variant="ghost"
                  />
                ) : (
                  <Link
                    href={`/login?next=${encodeURIComponent(`/products/${product.id}`)}`}
                    className="button button--ghost"
                  >
                    {t('messageSeller')}
                  </Link>
                )}
              </div>
            ) : (
              <>
                {editPath ? (
                  <div className="product-detail-header__actions">
                    <Link href={editPath} className="button button--primary">
                      {t('edit')}
                    </Link>
                  </div>
                ) : null}
                {quantityLabel ? (
                  <p className="product-detail-fact">
                    <span className="product-detail-fact__label">{t('availableQuantity')}</span>
                    {quantityLabel}
                  </p>
                ) : null}
                {product.currentStock != null ? (
                  <p className="product-detail-fact">
                    <span className="product-detail-fact__label">{t('currentStock')}</span>
                    {product.currentStock} {unitLabel}
                  </p>
                ) : null}
                <FarmLink
                  href={product.farm ? `/farms/${product.farm.id}` : `/users/${product.owner.id}`}
                  name={
                    product.farm?.name || product.owner.displayName?.trim() || t('sellerFallback')
                  }
                  place={
                    [
                      product.farm?.region
                        ? formatRegionLabel(product.farm.region, tRoot) ?? product.farm.region
                        : null,
                      product.country,
                    ]
                      .filter(Boolean)
                      .join(', ') || null
                  }
                  badge={
                    product.farm ? (
                      <VerifiedBadge verified={product.farm.verified && !demoListing} />
                    ) : undefined
                  }
                />
                <div className="product-list__rating product-list__rating--detail">
                  <span className="product-list__rating-label">{tc('sellerRating')}</span>
                  <RatingStars
                    value={product.sellerRating?.average ?? null}
                    count={product.sellerRating?.count ?? 0}
                    size="sm"
                    reviewsHref={`/users/${product.owner.id}/reviews`}
                  />
                </div>
              </>
            )}
            {product.certificateBadges.length > 0 ||
            (product.isOwner && hasMarketOpportunity(product.category)) ? (
              <div className="product-insight-row">
                <CertificateBadges badges={product.certificateBadges} />
                {product.isOwner && hasMarketOpportunity(product.category) ? (
                  <MarketInsightButton productId={product.id} />
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {product.isOwner && product.qualityScore ? (
          <ProductQualityWidget score={product.qualityScore} showGuidance />
        ) : null}

        <div className="product-detail-sections">
          <section className="product-detail-section">
            <h2 className="section-title">{t('sections.attributes')}</h2>
            <dl className="account-details product-detail-grid">
              {product.category ? (
                <div>
                  <dt>{t('category')}</dt>
                  <dd>{tc(`categories.${product.category as 'fruits'}`)}</dd>
                </div>
              ) : null}
              {varietyValue ? (
                <div>
                  <dt>{t('variety')}</dt>
                  <dd>{varietyValue}</dd>
                </div>
              ) : null}
              {product.display?.originPlace || product.originPlace ? (
                <div>
                  <dt>{t('originPlace')}</dt>
                  <dd>
                    <OriginalText
                      display={product.display?.originPlace ?? product.originPlace}
                      source={product.source?.originPlace ?? product.originPlace}
                    />
                  </dd>
                </div>
              ) : null}
              {product.packagingTypes.length ? (
                <div>
                  <dt>{t('packagingTypesLabel')}</dt>
                  <dd>
                    {product.packagingTypes.map((type) => t(`packagingTypes.${type}`)).join(', ')}
                  </dd>
                </div>
              ) : null}
              {product.minQuantity != null ? (
                <div>
                  <dt>{t('minQuantity')}</dt>
                  <dd>
                    {product.minQuantity}
                    {unitLabel ? ` ${unitLabel}` : ''}
                  </dd>
                </div>
              ) : null}
              {quantityLabel ? (
                <div>
                  <dt>{t('availableQuantity')}</dt>
                  <dd>{quantityLabel}</dd>
                </div>
              ) : null}
              {product.currentStock != null ? (
                <div>
                  <dt>{t('currentStock')}</dt>
                  <dd>
                    {product.currentStock} {unitLabel}
                  </dd>
                </div>
              ) : null}
              {product.seasonMonths.length ? (
                <div>
                  <dt>{seasonality === 'planting' ? th('plantingSeason') : th('seasonality')}</dt>
                  <dd>
                    {product.seasonMonths.map((month) => th(`months.${month}`)).join(', ')}
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>

          {catalogDisplayDescription(product) || product.description ? (
            <section className="product-detail-section">
              <h2 className="section-title">{t('description')}</h2>
              <p className="detail-text">
                <OriginalText
                  display={catalogDisplayDescription(product)}
                  source={product.source?.description ?? product.description}
                />
                <TranslationMark
                  display={catalogDisplayDescription(product)}
                  source={product.source?.description ?? product.description}
                  translatedLabel={tc('translatedMark')}
                  originalLabel={tc('originalMark')}
                />
              </p>
            </section>
          ) : null}

          {product.priceFrom != null || product.priceNegotiable || product.priceDependsOnVolume ? (
            <section className="product-detail-section">
              <h2 className="section-title">{t('sections.pricing')}</h2>
              <dl className="account-details product-detail-grid">
                {product.priceFrom != null ? (
                  <div className="product-detail-price-lead">
                    <dt>{t('priceFrom')}</dt>
                    <dd className="product-detail-price-lead__value">
                      {listedPrice ?? `${product.priceFrom} ${product.priceCurrency}`}
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt>{t('priceNegotiable')}</dt>
                  <dd>{t(product.priceNegotiable ? 'yes' : 'no')}</dd>
                </div>
                <div>
                  <dt>{t('priceDependsOnVolume')}</dt>
                  <dd>{t(product.priceDependsOnVolume ? 'yes' : 'no')}</dd>
                </div>
              </dl>
            </section>
          ) : null}

          <section className="product-detail-section">
            <h2 className="section-title">{t('sections.volume')}</h2>
            <dl className="account-details product-detail-grid">
              {quantityLabel ? (
                <div>
                  <dt>{t('availableQuantity')}</dt>
                  <dd>{quantityLabel}</dd>
                </div>
              ) : null}
              {product.currentStock != null ? (
                <div>
                  <dt>{t('currentStock')}</dt>
                  <dd>
                    {product.currentStock} {unitLabel}
                  </dd>
                </div>
              ) : null}
              {product.monthlyProduction != null ? (
                <div>
                  <dt>{t('monthlyProduction')}</dt>
                  <dd>
                    {product.monthlyProduction} {unitLabel}
                  </dd>
                </div>
              ) : null}
              {product.maxAnnualProduction != null ? (
                <div>
                  <dt>{t('maxAnnualProduction')}</dt>
                  <dd>
                    {product.maxAnnualProduction} {unitLabel}
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>

          {product.packagingTypes.length ||
          product.packagingWeights.length ||
          product.palletSize ? (
            <section className="product-detail-section">
              <h2 className="section-title">{t('sections.packaging')}</h2>
              <dl className="account-details product-detail-grid">
                {product.packagingTypes.length ? (
                  <div>
                    <dt>{t('packagingTypesLabel')}</dt>
                    <dd>
                      {product.packagingTypes.map((type) => t(`packagingTypes.${type}`)).join(', ')}
                    </dd>
                  </div>
                ) : null}
                {product.packagingWeights.length ? (
                  <div>
                    <dt>{t('packagingWeights')}</dt>
                    <dd>{product.packagingWeights.join(', ')}</dd>
                  </div>
                ) : null}
                {product.palletSize ? (
                  <div>
                    <dt>{t('palletSize')}</dt>
                    <dd>{product.palletSize}</dd>
                  </div>
                ) : null}
              </dl>
            </section>
          ) : null}

          {product.incoterms.length ||
          product.carriers.length ||
          product.customDelivery ||
          product.nearestPort ||
          product.deliveryAvailable ||
          product.leadTimeDays != null ? (
            <section className="product-detail-section">
              <h2 className="section-title">{t('sections.logistics')}</h2>
              <dl className="account-details product-detail-grid">
                {product.incoterms.length ? (
                  <div>
                    <dt>{t('incoterms')}</dt>
                    <dd>{product.incoterms.join(', ')}</dd>
                  </div>
                ) : null}
                {product.carriers.length ? (
                  <div>
                    <dt>{t('carriers')}</dt>
                    <dd>{product.carriers.join(', ')}</dd>
                  </div>
                ) : null}
                {product.nearestPort ? (
                  <div>
                    <dt>{t('nearestPort')}</dt>
                    <dd>{product.nearestPort}</dd>
                  </div>
                ) : null}
                {product.leadTimeDays != null ? (
                  <div>
                    <dt>{t('leadTimeDays')}</dt>
                    <dd>{t('daysValue', { count: product.leadTimeDays })}</dd>
                  </div>
                ) : null}
                <div>
                  <dt>{t('deliveryAvailableLabel')}</dt>
                  <dd>{t(product.deliveryAvailable ? 'yes' : 'no')}</dd>
                </div>
                {product.customDelivery ? (
                  <div>
                    <dt>{t('customDelivery')}</dt>
                    <dd>{product.customDelivery}</dd>
                  </div>
                ) : null}
              </dl>
            </section>
          ) : null}

          {product.farm ? (
            <section className="product-detail-section">
              <h2 className="section-title">{t('sections.farmStory')}</h2>
              <FarmLink
                href={`/farms/${product.farm.id}`}
                name={product.farm.name}
                place={
                  [
                    product.farm.region
                      ? formatRegionLabel(product.farm.region, tRoot) ?? product.farm.region
                      : null,
                    product.country,
                  ]
                    .filter(Boolean)
                    .join(', ') || null
                }
                badge={<VerifiedBadge verified={product.farm.verified && !demoListing} />}
              />
              <div className="product-list__rating product-list__rating--detail">
                <span className="product-list__rating-label">{tc('sellerRating')}</span>
                <RatingStars
                  value={product.sellerRating?.average ?? null}
                  count={product.sellerRating?.count ?? 0}
                  size="sm"
                  reviewsHref={`/users/${product.owner.id}/reviews`}
                />
              </div>
              <p>
                <Link href={`/farms/${product.farm.id}`} className="text-button">
                  {t('viewFarmProfile')}
                </Link>
              </p>
              <dl className="account-details product-detail-grid">
                {product.farm.foundedYear ? (
                  <div>
                    <dt>{t('farmFoundedYear')}</dt>
                    <dd>{product.farm.foundedYear}</dd>
                  </div>
                ) : null}
                {product.farm.farmSizeHectares != null ? (
                  <div>
                    <dt>{t('farmSize')}</dt>
                    <dd>{t('hectaresValue', { count: product.farm.farmSizeHectares })}</dd>
                  </div>
                ) : null}
                {product.farm.producerType || product.farm.ownershipType ? (
                  <div>
                    <dt>{t('producerType')}</dt>
                    <dd>
                      {product.farm.producerType
                        ? t(`producerTypes.${product.farm.producerType}`)
                        : (product.farm.source?.ownershipType ?? product.farm.ownershipType)}
                    </dd>
                  </div>
                ) : null}
                {(product.farm.display?.exportMarkets.length || product.farm.exportMarkets.length) ? (
                  <div>
                    <dt>{t('exportMarkets')}</dt>
                    <dd>
                      <OriginalText
                        display={(product.farm.display?.exportMarkets ?? product.farm.exportMarkets).join(', ')}
                        source={(product.farm.source?.exportMarkets ?? product.farm.exportMarkets).join(', ')}
                      />
                      <TranslationMark
                        display={(product.farm.display?.exportMarkets ?? product.farm.exportMarkets).join(', ')}
                        source={(product.farm.source?.exportMarkets ?? product.farm.exportMarkets).join(', ')}
                        translatedLabel={tc('translatedMark')}
                        originalLabel={tc('originalMark')}
                      />
                    </dd>
                  </div>
                ) : null}
              </dl>
              {product.farm.display?.history || product.farm.history ? (
                <p className="detail-text">
                  <OriginalText
                    display={product.farm.display?.history ?? product.farm.history}
                    source={product.farm.source?.history ?? product.farm.history}
                  />
                  <TranslationMark
                    display={product.farm.display?.history ?? product.farm.history}
                    source={product.farm.source?.history ?? product.farm.history}
                    translatedLabel={tc('translatedMark')}
                    originalLabel={tc('originalMark')}
                  />
                </p>
              ) : null}
            </section>
          ) : null}
        </div>
        </OriginalToggleFrame>

        {product.videos.length ? (
          <section className="product-detail-section">
            <h2 className="section-title">{t('videos.publicTitle')}</h2>
            <div className="product-video-grid">
              {product.videos.map((video) => (
                <video key={video.id} controls preload="metadata">
                  <source src={toPublicMediaUrl(video.url)} type={video.mimeType} />
                </video>
              ))}
            </div>
          </section>
        ) : null}

        <HarvestPlanSummary
          locale={locale}
          seasonMonths={product.seasonMonths}
          harvestStartAt={product.harvestStartAt}
          harvestEndAt={product.harvestEndAt}
          forecastQuantity={product.forecastQuantity}
          harvestStatus={product.harvestStatus}
          preorderEnabled={product.preorderEnabled}
          restockExpected={product.restockExpected}
          expectedAvailableAt={product.expectedAvailableAt}
          category={product.category}
          unitLabel={unitLabel}
          seasonality={seasonality}
        />

        {!demoListing && showWatchSection(product) ? (
          <section id="harvest-alerts" className="harvest-watch-section">
            <h2 className="section-title">
              {soldOut ? th('soldOutTitle') : supply ? th('supplyAlertsTitle') : th('alertsTitle')}
            </h2>
            <p className="page__subtitle">
              {soldOut
                ? supply
                  ? th('supplySoldOutSubtitle')
                  : th('soldOutSubtitle')
                : supply
                  ? th('supplyAlertsSubtitle')
                  : th('alertsSubtitle')}
            </p>
            <HarvestWatchButton
              productId={product.id}
              initialWatching={Boolean(product.watching)}
              isLoggedIn={Boolean(user)}
              isOwner={Boolean(product.isOwner)}
              unavailable={soldOut}
              verifyHref={needsEmailVerification ? verifyWatchHref : undefined}
              supply={supply}
            />
          </section>
        ) : null}

        {demoListing || requestMode === 'blocked' ? null : canRequest ? (
          <div id="request-quote" className="product-request-anchor" style={{ marginTop: '1.75rem' }}>
            <RfqRequestForm
              productId={product.id}
              defaultUnit={product.unit}
              mode={requestMode}
              preorderRequestsSupported={apiSupportsPreorderRequests(product)}
              supply={supply}
            />
          </div>
        ) : needsEmailVerification && !product.isOwner ? (
          <div id="request-quote" className="product-login-cta product-request-anchor">
            <p className="page__subtitle">{tVerify('productGate')}</p>
            <Link href={verifyRequestHref} className="button button--primary">
              {tVerify('confirm')}
            </Link>
          </div>
        ) : !user ? (
          <div id="request-quote" className="product-login-cta product-request-anchor">
            <Link
              href={`/login?next=${encodeURIComponent(`/products/${product.id}`)}`}
              className="button button--primary"
            >
              {tr('loginToRequest')}
            </Link>
          </div>
        ) : null}
      </main>
      <SiteFooter />
    </div>
  );
}
