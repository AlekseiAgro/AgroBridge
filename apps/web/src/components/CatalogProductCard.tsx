import { formatListedPrice, originalLanguageName, type ProductSummary } from '@agrobridge/shared';
import { getLocale, type getTranslations } from 'next-intl/server';
import { CertificateBadges } from '@/components/CertificateBadges';
import { DemoListingNotice } from '@/components/DemoListingNotice';
import { FarmLink } from '@/components/FarmLink';
import { HarvestStatusBadge } from '@/components/HarvestStatusBadge';
import { CardOriginalTitle } from '@/components/OriginalToggle';
import { ProductPhotoPlaceholder } from '@/components/ProductPhotoPlaceholder';
import { RatingStars } from '@/components/RatingStars';
import { VerifiedBadge } from '@/components/VerifiedBadge';
import { Link } from '@/i18n/navigation';
import { catalogDisplayTitle, catalogOriginalTitle } from '@/lib/catalog-display';
import { getProductCardImage, getProductCardImageAlt } from '@/lib/product-image';
import { formatProductQuantityRange } from '@/lib/product-quantity';
import { formatRegionLabel } from '@/lib/region';

type Translator = Awaited<ReturnType<typeof getTranslations>>;

type Props = {
  product: ProductSummary;
  t: Translator;
  tr: Translator;
};

/** Public catalog card. Category pages reuse this instead of a second card layout. */
export async function CatalogProductCard({ product, t, tr }: Props) {
  const locale = await getLocale();
  const image = getProductCardImage(product);
  const imageAlt = getProductCardImageAlt({
    hasProductPhoto: Boolean(image),
    productTitle: catalogDisplayTitle(product),
    noPhotoAlt: t('noProductPhotoAlt'),
  });
  const quantity = formatProductQuantityRange(
    product,
    product.unit ? tr(`product.units.${product.unit as 'kg'}`) : null,
  );
  const listedPrice = formatListedPrice(product);
  const rating = product.sellerRating;
  const sellerLabel =
    product.farm?.name || product.owner.displayName?.trim() || tr('product.sellerFallback');

  return (
    <li className="product-list__item product-list__item--with-media entity-card">
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image.url} alt={imageAlt} className="product-list__media" />
      ) : (
        <ProductPhotoPlaceholder
          label={t('noProductPhoto')}
          alt={imageAlt}
          className="product-list__media product-list__media--empty"
        />
      )}
      <div>
        <Link href={`/products/${product.id}`} className="product-list__title">
          {catalogDisplayTitle(product)}
        </Link>
        {product.display &&
        product.source &&
        product.display.translationStatus !== 'completed' &&
        product.display.locale !== product.source.locale ? (
          <p className="product-list__meta">
            {t('showingOriginalIn', {
              language: originalLanguageName(locale, product.source.locale),
            })}
          </p>
        ) : null}
        {product.isDemo ? (
          <DemoListingNotice badge={t('demoBadge')} explanation={t('demoExplanation')} />
        ) : null}
        <CardOriginalTitle
          original={catalogOriginalTitle(product)}
          showOriginalLabel={t('showOriginal')}
          showTranslationLabel={t('showTranslation')}
        />
        <FarmLink
          href={product.farm ? `/farms/${product.farm.id}` : `/users/${product.owner.id}`}
          name={product.farm ? product.farm.name : sellerLabel}
          place={
            [
              product.farm?.region
                ? formatRegionLabel(product.farm.region, tr) ?? product.farm.region
                : null,
              product.country,
            ]
              .filter(Boolean)
              .join(', ') || null
          }
          badge={
            product.farm ? (
              <VerifiedBadge verified={product.farm.verified && !product.isDemo} />
            ) : undefined
          }
        />
        {product.category ? (
          <p className="product-list__meta">
            {t(`categories.${product.category as 'fruits'}`)}
          </p>
        ) : null}
        <HarvestStatusBadge
          status={product.harvestStatus}
          preorderEnabled={product.preorderEnabled}
          category={product.category}
          restockExpected={product.restockExpected}
          expectedAvailableAt={product.expectedAvailableAt}
        />
        <p className={`product-list__price${listedPrice ? '' : ' product-list__price--request'}`}>
          {listedPrice ?? t('priceOnRequest')}
        </p>
        {product.certificateBadges.length > 0 ? (
          <div className="product-quality-summary">
            <CertificateBadges badges={product.certificateBadges} />
          </div>
        ) : null}
        <div className="product-list__rating">
          <span className="product-list__rating-label">{t('sellerRating')}</span>
          <RatingStars
            value={rating?.average ?? null}
            count={rating?.count ?? 0}
            size="sm"
            reviewsHref={`/users/${product.owner.id}/reviews`}
          />
        </div>
        {quantity ? (
          <p className="product-list__meta">
            {t('availableQuantity')}: {quantity}
          </p>
        ) : null}
      </div>
    </li>
  );
}
