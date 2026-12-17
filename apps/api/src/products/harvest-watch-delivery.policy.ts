import type { WatchEventType } from '@agrobridge/shared';

export const WATCH_DEBOUNCE_MS = 5 * 60_000;
/** Delay before attempt 2 and attempt 3. */
export const WATCH_RETRY_DELAYS_MS = [15 * 60_000, 2 * 60 * 60_000] as const;
export const WATCH_RETRY_JITTER = 0.1;
export const WATCH_MAX_AUTOMATIC_ATTEMPTS = 3;
export const WATCH_SENDING_LEASE_MS = 10 * 60_000;
export const WATCH_SWEEP_INTERVAL_MS = 60_000;
export const WATCH_SWEEP_BATCH = 20;
/**
 * SMTP sends can take about 40 s each when the server is slow, so a smaller
 * batch keeps the last claimed row well inside its lease.
 */
export const WATCH_SWEEP_BATCH_SMTP = 5;
/** How long shutdown waits for an in-flight send before the process exits. */
export const WATCH_SHUTDOWN_GRACE_MS = 20_000;

export type WatchErrorClass =
  | 'rate_limited'
  | 'provider_unavailable'
  | 'network'
  | 'timeout'
  | 'credentials'
  | 'invalid_request'
  | 'smtp_deferred'
  | 'smtp_rejected'
  | 'ambiguous'
  | 'stale_lease'
  | 'render_failed';

/** Failures that another identical attempt cannot fix. Admin "Retry once" is not offered. */
export const PERMANENT_WATCH_ERROR_CLASSES: ReadonlySet<string> = new Set<WatchErrorClass>([
  'invalid_request',
  'smtp_rejected',
  'render_failed',
]);

export type MailAttemptResult =
  | { kind: 'sent'; providerMessageId: string | null; deduplicated: boolean }
  | {
      kind: 'temporary' | 'permanent' | 'ambiguous';
      errorClass: WatchErrorClass;
      providerStatus: string;
    };

export type AttemptDecision =
  { status: 'sent' } | { status: 'pending'; nextAttemptAt: Date } | { status: 'failed' };

export function withJitter(delayMs: number, random: () => number = Math.random): number {
  const factor = 1 + (random() * 2 - 1) * WATCH_RETRY_JITTER;
  return Math.round(delayMs * factor);
}

/**
 * `attempts` already counts the attempt that just finished (it is incremented
 * at claim). A manual attempt never schedules another one.
 */
export function decideAfterAttempt(args: {
  result: MailAttemptResult;
  attempts: number;
  manual: boolean;
  now: Date;
  random?: () => number;
}): AttemptDecision {
  if (args.result.kind === 'sent') return { status: 'sent' };
  if (args.result.kind !== 'temporary') return { status: 'failed' };
  if (args.manual || args.attempts >= WATCH_MAX_AUTOMATIC_ATTEMPTS) return { status: 'failed' };
  const base = WATCH_RETRY_DELAYS_MS[args.attempts - 1] ?? WATCH_RETRY_DELAYS_MS.at(-1)!;
  return {
    status: 'pending',
    nextAttemptAt: new Date(args.now.getTime() + withJitter(base, args.random)),
  };
}

export function manualRetryAllowed(watch: {
  deliveryStatus: string;
  manualRetryUsed: boolean;
  lastErrorClass: string | null;
}): boolean {
  return (
    watch.deliveryStatus === 'failed' &&
    !watch.manualRetryUsed &&
    !PERMANENT_WATCH_ERROR_CLASSES.has(watch.lastErrorClass ?? '')
  );
}

function isOrderable(status: string | null | undefined): boolean {
  return status === 'available' || status === 'limited';
}

/**
 * Only real transitions create work: into "orderable now", or pre-order being
 * opened, or a listing with either becoming public.
 */
export function listingWatchEvent(args: {
  previousStatus: string | null;
  previousPreorder: boolean;
  nextStatus: string | null;
  nextPreorder: boolean;
  wasPublic: boolean;
  isPublic: boolean;
}): WatchEventType | null {
  if (!args.isPublic) return null;
  const becamePublic = !args.wasPublic;
  if (isOrderable(args.nextStatus) && (becamePublic || !isOrderable(args.previousStatus))) {
    return 'available';
  }
  if (args.nextPreorder && (becamePublic || !args.previousPreorder)) {
    return 'preorder';
  }
  return null;
}

/** The event that is still true at claim time, or null when it was withdrawn. */
export function currentWatchEvent(product: {
  isPublic: boolean;
  harvestStatus: string | null;
  preorderEnabled: boolean;
}): WatchEventType | null {
  if (!product.isPublic) return null;
  if (isOrderable(product.harvestStatus)) return 'available';
  if (product.preorderEnabled) return 'preorder';
  return null;
}

export function watchIdempotencyKey(watchId: string, armedAt: Date): string {
  return `harvest-watch/${watchId}/${armedAt.getTime()}`;
}
