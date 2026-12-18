export * from './catalog-taxonomy';

/** Canonical keys for Georgia's main administrative regions (+ Tbilisi). */
export const GEORGIA_REGIONS = [
  'tbilisi',
  'adjara',
  'guria',
  'imereti',
  'kakheti',
  'kvemoKartli',
  'mtskhetaMtianeti',
  'rachaLechkhumiKvemoSvaneti',
  'samegreloZemoSvaneti',
  'samtskheJavakheti',
  'shidaKartli',
] as const;

export type GeorgiaRegion = (typeof GEORGIA_REGIONS)[number];

export function isGeorgiaRegion(value: string): value is GeorgiaRegion {
  return (GEORGIA_REGIONS as readonly string[]).includes(value);
}

import type { FarmDocument, VerificationStatus } from './verification';
import type { AvailabilityPrompt, HarvestStatus, SeasonMonth } from './harvest';

export const FARM_PHOTO_MAX_COUNT = 3;
export const FARM_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const FARM_PHOTO_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type FarmPhotoMimeType = (typeof FARM_PHOTO_MIME_TYPES)[number];

export function isFarmPhotoMimeType(value: string): value is FarmPhotoMimeType {
  return (FARM_PHOTO_MIME_TYPES as readonly string[]).includes(value);
}

export type FarmPhoto = {
  id: string;
  url: string;
  sortOrder: number;
  isPrimary: boolean;
};

export type FarmSummary = {
  id: string;
  name: string;
  region: string | null;
  description: string | null;
  verificationStatus: VerificationStatus;
  /** True when verificationStatus === 'approved' and the farm is not a demo example. */
  verified: boolean;
  /** Example farm from the demo seed. Visible, but not a real commercial offer. */
  isDemo?: boolean;
  foundedYear: number | null;
  farmSizeHectares: number | null;
  /** Stable producer classification. Null when the farm has not chosen one. */
  producerType: ProducerType | null;
  /** Legacy free text. Preserved and not machine-translated. */
  ownershipType: string | null;
  exportMarkets: string[];
  history: string | null;
  owner: {
    id: string;
    displayName: string | null;
  };
  productCount: number;
  photos: FarmPhoto[];
  /** ISO timestamp of the farm row. Not a photo or product timestamp. */
  updatedAt: string;
  /** Original public description. The farm name is not translated. */
  source?: FarmSourceText;
  display?: FarmDisplayText;
  /**
   * Locales whose farm page may be indexed. Georgian, English, and Russian
   * only, and only when that locale is the source or has a complete translation.
   */
  indexableLocales?: Array<'ka' | 'en' | 'ru'>;
};

export type FarmDetail = FarmSummary & {
  createdAt: string;
  verificationNote: string | null;
  verifiedAt: string | null;
  /** Legal registry name. Shown as stored. Never machine-translated. */
  companyRegistryName?: string | null;
  companyRegistrationNumber?: string | null;
  companyRegistryValid?: boolean | null;
  documents?: FarmDocument[];
  products: ProductSummary[];
};

import type { ModerationStatus } from './moderation';
import type { RatingSummary } from './rating';
import type {
  Carrier,
  CertificateType,
  Incoterm,
  PackagingType,
  PriceCurrency,
  ProductCertificate,
  ProductImageKind,
  ProductQualityScore,
  ProductVideo,
} from './quality';
import type { CatalogDisplayText, CatalogSourceText, FarmDisplayText, FarmSourceText } from './catalog-locale';
import type { ProducerType } from './producer-type';
import type { MarketOpportunity } from './market-insight';

export const PRODUCT_IMAGE_MAX_COUNT = 5;
export const PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const PRODUCT_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type ProductImageMimeType = (typeof PRODUCT_IMAGE_MIME_TYPES)[number];

export function isProductImageMimeType(value: string): value is ProductImageMimeType {
  return (PRODUCT_IMAGE_MIME_TYPES as readonly string[]).includes(value);
}

export type ProductImage = {
  id: string;
  url: string;
  sortOrder: number;
  isPrimary: boolean;
  kind: ProductImageKind;
};

export type ProductSummary = {
  id: string;
  /** Example listing from the demo seed. Visible, but not a real commercial offer. */
  isDemo?: boolean;
  title: string;
  description: string | null;
  category: string | null;
  variety: string | null;
  country: string | null;
  originPlace: string | null;
  unit: string | null;
  /** Minimum order quantity (in `unit`). */
  minQuantity: number | null;
  /** Maximum order quantity (in `unit`). */
  maxQuantity: number | null;
  currentStock: number | null;
  monthlyProduction: number | null;
  maxAnnualProduction: number | null;
  /** Months (1–12) when this crop is typically in season. */
  seasonMonths: SeasonMonth[];
  harvestStartAt: string | null;
  harvestEndAt: string | null;
  /** Forecast harvest volume in the product `unit`. */
  forecastQuantity: number | null;
  harvestStatus: HarvestStatus | null;
  preorderEnabled: boolean;
  /** The seller expects more stock. Optional; never required. */
  restockExpected: boolean;
  /**
   * Optional expected availability date. Public responses include it only
   * while it is in the future; owners always see the stored value.
   */
  expectedAvailableAt: string | null;
  /** Owner listings only: the private availability notice for the seller. */
  availabilityPrompt?: AvailabilityPrompt | null;
  attributes: Record<string, unknown>;
  packagingTypes: PackagingType[];
  packagingWeights: string[];
  palletSize: string | null;
  incoterms: Incoterm[];
  carriers: Carrier[];
  customDelivery: string | null;
  nearestPort: string | null;
  deliveryAvailable: boolean;
  leadTimeDays: number | null;
  priceFrom: number | null;
  priceCurrency: PriceCurrency | null;
  priceNegotiable: boolean;
  priceDependsOnVolume: boolean;
  isPublished: boolean;
  moderationStatus: ModerationStatus;
  moderationNote: string | null;
  images: ProductImage[];
  videoCount: number;
  certificateBadges: CertificateType[];
  /**
   * Listing-completeness score. Present on the owner's own listings and on
   * admin moderation reads. Omitted from catalog, public product detail, and
   * public farm product lists.
   */
  qualityScore?: ProductQualityScore;
  /**
   * Export-market opportunity. Null for supplies and equipment. Present only
   * on owner and admin reads; omitted from public responses.
   */
  opportunity?: MarketOpportunity | null;
  ownerUserId: string;
  /** ISO timestamp of the product row. Not an image or moderation timestamp. */
  updatedAt: string;
  owner: {
    id: string;
    displayName: string | null;
  };
  /** Aggregate deal rating of the product owner (seller). */
  sellerRating: RatingSummary;
  /**
   * Original seller text. Never replaced by a translation.
   * Present on catalog and public product reads.
   */
  source?: CatalogSourceText;
  /**
   * Text for the requested viewer locale. Falls back to `source` until a
   * completed translation exists.
   */
  display?: CatalogDisplayText;
  /**
   * Locales whose product page may be indexed. Georgian, English, and Russian
   * only, and only when that locale is the source or has a complete translation.
   */
  indexableLocales?: Array<'ka' | 'en' | 'ru'>;
  /** Optional farm profile enrichment; null when the seller has not created one. */
  farm: {
    id: string;
    name: string;
    region: string | null;
    verificationStatus: VerificationStatus;
    verified: boolean;
    isDemo?: boolean;
    foundedYear: number | null;
    farmSizeHectares: number | null;
    producerType: ProducerType | null;
    ownershipType: string | null;
    exportMarkets: string[];
    history: string | null;
    source?: FarmSourceText;
    display?: FarmDisplayText;
  } | null;
  /**
   * Owner-only (GET /products/mine): public product-detail page views.
   * Seller's own views are not written. The same visitor is counted at most once
   * per 24 hours. Omitted from catalog and public product detail.
   */
  viewCount?: number;
  /**
   * Owner-only (GET /products/mine): currently active HarvestWatch rows.
   * Aggregate count only; watcher identities are never included.
   * Omitted from catalog and public product detail.
   */
  watchCount?: number;
};

export type ProductDetail = ProductSummary & {
  createdAt: string;
  updatedAt: string;
  /** Whether the current viewer watches harvest/preorder alerts for this product. */
  watching?: boolean;
  /** True when the authenticated viewer owns this product listing. */
  isOwner?: boolean;
  videos: ProductVideo[];
  certificates: ProductCertificate[];
};

export type CatalogQuery = {
  q?: string;
  /** Viewer locale. Omitted requests use the signed-in user locale, or English. */
  locale?: string;
  category?: string;
  region?: string;
  harvestStatus?: HarvestStatus;
  /** When true, only listings that accept pre-orders. */
  preorder?: boolean;
  /** When true, only listings whose seasonMonths include the current month. */
  inSeason?: boolean;
};

/**
 * True when a catalog row is real supply.
 * Demo examples stay in the ordinary catalog and must not be treated as
 * genuine supply in the sitemap or on future category landing pages.
 */
export function isGenuineCatalogSupply(
  record: { isDemo?: boolean | null } | null | undefined,
): boolean {
  return record?.isDemo !== true;
}
