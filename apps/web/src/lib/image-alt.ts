import { isProductImageKind } from '@agrobridge/shared';

/** Decorative images contribute no information beyond nearby text or a control name. */
export const DECORATIVE_IMAGE_ALT = '';

const DESCRIBED_PRODUCT_IMAGE_KINDS = [
  'overview',
  'closeup',
  'packaging',
  'harvest',
  'field',
] as const;

type DescribedProductImageKind = (typeof DESCRIBED_PRODUCT_IMAGE_KINDS)[number];

type Translate = (key: string, values?: Record<string, string | number>) => string;

function clean(value: string | null | undefined): string {
  return value?.trim() ?? '';
}

function isDescribedProductImageKind(
  kind: string | null | undefined,
): kind is DescribedProductImageKind {
  return DESCRIBED_PRODUCT_IMAGE_KINDS.includes(kind as DescribedProductImageKind);
}

/** Catalog, farm, and dashboard cards show the listing's main photograph. */
export function getProductCardImageAlt(input: {
  hasProductPhoto: boolean;
  productTitle: string;
  noPhotoAlt: string;
}): string {
  if (!input.hasProductPhoto) {
    return clean(input.noPhotoAlt);
  }
  return clean(input.productTitle) || clean(input.noPhotoAlt);
}

/**
 * Public product photographs.
 * The main image uses the localized product name.
 * Additional images use a stored photo kind when that kind is a real description;
 * otherwise they use a neutral photo-number fallback. Kind `other` is not treated
 * as a description of the photograph.
 */
export function getProductGalleryImageAlt(input: {
  productName: string;
  index: number;
  total: number;
  isPrimary: boolean;
  kind?: string | null;
  kindLabel?: string | null;
  numberedFallback: string;
}): string {
  const productName = clean(input.productName);
  if (input.total <= 1 || input.isPrimary || input.index === 0) {
    return productName;
  }
  const kindLabel = clean(input.kindLabel);
  if (isDescribedProductImageKind(input.kind) && kindLabel) {
    return `${productName}, ${kindLabel}`;
  }
  return clean(input.numberedFallback) || productName;
}

export function productImageKindLabel(
  kind: string | null | undefined,
  translate: Translate,
): string | null {
  if (typeof kind !== 'string' || !isProductImageKind(kind) || !isDescribedProductImageKind(kind)) {
    return null;
  }
  return clean(translate(`galleryKind.${kind}`)) || null;
}

/**
 * Avatar alt text.
 * When the person's name is already announced beside the image, the photograph
 * is decorative and must stay empty. Otherwise use the localized profile-photo label.
 */
export function getAvatarImageAlt(input: {
  displayName: string;
  nameAnnouncedNearby: boolean;
  profilePhotoLabel: string;
}): string {
  if (input.nameAnnouncedNearby) {
    return DECORATIVE_IMAGE_ALT;
  }
  return clean(input.profilePhotoLabel) || clean(input.displayName);
}

export function getFarmCoverImageAlt(farmName: string, translate: Translate): string {
  return clean(translate('coverAlt', { name: clean(farmName) }));
}

export function getFarmPhotoImageAlt(
  farmName: string,
  index: number,
  translate: Translate,
): string {
  return clean(translate('photoAlt', { name: clean(farmName), index }));
}

