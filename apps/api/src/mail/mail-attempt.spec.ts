import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';
import { classifyResendAttemptError, classifySmtpAttemptError } from './mail-attempt';
import { MailService } from './mail.service';
import { ResendHttpError } from './resend-http';

const MESSAGE = { to: 'buyer@example.com', subject: 'Honey is available now', text: 'Hello' };
const KEY = 'harvest-watch/w1/1765965600000';

function buildService(env: Record<string, string>) {
  return new MailService({ get: (key: string) => env[key] } as unknown as ConfigService);
}

function bindFetch(service: MailService, fetchImpl: typeof fetch) {
  (service as unknown as { fetchImpl: typeof fetch }).fetchImpl = fetchImpl;
}

function response(status: number, body: unknown = {}) {
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  return {
    ok: status >= 200 && status < 300,
    status,
    arrayBuffer: async () => bytes.buffer,
  } as unknown as Response;
}

const RESEND_ENV = {
  MAIL_DRIVER: 'resend',
  RESEND_API_KEY: 're_test_key_123',
  MAIL_FROM: 'AgroBridge <noreply@agrobridge.ge>',
};
const SMTP_ENV = {
  MAIL_DRIVER: 'smtp',
  SMTP_HOST: 'smtp.example.com',
  SMTP_PORT: '587',
  SMTP_USER: 'mailer',
  SMTP_PASSWORD: 's3cret-token-value',
  MAIL_FROM: 'AgroBridge <noreply@agrobridge.ge>',
};

describe('Resend single attempt', () => {
  let logs: string[];

  beforeEach(() => {
    logs = [];
    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation((m: unknown) => {
        logs.push(String(m));
      });
    }
  });
  afterEach(() => jest.restoreAllMocks());

  it('sends once with the idempotency key and returns the provider id', async () => {
    const service = buildService(RESEND_ENV);
    const fetchImpl = jest.fn().mockResolvedValue(response(200, { id: 'em_123' }));
    bindFetch(service, fetchImpl as never);

    await expect(service.sendSingleAttempt(MESSAGE, { idempotencyKey: KEY })).resolves.toEqual({
      kind: 'sent',
      providerMessageId: 'em_123',
      deduplicated: false,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][1].headers['Idempotency-Key']).toBe(KEY);
  });

  it.each([429, 500, 502, 503, 504])(
    'makes exactly one request on HTTP %i (no inner retry)',
    async (status) => {
      const service = buildService(RESEND_ENV);
      const fetchImpl = jest.fn().mockResolvedValue(response(status));
      bindFetch(service, fetchImpl as never);
      const result = await service.sendSingleAttempt(MESSAGE, { idempotencyKey: KEY });
      expect(result.kind).toBe('temporary');
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    },
  );

  it('treats a 409 for the same key as already sent', async () => {
    const service = buildService(RESEND_ENV);
    bindFetch(service, jest.fn().mockResolvedValue(response(409)) as never);
    await expect(service.sendSingleAttempt(MESSAGE, { idempotencyKey: KEY })).resolves.toEqual({
      kind: 'sent',
      providerMessageId: null,
      deduplicated: true,
    });
  });

  it('classifies a timeout as temporary, because the key makes a re-send safe', async () => {
    const service = buildService(RESEND_ENV);
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    bindFetch(service, jest.fn().mockRejectedValue(abort) as never);
    await expect(service.sendSingleAttempt(MESSAGE, { idempotencyKey: KEY })).resolves.toEqual({
      kind: 'temporary',
      errorClass: 'timeout',
      providerStatus: 'none',
    });
  });

  it('uses the stored sender when given, the configured one otherwise', async () => {
    const service = buildService(RESEND_ENV);
    const fetchImpl = jest.fn().mockResolvedValue(response(200, { id: 'em_1' }));
    bindFetch(service, fetchImpl as never);
    await service.sendSingleAttempt(MESSAGE, {
      idempotencyKey: KEY,
      from: 'Old <old@example.test>',
    });
    await service.sendSingleAttempt(MESSAGE, { idempotencyKey: KEY });
    const senders = fetchImpl.mock.calls.map(
      ([, init]) => (JSON.parse(String((init as RequestInit).body)) as { from: string }).from,
    );
    expect(senders).toEqual(['Old <old@example.test>', RESEND_ENV.MAIL_FROM]);
    expect(service.fromAddress).toBe(RESEND_ENV.MAIL_FROM);
  });

  it('never logs the recipient address', async () => {
    const service = buildService(RESEND_ENV);
    bindFetch(service, jest.fn().mockResolvedValue(response(503)) as never);
    await service.sendSingleAttempt(MESSAGE, { idempotencyKey: KEY });
    expect(logs.join('\n')).not.toContain('buyer@example.com');
  });

  it.each([
    [new ResendHttpError(400, false), 'permanent', 'invalid_request'],
    [new ResendHttpError(422, false), 'permanent', 'invalid_request'],
    [new ResendHttpError(401, false), 'temporary', 'credentials'],
    [new ResendHttpError(403, false), 'temporary', 'credentials'],
    [new ResendHttpError(429, true), 'temporary', 'rate_limited'],
    [new ResendHttpError(503, true), 'temporary', 'provider_unavailable'],
    [new TypeError('fetch failed'), 'temporary', 'network'],
    [Object.assign(new Error('x'), { code: 'ECONNRESET' }), 'temporary', 'network'],
  ])('classifies %s', (error, kind, errorClass) => {
    expect(classifyResendAttemptError(error)).toEqual(
      expect.objectContaining({ kind, errorClass }),
    );
  });
});

describe('SMTP single attempt', () => {
  const sendMail = jest.fn();
  let logs: string[];

  beforeEach(() => {
    logs = [];
    sendMail.mockReset();
    jest.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail } as never);
    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation((m: unknown) => {
        logs.push(String(m));
      });
    }
  });
  afterEach(() => jest.restoreAllMocks());

  it('sends once and records the message id', async () => {
    sendMail.mockResolvedValue({ messageId: '<abc@smtp>' });
    const result = await buildService(SMTP_ENV).sendSingleAttempt(MESSAGE, { idempotencyKey: KEY });
    expect(result).toEqual({ kind: 'sent', providerMessageId: '<abc@smtp>', deduplicated: false });
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it('uses the stored sender when given, the configured one otherwise', async () => {
    sendMail.mockResolvedValue({ messageId: '<abc@smtp>' });
    const service = buildService(SMTP_ENV);
    await service.sendSingleAttempt(MESSAGE, {
      idempotencyKey: KEY,
      from: 'Old <old@example.test>',
    });
    await service.sendSingleAttempt(MESSAGE, { idempotencyKey: KEY });
    expect(sendMail.mock.calls.map(([opts]) => (opts as { from: string }).from)).toEqual([
      'Old <old@example.test>',
      SMTP_ENV.MAIL_FROM,
    ]);
  });

  it('does not retry inside the transport and never logs the recipient', async () => {
    sendMail.mockRejectedValue(
      Object.assign(new Error('timeout'), { code: 'ETIMEDOUT', command: 'DATA' }),
    );
    const result = await buildService(SMTP_ENV).sendSingleAttempt(MESSAGE, { idempotencyKey: KEY });
    expect(result.kind).toBe('ambiguous');
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(logs.join('\n')).not.toContain('buyer@example.com');
  });

  it.each([
    [{ code: 'ECONNECTION' }, 'temporary', 'network'],
    [{ code: 'ETIMEDOUT', command: 'CONN' }, 'temporary', 'network'],
    [{ code: 'ETIMEDOUT', command: 'RCPT TO' }, 'temporary', 'network'],
    [{ code: 'ESOCKET', command: 'AUTH PLAIN' }, 'temporary', 'network'],
    [{ code: 'EAUTH', responseCode: 535 }, 'temporary', 'credentials'],
    [{ code: 'EENVELOPE', responseCode: 451 }, 'temporary', 'smtp_deferred'],
    [{ code: 'EENVELOPE', responseCode: 550 }, 'permanent', 'smtp_rejected'],
    [{ code: 'ETIMEDOUT', command: 'DATA' }, 'ambiguous', 'ambiguous'],
    [{ code: 'ESOCKET' }, 'ambiguous', 'ambiguous'],
    [{}, 'ambiguous', 'ambiguous'],
  ])('classifies %j', (props, kind, errorClass) => {
    const error = Object.assign(new Error('smtp'), props);
    expect(classifySmtpAttemptError(error)).toEqual(expect.objectContaining({ kind, errorClass }));
  });
});

describe('console single attempt', () => {
  afterEach(() => jest.restoreAllMocks());

  it('reports sent and leaves the recipient out of the log', async () => {
    const logs: string[] = [];
    jest.spyOn(Logger.prototype, 'log').mockImplementation((m: unknown) => {
      logs.push(String(m));
    });
    const result = await buildService({}).sendSingleAttempt(MESSAGE, { idempotencyKey: KEY });
    expect(result.kind).toBe('sent');
    expect(logs.join('\n')).not.toContain('buyer@example.com');
  });
});
