import { createHash } from 'crypto';
import { Injectable, Logger, Optional, type OnModuleInit } from '@nestjs/common';
import {
  CATALOG_LOCALES,
  detectCatalogSourceLocale,
  isPubliclyListedProduct,
  PRODUCT_DESCRIPTION_I18N,
  PRODUCT_TITLE_I18N,
  type Locale,
} from '@agrobridge/shared';
import { LocaleCode, MessageTranslationStatus, PurchaseRequestStatus } from '@prisma/client';
import { IndexNowService } from '../indexnow/indexnow.service';
import { PrismaService } from '../prisma/prisma.service';
import { publicProductWhere } from '../products/public-product.where';
import { TranslationService } from '../translation/translation.service';

const SEED_PROVIDER = 'seed-dictionary';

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

  constructor(
    private readonly prisma: PrismaService,
    private readonly translation: TranslationService,
    @Optional() private readonly indexNow?: IndexNowService,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    void this.backfill().catch((error: unknown) => {
      const message =
        error instanceof Error ? error.message : 'Catalog translation backfill failed';
      this.logger.warn(message);
    });
  }

  /**
   * Seed-dictionary rows are written on startup without calling the provider.
   * Machine translation of existing rows runs only when a real provider is configured,
   * so a mock provider cannot mark junk translations as completed.
   */
  async backfill(): Promise<void> {
    await this.applySeedDictionary();
    await this.reconcileSourceLocales();
    if (this.translation.providerName === 'mock') {
      this.logger.log(
        'Catalog machine translation skipped: TRANSLATION_PROVIDER is mock. Seed-dictionary rows were applied.',
      );
      return;
    }
    await this.syncMissing();
  }

  async syncProduct(productId: string): Promise<void> {
    try {
      await this.syncProductNow(productId);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Product translation failed';
      this.logger.warn(`Product ${productId}: ${message}`);
    }
  }

  async syncFarm(farmId: string): Promise<void> {
    try {
      await this.syncFarmNow(farmId);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Farm translation failed';
      this.logger.warn(`Farm ${farmId}: ${message}`);
    }
  }

  async syncPurchaseRequest(requestId: string): Promise<void> {
    try {
      await this.syncPurchaseRequestNow(requestId);
    } catch (error) {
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
    const products = await this.prisma.product.findMany({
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
        owner: { select: { locale: true } },
      },
    });

    for (const product of products) {
      // These known seed titles have curated English source copy.
      if (PRODUCT_TITLE_I18N[product.title]) continue;
      const detected = detectCatalogSourceLocale(
        [product.title, product.description, product.variety, product.originPlace]
          .filter(Boolean)
          .join('\n'),
        product.owner.locale,
      );
      if (product.sourceLocale === detected) continue;

      await this.prisma.product.update({
        where: { id: product.id },
        data: { sourceLocale: detected },
      });
      await this.prisma.productTranslation.updateMany({
        where: { productId: product.id },
        data: {
          status: MessageTranslationStatus.pending,
          sourceHash: null,
          error: null,
        },
      });
      if (isPubliclyListedProduct(product)) {
        this.notifyIndexNowProduct(product.id);
      }
    }

    const farms = await this.prisma.farm.findMany({
      select: {
        id: true,
        sourceLocale: true,
        description: true,
        history: true,
        ownershipType: true,
        exportMarkets: true,
        owner: { select: { locale: true } },
      },
    });

    for (const farm of farms) {
      const fields: FarmSourceFields = {
        description: farm.description,
        history: farm.history,
        ownershipType: farm.ownershipType,
        exportMarkets: farm.exportMarkets,
      };
      if (!farmHasPublicCopy(fields)) continue;
      const detected = detectCatalogSourceLocale(
        [fields.description, fields.history, fields.ownershipType, ...fields.exportMarkets]
          .filter(Boolean)
          .join('\n'),
        farm.owner.locale,
      );
      if (farm.sourceLocale === detected) continue;

      await this.prisma.farm.update({
        where: { id: farm.id },
        data: { sourceLocale: detected },
      });
      await this.prisma.farmTranslation.updateMany({
        where: { farmId: farm.id },
        data: {
          status: MessageTranslationStatus.pending,
          sourceHash: null,
          error: null,
        },
      });
      this.notifyIndexNowFarm(farm.id);
      if (fields.history?.trim() || fields.exportMarkets.some((market) => market.trim())) {
        this.notifyIndexNowFarmProducts(farm.id);
      }
    }
  }

  private async syncMissing(): Promise<void> {
    const products = await this.prisma.product.findMany({
      select: {
        id: true,
        title: true,
        description: true,
        variety: true,
        originPlace: true,
        sourceLocale: true,
        owner: { select: { locale: true } },
        translations: { select: { locale: true, status: true, sourceHash: true } },
      },
    });
    for (const product of products) {
      const sourceLocale = PRODUCT_TITLE_I18N[product.title]
        ? 'en'
        : detectCatalogSourceLocale(
            [product.title, product.description, product.variety, product.originPlace]
              .filter(Boolean)
              .join('\n'),
            product.owner.locale,
          );
      const hash = productSourceHash(product);
      const targets = CATALOG_LOCALES.filter((locale) => locale !== sourceLocale);
      const ready = new Set(
        product.translations
          .filter(
            (row) =>
              row.status === MessageTranslationStatus.completed &&
              sameCatalogSource(row.sourceHash, hash),
          )
          .map((row) => row.locale),
      );
      if (sourceLocale !== product.sourceLocale || targets.some((locale) => !ready.has(locale))) {
        await this.syncProduct(product.id);
      }
    }

    const requests = await this.prisma.purchaseRequest.findMany({
      select: {
        id: true,
        sourceLocale: true,
        translations: { select: { locale: true, status: true } },
      },
    });
    for (const request of requests) {
      const targets = CATALOG_LOCALES.filter((locale) => locale !== request.sourceLocale);
      const ready = new Set(
        request.translations
          .filter((row) => row.status === MessageTranslationStatus.completed)
          .map((row) => row.locale),
      );
      if (targets.some((locale) => !ready.has(locale))) {
        await this.syncPurchaseRequest(request.id);
      }
    }

    const farms = await this.prisma.farm.findMany({
      select: {
        id: true,
        sourceLocale: true,
        description: true,
        history: true,
        ownershipType: true,
        exportMarkets: true,
        owner: { select: { locale: true } },
        translations: { select: { locale: true, status: true, sourceHash: true } },
      },
    });
    for (const farm of farms) {
      const fields: FarmSourceFields = {
        description: farm.description,
        history: farm.history,
        ownershipType: farm.ownershipType,
        exportMarkets: farm.exportMarkets,
      };
      if (!farmHasPublicCopy(fields)) continue;
      const sourceLocale = detectCatalogSourceLocale(
        [fields.description, fields.history, fields.ownershipType, ...fields.exportMarkets]
          .filter(Boolean)
          .join('\n'),
        farm.owner.locale,
      );
      const hash = farmSourceHash(fields);
      const targets = CATALOG_LOCALES.filter((locale) => locale !== sourceLocale);
      const ready = new Set(
        farm.translations
          .filter(
            (row) =>
              row.status === MessageTranslationStatus.completed &&
              sameCatalogSource(row.sourceHash, hash),
          )
          .map((row) => row.locale),
      );
      if (sourceLocale !== farm.sourceLocale || targets.some((locale) => !ready.has(locale))) {
        await this.syncFarm(farm.id);
      }
    }
  }

  private async applySeedDictionary(): Promise<void> {
    const products = await this.prisma.product.findMany({
      select: {
        id: true,
        title: true,
        description: true,
        variety: true,
        originPlace: true,
        sourceLocale: true,
        isPublished: true,
        moderationStatus: true,
        translations: {
          select: { locale: true, status: true, sourceHash: true, title: true },
        },
      },
    });
    for (const product of products) {
      if (!PRODUCT_TITLE_I18N[product.title]) {
        continue;
      }
      if (product.sourceLocale !== LocaleCode.en) {
        await this.prisma.product.update({
          where: { id: product.id },
          data: { sourceLocale: LocaleCode.en },
        });
      }
      await this.writeSeedProduct(product);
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
    const sourceLocale = PRODUCT_TITLE_I18N[product.title]
      ? 'en'
      : detectCatalogSourceLocale(
          [fields.title, fields.description, fields.variety, fields.originPlace]
            .filter(Boolean)
            .join('\n'),
          product.owner.locale,
        );
    const sourceLocaleChanged = product.sourceLocale !== sourceLocale;
    if (sourceLocaleChanged) {
      await this.prisma.product.update({
        where: { id: product.id },
        data: { sourceLocale },
      });
      await this.prisma.productTranslation.updateMany({
        where: { productId: product.id },
        data: {
          status: MessageTranslationStatus.pending,
          sourceHash: null,
          error: null,
        },
      });
    }

    if (PRODUCT_TITLE_I18N[product.title] && sourceLocale === 'en') {
      const changed = await this.writeSeedProduct(product);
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
      await this.prisma.productTranslation.upsert({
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
      });
      if (!alreadyWritten) changed = true;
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
    existing: { locale: LocaleCode; status: MessageTranslationStatus; sourceHash: string | null }[],
  ): Promise<boolean> {
    let changed = false;
    for (const locale of CATALOG_LOCALES) {
      if (locale === sourceLocale) {
        continue;
      }
      const current = existing.find((row) => row.locale === locale);
      if (
        current?.status === MessageTranslationStatus.completed &&
        sameCatalogSource(current.sourceHash, hash)
      ) {
        continue;
      }
      const localeCode = locale;
      const where = { productId_locale: { productId, locale: localeCode } };
      await this.prisma.productTranslation.upsert({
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
      });
      try {
        const translated = await this.translateFields(sourceLocale, locale, fields);
        await this.prisma.productTranslation.update({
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
        });
        changed = true;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Translation failed';
        this.logger.warn(`Translation to ${locale} failed: ${message}`);
        await this.prisma.productTranslation.update({
          where,
          data: {
            status: MessageTranslationStatus.failed,
            error: message,
            sourceHash: hash,
          },
        });
      }
    }
    return changed;
  }

  private async translatePurchaseRequestLocales(
    requestId: string,
    sourceLocale: Locale,
    hash: string,
    fields: PurchaseRequestSourceFields,
    existing: { locale: LocaleCode; status: MessageTranslationStatus; sourceHash: string | null }[],
  ): Promise<boolean> {
    let changed = false;
    for (const locale of CATALOG_LOCALES) {
      if (locale === sourceLocale) {
        continue;
      }
      const current = existing.find((row) => row.locale === locale);
      if (
        current?.status === MessageTranslationStatus.completed &&
        sameCatalogSource(current.sourceHash, hash)
      ) {
        continue;
      }
      const localeCode = locale;
      const where = { requestId_locale: { requestId, locale: localeCode } };
      await this.prisma.purchaseRequestTranslation.upsert({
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
      });
      try {
        const translated = await this.translateFields(sourceLocale, locale, fields);
        await this.prisma.purchaseRequestTranslation.update({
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
        });
        changed = true;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Translation failed';
        this.logger.warn(`Translation to ${locale} failed: ${message}`);
        await this.prisma.purchaseRequestTranslation.update({
          where,
          data: {
            status: MessageTranslationStatus.failed,
            error: message,
            sourceHash: hash,
          },
        });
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
    const sourceLocale = detectCatalogSourceLocale(
      [fields.description, fields.history, fields.ownershipType, ...fields.exportMarkets]
        .filter(Boolean)
        .join('\n'),
      farm.owner.locale,
    );
    const sourceLocaleChanged = farm.sourceLocale !== sourceLocale;
    if (sourceLocaleChanged) {
      await this.prisma.farm.update({
        where: { id: farm.id },
        data: { sourceLocale },
      });
      await this.prisma.farmTranslation.updateMany({
        where: { farmId: farm.id },
        data: {
          status: MessageTranslationStatus.pending,
          sourceHash: null,
          error: null,
        },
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
    existing: { locale: LocaleCode; status: MessageTranslationStatus; sourceHash: string | null }[],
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
        sameCatalogSource(current.sourceHash, hash)
      ) {
        continue;
      }
      const where = { farmId_locale: { farmId, locale } };
      await this.prisma.farmTranslation.upsert({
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
      });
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
        await this.prisma.farmTranslation.update({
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
        });
        farmChanged = true;
        if (productVisible) productPagesChanged = true;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Translation failed';
        this.logger.warn(`Translation to ${locale} failed: ${message}`);
        await this.prisma.farmTranslation.update({
          where,
          data: {
            status: MessageTranslationStatus.failed,
            error: message,
            sourceHash: hash,
          },
        });
      }
    }
    return { farm: farmChanged, products: productPagesChanged };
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
