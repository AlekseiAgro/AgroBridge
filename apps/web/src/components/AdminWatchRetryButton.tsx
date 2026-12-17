'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useRouter } from '@/i18n/navigation';

export function AdminWatchRetryButton({ watchId }: { watchId: string }) {
  const t = useTranslations('admin');
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [used, setUsed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function retry() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/harvest-watch-delivery/${encodeURIComponent(watchId)}/retry`,
        { method: 'POST' },
      );
      const data = (await response.json()) as { message?: string };
      if (!response.ok) {
        setError(data.message ?? t('genericError'));
        return;
      }
      setUsed(true);
      router.refresh();
    } catch {
      setError(t('genericError'));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="product-list__actions">
      <button
        type="button"
        className="button button--ghost"
        disabled={pending || used}
        onClick={() => {
          void retry();
        }}
      >
        {pending ? t('pleaseWait') : t('notifications.retryOnce')}
      </button>
      {error ? <p className="form-error">{error}</p> : null}
    </div>
  );
}
