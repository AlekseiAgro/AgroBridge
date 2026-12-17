import {
  currentWatchEvent,
  decideAfterAttempt,
  listingWatchEvent,
  manualRetryAllowed,
  watchIdempotencyKey,
  withJitter,
  WATCH_MAX_AUTOMATIC_ATTEMPTS,
  WATCH_RETRY_DELAYS_MS,
  type MailAttemptResult,
} from './harvest-watch-delivery.policy';

const NOW = new Date('2026-12-17T12:00:00.000Z');
const temporary: MailAttemptResult = {
  kind: 'temporary',
  errorClass: 'provider_unavailable',
  providerStatus: '503',
};
const permanent: MailAttemptResult = {
  kind: 'permanent',
  errorClass: 'invalid_request',
  providerStatus: '422',
};
const ambiguous: MailAttemptResult = {
  kind: 'ambiguous',
  errorClass: 'ambiguous',
  providerStatus: 'none',
};
const sent: MailAttemptResult = { kind: 'sent', providerMessageId: 'em_1', deduplicated: false };

describe('retry schedule', () => {
  it('allows three automatic attempts in total', () => {
    expect(WATCH_MAX_AUTOMATIC_ATTEMPTS).toBe(3);
    expect(WATCH_RETRY_DELAYS_MS).toEqual([15 * 60_000, 2 * 60 * 60_000]);
  });

  it.each([
    [1, 15 * 60_000],
    [2, 2 * 60 * 60_000],
  ])('schedules the next attempt after temporary failure %i', (attempts, delay) => {
    const decision = decideAfterAttempt({
      result: temporary,
      attempts,
      manual: false,
      now: NOW,
      random: () => 0.5,
    });
    expect(decision).toEqual({ status: 'pending', nextAttemptAt: new Date(NOW.getTime() + delay) });
  });

  it('keeps jitter within ±10%', () => {
    expect(withJitter(1000, () => 0)).toBe(900);
    expect(withJitter(1000, () => 1)).toBe(1100);
    expect(withJitter(1000, () => 0.5)).toBe(1000);
  });

  it('fails after the third temporary failure and never schedules a fourth automatic attempt', () => {
    expect(decideAfterAttempt({ result: temporary, attempts: 3, manual: false, now: NOW })).toEqual(
      {
        status: 'failed',
      },
    );
    expect(decideAfterAttempt({ result: temporary, attempts: 4, manual: false, now: NOW })).toEqual(
      {
        status: 'failed',
      },
    );
  });

  it('fails immediately on permanent and ambiguous outcomes', () => {
    for (const result of [permanent, ambiguous]) {
      expect(decideAfterAttempt({ result, attempts: 1, manual: false, now: NOW })).toEqual({
        status: 'failed',
      });
    }
  });

  it('marks sent on success, including the manual attempt', () => {
    expect(decideAfterAttempt({ result: sent, attempts: 1, manual: false, now: NOW })).toEqual({
      status: 'sent',
    });
    expect(decideAfterAttempt({ result: sent, attempts: 4, manual: true, now: NOW })).toEqual({
      status: 'sent',
    });
  });

  it('never schedules anything after a failed manual attempt, even with attempts left', () => {
    expect(decideAfterAttempt({ result: temporary, attempts: 2, manual: true, now: NOW })).toEqual({
      status: 'failed',
    });
  });
});

describe('admin Retry once', () => {
  it.each([
    ['failed', false, 'provider_unavailable', true],
    ['failed', false, 'ambiguous', true],
    ['failed', false, 'credentials', true],
    ['failed', false, 'stale_lease', true],
    ['failed', true, 'provider_unavailable', false],
    ['failed', false, 'invalid_request', false],
    ['failed', false, 'smtp_rejected', false],
    ['failed', false, 'render_failed', false],
    ['sent', false, null, false],
    ['pending', false, 'provider_unavailable', false],
    ['skipped', false, null, false],
  ])('%s, used=%s, class=%s → %s', (deliveryStatus, manualRetryUsed, lastErrorClass, allowed) => {
    expect(manualRetryAllowed({ deliveryStatus, manualRetryUsed, lastErrorClass })).toBe(allowed);
  });
});

describe('transition-only triggers', () => {
  const base = {
    previousStatus: 'soldOut',
    previousPreorder: false,
    nextStatus: 'soldOut',
    nextPreorder: false,
    wasPublic: true,
    isPublic: true,
  };

  it.each([
    ['Sold out → Available', { nextStatus: 'available' }, 'available'],
    ['Sold out → Limited', { nextStatus: 'limited' }, 'available'],
    ['Growing → Available', { previousStatus: 'growing', nextStatus: 'available' }, 'available'],
    ['Available → Limited', { previousStatus: 'available', nextStatus: 'limited' }, null],
    ['Limited → Available', { previousStatus: 'limited', nextStatus: 'available' }, null],
    ['Available → Sold out', { previousStatus: 'available', nextStatus: 'soldOut' }, null],
    ['pre-order opened', { nextPreorder: true }, 'preorder'],
    ['pre-order stays on', { previousPreorder: true, nextPreorder: true }, null],
    ['pre-order closed', { previousPreorder: true }, null],
    [
      'pre-order opened while becoming available',
      { nextStatus: 'available', nextPreorder: true },
      'available',
    ],
    [
      'becomes public while available',
      { wasPublic: false, previousStatus: 'available', nextStatus: 'available' },
      'available',
    ],
    [
      'becomes public with pre-order',
      { wasPublic: false, previousPreorder: true, nextPreorder: true },
      'preorder',
    ],
    ['becomes public while still sold out', { wasPublic: false }, null],
    ['not public', { isPublic: false, nextStatus: 'available' }, null],
    [
      'republished after an unpublish',
      { wasPublic: false, previousStatus: 'limited', nextStatus: 'limited' },
      'available',
    ],
  ])('%s', (_label, overrides, expected) => {
    expect(listingWatchEvent({ ...base, ...overrides })).toBe(expected);
  });
});

describe('event re-check at claim', () => {
  it.each([
    [{ isPublic: true, harvestStatus: 'available', preorderEnabled: false }, 'available'],
    [{ isPublic: true, harvestStatus: 'limited', preorderEnabled: true }, 'available'],
    [{ isPublic: true, harvestStatus: 'soldOut', preorderEnabled: true }, 'preorder'],
    [{ isPublic: true, harvestStatus: 'growing', preorderEnabled: true }, 'preorder'],
    [{ isPublic: true, harvestStatus: 'soldOut', preorderEnabled: false }, null],
    [{ isPublic: false, harvestStatus: 'available', preorderEnabled: true }, null],
  ])('%j → %s', (product, expected) => {
    expect(currentWatchEvent(product)).toBe(expected);
  });
});

describe('idempotency key', () => {
  it('is stable within one armed cycle and changes with a new cycle', () => {
    const armed = new Date('2026-12-17T10:00:00.000Z');
    expect(watchIdempotencyKey('w1', armed)).toBe(watchIdempotencyKey('w1', new Date(armed)));
    expect(watchIdempotencyKey('w1', armed)).not.toBe(
      watchIdempotencyKey('w1', new Date(armed.getTime() + 1)),
    );
    expect(watchIdempotencyKey('w1', armed).length).toBeLessThanOrEqual(256);
  });
});
