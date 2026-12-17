import type { AvailabilityPrompt } from '@agrobridge/shared';

const CHANGE_EVENT = 'agrobridge:availability-prompt-dismissed';

export function availabilityPromptStorageKey(productId: string, prompt: AvailabilityPrompt) {
  return `agrobridge:availability-prompt:${productId}:${prompt}`;
}

export function isAvailabilityPromptDismissed(
  productId: string,
  prompt: AvailabilityPrompt,
): boolean {
  try {
    return window.localStorage.getItem(availabilityPromptStorageKey(productId, prompt)) === '1';
  } catch {
    return false;
  }
}

/** Dismissal is per browser; a different prompt for the same listing still shows. */
export function dismissAvailabilityPrompt(productId: string, prompt: AvailabilityPrompt) {
  try {
    window.localStorage.setItem(availabilityPromptStorageKey(productId, prompt), '1');
  } catch {
    // Private mode or full storage: the notice simply stays visible.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeToPromptDismissals(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}
