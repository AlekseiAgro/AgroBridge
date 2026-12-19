import {
  isLocale,
  LEGACY_CATEGORY_ALIASES,
  originalLanguageName,
  SELECTABLE_PRODUCT_CATEGORIES,
  type ProductSummary,
  type SelectableProductCategory,
} from '@agrobridge/shared';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { DemoListingNotice } from '@/components/DemoListingNotice';
import { EmptyState } from '@/components/EmptyState';
import { BerriesCategoryPage } from '@/components/BerriesCategoryPage';
import { GrainsCategoryPage } from '@/components/GrainsCategoryPage';
import { DairyCategoryPage } from '@/components/DairyCategoryPage';
import { DriedFruitCategoryPage } from '@/components/DriedFruitCategoryPage';
import { EggsCategoryPage } from '@/components/EggsCategoryPage';
import { HoneyCategoryPage } from '@/components/HoneyCategoryPage';
import { LegumesCategoryPage } from '@/components/LegumesCategoryPage';
import { FruitsCategoryPage } from '@/components/FruitsCategoryPage';
import { MushroomsCategoryPage } from '@/components/MushroomsCategoryPage';
import { MilledProductsCategoryPage } from '@/components/MilledProductsCategoryPage';
import { NutsCategoryPage } from '@/components/NutsCategoryPage';
import { PreservesCategoryPage } from '@/components/PreservesCategoryPage';
import { TeaCategoryPage } from '@/components/TeaCategoryPage';
import { VegetablesCategoryPage } from '@/components/VegetablesCategoryPage';
import { VegetableOilsCategoryPage } from '@/components/VegetableOilsCategoryPage';
import { WineCategoryPage } from '@/components/WineCategoryPage';
import { TraditionalSweetsCategoryPage } from '@/components/TraditionalSweetsCategoryPage';
import { JuicesCategoryPage } from '@/components/JuicesCategoryPage';
import { MineralWaterCategoryPage } from '@/components/MineralWaterCategoryPage';
import { MedicinalPlantsCategoryPage } from '@/components/MedicinalPlantsCategoryPage';
import { EssentialOilsCategoryPage } from '@/components/EssentialOilsCategoryPage';
import { FlowersCategoryPage } from '@/components/FlowersCategoryPage';
import { OilseedsCategoryPage } from '@/components/OilseedsCategoryPage';
import { SpiritsCategoryPage } from '@/components/SpiritsCategoryPage';
import { FertilizersCategoryPage } from '@/components/FertilizersCategoryPage';
import { SeedsCategoryPage } from '@/components/SeedsCategoryPage';
import { GrowingSubstratesCategoryPage } from '@/components/GrowingSubstratesCategoryPage';
import { AnimalFeedCategoryPage } from '@/components/AnimalFeedCategoryPage';
import { PackagingCategoryPage } from '@/components/PackagingCategoryPage';
import { AgriculturalSuppliesCategoryPage } from '@/components/AgriculturalSuppliesCategoryPage';
import { IrrigationCategoryPage } from '@/components/IrrigationCategoryPage';
import { GreenhousesCategoryPage } from '@/components/GreenhousesCategoryPage';
import { AgriculturalMachineryCategoryPage } from '@/components/AgriculturalMachineryCategoryPage';
import { GardenToolsCategoryPage } from '@/components/GardenToolsCategoryPage';
import { ProcessingEquipmentCategoryPage } from '@/components/ProcessingEquipmentCategoryPage';
import { StorageEquipmentCategoryPage } from '@/components/StorageEquipmentCategoryPage';
import { BeekeepingEquipmentCategoryPage } from '@/components/BeekeepingEquipmentCategoryPage';
import { SpicesCategoryPage } from '@/components/SpicesCategoryPage';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { Link, redirect } from '@/i18n/navigation';
import { apiRequest } from '@/lib/api';
import {
  categoryLandingCopy,
  isCategoryLandingId,
} from '@/lib/category-landing-copy';
import { getCategoryMediaUrl } from '@/lib/category-media';

type Props = {
  params: Promise<{ locale: string; category: string }>;
  searchParams: Promise<{
    q?: string | string[];
    region?: string | string[];
    harvestStatus?: string | string[];
    preorder?: string | string[];
    inSeason?: string | string[];
    category?: string | string[];
  }>;
};

export function generateStaticParams() {
  return SELECTABLE_PRODUCT_CATEGORIES.map((category) => ({ category }));
}

function aliasedCategory(category: string) {
  return LEGACY_CATEGORY_ALIASES[category as keyof typeof LEGACY_CATEGORY_ALIASES];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, category } = await params;
  const resolved = isCategoryLandingId(category) ? category : aliasedCategory(category);
  if (!resolved || !isLocale(locale)) return {};
  const copy = categoryLandingCopy(locale, resolved);
  return {
    title: copy.title,
    description: copy.description,
    openGraph: {
      title: copy.title,
      description: copy.description,
    },
  };
}

export default async function CategoryLandingPage({ params, searchParams }: Props) {
  const { locale, category } = await params;
  setRequestLocale(locale);
  const alias = aliasedCategory(category);
  if (alias) redirect({ href: `/categories/${alias}`, locale });
  if (!isCategoryLandingId(category)) notFound();
  if (category === 'fruits') {
    return <FruitsCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'nuts') {
    return <NutsCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'vegetables') {
    return <VegetablesCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'mushrooms') {
    return <MushroomsCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'berries') {
    return <BerriesCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'grains') {
    return <GrainsCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'legumes') {
    return <LegumesCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'dairy') {
    return <DairyCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'honey') {
    return <HoneyCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'eggs') {
    return <EggsCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'driedFruit') {
    return <DriedFruitCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'spices') {
    return <SpicesCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'tea') {
    return <TeaCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'milledProducts') {
    return <MilledProductsCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'preserves') {
    return <PreservesCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'vegetableOils') {
    return <VegetableOilsCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'wine') {
    return <WineCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'traditionalSweets') {
    return <TraditionalSweetsCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'juices') {
    return <JuicesCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'mineralWater') {
    return <MineralWaterCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'medicinalPlants') {
    return <MedicinalPlantsCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'essentialOils') {
    return <EssentialOilsCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'flowers') {
    return <FlowersCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'oilseeds') {
    return <OilseedsCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'spirits') {
    return <SpiritsCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'fertilizers') {
    return <FertilizersCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'seeds') {
    return <SeedsCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'growingSubstrates') {
    return <GrowingSubstratesCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'animalFeed') {
    return <AnimalFeedCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'packaging') {
    return <PackagingCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'agriculturalSupplies') {
    return <AgriculturalSuppliesCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'irrigation') {
    return <IrrigationCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'greenhouses') {
    return <GreenhousesCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'agriculturalMachinery') {
    return <AgriculturalMachineryCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'gardenTools') {
    return <GardenToolsCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'processingEquipment') {
    return <ProcessingEquipmentCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'storageEquipment') {
    return <StorageEquipmentCategoryPage locale={locale} filters={await searchParams} />;
  }
  if (category === 'beekeepingEquipment') {
    return <BeekeepingEquipmentCategoryPage locale={locale} filters={await searchParams} />;
  }

  // Every current category has a dedicated page. TypeScript narrows the
  // remainder to never, while this generic landing stays the fallback.
  const fallbackCategory = category as SelectableProductCategory;
  const t = await getTranslations('categoryPage');
  const tc = await getTranslations('catalog');
  const copy = categoryLandingCopy(isLocale(locale) ? locale : 'en', fallbackCategory);
  const name = tc(`categories.${fallbackCategory}`);

  let products: ProductSummary[] = [];
  let loadError = false;
  try {
    const query = new URLSearchParams({ category: fallbackCategory, locale });
    products = await apiRequest<ProductSummary[]>(`/products?${query.toString()}`);
  } catch {
    loadError = true;
  }

  return (
    <div className="page">
      <SiteHeader />
      <main className="page__main category-landing">
        <p className="products-landing__eyebrow">
          <Link href="/products">{t('back')}</Link>
        </p>
        <h1>{name}</h1>
        <img
          src={getCategoryMediaUrl(fallbackCategory)}
          alt=""
          className="category-landing__image"
        />
        <p className="page__subtitle">{copy.intro}</p>

        <section className="category-landing__section">
          <h2>{t('producers')}</h2>
          <p>{copy.producers}</p>
        </section>
        <section className="category-landing__section">
          <h2>{t('buyers')}</h2>
          <p>{copy.buyers}</p>
        </section>
        <section className="category-landing__section">
          <h2>{t('examples')}</h2>
          <p>{tc(`categoryGuide.${fallbackCategory}.examples`)}</p>
        </section>

        <section className="category-landing__section">
          <h2>{t('listings')}</h2>
          {loadError ? <p className="form-error">{t('loadError')}</p> : null}
          {!loadError && products.length === 0 ? (
            <EmptyState title={t('emptyTitle')} body={t('emptyBody')} />
          ) : null}
          {!loadError && products.length > 0 ? (
            <ul className="category-landing__listings">
              {products.map((product) => (
                <li key={product.id}>
                  <Link href={`/products/${product.id}`} className="product-list__title">
                    {product.display?.title?.trim() || product.title}
                  </Link>
                  {product.display &&
                  product.source &&
                  product.display.translationStatus !== 'completed' &&
                  product.display.locale !== product.source.locale ? (
                    <p className="product-list__meta">
                      {tc('showingOriginalIn', {
                        language: originalLanguageName(locale, product.source.locale),
                      })}
                    </p>
                  ) : null}
                  {product.isDemo ? (
                    <DemoListingNotice badge={tc('demoBadge')} explanation={tc('demoExplanation')} />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <p className="products-landing__links">
          <Link href={`/catalog?category=${category}`}>{t('catalogLink')}</Link>
          <Link href="/requests">{t('requestsLink')}</Link>
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}
