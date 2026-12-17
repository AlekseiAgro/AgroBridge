import type { MailAttemptResult } from '../products/harvest-watch-delivery.policy';
import { isAbortError, ResendHttpError } from './resend-http';

/**
 * Resend: every retry carries the same idempotency key, so a timeout or a
 * dropped connection is safe to retry even if the provider accepted the email.
 */
export function classifyResendAttemptError(error: unknown): MailAttemptResult {
  if (error instanceof ResendHttpError) {
    const providerStatus = String(error.status);
    if (error.status === 409) {
      // Same key already accepted (or still in flight): the email exists once.
      return { kind: 'sent', providerMessageId: null, deduplicated: true };
    }
    if (error.status === 429)
      return { kind: 'temporary', errorClass: 'rate_limited', providerStatus };
    if (error.status >= 500) {
      return { kind: 'temporary', errorClass: 'provider_unavailable', providerStatus };
    }
    if (error.status === 401 || error.status === 403) {
      return { kind: 'temporary', errorClass: 'credentials', providerStatus };
    }
    return { kind: 'permanent', errorClass: 'invalid_request', providerStatus };
  }
  if (isAbortError(error))
    return { kind: 'temporary', errorClass: 'timeout', providerStatus: 'none' };
  return { kind: 'temporary', errorClass: 'network', providerStatus: 'none' };
}

const SMTP_BEFORE_SEND_CODES = new Set([
  'ECONNECTION',
  'ECONNREFUSED',
  'ENOTFOUND',
  'EDNS',
  'ETLS',
]);
const SMTP_BEFORE_SEND_COMMANDS = new Set([
  'CONN',
  'EHLO',
  'HELO',
  'LHLO',
  'STARTTLS',
  'MAIL FROM',
  'RCPT TO',
]);

/**
 * SMTP has no idempotency. Once the message body may have reached the server,
 * a lost reply is "ambiguous" and is never retried automatically.
 */
export function classifySmtpAttemptError(error: unknown): MailAttemptResult {
  const err = (error && typeof error === 'object' ? error : {}) as {
    code?: unknown;
    command?: unknown;
    responseCode?: unknown;
  };
  const code = typeof err.code === 'string' ? err.code : '';
  const command = typeof err.command === 'string' ? err.command.toUpperCase() : '';
  const responseCode = typeof err.responseCode === 'number' ? err.responseCode : NaN;
  const providerStatus = Number.isFinite(responseCode) ? String(responseCode) : 'none';

  if (code === 'EAUTH' || responseCode === 530 || responseCode === 535) {
    return { kind: 'temporary', errorClass: 'credentials', providerStatus };
  }
  if (responseCode >= 400 && responseCode < 500) {
    return { kind: 'temporary', errorClass: 'smtp_deferred', providerStatus };
  }
  if (responseCode >= 500 && responseCode < 600) {
    return { kind: 'permanent', errorClass: 'smtp_rejected', providerStatus };
  }
  if (
    SMTP_BEFORE_SEND_CODES.has(code) ||
    SMTP_BEFORE_SEND_COMMANDS.has(command) ||
    command.startsWith('AUTH')
  ) {
    return { kind: 'temporary', errorClass: 'network', providerStatus };
  }
  return { kind: 'ambiguous', errorClass: 'ambiguous', providerStatus };
}
