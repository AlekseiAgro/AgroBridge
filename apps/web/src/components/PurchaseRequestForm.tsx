'use client';

import { defaultUnitForCategory } from '@agrobridge/shared';
import { useTranslations } from 'next-intl';
import { FormEvent, useState } from 'react';
import { CategoryOptions } from '@/components/CategoryOptions';
import { UnitOptions } from '@/components/UnitOptions';
import { useRouter } from '@/i18n/navigation';

export function PurchaseRequestForm() {
  const t = useTranslations('purchaseRequests');
  const tc = useTranslations('catalog');
  const tp = useTranslations('product');
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [category, setCategory] = useState('');
  const [unit, setUnit] = useState('');
  const [unitTouched, setUnitTouched] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);

    const form = new FormData(event.currentTarget);
    const payload = {
      title: String(form.get('title') ?? ''),
      category: String(form.get('category') ?? ''),
      quantity: String(form.get('quantity') ?? ''),
      unit: String(form.get('unit') ?? '') || undefined,
      variety: String(form.get('variety') ?? '') || undefined,
      packaging: String(form.get('packaging') ?? '') || undefined,
      destinationCountry: String(form.get('destinationCountry') ?? '') || undefined,
      message: String(form.get('message') ?? '') || undefined,
    };

    try {
      const response = await fetch('/api/purchase-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as { message?: string; id?: string };
      if (!response.ok || !data.id) {
        setError(data.message ?? t('genericError'));
        return;
      }
      router.push(`/requests/${data.id}`);
      router.refresh();
    } catch {
      setError(t('genericError'));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={onSubmit}>
      <label className="field">
        <span>{t('titleField')}</span>
        <input name="title" required maxLength={160} placeholder={t('titlePlaceholder')} />
      </label>

      <label className="field">
        <span>{t('category')}</span>
        <select
          name="category"
          value={category}
          onChange={(event) => {
            const nextCategory = event.target.value;
            setCategory(nextCategory);
            if (!unitTouched) setUnit(defaultUnitForCategory(nextCategory) ?? '');
          }}
          required
        >
          <option value="" disabled>
            {tp('categoryPlaceholder')}
          </option>
          <CategoryOptions
            current={category}
            categoryLabel={(id) => tc(`categories.${id}`)}
            groupLabel={(group) => tc(`categoryGroups.${group}`)}
            legacyGroupLabel={tc('legacyCategoryGroup')}
          />
        </select>
      </label>

      <div className="field-row">
        <label className="field">
          <span>{t('quantity')}</span>
          <input name="quantity" required maxLength={60} placeholder={t('quantityPlaceholder')} />
        </label>
        <label className="field">
          <span>{t('unit')}</span>
          <select
            name="unit"
            value={unit}
            onChange={(event) => {
              setUnitTouched(true);
              setUnit(event.target.value);
            }}
          >
            <option value="">{tp('noUnit')}</option>
            <UnitOptions
              category={category}
              unitLabel={(value) => tp(`units.${value}`)}
              recommendedLabel={tp('unitsRecommended')}
              otherLabel={tp('unitsOther')}
            />
          </select>
        </label>
      </div>

      <label className="field">
        <span>
          {t('variety')} <span className="field__optional">{t('optional')}</span>
        </span>
        <input name="variety" maxLength={120} placeholder={t('varietyPlaceholder')} />
      </label>

      <label className="field">
        <span>
          {t('packaging')} <span className="field__optional">{t('optional')}</span>
        </span>
        <input name="packaging" maxLength={160} placeholder={t('packagingPlaceholder')} />
      </label>

      <label className="field">
        <span>
          {t('destinationCountry')} <span className="field__optional">{t('optional')}</span>
        </span>
        <input
          name="destinationCountry"
          maxLength={120}
          placeholder={t('destinationCountryPlaceholder')}
        />
      </label>

      <label className="field">
        <span>
          {t('message')} <span className="field__optional">{t('optional')}</span>
        </span>
        <textarea name="message" rows={4} maxLength={2000} placeholder={t('messagePlaceholder')} />
      </label>

      {error ? <p className="form-error">{error}</p> : null}
      <button className="button button--primary" type="submit" disabled={pending}>
        {pending ? t('pleaseWait') : t('submit')}
      </button>
    </form>
  );
}
