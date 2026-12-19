import { createHash } from 'crypto';
import {
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
  type OnModuleInit,
} from '@nestjs/common';
import {
  CATALOG_LOCALES,
  farmLanguageSample,
  isPubliclyListedProduct,
  PRODUCT_DESCRIPTION_I18N,
  PRODUCT_TITLE_I18N,
  productLanguageSample,
  resolveExistingCatalogSourceLocale,
  type Locale,
} from '@agrobridge/shared';
import {
  LocaleCode,
  MessageTranslationStatus,
  Prisma,
  PurchaseRequestStatus,
} from '@prisma/client';
import { IndexNowService } from '../indexnow/indexnow.service';
import { PrismaService } from '../prisma/prisma.service';
import { publicProductWhere } from '../products/public-product.where';
import { TranslationService } from '../translation/translation.service';

const SEED_PROVIDER = 'seed-dictionary';
const MOCK_PROVIDER = 'mock';
const RECONCILE_BATCH = 100;
const LOCK_ID = 'catalog-source-locale';
const LOCK_STALE_MS = 10 * 60 * 1000;
const LOCK_HEARTBEAT_MS = 30 * 1000;
const LOCK_WAIT_POLL_MS = 500;

export type ReconciliationLease = {
  owner: string;
  fence: number;
};

export class ReconciliationLeaseLostError extends Error {
  constructor() {
    super('Catalog reconciliation lease was lost');
    this.name = 'ReconciliationLeaseLostError';
  }
}

export type ProductSourceFields = {
  title: string;
  description: string | null;
  variety: string | null;
  originPlace: string | null;
};

export type PurchaseRequestSourceFields = {
  title: string;
  variety: string | null;
  packaging: string | null;
  destinationCountry: string | null;
  message: string | null;
};

export function catalogSourceHash(parts: readonly (string | null | undefined)[]): string {
  const payload = parts.map((part) => (part ?? '').normalize('NFC').trim()).join('\u001f');
  return createHash('sha256').update(payload).digest('hex');
}

export function productSourceHash(fields: ProductSourceFields): string {
  return catalogSourceHash([fields.title, fields.description, fields.variety, fields.originPlace]);
}

export function purchaseRequestSourceHash(fields: PurchaseRequestSourceFields): string {
  return catalogSourceHash([
    fields.title,
    fields.variety,
    fields.packaging,
    fields.destinationCountry,
    fields.message,
  ]);
}

export type FarmSourceFields = {
  description: string | null;
  history: string | null;
  ownershipType: string | null;
  exportMarkets: string[];
};

export function farmSourceHash(fields: FarmSourceFields): string {
  return catalogSourceHash([
    fields.description,
    fields.history,
    fields.ownershipType,
    ...fields.exportMarkets,
  ]);
}

export function farmHasPublicCopy(fields: FarmSourceFields): boolean {
  return Boolean(
    fields.description?.trim() ||
    fields.history?.trim() ||
    fields.ownershipType?.trim() ||
    fields.exportMarkets.some((market) => market.trim()),
  );
}

export function sameCatalogSource(left: string | null | undefined, right: string): boolean {
  return left === right;
}

type FieldMap = Record<string, string | null>;

@Injectable()
export class CatalogTranslationService implements OnModuleInit {
  private readonly logger = new Logger(CatalogTranslationService.name);
  private reconciliationState: 'idle' | 'running' | 'complete' | 'failed' =
    process.env.NODE_ENV === 'test' ? 'complete' : 'idle';
  private reconciliationError: string | null = null;
  private reconciliationWaiters: Array<{
    resolve: () => void;
    reject: (error: Error) => void;
  }> = [];
  private heldLease: ReconciliationLease | null = null;
  private leaseLost = false;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private lockStaleMs = LOCK_STALE_MS;
  private lockHeartbeatMs = LOCK_HEARTBEAT_MS;
  private lockWaitPollMs = LOCK_WAIT_POLL_MS;
  private criticalWritePause: {
    reached: () => void;
    wait: Promise<void>;
  } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly translation: TranslationService,
    @Optional() private readonly indexNow?: IndexNowService,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') {
      this.markReconciliationComplete();
      return;
    }
    this.reconciliationState = 'running';
    void this.backfill()
      .then(() => this.markReconciliationComplete())
      .catch((error: unknown) => {
        const message =
          error instanceof Error ? error.message : 'Catalog translation backfill failed';
        this.markReconciliationFailed(message);
        this.logger.error(message);
      });
  }

  /**
   * Public catalog reads wait here so unreconciled source locales are not served
   * as indexable. A failed reconciliation stays failed until a later successful run.
   */
  async whenReady(): Promise<void> {
    if (this.reconciliationState === 'complete') {
      return;
    }
    if (this.reconciliationState === 'failed') {
      throw new ServiceUnavailableException(
        this.reconciliationError ?? 'Catalog source-locale reconciliation failed',
      );
    }
    await new Promise<void>((resolve, reject) => {
      this.reconciliationWaiters.push({ resolve, reject });
    });
  }

  reconciliationStatus(): 'idle' | 'running' | 'complete' | 'failed' {
    return this.reconciliationState;
  }

  /** Test hook for lease timing. Production keeps the 10-minute stale window. */
  configureReconciliationTiming(timing: {
    lockStaleMs?: number;
    lockHeartbeatMs?: number;
    lockWaitPollMs?: number;
  }): void {
    if (timing.lockStaleMs != null) this.lockStaleMs = timing.lockStaleMs;
    if (timing.lockHeartbeatMs != null) this.lockHeartbeatMs = timing.lockHeartbeatMs;
    if (timing.lockWaitPollMs != null) this.lockWaitPollMs = timing.lockWaitPollMs;
  }

  /** Test hook that stops lease renewal so expiration and takeover can be observed. */
  pauseReconciliationHeartbeat(): void {
    this.stopHeartbeat();
  }

  /**
   * Test hook that pauses the owner after it has validated the lease and before
   * the fenced write transaction starts.
   */
  armCriticalWritePause(): { reached: Promise<void>; resume: () => void } {
    let resume!: () => void;
    let reached!: () => void;
    const reachedPromise = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const wait = new Promise<void>((resolve) => {
      resume = resolve;
    });
    this.criticalWritePause = { reached, wait };
    return { reached: reachedPromise, resume };
  }

  /**
   * Seed-dictionary rows are written on startup without calling the provider.
   * Machine translation of existing rows runs only when a real provider is configured,
   * so a mock provider cannot mark junk translations as completed.
   */
  async backfill(): Promise<void> {
    this.reconciliationState = 'running';
    for (let attempt = 0; ; attempt += 1) {
      const owner = `${process.pid}-${Date.now()}-${attempt}`;
      const lease = await this.tryAcquireReconciliationLock(owner);
      if (!lease) {
        this.logger.log('Catalog reconciliation is already running on another instance. Waiting.');
        const outcome = await this.waitForReconciliationLock();
        if (outcome === 'complete') {
          this.markReconciliationComplete();
          return;
        }
        continue;
      }
      this.heldLease = lease;
      this.leaseLost = false;
      this.startHeartbeat();
      try {
        await this.applySeedDictionary();
        await this.reconcileSourceLocales();
        if (this.translation.providerName === MOCK_PROVIDER) {
          this.logger.log(
            'Catalog machine translation skipped: TRANSLATION_PROVIDER is mock. Seed-dictionary rows were applied.',
          );
        } else {
          await this.syncMissing();
        }
        await this.confirmReconciliationLease();
        this.markReconciliationComplete();
        await this.releaseReconciliationLock(lease, 'complete');
        return;
      } catch (error) {
        if (error instanceof ReconciliationLeaseLostError || this.leaseLost) {
          this.logger.warn(
            'Catalog reconciliation lease was taken over. Waiting for the new owner.',
          );
          continue;
        }
        const message =
          error instanceof Error ? error.message : 'Catalog translation backfill failed';
        this.markReconciliationFailed(message);
        await this.releaseReconciliationLock(lease, 'failed');
        throw error;
      } finally {
        this.stopHeartbeat();
        this.heldLease = null;
      }
    }
  }

  async syncProduct(productId: string): Promise<void> {
    try {
      await this.syncProductNow(productId);
    } catch (error) {
      if (error instanceof ReconciliationLeaseLostError) throw error;
      const message = error instanceof Error ? error.message : 'Product translation failed';
      this.logger.warn(`Product ${productId}: ${message}`);
    }
  }

  async syncFarm(farmId: string): Promise<void> {
    try {
      await this.syncFarmNow(farmId);
    } catch (error) {
      if (error instanceof ReconciliationLeaseLostError) throw error;
      const message = error instanceof Error ? error.message : 'Farm translation failed';
      this.logger.warn(`Farm ${farmId}: ${message}`);
    }
  }

  async syncPurchaseRequest(requestId: string): Promise<void> {
    try {
      await this.syncPurchaseRequestNow(requestId);
    } catch (error) {
      if (error instanceof ReconciliationLeaseLostError) throw error;
      const message =
        error instanceof Error ? error.message : 'Purchase request translation failed';
      this.logger.warn(`Purchase request ${requestId}: ${message}`);
    }
  }

  /**
   * Older rows received the schema default "en" before source-language detection
   * was wired into listing creation. Re-detect those rows on startup so SEO never
   * treats Georgian or Russian source copy as an English translation.
   *
   * When the detected source language changes, prior translations are no longer
   * trusted: clear their hashes and return them to pending. This reconciliation
   * runs before the provider gate, so the mock provider never manufactures copy.
   */
  private async reconcileSourceLocales(): Promise<void> {
    let productCursor: string | undefined;
    let productsScanned = 0;
    let productsCorrected = 0;
    for (;;) {
      const products = await this.prisma.product.findMany({
        take: RECONCILE_BATCH,
        ...(productCursor ? { skip: 1, cursor: { id: productCursor } } : {}),
        orderBy: { id: 'asc' },
        select: {
          id: true,
          title: true,
          description: true,
          sourceLocale: true,
          isPublished: true,
          moderationStatus: true,
          isDemo: true,
          catalogSeedKey: true,
        },
      });
      if (products.length === 0) break;
      for (const product of products) {
        productsScanned += 1;
        if (this.isCuratedSeedProduct(product) && product.title === product.catalogSeedKey) {
          continue;
        }
        if (this.isCuratedSeedProduct(product) && !product.catalogSeedKey) {
          continue;
        }
        const resolved = resolveExistingCatalogSourceLocale(
          productLanguageSample(product),
          product.sourceLocale,
        );
        if (!resolved || product.sourceLocale === resolved) continue;

        await this.withReconciliationWrite(async (db) => {
          await db.product.update({
            where: { id: product.id },
            data: { sourceLocale: resolved },
          });
          await db.productTranslation.updateMany({
            where: { productId: product.id },
            data: {
              status: MessageTranslationStatus.pending,
              sourceHash: null,
              error: null,
            },
          });
        });
        productsCorrected += 1;
        if (isPubliclyListedProduct(product)) {
          this.notifyIndexNowProduct(product.id);
        }
      }
      productCursor = products[products.length - 1]?.id;
      await this.refreshReconciliationLease();
      if (products.length < RECONCILE_BATCH) break;
    }

    let farmCursor: string | undefined;
    let farmsScanned = 0;
    let farmsCorrected = 0;
    for (;;) {
      const farms = await this.prisma.farm.findMany({
        take: RECONCILE_BATCH,
        ...(farmCursor ? { skip: 1, cursor: { id: farmCursor } } : {}),
        orderBy: { id: 'asc' },
        select: {
          id: true,
          sourceLocale: true,
          description: true,
          history: true,
          ownershipType: true,
          exportMarkets: true,
        },
      });
      if (farms.length === 0) break;
      for (const farm of farms) {
        farmsScanned += 1;
        const fields: FarmSourceFields = {
          description: farm.description,
          history: farm.history,
          ownershipType: farm.ownershipType,
          exportMarkets: farm.exportMarkets,
        };
        const sample = farmLanguageSample(fields);
        if (!sample.trim()) {
          continue;
        }
        const resolved = resolveExistingCatalogSourceLocale(sample, farm.sourceLocale);
        if (!resolved || farm.sourceLocale === resolved) continue;

        await this.withReconciliationWrite(async (db) => {
          await db.farm.update({
            where: { id: farm.id },
            data: { sourceLocale: resolved },
          });
          await db.farmTranslation.updateMany({
            where: { farmId: farm.id },
            data: {
              status: MessageTranslationStatus.pending,
              sourceHash: null,
              error: null,
            },
          });
        });
        farmsCorrected += 1;
        this.notifyIndexNowFarm(farm.id);
        if (fields.history?.trim() || fields.exportMarkets.some((market) => market.trim())) {
          this.notifyIndexNowFarmProducts(farm.id);
        }
      }
      farmCursor = farms[farms.length - 1]?.id;
      await this.refreshReconciliationLease();
      if (farms.length < RECONCILE_BATCH) break;
    }

    this.logger.log(
      `Catalog source-locale reconciliation finished. Products scanned ${productsScanned}, corrected ${productsCorrected}. Farms scanned ${farmsScanned}, corrected ${farmsCorrected}.`,
    );
  }

  private async syncMissing(): Promise<void> {
    let productCursor: string | undefined;
    for (;;) {
      const products = await this.prisma.product.findMany({
        take: RECONCILE_BATCH,
        ...(productCursor ? { skip: 1, cursor: { id: productCursor } } : {}),
        orderBy: { id: 'asc' },
        select: {
          id: true,
          title: true,
          description: true,
          variety: true,
          originPlace: true,
          sourceLocale: true,
          isDemo: true,
          catalogSeedKey: true,
          translations: {
            select: { locale: true, status: true, sourceHash: true, provider: true },
          },
        },
      });
      if (products.length === 0) break;
      for (const product of products) {
        const sourceLocale =
          this.isCuratedSeedProduct(product) &&
          (!product.catalogSeedKey || product.title === product.catalogSeedKey)
            ? 'en'
            : (resolveExistingCatalogSourceLocale(
                productLanguageSample(product),
                product.sourceLocale,
              ) ?? product.sourceLocale);
        const hash = productSourceHash(product);
        const targets = CATALOG_LOCALES.filter((locale) => locale !== sourceLocale);
        const ready = new Set(
          (product.translations ?? [])
            .filter(
              (row) =>
                row.status === MessageTranslationStatus.completed &&
                row.provider !== MOCK_PROVIDER &&
                sameCatalogSource(row.sourceHash, hash),
            )
            .map((row) => row.locale),
        );
        if (sourceLocale !== product.sourceLocale || targets.some((locale) => !ready.has(locale))) {
          await this.assertReconciliationLease();
          await this.syncProduct(product.id);
        }
      }
      productCursor = products[products.length - 1]?.id;
      await this.refreshReconciliationLease();
      if (products.length < RECONCILE_BATCH) break;
    }

    let requestCursor: string | undefined;
    for (;;) {
      const requests = await this.prisma.purchaseRequest.findMany({
        take: RECONCILE_BATCH,
        ...(requestCursor ? { skip: 1, cursor: { id: requestCursor } } : {}),
        orderBy: { id: 'asc' },
        select: {
          id: true,
          sourceLocale: true,
          translations: { select: { locale: true, status: true, provider: true } },
        },
      });
      if (requests.length === 0) break;
      for (const request of requests) {
        const targets = CATALOG_LOCALES.filter((locale) => locale !== request.sourceLocale);
        const ready = new Set(
          (request.translations ?? [])
            .filter(
              (row) =>
                row.status === MessageTranslationStatus.completed && row.provider !== MOCK_PROVIDER,
            )
            .map((row) => row.locale),
        );
        if (targets.some((locale) => !ready.has(locale))) {
          await this.assertReconciliationLease();
          await this.syncPurchaseRequest(request.id);
        }
      }
      requestCursor = requests[requests.length - 1]?.id;
      await this.refreshReconciliationLease();
      if (requests.length < RECONCILE_BATCH) break;
    }

    let farmCursor: string | undefined;
    for (;;) {
      const farms = await this.prisma.farm.findMany({
        take: RECONCILE_BATCH,
        ...(farmCursor ? { skip: 1, cursor: { id: farmCursor } } : {}),
        orderBy: { id: 'asc' },
        select: {
          id: true,
          sourceLocale: true,
          description: true,
          history: true,
          ownershipType: true,
          exportMarkets: true,
          translations: {
            select: { locale: true, status: true, sourceHash: true, provider: true },
          },
        },
      });
      if (farms.length === 0) break;
      for (const farm of farms) {
        const fields: FarmSourceFields = {
          description: farm.description,
          history: farm.history,
          ownershipType: farm.ownershipType,
          exportMarkets: farm.exportMarkets,
        };
        if (!farmHasPublicCopy(fields)) continue;
        const sourceLocale =
          resolveExistingCatalogSourceLocale(farmLanguageSample(fields), farm.sourceLocale) ??
          farm.sourceLocale;
        const hash = farmSourceHash(fields);
        const targets = CATALOG_LOCALES.filter((locale) => locale !== sourceLocale);
        const ready = new Set(
          (farm.translations ?? [])
            .filter(
              (row) =>
                row.status === MessageTranslationStatus.completed &&
                row.provider !== MOCK_PROVIDER &&
                sameCatalogSource(row.sourceHash, hash),
            )
            .map((row) => row.locale),
        );
        if (sourceLocale !== farm.sourceLocale || targets.some((locale) => !ready.has(locale))) {
          await this.assertReconciliationLease();
          await this.syncFarm(farm.id);
        }
      }
      farmCursor = farms[farms.length - 1]?.id;
      await this.refreshReconciliationLease();
      if (farms.length < RECONCILE_BATCH) break;
    }
  }

  private async applySeedDictionary(): Promise<void> {
    let cursor: string | undefined;
    for (;;) {
      const products = await this.prisma.product.findMany({
        take: RECONCILE_BATCH,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        orderBy: { id: 'asc' },
        select: {
          id: true,
          title: true,
          description: true,
          variety: true,
          originPlace: true,
          sourceLocale: true,
          isPublished: true,
          moderationStatus: true,
          isDemo: true,
          catalogSeedKey: true,
          translations: {
            select: { locale: true, status: true, sourceHash: true, title: true },
          },
        },
      });
      if (products.length === 0) break;
      for (const product of products) {
        const seedKey = this.curatedSeedKey(product);
        if (!seedKey || product.title !== seedKey) {
          continue;
        }
        if (product.catalogSeedKey !== seedKey) {
          await this.withReconciliationWrite((db) =>
            db.product.update({
              where: { id: product.id },
              data: { catalogSeedKey: seedKey, sourceLocale: LocaleCode.en },
            }),
          );
        } else if (product.sourceLocale !== LocaleCode.en) {
          await this.withReconciliationWrite((db) =>
            db.product.update({
              where: { id: product.id },
              data: { sourceLocale: LocaleCode.en },
            }),
          );
        }
        await this.writeSeedProduct({ ...product, title: seedKey });
      }
      cursor = products[products.length - 1]?.id;
      await this.refreshReconciliationLease();
      if (products.length < RECONCILE_BATCH) break;
    }
  }

  private async syncProductNow(productId: string): Promise<void> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: {
        translations: true,
        owner: { select: { locale: true } },
      },
    });
    if (!product) {
      return;
    }

    const fields: ProductSourceFields = {
      title: product.title,
      description: product.description,
      variety: product.variety,
      originPlace: product.originPlace,
    };
    const seedKey = this.curatedSeedKey(product);
    const curatedSeed = Boolean(seedKey && product.title === seedKey);
    const sourceLocale = curatedSeed
      ? 'en'
      : (resolveExistingCatalogSourceLocale(productLanguageSample(fields), product.sourceLocale) ??
        product.sourceLocale);
    const sourceLocaleChanged = product.sourceLocale !== sourceLocale;
    if (sourceLocaleChanged) {
      await this.withReconciliationWrite(async (db) => {
        await db.product.update({
          where: { id: product.id },
          data: { sourceLocale },
        });
        await db.productTranslation.updateMany({
          where: { productId: product.id },
          data: {
            status: MessageTranslationStatus.pending,
            sourceHash: null,
            error: null,
          },
        });
      });
    }

    if (curatedSeed && sourceLocale === 'en') {
      const changed = await this.writeSeedProduct({ ...product, title: seedKey! });
      if (changed && isPubliclyListedProduct(product)) {
        this.notifyIndexNowProduct(product.id);
      }
      return;
    }

    const existingTranslations = sourceLocaleChanged
      ? product.translations.map((row) => ({
          ...row,
          status: MessageTranslationStatus.pending,
          sourceHash: null,
        }))
      : product.translations;
    const changed = await this.translateProductLocales(
      product.id,
      sourceLocale,
      productSourceHash(fields),
      fields,
      existingTranslations,
    );
    if (changed && isPubliclyListedProduct(product)) {
      this.notifyIndexNowProduct(product.id);
    }
  }

  private async writeSeedProduct(product: {
    id: string;
    title: string;
    description: string | null;
    variety: string | null;
    originPlace: string | null;
    isPublished?: boolean | null;
    moderationStatus?: string | null;
    translations?: readonly {
      locale: LocaleCode;
      status: MessageTranslationStatus;
      sourceHash: string | null;
      title: string | null;
    }[];
  }): Promise<boolean> {
    const titles = PRODUCT_TITLE_I18N[product.title];
    if (!titles) {
      return false;
    }
    const descriptions = product.description
      ? PRODUCT_DESCRIPTION_I18N[product.description]
      : undefined;
    const hash = productSourceHash(product);
    let changed = false;
    for (const locale of CATALOG_LOCALES) {
      if (locale === 'en') {
        continue;
      }
      const title = titles[locale];
      if (!title) {
        continue;
      }
      const current = product.translations?.find((row) => row.locale === locale);
      const alreadyWritten =
        current?.status === MessageTranslationStatus.completed &&
        current.sourceHash === hash &&
        current.title === title;
      if (alreadyWritten) {
        continue;
      }
      await this.withReconciliationWrite((db) =>
        db.productTranslation.upsert({
          where: { productId_locale: { productId: product.id, locale: locale } },
          create: {
            productId: product.id,
            locale: locale,
            title,
            description: descriptions?.[locale] ?? null,
            variety: null,
            originPlace: null,
            status: MessageTranslationStatus.completed,
            provider: SEED_PROVIDER,
            error: null,
            sourceHash: hash,
          },
          update: {
            title,
            description: descriptions?.[locale] ?? null,
            variety: null,
            status: MessageTranslationStatus.completed,
            provider: SEED_PROVIDER,
            error: null,
            sourceHash: hash,
          },
        }),
      );
      changed = true;
    }
    return changed;
  }

  private async syncPurchaseRequestNow(requestId: string): Promise<void> {
    const request = await this.prisma.purchaseRequest.findUnique({
      where: { id: requestId },
      include: {
        translations: true,
        buyer: { select: { locale: true } },
      },
    });
    if (!request) {
      return;
    }
    const fields: PurchaseRequestSourceFields = {
      title: request.title,
      variety: request.variety,
      packaging: request.packaging,
      destinationCountry: request.destinationCountry,
      message: request.message,
    };
    const changed = await this.translatePurchaseRequestLocales(
      request.id,
      request.sourceLocale || 'en',
      purchaseRequestSourceHash(fields),
      fields,
      request.translations,
    );
    if (changed && request.status === PurchaseRequestStatus.open) {
      this.notifyIndexNowPurchaseRequest(request.id);
    }
  }

  private async translateProductLocales(
    productId: string,
    sourceLocale: Locale,
    hash: string,
    fields: ProductSourceFields,
    existing: {
      locale: LocaleCode;
      status: MessageTranslationStatus;
      sourceHash: string | null;
      provider?: string | null;
    }[],
  ): Promise<boolean> {
    let changed = false;
    for (const locale of CATALOG_LOCALES) {
      if (locale === sourceLocale) {
        continue;
      }
      const current = existing.find((row) => row.locale === locale);
      if (
        current?.status === MessageTranslationStatus.completed &&
        sameCatalogSource(current.sourceHash, hash) &&
        current.provider !== MOCK_PROVIDER
      ) {
        continue;
      }
      if (this.translation.providerName === MOCK_PROVIDER) {
        if (
          current?.status === MessageTranslationStatus.pending &&
          current.provider === MOCK_PROVIDER &&
          sameCatalogSource(current.sourceHash, hash)
        ) {
          continue;
        }
        await this.withReconciliationWrite((db) =>
          db.productTranslation.upsert({
            where: { productId_locale: { productId, locale } },
            create: {
              productId,
              locale,
              status: MessageTranslationStatus.pending,
              provider: MOCK_PROVIDER,
              error: null,
              sourceHash: hash,
            },
            update: {
              status: MessageTranslationStatus.pending,
              provider: MOCK_PROVIDER,
              error: null,
              sourceHash: hash,
            },
          }),
        );
        continue;
      }
      const localeCode = locale;
      const where = { productId_locale: { productId, locale: localeCode } };
      await this.withReconciliationWrite((db) =>
        db.productTranslation.upsert({
          where,
          create: {
            productId,
            locale: localeCode,
            status: MessageTranslationStatus.pending,
            provider: this.translation.providerName,
            error: null,
            sourceHash: hash,
          },
          update: {
            status: MessageTranslationStatus.pending,
            provider: this.translation.providerName,
            error: null,
            sourceHash: hash,
          },
        }),
      );
      try {
        const translated = await this.translateFields(sourceLocale, locale, fields);
        await this.withReconciliationWrite((db) =>
          db.productTranslation.update({
            where,
            data: {
              title: translated.title ?? null,
              description: translated.description ?? null,
              variety: null,
              originPlace: translated.originPlace ?? null,
              status: MessageTranslationStatus.completed,
              provider: this.translation.providerName,
              error: null,
              sourceHash: hash,
            },
          }),
        );
        changed = true;
      } catch (error) {
        if (error instanceof ReconciliationLeaseLostError) throw error;
        const message = error instanceof Error ? error.message : 'Translation failed';
        this.logger.warn(`Translation to ${locale} failed: ${message}`);
        await this.withReconciliationWrite((db) =>
          db.productTranslation.update({
            where,
            data: {
              status: MessageTranslationStatus.failed,
              error: message,
              sourceHash: hash,
            },
          }),
        );
      }
    }
    return changed;
  }

  private async translatePurchaseRequestLocales(
    requestId: string,
    sourceLocale: Locale,
    hash: string,
    fields: PurchaseRequestSourceFields,
    existing: {
      locale: LocaleCode;
      status: MessageTranslationStatus;
      sourceHash: string | null;
      provider?: string | null;
    }[],
  ): Promise<boolean> {
    let changed = false;
    for (const locale of CATALOG_LOCALES) {
      if (locale === sourceLocale) {
        continue;
      }
      const current = existing.find((row) => row.locale === locale);
      if (
        current?.status === MessageTranslationStatus.completed &&
        sameCatalogSource(current.sourceHash, hash) &&
        current.provider !== MOCK_PROVIDER
      ) {
        continue;
      }
      if (this.translation.providerName === MOCK_PROVIDER) {
        if (
          current?.status === MessageTranslationStatus.pending &&
          current.provider === MOCK_PROVIDER &&
          sameCatalogSource(current.sourceHash, hash)
        ) {
          continue;
        }
        await this.withReconciliationWrite((db) =>
          db.purchaseRequestTranslation.upsert({
            where: { requestId_locale: { requestId, locale } },
            create: {
              requestId,
              locale,
              status: MessageTranslationStatus.pending,
              provider: MOCK_PROVIDER,
              error: null,
              sourceHash: hash,
            },
            update: {
              status: MessageTranslationStatus.pending,
              provider: MOCK_PROVIDER,
              error: null,
              sourceHash: hash,
            },
          }),
        );
        continue;
      }
      const localeCode = locale;
      const where = { requestId_locale: { requestId, locale: localeCode } };
      await this.withReconciliationWrite((db) =>
        db.purchaseRequestTranslation.upsert({
          where,
          create: {
            requestId,
            locale: localeCode,
            status: MessageTranslationStatus.pending,
            provider: this.translation.providerName,
            error: null,
            sourceHash: hash,
          },
          update: {
            status: MessageTranslationStatus.pending,
            provider: this.translation.providerName,
            error: null,
            sourceHash: hash,
          },
        }),
      );
      try {
        const translated = await this.translateFields(sourceLocale, locale, fields);
        await this.withReconciliationWrite((db) =>
          db.purchaseRequestTranslation.update({
            where,
            data: {
              title: translated.title ?? null,
              variety: null,
              packaging: translated.packaging ?? null,
              destinationCountry: translated.destinationCountry ?? null,
              message: translated.message ?? null,
              status: MessageTranslationStatus.completed,
              provider: this.translation.providerName,
              error: null,
              sourceHash: hash,
            },
          }),
        );
        changed = true;
      } catch (error) {
        if (error instanceof ReconciliationLeaseLostError) throw error;
        const message = error instanceof Error ? error.message : 'Translation failed';
        this.logger.warn(`Translation to ${locale} failed: ${message}`);
        await this.withReconciliationWrite((db) =>
          db.purchaseRequestTranslation.update({
            where,
            data: {
              status: MessageTranslationStatus.failed,
              error: message,
              sourceHash: hash,
            },
          }),
        );
      }
    }
    return changed;
  }

  private async syncFarmNow(farmId: string): Promise<void> {
    const farm = await this.prisma.farm.findUnique({
      where: { id: farmId },
      include: {
        translations: true,
        owner: { select: { locale: true } },
      },
    });
    if (!farm) {
      return;
    }
    const fields: FarmSourceFields = {
      description: farm.description,
      history: farm.history,
      ownershipType: farm.ownershipType,
      exportMarkets: farm.exportMarkets,
    };
    const sourceLocale =
      resolveExistingCatalogSourceLocale(farmLanguageSample(fields), farm.sourceLocale) ??
      farm.sourceLocale;
    const sourceLocaleChanged = farm.sourceLocale !== sourceLocale;
    if (sourceLocaleChanged) {
      await this.withReconciliationWrite(async (db) => {
        await db.farm.update({
          where: { id: farm.id },
          data: { sourceLocale },
        });
        await db.farmTranslation.updateMany({
          where: { farmId: farm.id },
          data: {
            status: MessageTranslationStatus.pending,
            sourceHash: null,
            error: null,
          },
        });
      });
    }
    if (!farmHasPublicCopy(fields)) {
      return;
    }
    const existingTranslations = sourceLocaleChanged
      ? farm.translations.map((row) => ({
          ...row,
          status: MessageTranslationStatus.pending,
          sourceHash: null,
        }))
      : farm.translations;
    const translated = await this.translateFarmLocales(
      farm.id,
      sourceLocale,
      farmSourceHash(fields),
      fields,
      existingTranslations,
    );
    if (translated.farm) {
      this.notifyIndexNowFarm(farm.id);
    }
    if (translated.products) {
      this.notifyIndexNowFarmProducts(farm.id);
    }
  }

  private async translateFarmLocales(
    farmId: string,
    sourceLocale: Locale,
    hash: string,
    fields: FarmSourceFields,
    existing: {
      locale: LocaleCode;
      status: MessageTranslationStatus;
      sourceHash: string | null;
      provider?: string | null;
    }[],
  ): Promise<{ farm: boolean; products: boolean }> {
    let farmChanged = false;
    let productPagesChanged = false;
    const productVisible = Boolean(
      fields.history?.trim() || fields.exportMarkets.some((market) => market.trim()),
    );
    for (const locale of CATALOG_LOCALES) {
      if (locale === sourceLocale) {
        continue;
      }
      const current = existing.find((row) => row.locale === locale);
      if (
        current?.status === MessageTranslationStatus.completed &&
        sameCatalogSource(current.sourceHash, hash) &&
        current.provider !== MOCK_PROVIDER
      ) {
        continue;
      }
      if (this.translation.providerName === MOCK_PROVIDER) {
        if (
          current?.status === MessageTranslationStatus.pending &&
          current.provider === MOCK_PROVIDER &&
          sameCatalogSource(current.sourceHash, hash)
        ) {
          continue;
        }
        await this.withReconciliationWrite((db) =>
          db.farmTranslation.upsert({
            where: { farmId_locale: { farmId, locale } },
            create: {
              farmId,
              locale,
              status: MessageTranslationStatus.pending,
              provider: MOCK_PROVIDER,
              error: null,
              sourceHash: hash,
              exportMarkets: [],
            },
            update: {
              status: MessageTranslationStatus.pending,
              provider: MOCK_PROVIDER,
              error: null,
              sourceHash: hash,
            },
          }),
        );
        continue;
      }
      const where = { farmId_locale: { farmId, locale } };
      await this.withReconciliationWrite((db) =>
        db.farmTranslation.upsert({
          where,
          create: {
            farmId,
            locale,
            status: MessageTranslationStatus.pending,
            provider: this.translation.providerName,
            error: null,
            sourceHash: hash,
            exportMarkets: [],
          },
          update: {
            status: MessageTranslationStatus.pending,
            provider: this.translation.providerName,
            error: null,
            sourceHash: hash,
          },
        }),
      );
      try {
        const description = await this.translateOptional(sourceLocale, locale, fields.description);
        const history = await this.translateOptional(sourceLocale, locale, fields.history);
        const exportMarkets: string[] = [];
        for (const market of fields.exportMarkets) {
          const translated = await this.translateOptional(sourceLocale, locale, market);
          if (translated) {
            exportMarkets.push(translated);
          }
        }
        await this.withReconciliationWrite((db) =>
          db.farmTranslation.update({
            where,
            data: {
              description,
              history,
              ownershipType: null,
              exportMarkets,
              status: MessageTranslationStatus.completed,
              provider: this.translation.providerName,
              error: null,
              sourceHash: hash,
            },
          }),
        );
        farmChanged = true;
        if (productVisible) productPagesChanged = true;
      } catch (error) {
        if (error instanceof ReconciliationLeaseLostError) throw error;
        const message = error instanceof Error ? error.message : 'Translation failed';
        this.logger.warn(`Translation to ${locale} failed: ${message}`);
        await this.withReconciliationWrite((db) =>
          db.farmTranslation.update({
            where,
            data: {
              status: MessageTranslationStatus.failed,
              error: message,
              sourceHash: hash,
            },
          }),
        );
      }
    }
    return { farm: farmChanged, products: productPagesChanged };
  }

  private curatedSeedKey(product: {
    title: string;
    description?: string | null;
    isDemo?: boolean | null;
    catalogSeedKey?: string | null;
  }): string | null {
    if (product.catalogSeedKey && PRODUCT_TITLE_I18N[product.catalogSeedKey]) {
      return product.catalogSeedKey;
    }
    if (
      product.isDemo &&
      PRODUCT_TITLE_I18N[product.title] &&
      product.description &&
      PRODUCT_DESCRIPTION_I18N[product.description]
    ) {
      return product.title;
    }
    return null;
  }

  private isCuratedSeedProduct(product: {
    title: string;
    description?: string | null;
    isDemo?: boolean | null;
    catalogSeedKey?: string | null;
  }): boolean {
    return this.curatedSeedKey(product) !== null;
  }

  private markReconciliationComplete(): void {
    this.reconciliationState = 'complete';
    this.reconciliationError = null;
    const waiters = this.reconciliationWaiters.splice(0);
    for (const waiter of waiters) waiter.resolve();
  }

  private markReconciliationFailed(message: string): void {
    this.reconciliationState = 'failed';
    this.reconciliationError = message;
    const waiters = this.reconciliationWaiters.splice(0);
    const error = new ServiceUnavailableException(message);
    for (const waiter of waiters) waiter.reject(error);
  }

  private async tryAcquireReconciliationLock(owner: string): Promise<ReconciliationLease | null> {
    await this.prisma.$executeRaw`
      INSERT INTO "CatalogReconciliationLock" ("id", "status", "fence", "updatedAt")
      VALUES (${LOCK_ID}, 'idle', 0, NOW())
      ON CONFLICT ("id") DO NOTHING
    `;
    const rows = await this.prisma.$queryRaw<Array<{ fence: number }>>`
      UPDATE "CatalogReconciliationLock"
      SET "lockedAt" = NOW(),
          "lockedBy" = ${owner},
          "fence" = "fence" + 1,
          "status" = 'running',
          "updatedAt" = NOW()
      WHERE "id" = ${LOCK_ID}
        AND (
          "lockedAt" IS NULL
          OR "lockedAt" < NOW() - (${this.lockStaleMs} * INTERVAL '1 millisecond')
        )
      RETURNING "fence"
    `;
    const fence = rows[0]?.fence;
    return fence == null ? null : { owner, fence };
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      void this.refreshReconciliationLease().catch(() => {
        this.leaseLost = true;
      });
    }, this.lockHeartbeatMs);
    this.heartbeatTimer.unref?.();
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private async refreshReconciliationLease(): Promise<void> {
    const lease = this.heldLease;
    if (!lease) return;
    const updated = await this.prisma.$executeRaw`
      UPDATE "CatalogReconciliationLock"
      SET "lockedAt" = NOW(), "updatedAt" = NOW()
      WHERE "id" = ${LOCK_ID}
        AND "lockedBy" = ${lease.owner}
        AND "fence" = ${lease.fence}
    `;
    if (updated === 0) {
      this.leaseLost = true;
      throw new ReconciliationLeaseLostError();
    }
  }

  private async withReconciliationWrite<T>(
    write: (db: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    const lease = this.heldLease;
    if (!lease) {
      return write(this.prisma as unknown as Prisma.TransactionClient);
    }
    if (this.leaseLost) {
      throw new ReconciliationLeaseLostError();
    }
    await this.assertReconciliationLease();
    const pause = this.criticalWritePause;
    if (pause) {
      this.criticalWritePause = null;
      pause.reached();
      await pause.wait;
    }
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ fence: number; lockedBy: string | null }>>`
        SELECT "fence", "lockedBy"
        FROM "CatalogReconciliationLock"
        WHERE "id" = ${LOCK_ID}
        FOR UPDATE
      `;
      const row = rows[0];
      if (!row || row.fence !== lease.fence || row.lockedBy !== lease.owner) {
        this.leaseLost = true;
        throw new ReconciliationLeaseLostError();
      }
      return write(tx);
    });
  }

  private async confirmReconciliationLease(): Promise<void> {
    await this.withReconciliationWrite(async () => undefined);
  }

  private async assertReconciliationLease(): Promise<void> {
    const lease = this.heldLease;
    if (!lease) return;
    if (this.leaseLost) {
      throw new ReconciliationLeaseLostError();
    }
    const rows = await this.prisma.$queryRaw<Array<{ fence: number; lockedBy: string | null }>>`
      SELECT "fence", "lockedBy" FROM "CatalogReconciliationLock" WHERE "id" = ${LOCK_ID}
    `;
    const row = rows[0];
    if (!row || row.fence !== lease.fence || row.lockedBy !== lease.owner) {
      this.leaseLost = true;
      throw new ReconciliationLeaseLostError();
    }
  }

  private async releaseReconciliationLock(
    lease: ReconciliationLease,
    status: 'complete' | 'failed',
  ): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE "CatalogReconciliationLock"
      SET "lockedAt" = NULL, "lockedBy" = NULL, "status" = ${status}, "completedAt" = NOW(), "updatedAt" = NOW()
      WHERE "id" = ${LOCK_ID}
        AND "lockedBy" = ${lease.owner}
        AND "fence" = ${lease.fence}
    `;
  }

  private async waitForReconciliationLock(): Promise<'complete' | 'retry'> {
    for (;;) {
      const rows = await this.prisma.$queryRaw<
        Array<{ status: string; lockedAt: Date | null; stale: boolean }>
      >`
        SELECT "status",
               "lockedAt",
               (
                 "lockedAt" IS NOT NULL
                 AND "lockedAt" < NOW() - (${this.lockStaleMs} * INTERVAL '1 millisecond')
               ) AS "stale"
        FROM "CatalogReconciliationLock"
        WHERE "id" = ${LOCK_ID}
      `;
      const row = rows[0];
      if (row?.status === 'complete' && row.lockedAt == null) {
        return 'complete';
      }
      if (!row || row.lockedAt == null || row.stale) {
        return 'retry';
      }
      await new Promise((resolve) => setTimeout(resolve, this.lockWaitPollMs));
    }
  }

  private notifyIndexNowProduct(id: string): void {
    if (!this.indexNow) return;
    void this.indexNow.submitProduct(id).catch(() => undefined);
  }

  private notifyIndexNowFarm(id: string): void {
    if (!this.indexNow) return;
    void this.indexNow.submitFarm(id).catch(() => undefined);
  }

  private notifyIndexNowPurchaseRequest(id: string): void {
    if (!this.indexNow) return;
    void this.indexNow.submitPurchaseRequest(id).catch(() => undefined);
  }

  private notifyIndexNowFarmProducts(farmId: string): void {
    if (!this.indexNow) return;
    void this.prisma.product
      .findMany({
        where: { farmId, ...publicProductWhere },
        select: { id: true },
      })
      .then((products) => {
        for (const product of products) {
          void this.indexNow?.submitProduct(product.id).catch(() => undefined);
        }
      })
      .catch(() => undefined);
  }

  private async translateOptional(
    sourceLocale: Locale,
    targetLocale: Locale,
    value: string | null,
  ): Promise<string | null> {
    if (!value?.trim()) {
      return null;
    }
    const result = await this.translation.translateText({
      text: value,
      sourceLocale,
      targetLocale,
    });
    return result.translatedText;
  }

  private async translateFields(
    sourceLocale: Locale,
    targetLocale: Locale,
    fields: ProductSourceFields | PurchaseRequestSourceFields,
  ): Promise<FieldMap> {
    const translated: FieldMap = {};
    for (const [key, value] of Object.entries(fields)) {
      if (key === 'variety' || !value?.trim()) {
        translated[key] = null;
        continue;
      }
      const result = await this.translation.translateText({
        text: value,
        sourceLocale,
        targetLocale,
      });
      translated[key] = result.translatedText;
    }
    return translated;
  }
}
