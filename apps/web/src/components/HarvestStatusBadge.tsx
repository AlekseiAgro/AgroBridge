'use client';

import { preorderLabelKey, type HarvestStatus } from '@agrobridge/shared';
import { useTranslations } from 'next-intl';

type Props = {
  status: HarvestStatus | null | undefined;
  preorderEnabled?: boolean;
  category?: string | null;
  className?: string;
};

export function HarvestStatusBadge({
  status,
  preorderEnabled = false,
  category = null,
  className = '',
}: Props) {
  const t = useTranslations('harvest');
  if (!status && !preorderEnabled) return null;

  return (
    <span className={`harvest-badges ${className}`.trim()}>
      {status ? (
        <span className={`harvest-badge harvest-badge--${status}`}>{t(`status.${status}`)}</span>
      ) : null}
      {preorderEnabled ? (
        <span className="harvest-badge harvest-badge--preorder">
          {t(preorderLabelKey(category))}
        </span>
      ) : null}
    </span>
  );
}
