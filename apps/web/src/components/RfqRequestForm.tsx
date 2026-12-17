'use client';

import { PRODUCT_UNITS } from '@agrobridge/shared';
import { useTranslations } from 'next-intl';
import { FormEvent, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { buildRfqRequestPayload, type QuoteRequestMode } from '@/lib/quote-request-mode';

type Props = {
  productId: string;
  defaultUnit?: string | null;
  mode: Exclude<QuoteRequestMode, 'blocked'>;
  preorderRequestsSupported: boolean;
  supply?: boolean;
};

export function RfqRequestForm({
  productId,
  defaultUnit,
  mode,
  preorderRequestsSupported,
  supply = false,
}: Props) {
  const t = useTranslations('rfq');
  const tp = useTranslations('product');
  const th = useTranslations('harvest');
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [futureSupplyChosen, setFutureSupplyChosen] = useState(false);
  const preorder = mode === 'future' || (mode === 'choice' && futureSupplyChosen);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);

    const form = new FormData(event.currentTarget);
    const payload = buildRfqRequestPayload({
      productId,
      quantity: String(form.get('quantity') ?? ''),
      unit: String(form.get('unit') ?? '') || undefined,
      message: String(form.get('message') ?? '').trim(),
      mode,
      futureSupplyChosen,
      preorderRequestsSupported,
      legacyPreorderPrefix: th(supply ? 'supplyPreorderMessagePrefix' : 'preorderMessagePrefix'),
    });

    try {
      const response = await fetch('/api/rfqs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as { message?: string; id?: string };
      if (!response.ok) {
        setError(
          response.status === 409 && payload.isPreorder
            ? t('preorderClosed')
            : (data.message ?? t('genericError')),
        );
        return;
      }
      router.push(`/dashboard/rfqs/${data.id}`);
      router.refresh();
    } catch {
      setError(t('genericError'));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={onSubmit}>
      <h2 className="section-title">
        {mode === 'future' ? th('preorderRequestTitle') : t('requestTitle')}
      </h2>
      <p className="page__subtitle">
        {mode === 'future'
          ? th(supply ? 'supplyPreorderRequestSubtitle' : 'preorderRequestSubtitle')
          : t('requestSubtitle')}
      </p>
      {mode === 'choice' ? (
        <div className="field" role="radiogroup" aria-label={th('preorderSection')}>
          <label className="check-row">
            <input
              type="radio"
              name="supplyTiming"
              value="current"
              checked={!futureSupplyChosen}
              onChange={() => setFutureSupplyChosen(false)}
            />
            <span>{th('quoteChoiceCurrent')}</span>
          </label>
          <label className="check-row">
            <input
              type="radio"
              name="supplyTiming"
              value="future"
              checked={futureSupplyChosen}
              onChange={() => setFutureSupplyChosen(true)}
            />
            <span>{th('quoteChoiceFuture')}</span>
          </label>
        </div>
      ) : null}
      {mode === 'future' ? (
        <p className="field-hint" data-testid="future-supply-note">
          {th('futureSupplyNote')}
        </p>
      ) : null}
      <label className="field">
        <span>{t('quantity')}</span>
        <input name="quantity" required minLength={1} placeholder="500" />
      </label>
      <label className="field">
        <span>{t('unit')}</span>
        <select name="unit" defaultValue={defaultUnit ?? ''}>
          <option value="">{tp('noUnit')}</option>
          {PRODUCT_UNITS.map((unit) => (
            <option key={unit} value={unit}>
              {tp(`units.${unit}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>{t('message')}</span>
        <textarea name="message" rows={4} placeholder={t('messagePlaceholder')} />
      </label>
      {error ? <p className="form-error">{error}</p> : null}
      <button
        className="button button--primary"
        type="submit"
        disabled={pending}
        data-preorder={preorder ? 'true' : 'false'}
      >
        {pending ? t('pleaseWait') : t('submitRequest')}
      </button>
    </form>
  );
}
