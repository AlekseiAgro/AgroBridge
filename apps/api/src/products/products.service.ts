import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import {
  FARM_DOCUMENT_MAX_BYTES,
  FARM_DOCUMENT_MAX_COUNT,
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_MAX_COUNT,
  PRODUCT_VIDEO_MAX_BYTES,
  PRODUCT_VIDEO_MAX_COUNT,
  PRODUCT_VIDEO_MIME_TYPES,
  canTrade,
  categoryMatchIds,
  completedTranslationSearchParts,
  detectCatalogSourceLocale,
  productLanguageSample,
  resolveExistingCatalogSourceLocale,
  isPubliclyListedProduct,
  isWatchEligible,
  presentCatalogText,
  presentFarmText,
  productIndexableLocales,
  resolveCatalogLocale,
  PUBLICATION_PHOTO_REQUIRED_MESSAGE,
  publicationBlockedForMissingPhoto,
  publishedListingIncompleteMessage,
  publishedListingIssues,
  harvestStatusCategoryConflict,
  harvestStatusUnavailableMessage,
  harvestPlanCategoryConflicts,
  harvestPlanUnavailableMessage,
  allowsGrowing,
  hasSeasonMonths,
  effectivePreorderEnabled,
  isSupplyCategory,
  nextSupplyPreorderConfirmation,
  PRODUCT_CATEGORIES,
  availabilityPrompt,
  expectedDateApplies,
  publicExpectedAvailableAt,
  publicHarvestStatus,
  type HarvestPlanFields,
  type ListingFields,
  isCarrier,
  isCertificateType,
  isFarmDocumentMimeType,
  isHarvestStatus,
  isIncoterm,
  isPackagingType,
  isPriceCurrency,
  isProductImageKind,
  isProductImageMimeType,
  isSelectableProductCategory,
  normalizeSeasonMonths,
  type HarvestWatchItem,
  type Locale,
  type ProductDetail,
  type ProductSummary,
  type RatingSummary,
  type SeasonMonth,
} from '@agrobridge/shared';
import {
  HarvestStatus as PrismaHarvestStatus,
  ModerationStatus as PrismaModerationStatus,
  Prisma,
  WatchDeliveryStatus as PrismaWatchDeliveryStatus,
} from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { listingMatchesCatalogQuery } from '../catalog/catalog-category-labels';
import { isDemoSeedAccount } from '../demo-data/demo-marketplace-identities';
import { recordIsDemo, rejectDemoListing } from '../demo-data/demo-listing.guard';
import { IndexNowService } from '../indexnow/indexnow.service';
import { NotificationsService } from '../mail/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { RatingsService } from '../ratings/ratings.service';
import { StorageService } from '../storage/storage.service';
import { CategoriesService } from '../categories/categories.service';
import {
  CatalogTranslationService,
  farmSourceHash,
  productSourceHash,
} from '../catalog/catalog-translation.service';
import { CatalogQueryDto, normalizeCatalogRegions } from './dto/catalog-query.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import {
  asAttributes,
  mapProductDetail,
  mapProductSummary,
  sanitizeStringArray,
  toNumberOrNull,
} from './product-mapper';
import {
  PRODUCT_VIEW_DEDUP_WINDOW_MS,
  PRODUCT_VIEW_SOURCE_ORGANIC,
  productViewVisitorKey,
} from './product-view';
import { sortCatalogListings } from './catalog-order';
import { publicProductWhereAnd } from './public-product.where';
import { HarvestWatchDeliveryService, rearmedWatchData } from './harvest-watch-delivery.service';

const TERMINAL_WATCH_STATUSES: PrismaWatchDeliveryStatus[] = [
  PrismaWatchDeliveryStatus.sent,
  PrismaWatchDeliveryStatus.failed,
  PrismaWatchDeliveryStatus.skipped,
];

const imageOrderBy: Prisma.ProductImageOrderByWithRelationInput[] = [
  { isPrimary: 'desc' },
  { sortOrder: 'asc' },
  { createdAt: 'asc' },
];

const productOwnerSelect = {
  id: true,
  displayName: true,
} as const;

const productFarmSelect = {
  id: true,
  name: true,
  region: true,
  ownerId: true,
  verificationStatus: true,
  isDemo: true,
  foundedYear: true,
  farmSizeHectares: true,
  ownershipType: true,
  producerType: true,
  exportMarkets: true,
  history: true,
  description: true,
  sourceLocale: true,
  translations: {
    select: {
      locale: true,
      description: true,
      history: true,
      ownershipType: true,
      exportMarkets: true,
      status: true,
      sourceHash: true,
      provider: true,
    },
  },
} as const;

const productListInclude = {
  owner: {
    select: productOwnerSelect,
  },
  farm: {
    select: productFarmSelect,
  },
  images: {
    orderBy: imageOrderBy,
  },
  videos: {
    orderBy: { createdAt: 'desc' },
  },
  certificates: {
    orderBy: { createdAt: 'desc' },
  },
  translations: true,
} satisfies Prisma.ProductInclude;

const productDetailInclude = {
  owner: {
    select: productOwnerSelect,
  },
  farm: {
    select: productFarmSelect,
  },
  images: {
    orderBy: imageOrderBy,
  },
  videos: {
    orderBy: { createdAt: 'desc' },
  },
  certificates: {
    orderBy: { createdAt: 'desc' },
  },
  translations: true,
} satisfies Prisma.ProductInclude;

type ProductWithFarmAndImages = Prisma.ProductGetPayload<{
  include: typeof productListInclude;
}>;

type ProductWithOwnerAndImages = Prisma.ProductGetPayload<{
  include: typeof productDetailInclude;
}>;

/**
 * Stored category ids whose listings show Growing to buyers. An allow-list, so a
 * stored id outside the taxonomy behaves like the public mask (no Growing).
 */
const GROWING_CATEGORIES = PRODUCT_CATEGORIES.filter((id) => allowsGrowing(id));
/** Categories whose listings show season months. */
const SEASON_CATEGORIES = PRODUCT_CATEGORIES.filter((id) => hasSeasonMonths(id));

function categoryWithin(ids: readonly string[]): Prisma.ProductWhereInput {
  return { OR: [{ category: null }, { category: { in: [...ids] } }] };
}

const SUPPLY_CATEGORIES = PRODUCT_CATEGORIES.filter((id) => isSupplyCategory(id));

/** Database form of `effectivePreorderEnabled`. */
export function effectivePreorderWhere(): Prisma.ProductWhereInput {
  return {
    preorderEnabled: true,
    OR: [
      { category: null },
      { category: { notIn: [...SUPPLY_CATEGORIES] } },
      ...SUPPLY_CATEGORIES.map((id) => ({ category: id, supplyPreorderConfirmedCategory: id })),
    ],
  };
}

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly ratings: RatingsService,
    private readonly categories: CategoriesService,
    private readonly notifications: NotificationsService,
    @Optional() private readonly catalogTranslations?: CatalogTranslationService,
    @Optional() private readonly indexNow?: IndexNowService,
    @Optional() private readonly watchDelivery?: HarvestWatchDeliveryService,
  ) {}

  async catalog(
    query: CatalogQueryDto,
    viewer: AuthenticatedUser | null = null,
  ): Promise<ProductSummary[]> {
    const q = query.q?.trim() || undefined;
    await this.catalogTranslations?.whenReady();
    const locale = resolveCatalogLocale(query.locale, viewer?.locale);
    const category = query.category?.trim() || undefined;
    const regions = normalizeCatalogRegions(query.region);
    const harvestStatus =
      query.harvestStatus && isHarvestStatus(query.harvestStatus) ? query.harvestStatus : undefined;
    const preorder = query.preorder === true;
    const inSeason = query.inSeason === true;
    const enabledCategories = await this.categories.enabledIds();

    const and: Prisma.ProductWhereInput[] = [];

    if (category) {
      const matchIds = categoryMatchIds(category).filter(
        (id) => !enabledCategories || enabledCategories.includes(id),
      );
      if (matchIds.length === 0) {
        and.push({ id: '__none__' });
      } else {
        and.push(
          matchIds.length === 1 ? { category: matchIds[0] } : { category: { in: matchIds } },
        );
      }
    } else if (enabledCategories) {
      and.push({
        OR: [{ category: { in: enabledCategories } }, { category: null }],
      });
    }

    if (regions.length === 1) {
      and.push({
        farm: {
          region: {
            equals: regions[0],
            mode: 'insensitive',
          },
        },
      });
    } else if (regions.length > 1) {
      and.push({
        farm: {
          OR: regions.map((region) => ({
            region: {
              equals: region,
              mode: 'insensitive',
            },
          })),
        },
      });
    }

    if (harvestStatus) {
      and.push({ harvestStatus: harvestStatus });
      if (harvestStatus === 'growing') {
        and.push(categoryWithin(GROWING_CATEGORIES));
      }
    }

    if (preorder) {
      and.push(effectivePreorderWhere());
    }

    if (inSeason) {
      and.push(
        { seasonMonths: { has: new Date().getUTCMonth() + 1 } },
        categoryWithin(SEASON_CATEGORIES),
      );
    }

    const where = publicProductWhereAnd(and);

    const products = await this.prisma.product.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: productListInclude,
    });

    const ratings = await this.ratings.summariesForUsers(
      products.map((product) => product.ownerUserId),
    );

    // Demo rows stay in this list. Counts of genuine offers use isGenuineCatalogSupply.
    const matched = q
      ? products.filter((product) =>
          listingMatchesCatalogQuery(
            q,
            {
              category: product.category,
              text: [
                product.title,
                product.description,
                product.variety,
                product.originPlace,
                product.farm?.name,
                product.owner.displayName,
                ...completedTranslationSearchParts(product.translations),
              ],
            },
            locale,
          ),
        )
      : products;

    // Order the full matched set before any newest slice. Pagination stays on the web catalog.
    const ordered = sortCatalogListings(matched);
    const visible = query.newest ? ordered.slice(0, query.newest) : ordered;
    return visible.map((product) =>
      this.toSummary(product, ratings.get(product.ownerUserId), locale),
    );
  }

  async getById(
    id: string,
    viewer?: AuthenticatedUser | null,
    requestedLocale?: string | null,
  ): Promise<ProductDetail> {
    await this.catalogTranslations?.whenReady();
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: productDetailInclude,
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const isOwner = viewer && (viewer.role === 'admin' || product.ownerUserId === viewer.id);

    const isPublic = isPubliclyListedProduct(product);

    if (!isPublic && !isOwner) {
      throw new NotFoundException('Product not found');
    }

    const sellerRating = await this.ratings.summaryForUser(product.ownerUserId);
    const watching = viewer ? await this.hasActiveWatch(viewer.id, product.id) : false;
    const isCardOwner = Boolean(viewer && product.ownerUserId === viewer.id);
    const locale = resolveCatalogLocale(requestedLocale, viewer?.locale);
    return this.toDetail(product, sellerRating, watching, isCardOwner, Boolean(isOwner), locale);
  }

  async listMyWatches(user: AuthenticatedUser): Promise<HarvestWatchItem[]> {
    try {
      const watches = await this.prisma.harvestWatch.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        include: {
          product: {
            select: {
              id: true,
              title: true,
              isPublished: true,
              moderationStatus: true,
              category: true,
              harvestStatus: true,
              preorderEnabled: true,
              restockExpected: true,
              expectedAvailableAt: true,
              supplyPreorderConfirmedCategory: true,
              isDemo: true,
              ownerUserId: true,
              owner: { select: productOwnerSelect },
              farm: {
                select: {
                  id: true,
                  name: true,
                  region: true,
                  verificationStatus: true,
                  isDemo: true,
                },
              },
              images: {
                orderBy: imageOrderBy,
                take: 1,
                select: { url: true },
              },
            },
          },
        },
      });

      const visible = watches.filter((watch) => isPubliclyListedProduct(watch.product));
      const ownerIds = [...new Set(visible.map((watch) => watch.product.ownerUserId))];
      const ratings = await this.ratings.summariesForUsers(ownerIds);

      return visible.map((watch) => ({
        id: watch.id,
        productId: watch.product.id,
        productTitle: watch.product.title,
        category: watch.product.category,
        harvestStatus: publicHarvestStatus(watch.product.category, watch.product.harvestStatus),
        preorderEnabled: effectivePreorderEnabled(watch.product),
        restockExpected: watch.product.restockExpected,
        expectedAvailableAt: expectedDateApplies(watch.product.category)
          ? publicExpectedAvailableAt(watch.product.expectedAvailableAt)
          : null,
        createdAt: watch.createdAt.toISOString(),
        deliveryStatus: watch.deliveryStatus,
        notifiedAt:
          watch.deliveryStatus === 'sent' ? (watch.sentAt?.toISOString() ?? null) : null,
        canRewatch:
          !recordIsDemo(watch.product) &&
          TERMINAL_WATCH_STATUSES.includes(watch.deliveryStatus) &&
          isWatchEligible({
            ...watch.product,
            preorderEnabled: effectivePreorderEnabled(watch.product),
          }),
        imageUrl: watch.product.images[0]?.url ?? null,
        owner: {
          id: watch.product.owner.id,
          displayName: watch.product.owner.displayName,
        },
        sellerRating: ratings.get(watch.product.ownerUserId) ?? { average: null, count: 0 },
        farm: watch.product.farm
          ? {
              id: watch.product.farm.id,
              name: watch.product.farm.name,
              region: watch.product.farm.region,
              verified:
                watch.product.isDemo !== true &&
                watch.product.farm.isDemo !== true &&
                watch.product.farm.verificationStatus === 'approved',
            }
          : null,
      }));
    } catch {
      return [];
    }
  }

  async listMine(user: AuthenticatedUser): Promise<ProductSummary[]> {
    this.assertFarmer(user);

    const products = await this.prisma.product.findMany({
      where: { ownerUserId: user.id },
      orderBy: { updatedAt: 'desc' },
      include: productListInclude,
    });
    const sellerRating = await this.ratings.summaryForUser(user.id);
    const metrics = await this.ownerListingMetrics(products.map((product) => product.id));

    return products.map((product) => ({
      ...this.toSummary(product, sellerRating, resolveCatalogLocale(undefined, user.locale), true),
      viewCount: metrics.viewCountByProduct.get(product.id) ?? 0,
      watchCount: metrics.watchCountByProduct.get(product.id) ?? 0,
      availabilityPrompt: availabilityPrompt({
        category: product.category,
        harvestStatus: product.harvestStatus,
        seasonMonths: product.seasonMonths,
        harvestStartAt: product.harvestStartAt,
        harvestEndAt: product.harvestEndAt,
        forecastQuantity:
          product.forecastQuantity == null ? null : Number(product.forecastQuantity),
        expectedAvailableAt: product.expectedAvailableAt,
      }),
    }));
  }

  /**
   * Record a view of the public product detail page.
   * Skips the product owner, unpublished listings, and repeat visits from the
   * same visitor within 24 hours. Never returns visitor or watcher identities.
   */
  async recordPublicProductView(
    productId: string,
    viewer: AuthenticatedUser | null,
    visitor: { ip: string; userAgent: string },
  ): Promise<{ recorded: boolean }> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        ownerUserId: true,
        title: true,
        isPublished: true,
        moderationStatus: true,
      },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    if (viewer?.id === product.ownerUserId) {
      return { recorded: false };
    }
    if (!isPubliclyListedProduct(product)) {
      throw new NotFoundException('Product not found');
    }

    const visitorKey = productViewVisitorKey({
      userId: viewer?.id ?? null,
      ip: visitor.ip,
      userAgent: visitor.userAgent,
    });
    const since = new Date(Date.now() - PRODUCT_VIEW_DEDUP_WINDOW_MS);
    const existing = await this.prisma.productView.findFirst({
      where: {
        productId: product.id,
        visitorKey,
        createdAt: { gte: since },
      },
      select: { id: true },
    });
    if (existing) {
      return { recorded: false };
    }

    await this.prisma.productView.create({
      data: {
        productId: product.id,
        visitorKey,
        viewerUserId: viewer?.id ?? null,
        source: PRODUCT_VIEW_SOURCE_ORGANIC,
      },
    });
    return { recorded: true };
  }

  async create(user: AuthenticatedUser, dto: CreateProductDto): Promise<ProductDetail> {
    this.assertFarmer(user);
    const farm = await this.prisma.farm.findUnique({ where: { ownerId: user.id } });
    const input = dto;
    const isPublished = dto.isPublished ?? false;
    const quantity = this.normalizeQuantityRange(dto.minQuantity, dto.maxQuantity);
    const harvest = this.normalizeHarvestInput(dto);
    const packagingTypes = sanitizeStringArray(input.packagingTypes).filter(isPackagingType);
    const packagingWeights = sanitizeStringArray(input.packagingWeights);
    const incoterms = sanitizeStringArray(input.incoterms).filter(isIncoterm);
    const carriers = sanitizeStringArray(input.carriers).filter(isCarrier);

    this.assertHarvestStatusFitsCategory({
      next: { category: dto.category || null, harvestStatus: harvest.harvestStatus },
    });
    this.assertHarvestPlanFitsCategory({ category: dto.category || null, next: harvest });
    this.assertPublishedListingFields({
      nextPublished: isPublished,
      next: {
        title: dto.title.trim(),
        category: dto.category || null,
        unit: dto.unit || null,
        priceFrom: this.normalizeNullableNumber(input.priceFrom),
        priceCurrency: this.normalizePriceCurrency(input.priceCurrency),
        harvestStatus: harvest.harvestStatus,
      },
    });
    await this.assertPublicationPhoto({ nextPublished: isPublished });

    const product = await this.prisma.product.create({
      data: {
        ownerUserId: user.id,
        farmId: farm?.id ?? null,
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        category: dto.category || null,
        variety: this.normalizeOptionalString(input.variety),
        country: this.normalizeOptionalString(input.country) ?? 'Georgia',
        originPlace: this.normalizeOptionalString(input.originPlace),
        unit: dto.unit || null,
        minQuantity: quantity.minQuantity,
        maxQuantity: quantity.maxQuantity,
        currentStock: this.normalizeNullableNumber(input.currentStock),
        monthlyProduction: this.normalizeNullableNumber(input.monthlyProduction),
        maxAnnualProduction: this.normalizeNullableNumber(input.maxAnnualProduction),
        seasonMonths: harvest.seasonMonths,
        harvestStartAt: harvest.harvestStartAt,
        harvestEndAt: harvest.harvestEndAt,
        forecastQuantity: harvest.forecastQuantity,
        harvestStatus: harvest.harvestStatus,
        preorderEnabled: harvest.preorderEnabled,
        restockExpected: dto.restockExpected ?? false,
        expectedAvailableAt: this.normalizeExpectedAvailableAt(dto.expectedAvailableAt) ?? null,
        supplyPreorderConfirmedCategory: nextSupplyPreorderConfirmation({
          previous: null,
          nextCategory: dto.category || null,
          nextPreorderEnabled: harvest.preorderEnabled,
          requestedPreorderEnabled: dto.preorderEnabled,
        }),
        attributes: this.normalizeAttributes(input.attributes),
        packagingTypes,
        packagingWeights,
        palletSize: this.normalizeOptionalString(input.palletSize),
        incoterms,
        carriers,
        customDelivery: this.normalizeOptionalString(input.customDelivery),
        nearestPort: this.normalizeOptionalString(input.nearestPort),
        deliveryAvailable: input.deliveryAvailable ?? false,
        leadTimeDays: this.normalizeNullableNumber(input.leadTimeDays),
        priceFrom: this.normalizeNullableNumber(input.priceFrom),
        priceCurrency: this.normalizePriceCurrency(input.priceCurrency),
        priceNegotiable: input.priceNegotiable ?? false,
        priceDependsOnVolume: input.priceDependsOnVolume ?? false,
        isPublished,
        moderationStatus: isPublished
          ? PrismaModerationStatus.pending
          : PrismaModerationStatus.draft,
        moderationNote: null,
        sourceLocale: detectCatalogSourceLocale(
          productLanguageSample({ title: dto.title, description: dto.description }),
          user.locale,
        ),
        isDemo: isDemoSeedAccount(user) || farm?.isDemo === true,
      },
      include: productDetailInclude,
    });

    if (product.moderationStatus === PrismaModerationStatus.pending) {
      this.queuePendingModerationEmail(product, user);
    }

    void this.catalogTranslations?.syncProduct(product.id);
    return this.toDetail(
      product,
      null,
      false,
      true,
      true,
      resolveCatalogLocale(undefined, user.locale),
    );
  }

  async update(user: AuthenticatedUser, id: string, dto: UpdateProductDto): Promise<ProductDetail> {
    this.assertFarmer(user);
    const product = await this.requireOwnedProduct(user.id, id);
    const input = dto;

    const nextPublished = dto.isPublished ?? product.isPublished;
    this.assertCategoryChange(dto.category, product.category);
    const nextMin =
      dto.minQuantity === undefined ? toNumberOrNull(product.minQuantity) : dto.minQuantity;
    const nextMax =
      dto.maxQuantity === undefined ? toNumberOrNull(product.maxQuantity) : dto.maxQuantity;
    const quantity = this.normalizeQuantityRange(nextMin, nextMax);
    const nextCategory = dto.category !== undefined ? dto.category || null : product.category;
    const categoryChanged = nextCategory !== product.category;
    const previousPreorder = effectivePreorderEnabled(product);
    const harvest = this.normalizeHarvestInput(dto, {
      seasonMonths: product.seasonMonths,
      harvestStartAt: product.harvestStartAt,
      harvestEndAt: product.harvestEndAt,
      forecastQuantity: toNumberOrNull(product.forecastQuantity),
      harvestStatus: product.harvestStatus,
      // A save that moves the listing and leaves pre-order out (mobile, partial
      // updates) keeps only what buyers saw, so a hidden stored flag cannot
      // become public in the new category.
      preorderEnabled: categoryChanged ? previousPreorder : product.preorderEnabled,
    });
    const supplyPreorderConfirmedCategory = nextSupplyPreorderConfirmation({
      previous: product,
      nextCategory,
      nextPreorderEnabled: harvest.preorderEnabled,
      requestedPreorderEnabled: dto.preorderEnabled,
    });
    const variety =
      input.variety === undefined ? undefined : this.normalizeOptionalString(input.variety);
    const country =
      input.country === undefined ? undefined : this.normalizeOptionalString(input.country);
    const originPlace =
      input.originPlace === undefined ? undefined : this.normalizeOptionalString(input.originPlace);
    const currentStock =
      input.currentStock === undefined
        ? undefined
        : this.normalizeNullableNumber(input.currentStock);
    const monthlyProduction =
      input.monthlyProduction === undefined
        ? undefined
        : this.normalizeNullableNumber(input.monthlyProduction);
    const maxAnnualProduction =
      input.maxAnnualProduction === undefined
        ? undefined
        : this.normalizeNullableNumber(input.maxAnnualProduction);
    const attributes =
      input.attributes === undefined ? undefined : this.normalizeAttributes(input.attributes);
    const packagingTypes =
      input.packagingTypes === undefined
        ? undefined
        : sanitizeStringArray(input.packagingTypes).filter(isPackagingType);
    const packagingWeights =
      input.packagingWeights === undefined
        ? undefined
        : sanitizeStringArray(input.packagingWeights);
    const palletSize =
      input.palletSize === undefined ? undefined : this.normalizeOptionalString(input.palletSize);
    const incoterms =
      input.incoterms === undefined
        ? undefined
        : sanitizeStringArray(input.incoterms).filter(isIncoterm);
    const carriers =
      input.carriers === undefined
        ? undefined
        : sanitizeStringArray(input.carriers).filter(isCarrier);
    const customDelivery =
      input.customDelivery === undefined
        ? undefined
        : this.normalizeOptionalString(input.customDelivery);
    const nearestPort =
      input.nearestPort === undefined ? undefined : this.normalizeOptionalString(input.nearestPort);
    const deliveryAvailable =
      input.deliveryAvailable === undefined ? undefined : input.deliveryAvailable;
    const leadTimeDays =
      input.leadTimeDays === undefined
        ? undefined
        : this.normalizeNullableNumber(input.leadTimeDays);
    const priceFrom =
      input.priceFrom === undefined ? undefined : this.normalizeNullableNumber(input.priceFrom);
    const priceCurrency =
      input.priceCurrency === undefined
        ? undefined
        : this.normalizePriceCurrency(input.priceCurrency);
    const priceNegotiable = input.priceNegotiable === undefined ? undefined : input.priceNegotiable;
    const priceDependsOnVolume =
      input.priceDependsOnVolume === undefined ? undefined : input.priceDependsOnVolume;

    const nextTitle = dto.title !== undefined ? dto.title.trim() : product.title;
    const nextDescription =
      dto.description === undefined ? product.description : dto.description.trim() || null;
    const nextVariety = variety === undefined ? product.variety : variety;
    const nextOriginPlace = originPlace === undefined ? product.originPlace : originPlace;
    const translatableChanged =
      productSourceHash({
        title: nextTitle,
        description: nextDescription,
        variety: nextVariety,
        originPlace: nextOriginPlace,
      }) !==
      productSourceHash({
        title: product.title,
        description: product.description,
        variety: product.variety,
        originPlace: product.originPlace,
      });

    const contentChanged =
      (dto.title !== undefined && dto.title.trim() !== product.title) ||
      (dto.description !== undefined && (dto.description.trim() || null) !== product.description) ||
      (dto.category !== undefined && (dto.category || null) !== product.category) ||
      (dto.unit !== undefined && (dto.unit || null) !== product.unit) ||
      (dto.minQuantity !== undefined &&
        quantity.minQuantity !== toNumberOrNull(product.minQuantity)) ||
      (dto.maxQuantity !== undefined &&
        quantity.maxQuantity !== toNumberOrNull(product.maxQuantity)) ||
      (variety !== undefined && variety !== product.variety) ||
      (country !== undefined && country !== product.country) ||
      (originPlace !== undefined && originPlace !== product.originPlace) ||
      (currentStock !== undefined && currentStock !== toNumberOrNull(product.currentStock)) ||
      (monthlyProduction !== undefined &&
        monthlyProduction !== toNumberOrNull(product.monthlyProduction)) ||
      (maxAnnualProduction !== undefined &&
        maxAnnualProduction !== toNumberOrNull(product.maxAnnualProduction)) ||
      (dto.seasonMonths !== undefined &&
        !this.valuesEqual(harvest.seasonMonths, product.seasonMonths)) ||
      (dto.harvestStartAt !== undefined &&
        harvest.harvestStartAt?.getTime() !== product.harvestStartAt?.getTime()) ||
      (dto.harvestEndAt !== undefined &&
        harvest.harvestEndAt?.getTime() !== product.harvestEndAt?.getTime()) ||
      (dto.forecastQuantity !== undefined &&
        harvest.forecastQuantity !== toNumberOrNull(product.forecastQuantity)) ||
      (attributes !== undefined &&
        !this.valuesEqual(attributes, asAttributes(product.attributes))) ||
      (packagingTypes !== undefined && !this.valuesEqual(packagingTypes, product.packagingTypes)) ||
      (packagingWeights !== undefined &&
        !this.valuesEqual(packagingWeights, product.packagingWeights)) ||
      (palletSize !== undefined && palletSize !== product.palletSize) ||
      (incoterms !== undefined && !this.valuesEqual(incoterms, product.incoterms)) ||
      (carriers !== undefined && !this.valuesEqual(carriers, product.carriers)) ||
      (customDelivery !== undefined && customDelivery !== product.customDelivery) ||
      (nearestPort !== undefined && nearestPort !== product.nearestPort) ||
      (deliveryAvailable !== undefined && deliveryAvailable !== product.deliveryAvailable) ||
      (leadTimeDays !== undefined && leadTimeDays !== product.leadTimeDays) ||
      (priceFrom !== undefined && priceFrom !== toNumberOrNull(product.priceFrom)) ||
      (priceCurrency !== undefined && priceCurrency !== product.priceCurrency) ||
      (priceNegotiable !== undefined && priceNegotiable !== product.priceNegotiable) ||
      (priceDependsOnVolume !== undefined && priceDependsOnVolume !== product.priceDependsOnVolume);

    let moderationStatus = product.moderationStatus;
    let moderationNote = product.moderationNote;
    let moderatedAt = product.moderatedAt;
    let moderatedById = product.moderatedById;

    if (!nextPublished) {
      moderationStatus = PrismaModerationStatus.draft;
      moderationNote = null;
      moderatedAt = null;
      moderatedById = null;
    } else if (
      // Already-approved live listings stay public after edits — no re-moderation.
      product.isPublished &&
      product.moderationStatus === PrismaModerationStatus.approved
    ) {
      moderationStatus = PrismaModerationStatus.approved;
    } else if (
      !product.isPublished ||
      contentChanged ||
      product.moderationStatus === PrismaModerationStatus.rejected ||
      product.moderationStatus === PrismaModerationStatus.draft
    ) {
      moderationStatus = PrismaModerationStatus.pending;
      moderationNote = null;
      moderatedAt = null;
      moderatedById = null;
    }

    this.assertHarvestStatusFitsCategory({
      next: { category: nextCategory, harvestStatus: harvest.harvestStatus },
      previous: { category: product.category, harvestStatus: product.harvestStatus },
    });
    this.assertHarvestPlanFitsCategory({
      category: nextCategory,
      next: harvest,
      previous: {
        seasonMonths: product.seasonMonths,
        harvestStartAt: product.harvestStartAt,
        harvestEndAt: product.harvestEndAt,
        forecastQuantity: toNumberOrNull(product.forecastQuantity),
        preorderEnabled: product.preorderEnabled,
      },
    });
    this.assertPublishedListingFields({
      nextPublished,
      next: {
        title: dto.title !== undefined ? dto.title.trim() : product.title,
        category: nextCategory,
        unit: dto.unit !== undefined ? dto.unit || null : product.unit,
        priceFrom: priceFrom !== undefined ? priceFrom : toNumberOrNull(product.priceFrom),
        priceCurrency: priceCurrency !== undefined ? priceCurrency : product.priceCurrency,
        harvestStatus: harvest.harvestStatus,
      },
      previousPublished: product.isPublished,
      previous: {
        title: product.title,
        category: product.category,
        unit: product.unit,
        priceFrom: toNumberOrNull(product.priceFrom),
        priceCurrency: product.priceCurrency,
        harvestStatus: product.harvestStatus,
      },
    });
    await this.assertPublicationPhoto({
      nextPublished,
      previousPublished: product.isPublished,
      productId: product.id,
    });

    const previousStatus = product.harvestStatus;
    const wasPublic = isPubliclyListedProduct(product);
    const expectedAvailableAt = this.normalizeExpectedAvailableAt(dto.expectedAvailableAt);

    const updated = await this.prisma.product.update({
      where: { id: product.id },
      data: {
        title: dto.title?.trim(),
        description: dto.description === undefined ? undefined : dto.description.trim() || null,
        category: dto.category === undefined ? undefined : dto.category || null,
        variety,
        country,
        originPlace,
        unit: dto.unit === undefined ? undefined : dto.unit || null,
        minQuantity:
          dto.minQuantity === undefined && dto.maxQuantity === undefined
            ? undefined
            : quantity.minQuantity,
        maxQuantity:
          dto.minQuantity === undefined && dto.maxQuantity === undefined
            ? undefined
            : quantity.maxQuantity,
        currentStock,
        monthlyProduction,
        maxAnnualProduction,
        seasonMonths: dto.seasonMonths === undefined ? undefined : harvest.seasonMonths,
        harvestStartAt: dto.harvestStartAt === undefined ? undefined : harvest.harvestStartAt,
        harvestEndAt: dto.harvestEndAt === undefined ? undefined : harvest.harvestEndAt,
        forecastQuantity: dto.forecastQuantity === undefined ? undefined : harvest.forecastQuantity,
        harvestStatus: dto.harvestStatus === undefined ? undefined : harvest.harvestStatus,
        preorderEnabled:
          dto.preorderEnabled === undefined && !categoryChanged
            ? undefined
            : harvest.preorderEnabled,
        restockExpected: dto.restockExpected ?? undefined,
        expectedAvailableAt,
        supplyPreorderConfirmedCategory,
        attributes,
        packagingTypes,
        packagingWeights,
        palletSize,
        incoterms,
        carriers,
        customDelivery,
        nearestPort,
        deliveryAvailable,
        leadTimeDays,
        priceFrom,
        priceCurrency,
        priceNegotiable,
        priceDependsOnVolume,
        sourceLocale: translatableChanged
          ? (resolveExistingCatalogSourceLocale(
              productLanguageSample({ title: nextTitle, description: nextDescription }),
              product.sourceLocale,
            ) ?? product.sourceLocale)
          : undefined,
        isPublished: nextPublished,
        moderationStatus,
        moderationNote,
        moderatedAt,
        moderatedById,
      },
      include: productDetailInclude,
    });

    await this.recordWatchEvent({
      productId: updated.id,
      previousStatus,
      previousPreorder,
      nextStatus: updated.harvestStatus,
      nextPreorder: effectivePreorderEnabled(updated),
      wasPublic,
      isPublic: isPubliclyListedProduct(updated),
    });

    if (
      updated.moderationStatus === PrismaModerationStatus.pending &&
      product.moderationStatus !== PrismaModerationStatus.pending
    ) {
      this.queuePendingModerationEmail(updated, user);
    }

    if (translatableChanged) {
      void this.catalogTranslations?.syncProduct(updated.id);
    }

    const isPublic = isPubliclyListedProduct(updated);
    const publicContentChanged =
      contentChanged ||
      harvest.harvestStatus !== product.harvestStatus ||
      effectivePreorderEnabled(updated) !== previousPreorder ||
      updated.restockExpected !== product.restockExpected ||
      updated.expectedAvailableAt?.getTime() !== product.expectedAvailableAt?.getTime();
    if ((wasPublic && isPublic && publicContentChanged) || (wasPublic && !isPublic)) {
      this.notifyIndexNowProduct(updated.id);
    }

    return this.toDetail(
      updated,
      null,
      false,
      true,
      true,
      resolveCatalogLocale(undefined, user.locale),
    );
  }

  async getWatchStatus(
    user: AuthenticatedUser,
    productId: string,
  ): Promise<{ watching: boolean; productId: string }> {
    await this.requirePublicOrOwnedProduct(productId, user);
    return { watching: await this.hasActiveWatch(user.id, productId), productId };
  }

  /** A sent, failed or skipped watch no longer alerts the buyer, so it can be re-armed. */
  private async hasActiveWatch(userId: string, productId: string): Promise<boolean> {
    const watch = await this.prisma.harvestWatch.findUnique({
      where: { userId_productId: { userId, productId } },
      select: { deliveryStatus: true },
    });
    return Boolean(watch && !TERMINAL_WATCH_STATUSES.includes(watch.deliveryStatus));
  }

  async watchProduct(
    user: AuthenticatedUser,
    productId: string,
  ): Promise<{ watching: true; productId: string }> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        title: true,
        isPublished: true,
        moderationStatus: true,
        ownerUserId: true,
        category: true,
        harvestStatus: true,
        preorderEnabled: true,
        supplyPreorderConfirmedCategory: true,
        isDemo: true,
        farm: { select: { isDemo: true } },
      },
    });
    if (!product || !isPubliclyListedProduct(product)) {
      throw new NotFoundException('Product not found');
    }
    if (product.ownerUserId === user.id) {
      throw new ConflictException('You cannot watch your own product');
    }
    rejectDemoListing(recordIsDemo(product));
    if (!isWatchEligible({ ...product, preorderEnabled: effectivePreorderEnabled(product) })) {
      throw new ConflictException(
        'This listing can already be ordered, so an alert is not needed.',
      );
    }

    const existing = await this.prisma.harvestWatch.upsert({
      where: { userId_productId: { userId: user.id, productId } },
      create: { userId: user.id, productId },
      update: {},
      select: { id: true, deliveryStatus: true },
    });
    if (TERMINAL_WATCH_STATUSES.includes(existing.deliveryStatus)) {
      await this.prisma.harvestWatch.updateMany({
        where: { id: existing.id, deliveryStatus: { in: TERMINAL_WATCH_STATUSES } },
        data: rearmedWatchData(new Date()),
      });
    }
    return { watching: true, productId };
  }

  async unwatchProduct(
    user: AuthenticatedUser,
    productId: string,
  ): Promise<{ watching: false; productId: string }> {
    await this.prisma.harvestWatch.deleteMany({
      where: { userId: user.id, productId },
    });
    return { watching: false, productId };
  }

  async remove(user: AuthenticatedUser, id: string): Promise<{ ok: true }> {
    this.assertFarmer(user);
    const product = await this.requireOwnedProduct(user.id, id);
    const wasPublic = isPubliclyListedProduct(product);
    const [images, videos, certificates] = await Promise.all([
      this.prisma.productImage.findMany({
        where: { productId: product.id },
        select: { key: true },
      }),
      this.prisma.productVideo.findMany({
        where: { productId: product.id },
        select: { key: true },
      }),
      this.prisma.productCertificate.findMany({
        where: { productId: product.id },
        select: { key: true },
      }),
    ]);

    await this.prisma.product.delete({ where: { id: product.id } });
    if (wasPublic) this.notifyIndexNowProduct(product.id);

    await Promise.all([
      ...images.map(async (media) => {
        try {
          await this.storage.delete(media.key);
        } catch {
          // Best-effort cleanup; DB row is already gone.
        }
      }),
      ...videos.map(async (media) => {
        try {
          await this.storage.delete(media.key);
        } catch {
          // Best-effort cleanup; DB row is already gone.
        }
      }),
      ...certificates.map(async (media) => {
        try {
          await this.storage.delete(media.key, 'private');
        } catch {
          // Best-effort cleanup; DB row is already gone.
        }
      }),
    ]);

    return { ok: true };
  }

  async addImage(
    user: AuthenticatedUser,
    productId: string,
    file?: Express.Multer.File,
    kindRaw?: string,
  ): Promise<ProductDetail> {
    this.assertFarmer(user);
    const product = await this.requireOwnedProduct(user.id, productId);
    const kind = kindRaw ?? 'other';

    if (!file) {
      throw new BadRequestException('Image file is required');
    }
    if (!isProductImageKind(kind)) {
      throw new BadRequestException('Image kind is invalid');
    }

    if (!isProductImageMimeType(file.mimetype)) {
      throw new BadRequestException('Only JPEG, PNG, and WebP images are allowed');
    }

    if (file.size > PRODUCT_IMAGE_MAX_BYTES) {
      throw new BadRequestException('Image must be 5MB or smaller');
    }

    const existingCount = await this.prisma.productImage.count({
      where: { productId: product.id },
    });

    if (existingCount >= PRODUCT_IMAGE_MAX_COUNT) {
      throw new BadRequestException(`A product can have at most ${PRODUCT_IMAGE_MAX_COUNT} images`);
    }

    const stored = await this.storage.upload({
      buffer: file.buffer,
      mimeType: file.mimetype,
      originalName: file.originalname || 'image',
      folder: `products/${product.id}`,
      visibility: 'public',
    });

    const isPrimary = existingCount === 0;

    let enteredPending = false;
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.productImage.create({
          data: {
            productId: product.id,
            url: stored.url,
            key: stored.key,
            sortOrder: existingCount,
            isPrimary,
            kind: kind,
          },
        });

        enteredPending = await this.markPendingForImageChange(tx, product);
      });
    } catch (error) {
      await this.storage.delete(stored.key).catch(() => undefined);
      throw error;
    }

    if (enteredPending) {
      this.queuePendingModerationEmail(product, user);
    }

    return this.getById(product.id, user);
  }

  async addVideo(
    user: AuthenticatedUser,
    productId: string,
    file?: Express.Multer.File,
    durationSeconds?: number | string,
  ): Promise<ProductDetail> {
    this.assertFarmer(user);
    const product = await this.requireOwnedProduct(user.id, productId);

    if (!file) {
      throw new BadRequestException('Video file is required');
    }
    if (!(PRODUCT_VIDEO_MIME_TYPES as readonly string[]).includes(file.mimetype)) {
      throw new BadRequestException('Only MP4, WebM, and QuickTime videos are allowed');
    }
    if (file.size > PRODUCT_VIDEO_MAX_BYTES) {
      throw new BadRequestException('Video is too large');
    }

    const existingCount = await this.prisma.productVideo.count({
      where: { productId: product.id },
    });
    if (existingCount >= PRODUCT_VIDEO_MAX_COUNT) {
      throw new BadRequestException(`A product can have at most ${PRODUCT_VIDEO_MAX_COUNT} videos`);
    }

    const duration = this.normalizeDurationSeconds(durationSeconds);
    const stored = await this.storage.upload({
      buffer: file.buffer,
      mimeType: file.mimetype,
      originalName: file.originalname || 'video',
      folder: `products/${product.id}/videos`,
      visibility: 'public',
    });

    let enteredPending = false;
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.productVideo.create({
          data: {
            productId: product.id,
            url: stored.url,
            key: stored.key,
            fileName: file.originalname || 'video',
            mimeType: file.mimetype,
            sizeBytes: file.size,
            durationSeconds: duration,
          },
        });
        enteredPending = await this.markPendingForImageChange(tx, product);
      });
    } catch (error) {
      await this.storage.delete(stored.key).catch(() => undefined);
      throw error;
    }

    if (enteredPending) {
      this.queuePendingModerationEmail(product, user);
    }

    return this.getById(product.id, user);
  }

  async removeVideo(
    user: AuthenticatedUser,
    productId: string,
    videoId: string,
  ): Promise<ProductDetail> {
    this.assertFarmer(user);
    const product = await this.requireOwnedProduct(user.id, productId);
    const video = await this.prisma.productVideo.findFirst({
      where: { id: videoId, productId: product.id },
    });
    if (!video) {
      throw new NotFoundException('Video not found');
    }

    const enteredPending = await this.prisma.$transaction(async (tx) => {
      await tx.productVideo.delete({ where: { id: video.id } });
      return this.markPendingForImageChange(tx, product);
    });
    await this.storage.delete(video.key).catch(() => undefined);

    if (enteredPending) {
      this.queuePendingModerationEmail(product, user);
    }

    return this.getById(product.id, user);
  }

  async addCertificate(
    user: AuthenticatedUser,
    productId: string,
    typeRaw: string,
    title: string,
    file?: Express.Multer.File,
  ): Promise<ProductDetail> {
    this.assertFarmer(user);
    const product = await this.requireOwnedProduct(user.id, productId);
    const trimmedTitle = title?.trim();

    if (!isCertificateType(typeRaw)) {
      throw new BadRequestException('Certificate type is invalid');
    }
    if (!trimmedTitle) {
      throw new BadRequestException('Certificate title is required');
    }
    if (!file) {
      throw new BadRequestException('Certificate file is required');
    }
    if (!isFarmDocumentMimeType(file.mimetype)) {
      throw new BadRequestException('Only PDF, JPEG, PNG, and WebP certificates are allowed');
    }
    if (file.size > FARM_DOCUMENT_MAX_BYTES) {
      throw new BadRequestException('Certificate is too large');
    }

    const existingCount = await this.prisma.productCertificate.count({
      where: { productId: product.id },
    });
    if (existingCount >= FARM_DOCUMENT_MAX_COUNT) {
      throw new BadRequestException(
        `A product can have at most ${FARM_DOCUMENT_MAX_COUNT} certificates`,
      );
    }

    const stored = await this.storage.upload({
      buffer: file.buffer,
      mimeType: file.mimetype,
      originalName: file.originalname || 'certificate',
      folder: `products/${product.id}/certificates`,
      visibility: 'private',
    });

    let enteredPending = false;
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.productCertificate.create({
          data: {
            productId: product.id,
            type: typeRaw,
            title: trimmedTitle,
            fileName: file.originalname || 'certificate',
            url: '',
            key: stored.key,
            mimeType: file.mimetype,
            sizeBytes: file.size,
          },
        });
        enteredPending = await this.markPendingForImageChange(tx, product);
      });
    } catch (error) {
      await this.storage.delete(stored.key, 'private').catch(() => undefined);
      throw error;
    }

    if (enteredPending) {
      this.queuePendingModerationEmail(product, user);
    }

    return this.getById(product.id, user);
  }

  async removeCertificate(
    user: AuthenticatedUser,
    productId: string,
    certificateId: string,
  ): Promise<ProductDetail> {
    this.assertFarmer(user);
    const product = await this.requireOwnedProduct(user.id, productId);
    const certificate = await this.prisma.productCertificate.findFirst({
      where: { id: certificateId, productId: product.id },
    });
    if (!certificate) {
      throw new NotFoundException('Certificate not found');
    }

    const enteredPending = await this.prisma.$transaction(async (tx) => {
      await tx.productCertificate.delete({ where: { id: certificate.id } });
      return this.markPendingForImageChange(tx, product);
    });
    await this.storage.delete(certificate.key, 'private').catch(() => undefined);

    if (enteredPending) {
      this.queuePendingModerationEmail(product, user);
    }

    return this.getById(product.id, user);
  }

  /**
   * Resolves a certificate file after authorization. Ownership comes from the stored
   * product relation, never from a client-supplied storage path.
   */
  async getCertificateDownload(
    productId: string,
    certificateId: string,
    viewer?: AuthenticatedUser | null,
  ): Promise<{ key: string; fileName: string; mimeType: string }> {
    const certificate = await this.prisma.productCertificate.findFirst({
      where: { id: certificateId, productId },
      select: {
        key: true,
        fileName: true,
        mimeType: true,
        reviewStatus: true,
        product: {
          select: {
            ownerUserId: true,
            title: true,
            isPublished: true,
            moderationStatus: true,
          },
        },
      },
    });

    if (!certificate) {
      throw new NotFoundException('Certificate not found');
    }

    const product = certificate.product;
    const isPrivileged = Boolean(
      viewer && (viewer.role === 'admin' || product.ownerUserId === viewer.id),
    );
    const productIsPublic = isPubliclyListedProduct(product);
    const certificateIsApproved = certificate.reviewStatus === 'approved';

    if (certificateIsApproved && productIsPublic) {
      return {
        key: certificate.key,
        fileName: certificate.fileName,
        mimeType: certificate.mimeType,
      };
    }

    if (!viewer) {
      throw new UnauthorizedException('Unauthorized');
    }

    if (!isPrivileged) {
      throw new NotFoundException('Certificate not found');
    }

    if (viewer.role !== 'admin' && !viewer.emailVerified) {
      throw new ForbiddenException('Confirm your email address to access your account');
    }

    return {
      key: certificate.key,
      fileName: certificate.fileName,
      mimeType: certificate.mimeType,
    };
  }

  async removeImage(
    user: AuthenticatedUser,
    productId: string,
    imageId: string,
  ): Promise<ProductDetail> {
    this.assertFarmer(user);
    const product = await this.requireOwnedProduct(user.id, productId);

    const removed = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${product.id} FOR UPDATE`;

      const image = await tx.productImage.findFirst({
        where: { id: imageId, productId: product.id },
      });
      if (!image) {
        throw new NotFoundException('Image not found');
      }

      if (product.isPublished) {
        const photoCount = await tx.productImage.count({ where: { productId: product.id } });
        if (photoCount <= 1) {
          throw new BadRequestException(PUBLICATION_PHOTO_REQUIRED_MESSAGE);
        }
      }

      await tx.productImage.delete({ where: { id: image.id } });

      if (image.isPrimary) {
        const next = await tx.productImage.findFirst({
          where: { productId: product.id },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        });
        if (next) {
          await tx.productImage.update({
            where: { id: next.id },
            data: { isPrimary: true },
          });
        }
      }

      return {
        image,
        enteredPending: await this.markPendingForImageChange(tx, product),
      };
    });

    if (removed.enteredPending) {
      this.queuePendingModerationEmail(product, user);
    }

    try {
      await this.storage.delete(removed.image.key);
    } catch {
      // Best-effort cleanup.
    }

    return this.getById(product.id, user);
  }

  async setPrimaryImage(
    user: AuthenticatedUser,
    productId: string,
    imageId: string,
  ): Promise<ProductDetail> {
    this.assertFarmer(user);
    const product = await this.requireOwnedProduct(user.id, productId);

    const image = await this.prisma.productImage.findFirst({
      where: { id: imageId, productId: product.id },
    });

    if (!image) {
      throw new NotFoundException('Image not found');
    }

    const enteredPending = await this.prisma.$transaction(async (tx) => {
      await tx.productImage.updateMany({
        where: { productId: product.id, isPrimary: true },
        data: { isPrimary: false },
      });
      await tx.productImage.update({
        where: { id: image.id },
        data: { isPrimary: true },
      });
      return this.markPendingForImageChange(tx, product);
    });

    if (enteredPending) {
      this.queuePendingModerationEmail(product, user);
    }

    return this.getById(product.id, user);
  }

  private async markPendingForImageChange(
    tx: Prisma.TransactionClient,
    product: { id: string; isPublished: boolean; moderationStatus: PrismaModerationStatus },
  ): Promise<boolean> {
    if (!product.isPublished) {
      return false;
    }

    // Approved listings stay live when media changes; only rejected cards re-enter moderation.
    if (product.moderationStatus === PrismaModerationStatus.rejected) {
      await tx.product.update({
        where: { id: product.id },
        data: {
          moderationStatus: PrismaModerationStatus.pending,
          moderationNote: null,
          moderatedAt: null,
          moderatedById: null,
        },
      });
      return true;
    }

    return false;
  }

  private notifyIndexNowProduct(id: string): void {
    if (!this.indexNow) return;
    void this.indexNow.submitProduct(id).catch(() => undefined);
  }

  private queuePendingModerationEmail(
    product: { id: string; title: string },
    seller: AuthenticatedUser,
  ): void {
    void this.notifyAdminsProductPending(product, seller).catch(() => undefined);
  }

  private async notifyAdminsProductPending(
    product: { id: string; title: string },
    seller: AuthenticatedUser,
  ): Promise<void> {
    const admins = await this.prisma.user.findMany({
      where: {
        role: 'admin',
        blockedAt: null,
      },
      select: {
        email: true,
        locale: true,
        displayName: true,
      },
    });

    if (admins.length === 0) {
      return;
    }

    const sellerName = seller.displayName?.trim() || seller.email;
    await Promise.all(
      admins.map((admin) =>
        this.notifications.notifyProductPendingModeration({
          admin,
          productTitle: product.title,
          productId: product.id,
          sellerName,
        }),
      ),
    );
  }

  private async requireOwnedProduct(ownerId: string, productId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: { farm: true, owner: { select: productOwnerSelect } },
    });

    if (!product || product.ownerUserId !== ownerId) {
      throw new NotFoundException('Product not found');
    }

    return product;
  }

  private assertFarmer(user: AuthenticatedUser) {
    if (!canTrade(user.role)) {
      throw new ForbiddenException('Sign in to manage products');
    }
  }

  private async assertPublicationPhoto(args: {
    nextPublished: boolean;
    previousPublished?: boolean;
    productId?: string;
  }) {
    if (!args.nextPublished || args.previousPublished) {
      return;
    }
    const photoCount = args.productId
      ? await this.prisma.productImage.count({ where: { productId: args.productId } })
      : 0;
    if (
      publicationBlockedForMissingPhoto({
        nextPublished: args.nextPublished,
        previousPublished: args.previousPublished,
        photoCount,
      })
    ) {
      throw new BadRequestException(PUBLICATION_PHOTO_REQUIRED_MESSAGE);
    }
  }

  /** Legacy ids stay valid on rows that already hold them but cannot be newly chosen. */
  private assertCategoryChange(next: string | undefined, current: string | null) {
    if (!next || next === current) return;
    if (!isSelectableProductCategory(next)) {
      throw new BadRequestException('category is invalid');
    }
  }

  private assertPublishedListingFields(args: {
    nextPublished: boolean;
    next: ListingFields;
    previousPublished?: boolean;
    previous?: ListingFields;
  }) {
    const issues = publishedListingIssues(args);
    if (issues.length > 0) {
      throw new BadRequestException(publishedListingIncompleteMessage(issues, args.next));
    }
  }

  private assertHarvestStatusFitsCategory(args: { next: ListingFields; previous?: ListingFields }) {
    if (harvestStatusCategoryConflict(args)) {
      throw new BadRequestException(harvestStatusUnavailableMessage(args.next));
    }
  }

  private assertHarvestPlanFitsCategory(args: {
    category: string | null;
    next: HarvestPlanFields;
    previous?: HarvestPlanFields;
  }) {
    if (harvestPlanCategoryConflicts(args).length > 0) {
      throw new BadRequestException(harvestPlanUnavailableMessage(args.category));
    }
  }

  private normalizeQuantityRange(
    minQuantity?: number | null,
    maxQuantity?: number | null,
  ): { minQuantity: number | null; maxQuantity: number | null } {
    const min =
      minQuantity === undefined || minQuantity === null || Number.isNaN(minQuantity)
        ? null
        : minQuantity;
    const max =
      maxQuantity === undefined || maxQuantity === null || Number.isNaN(maxQuantity)
        ? null
        : maxQuantity;

    if (min !== null && min <= 0) {
      throw new BadRequestException('minQuantity must be greater than 0');
    }
    if (max !== null && max <= 0) {
      throw new BadRequestException('maxQuantity must be greater than 0');
    }
    if (min !== null && max !== null && min > max) {
      throw new BadRequestException('minQuantity cannot be greater than maxQuantity');
    }

    return { minQuantity: min, maxQuantity: max };
  }

  /** `undefined` leaves the stored date untouched; empty clears it. Past dates are accepted. */
  private normalizeExpectedAvailableAt(value: string | null | undefined): Date | null | undefined {
    if (value === undefined) return undefined;
    return value ? new Date(value) : null;
  }

  private normalizeOptionalString(value: unknown): string | null {
    return typeof value === 'string' ? value.trim() || null : null;
  }

  private normalizePriceCurrency(value: unknown) {
    if (value === undefined || value === null || value === '') {
      return null;
    }
    if (typeof value === 'string' && isPriceCurrency(value)) {
      return value;
    }
    throw new BadRequestException('priceCurrency must be GEL, EUR, or USD');
  }

  private normalizeNullableNumber(value: unknown): number | null {
    if (value === null || value === undefined || value === '') {
      return null;
    }
    const normalized = Number(value);
    return Number.isFinite(normalized) ? normalized : null;
  }

  private normalizeAttributes(value: unknown): Prisma.InputJsonObject {
    return asAttributes(value as Prisma.JsonValue) as Prisma.InputJsonObject;
  }

  private normalizeDurationSeconds(value: number | string | undefined): number | null {
    if (value === undefined || value === '') {
      return null;
    }
    const normalized = Number(value);
    if (!Number.isInteger(normalized) || normalized < 0) {
      throw new BadRequestException('durationSeconds must be a non-negative integer');
    }
    return normalized;
  }

  private valuesEqual(left: unknown, right: unknown): boolean {
    return JSON.stringify(left) === JSON.stringify(right);
  }

  private toSummary(
    product: ProductWithFarmAndImages | ProductWithOwnerAndImages,
    sellerRating?: RatingSummary | null,
    locale: Locale = 'en',
    ownerView = false,
  ): ProductSummary {
    const summary = mapProductSummary(product, sellerRating, { ownerView });
    const text = presentCatalogText(
      { ...product, currentSourceHash: productSourceHash(product) },
      locale,
    );
    const farm =
      summary.farm && product.farm
        ? {
            ...summary.farm,
            ...presentFarmText(
              {
                ...product.farm,
                currentSourceHash: farmSourceHash({
                  description: product.farm.description,
                  history: product.farm.history,
                  ownershipType: product.farm.ownershipType,
                  exportMarkets: product.farm.exportMarkets,
                }),
              },
              locale,
            ),
          }
        : summary.farm;
    return {
      ...summary,
      farm,
      source: text.source,
      display: text.display,
      indexableLocales: productIndexableLocales({
        sourceLocale: product.sourceLocale,
        title: product.title,
        description: product.description,
        currentSourceHash: productSourceHash(product),
        translations: product.translations,
      }),
    };
  }

  private async ownerListingMetrics(productIds: string[]): Promise<{
    viewCountByProduct: Map<string, number>;
    watchCountByProduct: Map<string, number>;
  }> {
    if (productIds.length === 0) {
      return {
        viewCountByProduct: new Map(),
        watchCountByProduct: new Map(),
      };
    }

    const [views, watches] = await Promise.all([
      this.prisma.productView.groupBy({
        by: ['productId'],
        where: { productId: { in: productIds } },
        _count: { _all: true },
      }),
      this.prisma.harvestWatch.groupBy({
        by: ['productId'],
        where: {
          productId: { in: productIds },
          deliveryStatus: { notIn: [...TERMINAL_WATCH_STATUSES] },
        },
        _count: { _all: true },
      }),
    ]);

    return {
      viewCountByProduct: new Map(views.map((row) => [row.productId, row._count._all])),
      watchCountByProduct: new Map(watches.map((row) => [row.productId, row._count._all])),
    };
  }

  private toDetail(
    product: ProductWithOwnerAndImages,
    sellerRating?: RatingSummary | null,
    watching = false,
    isOwner = false,
    includePrivateCertificates = false,
    locale: Locale = 'en',
  ): ProductDetail {
    const detail = mapProductDetail(
      product,
      sellerRating,
      watching,
      isOwner,
      includePrivateCertificates,
    );
    const text = presentCatalogText(
      { ...product, currentSourceHash: productSourceHash(product) },
      locale,
    );
    return {
      ...detail,
      source: text.source,
      display: text.display,
      indexableLocales: productIndexableLocales({
        sourceLocale: product.sourceLocale,
        title: product.title,
        description: product.description,
        currentSourceHash: productSourceHash(product),
        translations: product.translations,
      }),
    };
  }

  private normalizeHarvestInput(
    dto: {
      seasonMonths?: number[];
      harvestStartAt?: string | null;
      harvestEndAt?: string | null;
      forecastQuantity?: number | null;
      harvestStatus?: string | null;
      preorderEnabled?: boolean;
    },
    fallback?: {
      seasonMonths: number[];
      harvestStartAt: Date | null;
      harvestEndAt: Date | null;
      forecastQuantity: number | null;
      harvestStatus: PrismaHarvestStatus | null;
      preorderEnabled: boolean;
    },
  ): {
    seasonMonths: SeasonMonth[];
    harvestStartAt: Date | null;
    harvestEndAt: Date | null;
    forecastQuantity: number | null;
    harvestStatus: PrismaHarvestStatus | null;
    preorderEnabled: boolean;
  } {
    const seasonMonths =
      dto.seasonMonths === undefined
        ? normalizeSeasonMonths(fallback?.seasonMonths ?? [])
        : normalizeSeasonMonths(dto.seasonMonths);

    const harvestStartAt =
      dto.harvestStartAt === undefined
        ? (fallback?.harvestStartAt ?? null)
        : dto.harvestStartAt
          ? new Date(dto.harvestStartAt)
          : null;
    const harvestEndAt =
      dto.harvestEndAt === undefined
        ? (fallback?.harvestEndAt ?? null)
        : dto.harvestEndAt
          ? new Date(dto.harvestEndAt)
          : null;

    if (harvestStartAt && harvestEndAt && harvestStartAt.getTime() > harvestEndAt.getTime()) {
      throw new BadRequestException('harvestStartAt cannot be after harvestEndAt');
    }

    const forecastQuantity =
      dto.forecastQuantity === undefined
        ? (fallback?.forecastQuantity ?? null)
        : dto.forecastQuantity;

    if (forecastQuantity !== null && forecastQuantity !== undefined && forecastQuantity <= 0) {
      throw new BadRequestException('forecastQuantity must be greater than 0');
    }

    let harvestStatus: PrismaHarvestStatus | null = fallback?.harvestStatus ?? null;
    if (dto.harvestStatus !== undefined) {
      if (dto.harvestStatus === null || dto.harvestStatus === '') {
        harvestStatus = null;
      } else if (isHarvestStatus(dto.harvestStatus)) {
        harvestStatus = dto.harvestStatus;
      } else {
        throw new BadRequestException('harvestStatus is invalid');
      }
    }

    const preorderEnabled =
      dto.preorderEnabled === undefined
        ? (fallback?.preorderEnabled ?? false)
        : dto.preorderEnabled;

    return {
      seasonMonths,
      harvestStartAt,
      harvestEndAt,
      forecastQuantity: forecastQuantity ?? null,
      harvestStatus,
      preorderEnabled,
    };
  }

  private async requirePublicOrOwnedProduct(productId: string, user: AuthenticatedUser) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        title: true,
        isPublished: true,
        moderationStatus: true,
        ownerUserId: true,
      },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    const isOwner = user.role === 'admin' || product.ownerUserId === user.id;
    const isPublic = isPubliclyListedProduct(product);
    if (!isPublic && !isOwner) {
      throw new NotFoundException('Product not found');
    }
    return product;
  }

  /**
   * Arms Notify Me delivery after a listing becomes public (e.g. admin
   * approval). Emails are sent later by HarvestWatchDeliveryService.
   */
  async dispatchHarvestWatchNotifications(params: {
    productId: string;
    previousStatus: PrismaHarvestStatus | null;
    previousPreorder: boolean;
    wasPublic: boolean;
  }): Promise<void> {
    const product = await this.prisma.product.findUnique({
      where: { id: params.productId },
      include: productDetailInclude,
    });
    if (!product) return;

    await this.recordWatchEvent({
      productId: product.id,
      previousStatus: params.previousStatus,
      previousPreorder: params.previousPreorder,
      nextStatus: product.harvestStatus,
      nextPreorder: effectivePreorderEnabled(product),
      wasPublic: params.wasPublic,
      isPublic: isPubliclyListedProduct(product),
    });
  }

  private async recordWatchEvent(
    params: Parameters<HarvestWatchDeliveryService['recordListingChange']>[0],
  ) {
    try {
      await this.watchDelivery?.recordListingChange(params);
    } catch (error) {
      // The listing is already saved; a missed alert must not fail the save.
      this.logger.error(
        `harvest-watch trigger failed product=${params.productId} detail=${error instanceof Error ? error.message : 'unknown'}`,
      );
    }
  }
}
