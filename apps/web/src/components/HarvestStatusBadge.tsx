import type { HarvestStatus } from '@agrobridge/shared';
import { useLocale, useTranslations } from 'next-intl';
import { availabilityBadgeParts, hasAvailabilityBadges } from '@/lib/availability-badges';
import { formatCabinetDate } from '@/lib/quote-card-presentation';

type Props = {
  status: HarvestStatus | null | undefined;
  preorderEnabled?: boolean;
  category?: string | null;
  restockExpected?: boolean | null;
  expectedAvailableAt?: string | null;
  className?: string;
};

const ICON_PATHS: Record<HarvestStatus | 'preorder' | 'restock', string> = {
  available: 'M3.5 8.5l3 3 6-7',
  limited: 'M8 2.5a5.5 5.5 0 1 0 0 11V2.5z M8 2.5a5.5 5.5 0 1 1 0 11',
  growing:
    'M8 14V7 M8 9c0-3 2-4.5 5-4.5 0 3-2 4.5-5 4.5z M8 7.5C8 5 6.5 3.5 3.5 3.5 3.5 6 5 7.5 8 7.5z',
  soldOut: 'M4 4l8 8 M12 4l-8 8',
  preorder: 'M3 4.5h10v8.5H3z M3 7h10 M5.5 2.5v3 M10.5 2.5v3',
  restock: 'M13 8a5 5 0 1 1-1.5-3.5 M13 2.5v2.5h-2.5',
};

function BadgeIcon({ name }: { name: keyof typeof ICON_PATHS }) {
  return (
    <svg
      className="harvest-badge__icon"
      viewBox="0 0 16 16"
      width="12"
      height="12"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={ICON_PATHS[name]}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function HarvestStatusBadge({
  status,
  preorderEnabled = false,
  category = null,
  restockExpected = false,
  expectedAvailableAt = null,
  className = '',
}: Props) {
  const t = useTranslations('harvest');
  const locale = useLocale();
  const parts = availabilityBadgeParts({
    status,
    category,
    preorderEnabled,
    restockExpected,
    expectedAvailableAt,
  });
  if (!hasAvailabilityBadges(parts)) return null;

  const withDate = (label: string, expectedAt: string | null) => (
    <span className="harvest-badge__text">
      {label}
      {expectedAt ? (
        // Server and browser ICU data can differ for some locales (ka).
        <span suppressHydrationWarning>
          {` · ${t('expectedFrom', { date: formatCabinetDate(expectedAt, locale) })}`}
        </span>
      ) : null}
    </span>
  );

  return (
    <span className={`harvest-badges ${className}`.trim()}>
      {parts.status ? (
        <span className={`harvest-badge harvest-badge--${parts.status}`}>
          <BadgeIcon name={parts.status} />
          {t(`status.${parts.status}`)}
        </span>
      ) : null}
      {parts.preorder ? (
        <span className="harvest-badges__line">
          <span className="harvest-badge harvest-badge--preorder">
            <BadgeIcon name="preorder" />
            {withDate(t(parts.preorder.labelKey), parts.preorder.expectedAt)}
          </span>
        </span>
      ) : null}
      {parts.restock ? (
        <span className="harvest-badges__line harvest-restock">
          <BadgeIcon name="restock" />
          {withDate(t(parts.restock.labelKey), parts.restock.expectedAt)}
        </span>
      ) : null}
    </span>
  );
}
