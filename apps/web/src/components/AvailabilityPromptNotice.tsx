'use client';

import type { AvailabilityPrompt } from '@agrobridge/shared';
import { useTranslations } from 'next-intl';
import { useSyncExternalStore } from 'react';
import {
  dismissAvailabilityPrompt,
  isAvailabilityPromptDismissed,
  subscribeToPromptDismissals,
} from '@/lib/availability-prompt-dismissal';

type Props = {
  productId: string;
  prompt: AvailabilityPrompt;
};

export function AvailabilityPromptNotice({ productId, prompt }: Props) {
  const th = useTranslations('harvest');
  const tl = useTranslations('legal');
  const dismissed = useSyncExternalStore(
    subscribeToPromptDismissals,
    () => isAvailabilityPromptDismissed(productId, prompt),
    () => false,
  );
  if (dismissed) return null;

  return (
    <div className="availability-prompt" role="note" data-prompt={prompt}>
      <p>{th(`prompt.${prompt}`)}</p>
      <button
        type="button"
        className="availability-prompt__dismiss"
        aria-label={tl('close')}
        onClick={() => dismissAvailabilityPrompt(productId, prompt)}
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
