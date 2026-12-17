import {
  computeProductQualityScore,
  effectiveHarvestPlan,
  effectivePreorderEnabled,
  expectedDateApplies,
  evaluateMarketOpportunity,
  hasMarketOpportunity,
  isCarrier,
  isCertificateType,
  isIncoterm,
  isProducerType,
  isPackagingType,
  isPriceCurrency,
  isProductImageKind,
  normalizeSeasonMonths,
  publicExpectedAvailableAt,
  publicHarvestStatus,
  type Carrier,
  type CertificateType,
  type HarvestStatus,
  type Incoterm,
  type ModerationStatus,
  type PackagingType,
  type PriceCurrency,
  type ProductCertificate,
  type ProductDetail,
  type ProductImage,
  type ProductImageKind,
  type ProductQualityScore,
  type ProductSummary,
  type ProductVideo,
  type RatingSummary,
  type VerificationStatus,
} from '@agrobridge/shared';
import type { Prisma } from '@prisma/client';
import { productCertificateFileUrl } from './product-certificate-url';

export type ProductFarmSlice = {
  id: string;
  name: string;
  region: string | null;
  verificationStatus: string;
  foundedYear: number | null;
  farmSizeHectares: Prisma.Decimal | number | null;
  ownershipType: string | null;
  producerType?: string | null;
  exportMarkets: string[];
  history: string | null;
  ownerId?: string;
  isDemo?: boolean | null;
};

export type ProductMediaSlice = {
  id: string;
  url: string;
  sortOrder: number;
  isPrimary: boolean;
  kind?: string | null;
};

export type ProductVideoSlice = {
  id: string;
  url: string;
  fileName: string;
  mimeType: string;
  durationSeconds: number | null;
  createdAt: Date;
};

export type ProductCertificateSlice = {
  id: string;
  type: string;
  title: string;
  fileName: string;
  url: string;
  mimeType: string;
  reviewStatus: string;
  reviewNote: string | null;
  createdAt: Date;
};

export type ProductOwnerSlice = {
  id: string;
  displayName: string | null;
};

export type ProductRowSlice = {
  id: string;
  ownerUserId: string;
  title: string;
  description: string | null;
  category: string | null;
  variety: string | null;
  country: string | null;
  originPlace: string | null;
  unit: string | null;
  minQuantity: Prisma.Decimal | number | null;
  maxQuantity: Prisma.Decimal | number | null;
  currentStock: Prisma.Decimal | number | null;
  monthlyProduction: Prisma.Decimal | number | null;
  maxAnnualProduction: Prisma.Decimal | number | null;
  seasonMonths: number[];
  harvestStartAt: Date | null;
  harvestEndAt: Date | null;
  forecastQuantity: Prisma.Decimal | number | null;
  harvestStatus: string | null;
  preorderEnabled: boolean;
  restockExpected?: boolean;
  expectedAvailableAt?: Date | null;
  supplyPreorderConfirmedCategory?: string | null;
  attributes: Prisma.JsonValue;
  packagingTypes: string[];
  packagingWeights: string[];
  palletSize: string | null;
  incoterms: string[];
  carriers: string[];
  customDelivery: string | null;
  nearestPort: string | null;
  deliveryAvailable: boolean;
  leadTimeDays: number | null;
  priceFrom: Prisma.Decimal | number | null;
  priceCurrency: string | null;
  priceNegotiable: boolean;
  priceDependsOnVolume: boolean;
  isPublished: boolean;
  isDemo?: boolean | null;
  moderationStatus: string;
  moderationNote: string | null;
  images: ProductMediaSlice[];
  videos?: ProductVideoSlice[];
  certificates?: ProductCertificateSlice[];
  owner: ProductOwnerSlice;
  farm: ProductFarmSlice | null;
  createdAt?: Date;
  updatedAt?: Date;
};

function requireUpdatedAt(value: Date | undefined): string {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new Error('Public summary requires updatedAt');
  }
  return value.toISOString();
}

export function toNumberOrNull(value: Prisma.Decimal | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  return typeof value === 'number' ? value : Number(value);
}

export function asAttributes(value: Prisma.JsonValue): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function filterKnown<T extends string>(
  values: string[],
  guard: (value: string) => value is T,
): T[] {
  return values.filter(guard);
}

export function mapProductImages(images: ProductMediaSlice[]): ProductImage[] {
  return images.map((image) => ({
    id: image.id,
    url: image.url,
    sortOrder: image.sortOrder,
    isPrimary: image.isPrimary,
    kind: (image.kind && isProductImageKind(image.kind) ? image.kind : 'other') as ProductImageKind,
  }));
}

export function mapProductVideos(videos: ProductVideoSlice[] = []): ProductVideo[] {
  return videos.map((video) => ({
    id: video.id,
    url: video.url,
    fileName: video.fileName,
    mimeType: video.mimeType,
    durationSeconds: video.durationSeconds,
    createdAt: video.createdAt.toISOString(),
  }));
}

export function mapProductCertificates(
  productId: string,
  certificates: ProductCertificateSlice[] = [],
  options: { includePrivate: boolean } = { includePrivate: false },
): ProductCertificate[] {
  return certificates
    .filter((cert) => options.includePrivate || cert.reviewStatus === 'approved')
    .map((cert) => ({
      id: cert.id,
      type: (isCertificateType(cert.type) ? cert.type : 'other') as CertificateType,
      title: cert.title,
      fileName: cert.fileName,
      url: productCertificateFileUrl(productId, cert.id),
      mimeType: cert.mimeType,
      reviewStatus: cert.reviewStatus as ProductCertificate['reviewStatus'],
      reviewNote: options.includePrivate ? cert.reviewNote : null,
      createdAt: cert.createdAt.toISOString(),
    }));
}

export function toPublicQualityScore(score: ProductQualityScore): ProductQualityScore {
  return {
    score: score.score,
    tier: score.tier,
    checklist: [],
    suggestions: [],
  };
}

/** Score and tier without the owner's checklist. Same formula as the full score. */
function summaryQualityScore(product: ProductRowSlice): ProductQualityScore {
  return toPublicQualityScore(buildQualityScore(product));
}

/**
 * Opportunity uses the harvest status buyers can see, including on owner
 * payloads, so a hidden Growing value cannot change the signal.
 */
function marketOpportunityFor(product: ProductRowSlice): ProductSummary['opportunity'] {
  if (!hasMarketOpportunity(product.category)) return null;
  const plan = productHarvestPlan(product);
  return evaluateMarketOpportunity({
    id: product.id,
    category: product.category,
    harvestStartAt: plan.harvestStartAt,
    harvestStatus: publicHarvestStatus(product.category, product.harvestStatus),
    preorderEnabled: plan.preorderEnabled,
    currentStock: toNumberOrNull(product.currentStock),
    maxQuantity: toNumberOrNull(product.maxQuantity),
    exportMarkets: product.farm?.exportMarkets ?? [],
  });
}

function listingAssessment(product: ProductRowSlice, fullQuality: boolean) {
  return {
    qualityScore: fullQuality ? buildQualityScore(product) : summaryQualityScore(product),
    opportunity: marketOpportunityFor(product),
  };
}

function productHarvestPlan(product: ProductRowSlice) {
  return effectiveHarvestPlan(product.category, {
    seasonMonths: normalizeSeasonMonths(product.seasonMonths),
    harvestStartAt: product.harvestStartAt,
    harvestEndAt: product.harvestEndAt,
    forecastQuantity: toNumberOrNull(product.forecastQuantity),
    preorderEnabled: effectivePreorderEnabled(product),
  });
}

export function buildQualityScore(product: ProductRowSlice): ProductQualityScore {
  const plan = productHarvestPlan(product);
  const images = mapProductImages(product.images);
  const certificates = mapProductCertificates(product.id, product.certificates, {
    includePrivate: false,
  });
  const farm = product.farm;
  return computeProductQualityScore({
    title: product.title,
    category: product.category,
    variety: product.variety,
    country: product.country,
    region: farm?.region ?? null,
    originPlace: product.originPlace,
    description: product.description,
    imageCount: images.length,
    imageKinds: images.map((image) => image.kind),
    videoCount: product.videos?.length ?? 0,
    hasSeasonality:
      plan.seasonMonths.length > 0 || Boolean(plan.harvestStartAt) || Boolean(plan.harvestEndAt),
    currentStock: toNumberOrNull(product.currentStock),
    monthlyProduction: toNumberOrNull(product.monthlyProduction),
    maxAnnualProduction: toNumberOrNull(product.maxAnnualProduction),
    minQuantity: toNumberOrNull(product.minQuantity),
    maxQuantity: toNumberOrNull(product.maxQuantity),
    attributes: asAttributes(product.attributes),
    packagingTypes: product.packagingTypes,
    packagingWeights: product.packagingWeights,
    certificateCount: certificates.length,
    approvedCertificateCount: certificates.filter((cert) => cert.reviewStatus === 'approved')
      .length,
    incoterms: product.incoterms,
    carriers: product.carriers,
    nearestPort: product.nearestPort,
    leadTimeDays: product.leadTimeDays,
    priceFrom: toNumberOrNull(product.priceFrom),
    priceNegotiable: product.priceNegotiable,
    priceDependsOnVolume: product.priceDependsOnVolume,
    farmFoundedYear: farm?.foundedYear ?? null,
    farmSizeHectares: toNumberOrNull(farm?.farmSizeHectares),
    farmHistory: farm?.history ?? null,
    farmExportMarkets: farm?.exportMarkets ?? [],
  });
}

/**
 * `ownerView` is for the listing owner and admins: they see the stored status
 * and expected date, so they can correct a value buyers no longer see.
 */
export function mapProductSummary(
  product: ProductRowSlice,
  sellerRating?: RatingSummary | null,
  options: { ownerView?: boolean; now?: Date } = {},
): ProductSummary {
  const certificates = mapProductCertificates(product.id, product.certificates, {
    includePrivate: false,
  });
  const plan = productHarvestPlan(product);
  const isDemo = product.isDemo === true || product.farm?.isDemo === true;
  return {
    id: product.id,
    isDemo,
    title: product.title,
    description: product.description,
    category: product.category,
    variety: product.variety,
    country: product.country,
    originPlace: product.originPlace,
    unit: product.unit,
    minQuantity: toNumberOrNull(product.minQuantity),
    maxQuantity: toNumberOrNull(product.maxQuantity),
    currentStock: toNumberOrNull(product.currentStock),
    monthlyProduction: toNumberOrNull(product.monthlyProduction),
    maxAnnualProduction: toNumberOrNull(product.maxAnnualProduction),
    seasonMonths: plan.seasonMonths,
    harvestStartAt: plan.harvestStartAt?.toISOString() ?? null,
    harvestEndAt: plan.harvestEndAt?.toISOString() ?? null,
    forecastQuantity: plan.forecastQuantity,
    harvestStatus: options.ownerView
      ? ((product.harvestStatus as HarvestStatus | null) ?? null)
      : publicHarvestStatus(product.category, product.harvestStatus),
    preorderEnabled: plan.preorderEnabled,
    restockExpected: product.restockExpected ?? false,
    expectedAvailableAt: options.ownerView
      ? (product.expectedAvailableAt?.toISOString() ?? null)
      : expectedDateApplies(product.category)
        ? publicExpectedAvailableAt(product.expectedAvailableAt, options.now)
        : null,
    attributes: asAttributes(product.attributes),
    packagingTypes: filterKnown(product.packagingTypes, isPackagingType),
    packagingWeights: product.packagingWeights,
    palletSize: product.palletSize,
    incoterms: filterKnown(product.incoterms, isIncoterm),
    carriers: filterKnown(product.carriers, isCarrier),
    customDelivery: product.customDelivery,
    nearestPort: product.nearestPort,
    deliveryAvailable: product.deliveryAvailable,
    leadTimeDays: product.leadTimeDays,
    priceFrom: toNumberOrNull(product.priceFrom),
    priceCurrency:
      product.priceCurrency && isPriceCurrency(product.priceCurrency)
        ? (product.priceCurrency as PriceCurrency)
        : null,
    priceNegotiable: product.priceNegotiable,
    priceDependsOnVolume: product.priceDependsOnVolume,
    isPublished: product.isPublished,
    moderationStatus: product.moderationStatus as ModerationStatus,
    moderationNote: product.moderationNote,
    images: mapProductImages(product.images),
    videoCount: product.videos?.length ?? 0,
    certificateBadges: [...new Set(certificates.map((cert) => cert.type))],
    // List payloads keep the score and tier only. Fill tips stay on owner detail.
    ...(options.ownerView ? listingAssessment(product, false) : {}),
    ownerUserId: product.ownerUserId,
    updatedAt: requireUpdatedAt(product.updatedAt),
    owner: {
      id: product.owner.id,
      displayName: product.owner.displayName,
    },
    sellerRating: sellerRating ?? { average: null, count: 0 },
    farm: product.farm
      ? {
          id: product.farm.id,
          name: product.farm.name,
          region: product.farm.region,
          verificationStatus: product.farm.verificationStatus as VerificationStatus,
          verified: !isDemo && product.farm.verificationStatus === 'approved',
          isDemo: product.farm.isDemo === true,
          foundedYear: product.farm.foundedYear,
          farmSizeHectares: toNumberOrNull(product.farm.farmSizeHectares),
          ownershipType: product.farm.ownershipType,
          producerType: isProducerType(product.farm.producerType)
            ? product.farm.producerType
            : null,
          exportMarkets: product.farm.exportMarkets ?? [],
          history: product.farm.history,
        }
      : null,
  };
}

export function mapProductDetail(
  product: ProductRowSlice & { createdAt: Date; updatedAt: Date },
  sellerRating?: RatingSummary | null,
  watching = false,
  isOwner = false,
  includePrivateCertificates = false,
): ProductDetail {
  const summary = mapProductSummary(product, sellerRating, {
    ownerView: includePrivateCertificates,
  });
  const assessment =
    isOwner
      ? listingAssessment(product, true)
      : includePrivateCertificates
        ? listingAssessment(product, false)
        : {};

  return {
    ...summary,
    ...assessment,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
    watching,
    isOwner,
    videos: mapProductVideos(product.videos),
    certificates: mapProductCertificates(product.id, product.certificates, {
      includePrivate: includePrivateCertificates,
    }),
  };
}

export function sanitizeStringArray(values: unknown, max = 20): string[] {
  if (!Array.isArray(values)) return [];
  return values
    .map((value) => String(value ?? '').trim())
    .filter(Boolean)
    .slice(0, max);
}
