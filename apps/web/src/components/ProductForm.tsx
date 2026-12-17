'use client';

import {
  availabilityPrompt,
  CARRIERS,
  INCOTERMS,
  PACKAGING_TYPES,
  DEFAULT_PRODUCT_CURRENCY,
  PRICE_CURRENCIES,
  SEASON_MONTHS,
  categorySeasonality,
  computeProductQualityScore,
  defaultUnitForCategory,
  harvestStatusCategoryConflict,
  harvestStatusesForCategory,
  harvestStatusUnavailableForCategory,
  listingRequirementIssues,
  publicationBlockedForMissingPhoto,
  publishedListingIssues,
  type Carrier,
  type HarvestStatus,
  type Incoterm,
  type ListingRequiredField,
  type PackagingType,
  type ProductDetail,
  type ProductUnit,
  type SeasonMonth,
} from '@agrobridge/shared';
import { useTranslations } from 'next-intl';
import { FormEvent, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { CategoryGuide } from '@/components/CategoryGuide';
import { CategoryOptions } from '@/components/CategoryOptions';
import { HarvestAvailabilityFocus } from '@/components/HarvestAvailabilityFocus';
import { MultiSelectDropdown } from '@/components/MultiSelectDropdown';
import { OriginPlaceInput } from '@/components/OriginPlaceInput';
import { ProductQualityWidget } from '@/components/ProductQualityWidget';
import { ProductStagedMedia } from '@/components/ProductStagedMedia';
import { UnitOptions } from '@/components/UnitOptions';
import { Link, useRouter } from '@/i18n/navigation';
import {
  HARVEST_PLANNING_ID,
  HARVEST_STATUS_ID,
  PREORDER_SECTION_ID,
} from '@/lib/harvest-availability-focus';
import { expectedAvailabilityPayload, expectedDateLabelKey } from '@/lib/expected-availability';
import { submitNewProduct } from '@/lib/submit-new-product';
import { type StagedPhoto, type StagedVideo } from '@/lib/staged-product-media';
import { preorderAwaitsCategorySave } from '@/lib/supply-preorder-form';

type Props = {
  mode: 'create' | 'edit';
  initial?: ProductDetail | null;
  /** Photos and video, rendered after main product information. */
  media?: ReactNode;
  /** Certificates, rendered after harvest planning and before save actions. */
  certificates?: ReactNode;
};

type SubmitIntent = 'save' | 'publish';

function parseOptionalQuantity(value: FormDataEntryValue | null): number | null {
  const raw = String(value ?? '').trim();
  if (!raw) {
    return null;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function toDateInput(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

function numberString(value: number | null | undefined): string {
  return value == null ? '' : String(value);
}

function numberOrNull(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function commaValues(value: string): string[] {
  return [
    ...new Set(
      value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ];
}

function toggleValue<T extends string>(values: T[], value: T): T[] {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

function stopNestedEnterSubmit(event: { key: string; target: EventTarget; preventDefault: () => void }) {
  if (event.key !== 'Enter') return;
  const target = event.target as HTMLElement | null;
  if (!target) return;
  if (target.tagName === 'TEXTAREA' || target.tagName === 'BUTTON') return;
  if (target.closest('button, [type="submit"]')) return;
  event.preventDefault();
}

export function ProductForm({ mode, initial, media, certificates }: Props) {
  const t = useTranslations('product');
  const th = useTranslations('harvest');
  const tc = useTranslations('catalog');
  const router = useRouter();
  const descriptionNoticeId = useId();
  const categoryGuideId = useId();
  const harvestHintId = useId();
  const [error, setError] = useState<string | null>(null);
  const [fieldIssues, setFieldIssues] = useState<ListingRequiredField[]>([]);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submitLock = useRef(false);
  const [lastIntent, setLastIntent] = useState<SubmitIntent>('save');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [category, setCategory] = useState(initial?.category ?? '');
  const [variety, setVariety] = useState(initial?.variety ?? '');
  const [country, setCountry] = useState(initial?.country ?? 'Georgia');
  const [originPlace, setOriginPlace] = useState(initial?.originPlace ?? '');
  const [unit, setUnit] = useState(initial?.unit ?? '');
  const [unitTouched, setUnitTouched] = useState(Boolean(initial?.unit));
  const [currentStock, setCurrentStock] = useState(numberString(initial?.currentStock));
  const [monthlyProduction, setMonthlyProduction] = useState(
    numberString(initial?.monthlyProduction),
  );
  const [maxAnnualProduction, setMaxAnnualProduction] = useState(
    numberString(initial?.maxAnnualProduction),
  );
  const [minQuantity, setMinQuantity] = useState(numberString(initial?.minQuantity));
  const [maxQuantity, setMaxQuantity] = useState(numberString(initial?.maxQuantity));
  const [packagingTypes, setPackagingTypes] = useState<PackagingType[]>(
    initial?.packagingTypes ?? [],
  );
  const [packagingWeightsText, setPackagingWeightsText] = useState(
    (initial?.packagingWeights ?? []).join(', '),
  );
  const [palletSize, setPalletSize] = useState(initial?.palletSize ?? '');
  const [incoterms, setIncoterms] = useState<Incoterm[]>(initial?.incoterms ?? []);
  const [carriers, setCarriers] = useState<Carrier[]>(initial?.carriers ?? []);
  const [customDelivery, setCustomDelivery] = useState(initial?.customDelivery ?? '');
  const [nearestPort, setNearestPort] = useState(initial?.nearestPort ?? '');
  const [deliveryAvailable, setDeliveryAvailable] = useState(initial?.deliveryAvailable ?? false);
  const [leadTimeDays, setLeadTimeDays] = useState(numberString(initial?.leadTimeDays));
  const [priceFrom, setPriceFrom] = useState(numberString(initial?.priceFrom));
  const [priceCurrency, setPriceCurrency] = useState(
    initial?.priceCurrency ?? DEFAULT_PRODUCT_CURRENCY,
  );
  const [priceNegotiable, setPriceNegotiable] = useState(initial?.priceNegotiable ?? false);
  const [priceDependsOnVolume, setPriceDependsOnVolume] = useState(
    initial?.priceDependsOnVolume ?? false,
  );
  const [seasonMonths, setSeasonMonths] = useState<SeasonMonth[]>(
    (initial?.seasonMonths ?? []) as SeasonMonth[],
  );
  const [harvestStartAt, setHarvestStartAt] = useState(toDateInput(initial?.harvestStartAt));
  const [harvestEndAt, setHarvestEndAt] = useState(toDateInput(initial?.harvestEndAt));
  const [harvestStatus, setHarvestStatus] = useState<HarvestStatus | ''>(
    initial?.harvestStatus ?? '',
  );
  const [preorderEnabled, setPreorderEnabled] = useState(initial?.preorderEnabled ?? false);
  const [restockExpected, setRestockExpected] = useState(initial?.restockExpected ?? false);
  const [expectedAvailableAt, setExpectedAvailableAt] = useState(
    toDateInput(initial?.expectedAvailableAt),
  );
  const awaitsCategorySave = preorderAwaitsCategorySave({
    mode,
    savedCategory: initial?.category,
    category,
  });
  const preorderChecked = preorderEnabled && !awaitsCategorySave;
  const [stagedPhotos, setStagedPhotos] = useState<StagedPhoto[]>([]);
  const [coverClientId, setCoverClientId] = useState<string | null>(null);
  const [stagedVideo, setStagedVideo] = useState<StagedVideo | null>(null);
  const [createdProductId, setCreatedProductId] = useState<string | null>(null);
  const stagedPhotosRef = useRef(stagedPhotos);
  const coverClientIdRef = useRef(coverClientId);
  const stagedVideoRef = useRef(stagedVideo);
  const createdProductIdRef = useRef<string | null>(null);
  const createSessionRef = useRef({ productId: null as string | null, locked: false });
  useEffect(() => {
    stagedPhotosRef.current = stagedPhotos;
    coverClientIdRef.current = coverClientId;
    stagedVideoRef.current = stagedVideo;
  }, [stagedPhotos, coverClientId, stagedVideo]);

  function rememberCreatedProduct(id: string) {
    createdProductIdRef.current = id;
    setCreatedProductId(id);
  }

  function updateStagedPhotos(photos: StagedPhoto[], cover: string | null) {
    stagedPhotosRef.current = photos;
    coverClientIdRef.current = cover;
    setStagedPhotos(photos);
    setCoverClientId(cover);
  }

  function updateStagedVideo(video: StagedVideo | null) {
    stagedVideoRef.current = video;
    setStagedVideo(video);
  }

  async function deleteUploadedPhoto(photo: StagedPhoto): Promise<boolean> {
    const productId = createdProductIdRef.current;
    if (!productId || !photo.uploadedImageId) return true;
    try {
      const response = await fetch(`/api/products/${productId}/images/${photo.uploadedImageId}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        setError(t('images.deleteError'));
        return false;
      }
      return true;
    } catch {
      setError(t('images.deleteError'));
      return false;
    }
  }

  async function deleteUploadedVideo(video: StagedVideo): Promise<boolean> {
    const productId = createdProductIdRef.current;
    if (!productId || !video.uploadedVideoId) return true;
    try {
      const response = await fetch(`/api/products/${productId}/videos/${video.uploadedVideoId}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        setError(t('videos.deleteError'));
        return false;
      }
      return true;
    } catch {
      setError(t('videos.deleteError'));
      return false;
    }
  }

  const suggestedUnit = useMemo(() => defaultUnitForCategory(category) ?? '', [category]);
  const seasonality = categorySeasonality(category);
  const harvestStatusOptions = useMemo(() => {
    const allowed = harvestStatusesForCategory(category);
    return harvestStatus && !allowed.includes(harvestStatus)
      ? [harvestStatus, ...allowed]
      : allowed;
  }, [category, harvestStatus]);
  const publishedWithoutHarvestStatus = Boolean(initial?.isPublished && !initial.harvestStatus);
  // The create form has nothing stored yet to remind the seller about.
  const formPrompt = initial
    ? availabilityPrompt({
        category,
        harvestStatus,
        seasonMonths,
        harvestStartAt,
        harvestEndAt,
        forecastQuantity: initial.forecastQuantity,
        expectedAvailableAt,
      })
    : null;
  const harvestStatusUnavailable = harvestStatusUnavailableForCategory({ category, harvestStatus });
  const harvestStatusUnavailableText = harvestStatusUnavailable
    ? t('harvestStatusUnavailable', {
        status: th(`status.${harvestStatus as HarvestStatus}`),
        category: tc(`categories.${category}`),
      })
    : '';
  const packagingWeights = useMemo(() => commaValues(packagingWeightsText), [packagingWeightsText]);
  const qualityScore = useMemo(
    () =>
      computeProductQualityScore({
        title,
        category,
        variety,
        country,
        region: initial?.farm?.region,
        originPlace,
        description,
        imageCount: mode === 'create' ? stagedPhotos.length : (initial?.images.length ?? 0),
        imageKinds:
          mode === 'create'
            ? stagedPhotos.map(() => 'overview')
            : (initial?.images.map((image) => image.kind) ?? []),
        videoCount: mode === 'create' ? (stagedVideo ? 1 : 0) : (initial?.videos.length ?? 0),
        hasSeasonality:
          seasonality === 'harvest'
            ? seasonMonths.length > 0 || Boolean(harvestStartAt) || Boolean(harvestEndAt)
            : seasonality === 'planting' && seasonMonths.length > 0,
        currentStock: numberOrNull(currentStock),
        monthlyProduction: numberOrNull(monthlyProduction),
        maxAnnualProduction: numberOrNull(maxAnnualProduction),
        minQuantity: numberOrNull(minQuantity),
        maxQuantity: numberOrNull(maxQuantity),
        attributes: initial?.attributes ?? {},
        packagingTypes,
        packagingWeights,
        certificateCount: initial?.certificates.length ?? 0,
        approvedCertificateCount:
          initial?.certificates.filter((certificate) => certificate.reviewStatus === 'approved')
            .length ?? 0,
        incoterms: deliveryAvailable ? incoterms : [],
        carriers: deliveryAvailable ? carriers : [],
        nearestPort: deliveryAvailable ? nearestPort : '',
        leadTimeDays: deliveryAvailable ? numberOrNull(leadTimeDays) : null,
        priceFrom: numberOrNull(priceFrom),
        priceNegotiable,
        priceDependsOnVolume,
        farmFoundedYear: initial?.farm?.foundedYear,
        farmSizeHectares: initial?.farm?.farmSizeHectares,
        farmHistory: initial?.farm?.history,
        farmExportMarkets: initial?.farm?.exportMarkets,
      }),
    [
      carriers,
      category,
      country,
      currentStock,
      mode,
      stagedPhotos,
      stagedVideo,
      deliveryAvailable,
      description,
      incoterms,
      initial,
      harvestEndAt,
      harvestStartAt,
      leadTimeDays,
      maxAnnualProduction,
      maxQuantity,
      minQuantity,
      monthlyProduction,
      nearestPort,
      originPlace,
      packagingTypes,
      packagingWeights,
      priceDependsOnVolume,
      priceFrom,
      priceNegotiable,
      seasonMonths,
      seasonality,
      title,
      variety,
    ],
  );

  function setSeasonMonthsSorted(months: SeasonMonth[]) {
    setSeasonMonths([...months].sort((a, b) => a - b));
  }

  function selectAllMonths() {
    setSeasonMonths([...SEASON_MONTHS]);
  }

  function clearMonths() {
    setSeasonMonths([]);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || submitLock.current) {
      return;
    }
    submitLock.current = true;
    setPending(true);
    setError(null);
    setFieldIssues([]);
    setSuccess(null);

    const form = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const intent: SubmitIntent =
      submitter?.value === 'publish' || form.get('intent') === 'publish' ? 'publish' : 'save';
    setLastIntent(intent);
    const parsedMinQuantity = parseOptionalQuantity(form.get('minQuantity'));
    const parsedMaxQuantity = parseOptionalQuantity(form.get('maxQuantity'));
    const parsedCurrentStock = parseOptionalQuantity(form.get('currentStock'));
    const parsedMonthlyProduction = parseOptionalQuantity(form.get('monthlyProduction'));
    const parsedMaxAnnualProduction = parseOptionalQuantity(form.get('maxAnnualProduction'));
    const forecastQuantity = parseOptionalQuantity(form.get('forecastQuantity'));
    const parsedLeadTimeDays = parseOptionalQuantity(form.get('leadTimeDays'));
    const parsedPriceFrom = parseOptionalQuantity(form.get('priceFrom'));
    if (
      [
        parsedMinQuantity,
        parsedMaxQuantity,
        parsedCurrentStock,
        parsedMonthlyProduction,
        parsedMaxAnnualProduction,
        forecastQuantity,
        parsedLeadTimeDays,
        parsedPriceFrom,
      ].some(Number.isNaN)
    ) {
      setError(t('quantityInvalid'));
      submitLock.current = false;
      setPending(false);
      return;
    }
    if (
      parsedMinQuantity != null &&
      parsedMaxQuantity != null &&
      parsedMinQuantity > parsedMaxQuantity
    ) {
      setError(t('quantityRangeInvalid'));
      submitLock.current = false;
      setPending(false);
      return;
    }

    const parsedHarvestStartAt = String(form.get('harvestStartAt') ?? '').trim() || null;
    const parsedHarvestEndAt = String(form.get('harvestEndAt') ?? '').trim() || null;

    const nextListing = {
      title: title.trim(),
      category: category || null,
      unit: unit || null,
      priceFrom: parsedPriceFrom,
      priceCurrency,
      harvestStatus: harvestStatus || null,
    };
    if (
      harvestStatusCategoryConflict({
        next: nextListing,
        previous: initial
          ? { category: initial.category, harvestStatus: initial.harvestStatus }
          : undefined,
      })
    ) {
      setFieldIssues(['harvestStatus']);
      setError(harvestStatusUnavailableText);
      submitLock.current = false;
      setPending(false);
      return;
    }
    const listingIssues =
      intent === 'publish'
        ? listingRequirementIssues(nextListing).filter(
            (issue) => !(issue === 'harvestStatus' && publishedWithoutHarvestStatus),
          )
        : publishedListingIssues({
            nextPublished: Boolean(
              initial?.isPublished && initial?.moderationStatus === 'approved',
            ),
            next: nextListing,
            previousPublished: Boolean(initial?.isPublished),
            previous: initial
              ? {
                  title: initial.title,
                  category: initial.category,
                  unit: initial.unit,
                  priceFrom: initial.priceFrom,
                  priceCurrency: initial.priceCurrency,
                  harvestStatus: initial.harvestStatus,
                }
              : undefined,
          });
    const publishNeedsPhoto =
      intent === 'publish' &&
      publicationBlockedForMissingPhoto({
        nextPublished: true,
        previousPublished: Boolean(initial?.isPublished),
        photoCount:
          mode === 'create' ? stagedPhotosRef.current.length : (initial?.images.length ?? 0),
      });
    if (publishNeedsPhoto) {
      setError(t('photoRequiredToPublish'));
      submitLock.current = false;
      setPending(false);
      return;
    }
    if (listingIssues.length > 0) {
      setFieldIssues(listingIssues);
      setError(
        listingIssues
          .map((issue) =>
            issue === 'harvestStatus' && harvestStatusUnavailable
              ? harvestStatusUnavailableText
              : t(`listingErrors.${issue}`),
          )
          .join(' '),
      );
      submitLock.current = false;
      setPending(false);
      return;
    }

    const payload = {
      title: title.trim(),
      description: description.trim(),
      category: category || undefined,
      variety: variety.trim(),
      country: country.trim(),
      originPlace: originPlace.trim(),
      unit: unit || undefined,
      currentStock: parsedCurrentStock,
      monthlyProduction: parsedMonthlyProduction,
      maxAnnualProduction: parsedMaxAnnualProduction,
      minQuantity: parsedMinQuantity,
      maxQuantity: parsedMaxQuantity,
      // The form has no attribute fields; omitting them on edit keeps stored attributes.
      ...(mode === 'create' ? { attributes: {} } : {}),
      packagingTypes,
      packagingWeights,
      palletSize: palletSize.trim(),
      deliveryAvailable,
      incoterms: deliveryAvailable ? incoterms : [],
      carriers: deliveryAvailable ? carriers : [],
      customDelivery: deliveryAvailable ? customDelivery.trim() : '',
      nearestPort: deliveryAvailable ? nearestPort.trim() : '',
      leadTimeDays: deliveryAvailable ? parsedLeadTimeDays : null,
      priceFrom: parsedPriceFrom,
      priceCurrency,
      priceNegotiable,
      priceDependsOnVolume,
      // Fields the category does not offer are left out, so stored values stay untouched.
      ...(seasonality !== 'none' ? { seasonMonths } : {}),
      ...(seasonality === 'harvest'
        ? {
            harvestStartAt: parsedHarvestStartAt,
            harvestEndAt: parsedHarvestEndAt,
            forecastQuantity,
          }
        : {}),
      preorderEnabled: preorderChecked,
      ...expectedAvailabilityPayload({
        apiSupportsFields: Boolean(initial && 'expectedAvailableAt' in initial),
        showExpectedDate: seasonality !== 'harvest',
        restockExpected,
        expectedAvailableAt,
      }),
      harvestStatus: harvestStatus || null,
      isPublished:
        mode === 'create'
          ? false
          : intent === 'publish' ||
            Boolean(initial?.isPublished && initial?.moderationStatus === 'approved'),
    };

    let created = false;
    let keepLock = false;
    try {
      if (mode === 'create') {
        const result = await submitNewProduct(createSessionRef.current, {
          intent,
          payload,
          photos: stagedPhotosRef.current,
          coverClientId: coverClientIdRef.current,
          video: stagedVideoRef.current,
        });
        if (result.productId) rememberCreatedProduct(result.productId);
        updateStagedPhotos(result.photos, coverClientIdRef.current);
        updateStagedVideo(result.video);
        if (result.status === 'ignored') {
          keepLock = true;
          return;
        }
        if (result.status === 'photo-required') {
          setError(t('photoRequiredToPublish'));
          return;
        }
        if (result.status === 'request-failed' || result.status === 'missing-id') {
          setError(result.message ?? t('genericError'));
          return;
        }
        if (result.status === 'media-failed') {
          setError(t('stagedMediaError'));
          return;
        }
        const productId = result.productId;
        if (!productId) {
          setError(t('genericError'));
          return;
        }
        created = true;
        if (result.status === 'published') {
          router.push('/dashboard/products');
          return;
        }
        router.replace(`/dashboard/products/${productId}/edit`);
        return;
      }

      const response = await fetch(`/api/products/${initial?.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as {
        message?: string;
        id?: string;
        moderationStatus?: string;
      };
      if (!response.ok) {
        setError(data.message ?? t('genericError'));
        return;
      }

      if (intent === 'publish') {
        router.push('/dashboard/products');
        return;
      }

      setSuccess(t('savedDraftHint'));
      router.refresh();
    } catch {
      setError(t('genericError'));
    } finally {
      if (!created && !keepLock) {
        submitLock.current = false;
        setPending(false);
      }
    }
  }

  return (
    <div className="product-editor">
      <ProductQualityWidget score={qualityScore} compact />
      <form className="auth-form product-form" onSubmit={onSubmit}>
      <fieldset className="field-group product-form__section product-form__section--basics">
        <legend className="section-title">{t('formSections.basics')}</legend>
        <div className="field-row">
          <label className="field">
            <span>
              {t('title')}{' '}
              <span className="field__required" title={t('requiredToPublish')}>
                {t('requiredMark')}
              </span>
            </span>
            <input
              name="title"
              required
              minLength={2}
              aria-required="true"
              aria-invalid={fieldIssues.includes('title')}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label className="field">
            <span>
              {t('category')}{' '}
              <span className="field__required" title={t('requiredToPublish')}>
                {t('requiredMark')}
              </span>
            </span>
            <select
              name="category"
              aria-required="true"
              aria-invalid={fieldIssues.includes('category')}
              aria-describedby={categoryGuideId}
              value={category}
              onChange={(event) => {
                const nextCategory = event.target.value;
                setCategory(nextCategory);
                if (!unitTouched) setUnit(defaultUnitForCategory(nextCategory) ?? '');
              }}
            >
              <option value="">{t('categoryPlaceholder')}</option>
              <CategoryOptions
                current={category}
                categoryLabel={(id) => tc(`categories.${id}`)}
                groupLabel={(group) => tc(`categoryGroups.${group}`)}
                legacyGroupLabel={tc('legacyCategoryGroup')}
              />
            </select>
          </label>
        </div>
        <CategoryGuide id={categoryGuideId} category={category} />
        <div className="field-row">
          <label className="field">
            <span>
              {seasonality === 'harvest' ? th('statusLabel') : th('availabilityLabel')}{' '}
              <span className="field__required" title={t('requiredToPublish')}>
                {t('requiredMark')}
              </span>
            </span>
            <select
              id={HARVEST_STATUS_ID}
              aria-required="true"
              aria-invalid={fieldIssues.includes('harvestStatus')}
              aria-describedby={harvestHintId}
              value={harvestStatus}
              onChange={(event) => setHarvestStatus(event.target.value as HarvestStatus | '')}
            >
              <option value="">{th('statusUnset')}</option>
              {harvestStatusOptions.map((status) => (
                <option key={status} value={status}>
                  {th(`status.${status}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>
              {t('unit')}{' '}
              <span className="field__required" title={t('requiredToPublish')}>
                {t('requiredMark')}
              </span>
            </span>
            <select
              name="unit"
              aria-required="true"
              aria-invalid={fieldIssues.includes('unit')}
              value={unit}
              onChange={(event) => {
                setUnitTouched(true);
                setUnit(event.target.value);
              }}
            >
              <option value="">{t('noUnit')}</option>
              <UnitOptions
                category={category}
                unitLabel={(value) => t(`units.${value}`)}
                recommendedLabel={t('unitsRecommended')}
                otherLabel={t('unitsOther')}
                suggestedUnit={suggestedUnit}
                suggestedSuffix={t('unitSuggested')}
              />
            </select>
          </label>
        </div>
        <p
          className={harvestStatusUnavailable ? 'field-hint form-error' : 'field-hint'}
          id={harvestHintId}
        >
          {harvestStatusUnavailable
            ? harvestStatusUnavailableText
            : publishedWithoutHarvestStatus
            ? seasonality === 'harvest'
              ? th('statusMissingPrompt')
              : th('availabilityMissingPrompt')
            : th('statusRequiredHint')}
        </p>
        {formPrompt === 'confirmCultivation' || formPrompt === 'pastHarvestWindow' ? (
          <p className="field-hint field-hint--notice" data-prompt={formPrompt}>
            {th(`prompt.${formPrompt}`)}
          </p>
        ) : null}
        {category && seasonality === 'harvest' ? (
          <p className="field-hint">{th('growingGuidance')}</p>
        ) : null}
        <label className="field">
          <span>{t('variety')}</span>
          <input value={variety} onChange={(event) => setVariety(event.target.value)} />
        </label>
        <div className="field-row">
          <label className="field">
            <span>{t('country')}</span>
            <input value={country} onChange={(event) => setCountry(event.target.value)} />
          </label>
          <label className="field">
            <span>{t('originPlace')}</span>
            <OriginPlaceInput
              value={originPlace}
              country={country}
              onChange={setOriginPlace}
              placeholder={t('originPlacePlaceholder')}
            />
          </label>
        </div>
        <label className="field">
          <span>{t('description')}</span>
          <textarea
            rows={5}
            value={description}
            aria-describedby={descriptionNoticeId}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <p className="field-hint" id={descriptionNoticeId}>
          {t('descriptionContactNotice')}
        </p>
      </fieldset>

      {mode === 'create' ? (
        <div className="product-form__slot" onKeyDown={stopNestedEnterSubmit}>
          <ProductStagedMedia
            photos={stagedPhotos}
            coverClientId={coverClientId}
            video={stagedVideo}
            disabled={pending}
            onPhotosChange={updateStagedPhotos}
            onVideoChange={updateStagedVideo}
            onRemoveUploadedPhoto={deleteUploadedPhoto}
            onRemoveUploadedVideo={deleteUploadedVideo}
            onError={setError}
          />
        </div>
      ) : media ? (
        <div className="product-form__slot" onKeyDown={stopNestedEnterSubmit}>
          {media}
        </div>
      ) : null}

      <fieldset className="field-group product-form__section">
        <legend className="section-title">{t('formSections.priceAndVolume')}</legend>
        <h3 className="product-form__subheading">{t('sections.pricing')}</h3>
        <div className="field-row">
          <label className="field">
            <span>
              {t('priceFrom')}{' '}
              <span className="field__required" title={t('requiredToPublish')}>
                {t('requiredMark')}
              </span>
            </span>
            <input
              name="priceFrom"
              type="number"
              min={0.01}
              step="0.01"
              aria-required="true"
              aria-invalid={fieldIssues.includes('priceFrom')}
              value={priceFrom}
              onChange={(event) => setPriceFrom(event.target.value)}
            />
          </label>
          <label className="field">
            <span>
              {t('priceCurrency')}{' '}
              <span className="field__required" title={t('requiredToPublish')}>
                {t('requiredMark')}
              </span>
            </span>
            <select
              aria-required="true"
              aria-invalid={fieldIssues.includes('priceCurrency')}
              value={priceCurrency}
              onChange={(event) =>
                setPriceCurrency(event.target.value as (typeof PRICE_CURRENCIES)[number])
              }
            >
              {PRICE_CURRENCIES.map((currency) => (
                <option key={currency} value={currency}>
                  {currency}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="role-option">
          <input
            type="checkbox"
            checked={priceNegotiable}
            onChange={(event) => setPriceNegotiable(event.target.checked)}
          />
          <span>{t('priceNegotiable')}</span>
        </label>
        <label className="role-option">
          <input
            type="checkbox"
            checked={priceDependsOnVolume}
            onChange={(event) => setPriceDependsOnVolume(event.target.checked)}
          />
          <span>{t('priceDependsOnVolume')}</span>
        </label>
        <h3 className="product-form__subheading">{t('sections.volume')}</h3>
        <label className="field">
          <span>{t('unit')}</span>
          <input
            value={
              unit
                ? t(`units.${unit as ProductUnit}`)
                : suggestedUnit
                  ? t(`units.${suggestedUnit as ProductUnit}`)
                  : t('noUnit')
            }
            readOnly
            tabIndex={-1}
            aria-readonly="true"
          />
        </label>
        <p className="field-hint">{t('volumeUnitHint')}</p>
        <div className="field-row">
          {[
            ['currentStock', currentStock, setCurrentStock],
            ['monthlyProduction', monthlyProduction, setMonthlyProduction],
            ['maxAnnualProduction', maxAnnualProduction, setMaxAnnualProduction],
            ['minQuantity', minQuantity, setMinQuantity],
            ['maxQuantity', maxQuantity, setMaxQuantity],
          ].map(([name, value, setter]) => (
            <label className="field" key={String(name)}>
              <span>{t(String(name))}</span>
              <div className="field-with-suffix">
                <input
                  name={String(name)}
                  type="number"
                  min={0.01}
                  step="0.01"
                  inputMode="decimal"
                  value={String(value)}
                  onChange={(event) => (setter as (next: string) => void)(event.target.value)}
                />
                <span className="field-with-suffix__unit" aria-hidden={!(unit || suggestedUnit)}>
                  {unit
                    ? t(`units.${unit as ProductUnit}`)
                    : suggestedUnit
                      ? t(`units.${suggestedUnit as ProductUnit}`)
                      : '—'}
                </span>
              </div>
            </label>
          ))}
        </div>
        <p className="field-hint">
          {t('quantityHint', {
            unit: unit
              ? t(`units.${unit as ProductUnit}`)
              : suggestedUnit
                ? t(`units.${suggestedUnit as ProductUnit}`)
                : t('noUnit'),
          })}
        </p>
      </fieldset>

      <fieldset className="field-group product-form__section">
        <legend className="section-title">{t('sections.packaging')}</legend>
        <div className="chip-grid">
          {PACKAGING_TYPES.map((value) => (
            <label key={value} className="check-row check-row--chip">
              <input
                type="checkbox"
                checked={packagingTypes.includes(value)}
                onChange={() => setPackagingTypes((current) => toggleValue(current, value))}
              />
              <span>{t(`packagingTypes.${value}`)}</span>
            </label>
          ))}
        </div>
        <label className="field">
          <span>{t('packagingWeights')}</span>
          <input
            value={packagingWeightsText}
            onChange={(event) => setPackagingWeightsText(event.target.value)}
            placeholder={t('packagingWeightsPlaceholder')}
          />
        </label>
        <div className="product-form__quick-values">
          {['5', '10', '15'].map((weight) => {
            const weightLabel = t('packagingWeightQuick', { value: weight });
            return (
              <button
                key={weight}
                type="button"
                className="button button--ghost product-form__quick-button"
                onClick={() =>
                  setPackagingWeightsText((current) =>
                    [...new Set([...commaValues(current), weightLabel])].join(', '),
                  )
                }
              >
                + {weightLabel}
              </button>
            );
          })}
        </div>
        <label className="field">
          <span>{t('palletSize')}</span>
          <input value={palletSize} onChange={(event) => setPalletSize(event.target.value)} />
        </label>
      </fieldset>

      <fieldset className="field-group product-form__section">
        <legend className="section-title">{t('sections.logistics')}</legend>
        <label className="role-option">
          <input
            type="checkbox"
            checked={deliveryAvailable}
            onChange={(event) => setDeliveryAvailable(event.target.checked)}
          />
          <span>{t('deliveryAvailable')}</span>
        </label>
        {deliveryAvailable ? (
          <>
            <MultiSelectDropdown
              label={t('incoterms')}
              options={INCOTERMS.map((value) => ({ value, label: value }))}
              values={incoterms}
              onChange={setIncoterms}
              placeholder={t('multiSelectPlaceholder')}
              selectedSummary={
                incoterms.length
                  ? t('multiSelectSelected', { count: incoterms.length, values: incoterms.join(', ') })
                  : t('multiSelectPlaceholder')
              }
            />
            <MultiSelectDropdown
              label={t('carriers')}
              options={CARRIERS.map((value) => ({
                value,
                label: value === 'other' ? t('other') : value,
              }))}
              values={carriers}
              onChange={setCarriers}
              placeholder={t('multiSelectPlaceholder')}
              selectedSummary={
                carriers.length
                  ? t('multiSelectSelected', {
                      count: carriers.length,
                      values: carriers
                        .map((value) => (value === 'other' ? t('other') : value))
                        .join(', '),
                    })
                  : t('multiSelectPlaceholder')
              }
            />
            <div className="field-row">
              <label className="field">
                <span>{t('nearestPort')}</span>
                <input
                  value={nearestPort}
                  onChange={(event) => setNearestPort(event.target.value)}
                />
              </label>
              <label className="field">
                <span>{t('leadTimeDays')}</span>
                <input
                  name="leadTimeDays"
                  type="number"
                  min={0}
                  max={365}
                  step={1}
                  value={leadTimeDays}
                  onChange={(event) => setLeadTimeDays(event.target.value)}
                />
              </label>
            </div>
            <label className="field">
              <span>{t('customDelivery')}</span>
              <textarea
                rows={3}
                value={customDelivery}
                onChange={(event) => setCustomDelivery(event.target.value)}
              />
            </label>
          </>
        ) : null}
      </fieldset>

      {mode === 'edit' ? <HarvestAvailabilityFocus /> : null}
      {seasonality !== 'none' ? (
        <fieldset id={HARVEST_PLANNING_ID} className="field-group harvest-form product-form__section">
          <legend className="section-title">
            {seasonality === 'planting' ? th('plantingTitle') : th('formTitle')}
          </legend>
          <p className="page__subtitle">
            {seasonality === 'planting' ? th('plantingFormSubtitle') : th('formSubtitle')}
          </p>

          <div className="season-months">
            <MultiSelectDropdown
              label={seasonality === 'planting' ? th('plantingSeason') : th('seasonality')}
              options={SEASON_MONTHS.map((month) => ({
                value: month,
                label: th(`months.${month}`),
              }))}
              values={seasonMonths}
              onChange={setSeasonMonthsSorted}
              placeholder={t('multiSelectPlaceholder')}
              selectedSummary={
                seasonMonths.length
                  ? t('multiSelectSelected', {
                      count: seasonMonths.length,
                      values: seasonMonths.map((month) => th(`months.${month}`)).join(', '),
                    })
                  : t('multiSelectPlaceholder')
              }
            />
            <div className="season-months__actions">
              <button
                type="button"
                className="button button--ghost product-form__quick-button"
                onClick={selectAllMonths}
              >
                {th('selectAllMonths')}
              </button>
              <button
                type="button"
                className="button button--ghost product-form__quick-button"
                onClick={clearMonths}
                disabled={seasonMonths.length === 0}
              >
                {th('clearMonths')}
              </button>
            </div>
          </div>

          {seasonality === 'harvest' ? (
            <>
              <div className="field-row">
                <label className="field">
                  <span>{th('startDate')}</span>
                  <input
                    name="harvestStartAt"
                    type="date"
                    value={harvestStartAt}
                    onChange={(event) => setHarvestStartAt(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>{th('endDate')}</span>
                  <input
                    name="harvestEndAt"
                    type="date"
                    value={harvestEndAt}
                    onChange={(event) => setHarvestEndAt(event.target.value)}
                  />
                </label>
              </div>

              <label className="field">
                <span>{th('forecast')}</span>
                <div className="field-with-suffix">
                  <input
                    name="forecastQuantity"
                    type="number"
                    min={0.01}
                    step="0.01"
                    inputMode="decimal"
                    placeholder={th('forecastPlaceholder')}
                    defaultValue={initial?.forecastQuantity ?? ''}
                  />
                  <span className="field-with-suffix__unit" aria-hidden={!(unit || suggestedUnit)}>
                    {unit
                      ? t(`units.${unit as ProductUnit}`)
                      : suggestedUnit
                        ? t(`units.${suggestedUnit as ProductUnit}`)
                        : '—'}
                  </span>
                </div>
                <p className="field-hint">
                  {th('forecastUnitHint', {
                    unit: unit
                      ? t(`units.${unit as ProductUnit}`)
                      : suggestedUnit
                        ? t(`units.${suggestedUnit as ProductUnit}`)
                        : t('noUnit'),
                  })}
                </p>
              </label>
            </>
          ) : null}
        </fieldset>
      ) : null}

      <fieldset id={PREORDER_SECTION_ID} className="field-group product-form__section">
        <legend className="section-title">{th('preorderSection')}</legend>
        <label className="role-option">
          <input
            type="checkbox"
            checked={preorderChecked}
            disabled={awaitsCategorySave}
            onChange={(event) => setPreorderEnabled(event.target.checked)}
          />
          <span>{th('preorderAccept')}</span>
        </label>
        <p className="field-hint">
          {awaitsCategorySave ? th('preorderSaveCategoryFirst') : th('preorderHint')}
        </p>
        {seasonality !== 'harvest' ? (
          <label className="field">
            <span>{th(expectedDateLabelKey(category))}</span>
            <input
              name="expectedAvailableAt"
              type="date"
              value={expectedAvailableAt}
              onChange={(event) => setExpectedAvailableAt(event.target.value)}
            />
            <span className="field-hint">{th('expectedDateHint')}</span>
            {formPrompt === 'pastExpectedDate' ? (
              <span className="field-hint field-hint--notice" data-prompt={formPrompt}>
                {th('prompt.pastExpectedDate')}
              </span>
            ) : null}
          </label>
        ) : null}
        <label className="role-option">
          <input
            type="checkbox"
            name="restockExpected"
            checked={restockExpected}
            onChange={(event) => setRestockExpected(event.target.checked)}
          />
          <span>{th('restockExpectedLabel')}</span>
        </label>
      </fieldset>

      {certificates ? (
        <div className="product-form__slot" onKeyDown={stopNestedEnterSubmit}>
          {certificates}
        </div>
      ) : null}

      {initial?.moderationStatus ? (
        <p className="product-list__meta">
          {t('moderationLabel')}: {t(`moderation.${initial.moderationStatus}`)}
          {initial.moderationNote ? ` — ${initial.moderationNote}` : ''}
        </p>
      ) : null}
      {success ? <p className="form-success">{success}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}
      <div className="product-form__actions">
        {initial?.id ? (
          <Link className="button button--ghost" href={`/products/${initial.id}`}>
            {t('preview')}
          </Link>
        ) : null}
        <button
          className="button button--ghost"
          type="submit"
          name="intent"
          value="save"
          disabled={pending}
        >
          {pending && lastIntent === 'save' ? t('pleaseWait') : t('saveSubmit')}
        </button>
        <button
          className="button button--primary"
          type="submit"
          name="intent"
          value="publish"
          disabled={
            pending ||
            publicationBlockedForMissingPhoto({
              nextPublished: true,
              previousPublished: Boolean(initial?.isPublished),
              photoCount: mode === 'create' ? stagedPhotos.length : (initial?.images.length ?? 0),
            })
          }
        >
          {pending && lastIntent === 'publish' ? t('pleaseWait') : t('publish')}
        </button>
      </div>
      {publicationBlockedForMissingPhoto({
        nextPublished: true,
        previousPublished: Boolean(initial?.isPublished),
        photoCount: mode === 'create' ? stagedPhotos.length : (initial?.images.length ?? 0),
      }) ? (
        <p className="field-hint">{t('photoRequiredToPublish')}</p>
      ) : null}
      {mode === 'create' && createdProductId && error ? (
        <p className="field-hint">
          <Link href={`/dashboard/products/${createdProductId}/edit`}>{t('continueDraft')}</Link>
        </p>
      ) : null}
      <p className="field-hint">
        {seasonality === 'harvest' ? t('listingRequiredHint') : t('listingRequiredHintSupply')}
      </p>
      <p className="field-hint">
        {initial?.moderationStatus === 'approved' && initial?.isPublished
          ? t('publishLiveHint')
          : t('publishHint')}
      </p>
      </form>
    </div>
  );
}
