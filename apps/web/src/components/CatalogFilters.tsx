'use client';

import {
  GEORGIA_REGIONS,
  categorySeasonality,
  harvestStatusesForCategory,
} from '@agrobridge/shared';
import { useTranslations } from 'next-intl';
import { CategoryOptions } from '@/components/CategoryOptions';
import { useRouter } from '@/i18n/navigation';
import { FormEvent, useState } from 'react';

type Props = {
  initialQ?: string;
  initialCategory?: string;
  initialRegion?: string;
  initialHarvestStatus?: string;
  initialPreorder?: boolean;
  initialInSeason?: boolean;
  /**
   * When set, the category control is hidden and results stay on `resultsPath`.
   * The generic catalog omits both props and still navigates to `/catalog`.
   */
  lockedCategory?: string;
  resultsPath?: string;
};

export function CatalogFilters({
  initialQ = '',
  initialCategory = '',
  initialRegion = '',
  initialHarvestStatus = '',
  initialPreorder = false,
  initialInSeason = false,
  lockedCategory,
  resultsPath = '/catalog',
}: Props) {
  const t = useTranslations('catalog');
  const th = useTranslations('harvest');
  const tr = useTranslations();
  const router = useRouter();
  const [q, setQ] = useState(initialQ);
  const [category, setCategory] = useState(initialCategory);
  const [region, setRegion] = useState(initialRegion);
  const [harvestStatus, setHarvestStatus] = useState(initialHarvestStatus);
  const [preorder, setPreorder] = useState(initialPreorder);
  const [inSeason, setInSeason] = useState(initialInSeason);
  const [appliedFilters, setAppliedFilters] = useState({
    initialQ,
    initialCategory,
    initialRegion,
    initialHarvestStatus,
    initialPreorder,
    initialInSeason,
  });

  if (
    appliedFilters.initialQ !== initialQ ||
    appliedFilters.initialCategory !== initialCategory ||
    appliedFilters.initialRegion !== initialRegion ||
    appliedFilters.initialHarvestStatus !== initialHarvestStatus ||
    appliedFilters.initialPreorder !== initialPreorder ||
    appliedFilters.initialInSeason !== initialInSeason
  ) {
    setAppliedFilters({
      initialQ,
      initialCategory,
      initialRegion,
      initialHarvestStatus,
      initialPreorder,
      initialInSeason,
    });
    setQ(initialQ);
    setCategory(initialCategory);
    setRegion(initialRegion);
    setHarvestStatus(initialHarvestStatus);
    setPreorder(initialPreorder);
    setInSeason(initialInSeason);
  }

  const activeCategory = lockedCategory ?? category;
  const seasonality = categorySeasonality(activeCategory);
  const supply = seasonality !== 'harvest';
  const statusOptions = harvestStatusesForCategory(activeCategory);
  const statusValue = statusOptions.some((status) => status === harvestStatus) ? harvestStatus : '';

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const params = new URLSearchParams();
    const search = q.trim();
    if (search) params.set('q', search);
    if (!lockedCategory && category.trim()) params.set('category', category.trim());
    if (region.trim()) params.set('region', region.trim());
    if (statusValue) params.set('harvestStatus', statusValue);
    if (preorder) params.set('preorder', 'true');
    if (inSeason && seasonality !== 'none') params.set('inSeason', 'true');
    const query = params.toString();
    const path = lockedCategory ? resultsPath : '/catalog';
    router.push(query ? `${path}?${query}` : path);
  }

  return (
    <form className="catalog-filters" onSubmit={onSubmit}>
      <label className="field">
        <span>{t('search')}</span>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          name="q"
          type="search"
          placeholder={t('searchPlaceholder')}
          autoComplete="off"
        />
      </label>
      {lockedCategory ? null : (
        <label className="field">
          <span>
            {t('category')} <span className="field__optional">{t('optional')}</span>
          </span>
          <select value={category} onChange={(e) => setCategory(e.target.value)} name="category">
            <option value="">{t('allCategories')}</option>
            <CategoryOptions
              current={category}
              categoryLabel={(id) => t(`categories.${id}`)}
              groupLabel={(group) => t(`categoryGroups.${group}`)}
              legacyGroupLabel={t('legacyCategoryGroup')}
            />
          </select>
        </label>
      )}
      <label className="field">
        <span>
          {t('region')} <span className="field__optional">{t('optional')}</span>
        </span>
        <select value={region} onChange={(e) => setRegion(e.target.value)} name="region">
          <option value="">{t('allRegions')}</option>
          {GEORGIA_REGIONS.map((value) => (
            <option key={value} value={value}>
              {tr(`regions.${value}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>
          {supply ? th('availabilityLabel') : th('statusLabel')}{' '}
          <span className="field__optional">{t('optional')}</span>
        </span>
        <select
          value={statusValue}
          onChange={(e) => setHarvestStatus(e.target.value)}
          name="harvestStatus"
        >
          <option value="">{supply ? th('allAvailability') : th('allStatuses')}</option>
          {statusOptions.map((status) => (
            <option key={status} value={status}>
              {th(`status.${status}`)}
            </option>
          ))}
        </select>
      </label>
      {seasonality !== 'none' ? (
        <label className="check-row">
          <input
            type="checkbox"
            checked={inSeason}
            onChange={(e) => setInSeason(e.target.checked)}
          />
          <span>
            {seasonality === 'planting' ? th('filterInPlantingSeason') : th('filterInSeason')}
          </span>
        </label>
      ) : null}
      <label className="check-row">
        <input
          type="checkbox"
          checked={preorder}
          onChange={(e) => setPreorder(e.target.checked)}
        />
        <span>{th('filterPreorder')}</span>
      </label>
      <button className="button button--primary" type="submit">
        {t('applyFilters')}
      </button>
    </form>
  );
}
