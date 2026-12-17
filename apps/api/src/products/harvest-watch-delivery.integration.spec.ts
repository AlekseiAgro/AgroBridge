import { ConflictException, Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'crypto';
import { NotificationsService } from '../mail/notifications.service';
import { createTestPrismaClient, describeWithDatabase } from '../test-support/database';
import { HarvestWatchDeliveryService } from './harvest-watch-delivery.service';
import {
  WATCH_DEBOUNCE_MS,
  WATCH_SENDING_LEASE_MS,
  type MailAttemptResult,
} from './harvest-watch-delivery.policy';
import { ProductsService } from './products.service';

const MIN = 60_000;
const SENT: MailAttemptResult = { kind: 'sent', providerMessageId: 'em_1', deduplicated: false };
const UNAVAILABLE: MailAttemptResult = {
  kind: 'temporary',
  errorClass: 'provider_unavailable',
  providerStatus: '503',
};
const INVALID: MailAttemptResult = {
  kind: 'permanent',
  errorClass: 'invalid_request',
  providerStatus: '422',
};
const AMBIGUOUS: MailAttemptResult = {
  kind: 'ambiguous',
  errorClass: 'ambiguous',
  providerStatus: 'none',
};

describeWithDatabase()('Notify Me delivery (database)', () => {
  let prisma: PrismaClient;
  let clock: Date;
  const userIds: string[] = [];
  const config = { get: () => undefined } as unknown as ConfigService;

  function buildDelivery(driver: 'resend' | 'smtp' = 'resend', client: PrismaClient = prisma) {
    const mail = {
      driver,
      fromAddress: 'AgroBridge <alerts@example.test>',
      sendSingleAttempt: jest.fn().mockResolvedValue(SENT),
    };
    const notifications = new NotificationsService(mail as never, config, client as never);
    const service = new HarvestWatchDeliveryService(
      client as never,
      mail as never,
      notifications,
      config,
    );
    const internals = service as unknown as { now: () => Date; random: () => number };
    internals.now = () => clock;
    internals.random = () => 0.5;
    return { service, mail };
  }

  async function createUser(role: 'farmer' | 'buyer', extra: Record<string, unknown> = {}) {
    const user = await prisma.user.create({
      data: {
        email: `watch-${role}-${randomUUID()}@example.test`,
        role,
        passwordHash: 'not-used',
        emailVerifiedAt: new Date(),
        ...extra,
      },
      select: { id: true },
    });
    userIds.push(user.id);
    return user.id;
  }

  async function createListing(overrides: Record<string, unknown> = {}) {
    const ownerUserId = await createUser('farmer');
    const product = await prisma.product.create({
      data: {
        ownerUserId,
        title: 'Mountain honey',
        category: 'honey',
        harvestStatus: 'soldOut',
        preorderEnabled: false,
        isPublished: true,
        moderationStatus: 'approved',
        images: { create: { url: '/p.jpg', key: 'p.jpg' } },
        ...overrides,
      },
      select: { id: true, ownerUserId: true },
    });
    return product;
  }

  async function watch(productId: string, buyerExtra: Record<string, unknown> = {}) {
    const userId = await createUser('buyer', buyerExtra);
    return prisma.harvestWatch.create({
      data: { userId, productId },
      select: { id: true, userId: true },
    });
  }

  const row = (id: string) => prisma.harvestWatch.findUniqueOrThrow({ where: { id } });
  const inAppCount = (userId: string) => prisma.userNotification.count({ where: { userId } });

  async function becomeAvailable(
    service: HarvestWatchDeliveryService,
    productId: string,
    status: 'available' | 'limited' = 'available',
  ) {
    await prisma.product.update({ where: { id: productId }, data: { harvestStatus: status } });
    return service.recordListingChange({
      productId,
      previousStatus: 'soldOut',
      previousPreorder: false,
      nextStatus: status,
      nextPreorder: false,
      wasPublic: true,
      isPublic: true,
    });
  }

  const advance = (ms: number) => {
    clock = new Date(clock.getTime() + ms);
  };

  const logs: string[] = [];

  beforeAll(() => {
    prisma = createTestPrismaClient();
    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation((message: unknown) => {
        logs.push(String(message));
      });
    }
  });

  beforeEach(() => {
    // Far in the future so rows from other suites are never due in this suite's sweeps.
    clock = new Date(Date.UTC(2099, 0, 1) + Math.floor(Math.random() * 1e9));
  });

  afterEach(async () => {
    await prisma.harvestWatch.updateMany({
      where: { userId: { in: userIds } },
      data: { deliveryStatus: 'armed', nextAttemptAt: null },
    });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  it('arms on a transition, waits for the debounce, then sends once with one in-app note', async () => {
    const { service, mail } = buildDelivery();
    const product = await createListing();
    const w = await watch(product.id);

    expect(await becomeAvailable(service, product.id)).toBe(1);
    const pending = await row(w.id);
    expect(pending.deliveryStatus).toBe('pending');
    expect(pending.eventType).toBe('available');
    expect(pending.nextAttemptAt?.getTime()).toBe(clock.getTime() + WATCH_DEBOUNCE_MS);

    await service.sweep();
    expect(mail.sendSingleAttempt).not.toHaveBeenCalled();

    advance(WATCH_DEBOUNCE_MS);
    await service.sweep();
    await service.sweep();

    const sent = await row(w.id);
    expect(sent.deliveryStatus).toBe('sent');
    expect(sent.attempts).toBe(1);
    expect(sent.providerMessageId).toBe('em_1');
    expect(mail.sendSingleAttempt).toHaveBeenCalledTimes(1);
    expect(mail.sendSingleAttempt.mock.calls[0][1]).toEqual({
      idempotencyKey: `harvest-watch/${w.id}/${sent.armedAt.getTime()}`,
      from: 'AgroBridge <alerts@example.test>',
    });
    expect(await inAppCount(w.userId)).toBe(1);
  });

  it('gives up after three temporary failures with the same key and payload each time', async () => {
    const { service, mail } = buildDelivery();
    mail.sendSingleAttempt.mockResolvedValue(UNAVAILABLE);
    const product = await createListing();
    const w = await watch(product.id);
    await becomeAvailable(service, product.id);

    advance(WATCH_DEBOUNCE_MS);
    await service.sweep();
    let r = await row(w.id);
    expect(r).toEqual(expect.objectContaining({ deliveryStatus: 'pending', attempts: 1 }));
    expect(r.nextAttemptAt?.getTime()).toBe(clock.getTime() + 15 * MIN);

    advance(15 * MIN);
    await service.sweep();
    r = await row(w.id);
    expect(r).toEqual(expect.objectContaining({ deliveryStatus: 'pending', attempts: 2 }));
    expect(r.nextAttemptAt?.getTime()).toBe(clock.getTime() + 120 * MIN);

    advance(120 * MIN);
    await service.sweep();
    r = await row(w.id);
    expect(r).toEqual(
      expect.objectContaining({
        deliveryStatus: 'failed',
        attempts: 3,
        lastErrorClass: 'provider_unavailable',
      }),
    );

    advance(24 * 60 * MIN);
    await service.sweep();
    expect(mail.sendSingleAttempt).toHaveBeenCalledTimes(3);
    const calls = mail.sendSingleAttempt.mock.calls;
    expect(new Set(calls.map((c) => JSON.stringify(c))).size).toBe(1);
    expect(await inAppCount(w.userId)).toBe(1);
  });

  it('allows exactly one admin Retry once per event, never for permanent failures', async () => {
    const { service, mail } = buildDelivery();
    mail.sendSingleAttempt.mockResolvedValue(UNAVAILABLE);
    const product = await createListing();
    const w = await watch(product.id);
    await becomeAvailable(service, product.id);
    for (const step of [WATCH_DEBOUNCE_MS, 15 * MIN, 120 * MIN]) {
      advance(step);
      await service.sweep();
    }
    expect((await row(w.id)).deliveryStatus).toBe('failed');

    await service.retryOnce(w.id, 'admin-1');
    expect(await row(w.id)).toEqual(
      expect.objectContaining({ deliveryStatus: 'pending', manualRetryUsed: true }),
    );
    await service.sweep();
    expect(await row(w.id)).toEqual(
      expect.objectContaining({ deliveryStatus: 'failed', attempts: 4 }),
    );
    await expect(service.retryOnce(w.id, 'admin-1')).rejects.toBeInstanceOf(ConflictException);
    advance(24 * 60 * MIN);
    await service.sweep();
    expect(mail.sendSingleAttempt).toHaveBeenCalledTimes(4);

    const { service: other, mail: otherMail } = buildDelivery();
    otherMail.sendSingleAttempt.mockResolvedValue(INVALID);
    const p2 = await createListing();
    const w2 = await watch(p2.id);
    await becomeAvailable(other, p2.id);
    advance(WATCH_DEBOUNCE_MS);
    await other.sweep();
    expect(await row(w2.id)).toEqual(
      expect.objectContaining({
        deliveryStatus: 'failed',
        attempts: 1,
        lastErrorClass: 'invalid_request',
      }),
    );
    await expect(other.retryOnce(w2.id, 'admin-1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('SMTP: an ambiguous outcome fails without automatic retry; one manual retry can send it', async () => {
    const { service, mail } = buildDelivery('smtp');
    mail.sendSingleAttempt.mockResolvedValueOnce(AMBIGUOUS).mockResolvedValueOnce(SENT);
    const product = await createListing();
    const w = await watch(product.id);
    await becomeAvailable(service, product.id);
    advance(WATCH_DEBOUNCE_MS);
    await service.sweep();
    expect(await row(w.id)).toEqual(
      expect.objectContaining({
        deliveryStatus: 'failed',
        attempts: 1,
        lastErrorClass: 'ambiguous',
      }),
    );
    advance(3 * 60 * MIN);
    await service.sweep();
    expect(mail.sendSingleAttempt).toHaveBeenCalledTimes(1);

    await service.retryOnce(w.id, 'admin-1');
    await service.sweep();
    expect(await row(w.id)).toEqual(
      expect.objectContaining({ deliveryStatus: 'sent', attempts: 2, manualRetryUsed: true }),
    );
    expect(await inAppCount(w.userId)).toBe(1);
  });

  it('withdraws the event when the listing sells out again within the debounce', async () => {
    const { service, mail } = buildDelivery();
    const product = await createListing();
    const w = await watch(product.id);
    await becomeAvailable(service, product.id);
    await prisma.product.update({ where: { id: product.id }, data: { harvestStatus: 'soldOut' } });

    advance(WATCH_DEBOUNCE_MS);
    await service.sweep();
    expect(await row(w.id)).toEqual(
      expect.objectContaining({ deliveryStatus: 'armed', attempts: 0, payload: null }),
    );
    expect(mail.sendSingleAttempt).not.toHaveBeenCalled();
    expect(await inAppCount(w.userId)).toBe(0);
  });

  it('pre-order toggled on, off and on within the debounce sends one email', async () => {
    const { service, mail } = buildDelivery();
    const product = await createListing();
    const w = await watch(product.id);
    const toggle = async (previousPreorder: boolean, nextPreorder: boolean) => {
      await prisma.product.update({
        where: { id: product.id },
        data: { preorderEnabled: nextPreorder },
      });
      await service.recordListingChange({
        productId: product.id,
        previousStatus: 'soldOut',
        previousPreorder,
        nextStatus: 'soldOut',
        nextPreorder,
        wasPublic: true,
        isPublic: true,
      });
    };
    await toggle(false, true);
    await toggle(true, false);
    await toggle(false, true);

    advance(WATCH_DEBOUNCE_MS);
    await service.sweep();
    expect(mail.sendSingleAttempt).toHaveBeenCalledTimes(1);
    expect(mail.sendSingleAttempt.mock.calls[0][0].subject).toBe(
      'Pre-orders open for the next batch: Mountain honey',
    );
    expect((await row(w.id)).deliveryStatus).toBe('sent');

    await toggle(true, false);
    await toggle(false, true);
    advance(WATCH_DEBOUNCE_MS);
    await service.sweep();
    expect(mail.sendSingleAttempt).toHaveBeenCalledTimes(1);
  });

  it('sends a supply pre-order alert only while the pre-order is confirmed for the current category', async () => {
    const { service, mail } = buildDelivery();
    const product = await createListing({
      title: 'Organic fertilizer',
      category: 'fertilizers',
      preorderEnabled: true,
      supplyPreorderConfirmedCategory: 'fertilizers',
    });
    const w = await watch(product.id);
    const preorderOpened = () =>
      service.recordListingChange({
        productId: product.id,
        previousStatus: 'soldOut',
        previousPreorder: false,
        nextStatus: 'soldOut',
        nextPreorder: true,
        wasPublic: true,
        isPublic: true,
      });

    await preorderOpened();
    await prisma.$executeRaw`UPDATE "Product" SET "category" = 'packaging' WHERE "id" = ${product.id}`;
    advance(WATCH_DEBOUNCE_MS);
    await service.sweep();
    expect(await row(w.id)).toEqual(
      expect.objectContaining({ deliveryStatus: 'armed', attempts: 0, payload: null }),
    );
    expect(mail.sendSingleAttempt).not.toHaveBeenCalled();

    await prisma.$executeRaw`UPDATE "Product" SET "category" = 'fertilizers' WHERE "id" = ${product.id}`;
    await preorderOpened();
    advance(WATCH_DEBOUNCE_MS);
    await service.sweep();
    expect(mail.sendSingleAttempt).toHaveBeenCalledTimes(1);
    expect((await row(w.id)).deliveryStatus).toBe('sent');
  });

  it('two sweepers on separate connections claim disjoint rows and send each watch once', async () => {
    const second = createTestPrismaClient();
    try {
      const a = buildDelivery();
      const b = buildDelivery('resend', second);
      const product = await createListing();
      const watches = await Promise.all(Array.from({ length: 12 }, () => watch(product.id)));
      await becomeAvailable(a.service, product.id);
      advance(WATCH_DEBOUNCE_MS);

      const [leaseA, leaseB] = await Promise.all([a.service.claimDue(8), b.service.claimDue(8)]);
      const [claimedA, claimedB] = [leaseA.map((r) => r.id), leaseB.map((r) => r.id)];
      expect(claimedA.filter((id) => claimedB.includes(id))).toEqual([]);
      expect(new Set([...claimedA, ...claimedB]).size).toBe(12);
      await Promise.all([
        ...leaseA.map((r) => a.service.deliver(r.id, r.claimedAt)),
        ...leaseB.map((r) => b.service.deliver(r.id, r.claimedAt)),
      ]);
      await Promise.all([a.service.sweep(), b.service.sweep()]);

      const sentIds = [
        ...a.mail.sendSingleAttempt.mock.calls,
        ...b.mail.sendSingleAttempt.mock.calls,
      ].map((call) => call[1].idempotencyKey);
      expect(sentIds).toHaveLength(12);
      expect(new Set(sentIds).size).toBe(12);
      const rows = await prisma.harvestWatch.findMany({
        where: { id: { in: watches.map((w) => w.id) } },
      });
      expect(rows.every((r) => r.deliveryStatus === 'sent' && r.attempts === 1)).toBe(true);
    } finally {
      await second.$disconnect();
    }
  });

  it('two concurrent triggers mark a watch pending once', async () => {
    const { service } = buildDelivery();
    const product = await createListing();
    const w = await watch(product.id);
    await prisma.product.update({
      where: { id: product.id },
      data: { harvestStatus: 'available' },
    });
    const args = {
      productId: product.id,
      previousStatus: 'soldOut',
      previousPreorder: false,
      nextStatus: 'available',
      nextPreorder: false,
      wasPublic: true,
      isPublic: true,
    };
    const counts = await Promise.all([
      service.recordListingChange(args),
      service.recordListingChange(args),
    ]);
    expect(counts.sort()).toEqual([0, 1]);
    expect((await row(w.id)).deliveryStatus).toBe('pending');
  });

  it('recovers a stale lease: an unstarted attempt is given back; a started one retries on Resend and fails as ambiguous on SMTP', async () => {
    const resend = buildDelivery('resend');
    const smtp = buildDelivery('smtp');
    const product = await createListing({ harvestStatus: 'available' });
    const [w1, w2, w3] = [
      await watch(product.id),
      await watch(product.id),
      await watch(product.id),
    ];
    const staleAt = new Date(clock.getTime() - WATCH_SENDING_LEASE_MS - MIN);
    const stored = { to: 'buyer@example.com', subject: 'Subject', text: 'Body' };
    const started = {
      deliveryStatus: 'sending' as const,
      attempts: 2,
      lastAttemptAt: staleAt,
      sendStartedAt: staleAt,
      payload: stored,
    };
    await prisma.harvestWatch.update({ where: { id: w1.id }, data: started });
    await resend.service.recoverStaleLeases();
    expect(await row(w1.id)).toEqual(
      expect.objectContaining({
        deliveryStatus: 'pending',
        attempts: 2,
        lastErrorClass: 'stale_lease',
      }),
    );

    await prisma.harvestWatch.update({ where: { id: w2.id }, data: started });
    await smtp.service.recoverStaleLeases();
    expect(await row(w2.id)).toEqual(
      expect.objectContaining({
        deliveryStatus: 'failed',
        attempts: 2,
        lastErrorClass: 'ambiguous',
      }),
    );

    // A retry claimed but never started already has the stored email from attempt 1.
    await prisma.harvestWatch.update({
      where: { id: w3.id },
      data: { ...started, sendStartedAt: null },
    });
    await smtp.service.recoverStaleLeases();
    expect(await row(w3.id)).toEqual(
      expect.objectContaining({
        deliveryStatus: 'pending',
        attempts: 1,
        lastErrorClass: 'stale_lease',
      }),
    );
  });

  it('retries with the stored sender even after the From address changes', async () => {
    const { service, mail } = buildDelivery();
    mail.sendSingleAttempt.mockResolvedValueOnce(UNAVAILABLE);
    const product = await createListing();
    await watch(product.id);
    await becomeAvailable(service, product.id);
    advance(WATCH_DEBOUNCE_MS);
    await service.sweep();
    mail.fromAddress = 'Renamed <new@example.test>';
    advance(15 * MIN);
    await service.sweep();
    const senders = mail.sendSingleAttempt.mock.calls.map(([, opts]) => opts.from);
    expect(senders).toEqual([
      'AgroBridge <alerts@example.test>',
      'AgroBridge <alerts@example.test>',
    ]);
  });

  it('leaves a row alone once another instance has taken over its lease', async () => {
    const { service, mail } = buildDelivery();
    const product = await createListing();
    const w = await watch(product.id);
    await becomeAvailable(service, product.id);
    advance(WATCH_DEBOUNCE_MS);
    const [lease] = await service.claimDue();
    expect(lease?.id).toBe(w.id);
    const takenOver = new Date(clock.getTime() + MIN);
    await prisma.harvestWatch.update({ where: { id: w.id }, data: { lastAttemptAt: takenOver } });

    await service.deliver(w.id, lease!.claimedAt);
    expect(mail.sendSingleAttempt).not.toHaveBeenCalled();
    expect(await row(w.id)).toEqual(
      expect.objectContaining({
        deliveryStatus: 'sending',
        lastAttemptAt: takenOver,
        payload: null,
      }),
    );
  });

  it('claims a smaller batch over SMTP', async () => {
    const { service, mail } = buildDelivery('smtp');
    const product = await createListing();
    for (let i = 0; i < 7; i += 1) await watch(product.id);
    await becomeAvailable(service, product.id);
    advance(WATCH_DEBOUNCE_MS);
    expect(await service.sweep()).toEqual({ recovered: 0, processed: 5 });
    expect(mail.sendSingleAttempt).toHaveBeenCalledTimes(5);
  });

  it('on shutdown releases unstarted rows at once and waits for the send in flight', async () => {
    const { service, mail } = buildDelivery();
    const product = await createListing();
    const [w1, w2] = [await watch(product.id), await watch(product.id)];
    await becomeAvailable(service, product.id);
    advance(WATCH_DEBOUNCE_MS);
    const order: string[] = [];
    let shutdown: Promise<void> | undefined;
    let releasedDuringSend: string[] = [];
    mail.sendSingleAttempt.mockImplementationOnce(async () => {
      shutdown = service.onModuleDestroy().then(() => {
        order.push('shutdown done');
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      const rows = await prisma.harvestWatch.findMany({ where: { id: { in: [w1.id, w2.id] } } });
      releasedDuringSend = rows.filter((r) => r.deliveryStatus === 'pending').map((r) => r.id);
      order.push('send done');
      return SENT;
    });

    const sweep = service.sweep();
    expect(await sweep).toEqual({ recovered: 0, processed: 1 });
    await shutdown;
    expect(order).toEqual(['send done', 'shutdown done']);
    expect(releasedDuringSend).toHaveLength(1);
    const rows = await Promise.all([row(w1.id), row(w2.id)]);
    expect(rows.map((r) => r.deliveryStatus).sort()).toEqual(['pending', 'sent']);
    expect(rows.find((r) => r.deliveryStatus === 'pending')?.attempts).toBe(0);
    expect(await service.sweep()).toEqual({ recovered: 0, processed: 0 });
  });

  it('a tick during a running sweep does not replace the sweep shutdown waits for', async () => {
    const { service, mail } = buildDelivery();
    const product = await createListing();
    await watch(product.id);
    await becomeAvailable(service, product.id);
    advance(WATCH_DEBOUNCE_MS);
    let finished = false;
    mail.sendSingleAttempt.mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      finished = true;
      return SENT;
    });
    const first = service.sweep();
    await new Promise((resolve) => setTimeout(resolve, 10));
    await service.sweep();
    await service.onModuleDestroy();
    expect(finished).toBe(true);
    await first;
  });

  it('renews the lease before sending and marks the send as started', async () => {
    const { service, mail } = buildDelivery();
    const product = await createListing();
    const w = await watch(product.id);
    await becomeAvailable(service, product.id);
    advance(WATCH_DEBOUNCE_MS);
    const [lease] = await service.claimDue();
    advance(MIN);
    let during: Awaited<ReturnType<typeof row>> | undefined;
    mail.sendSingleAttempt.mockImplementationOnce(async () => {
      during = await row(w.id);
      return SENT;
    });
    await service.deliver(w.id, lease!.claimedAt);
    expect(during?.lastAttemptAt).toEqual(clock);
    expect(during?.sendStartedAt).toEqual(clock);
    expect((await row(w.id)).deliveryStatus).toBe('sent');
  });

  it('does not overwrite a row another instance recovered while this one was sending', async () => {
    const { service, mail } = buildDelivery();
    const product = await createListing();
    const w = await watch(product.id);
    await becomeAvailable(service, product.id);
    advance(WATCH_DEBOUNCE_MS);
    const reclaimedAt = new Date(clock.getTime() + 20 * MIN);
    mail.sendSingleAttempt.mockImplementationOnce(async () => {
      await prisma.harvestWatch.update({
        where: { id: w.id },
        data: { deliveryStatus: 'sending', lastAttemptAt: reclaimedAt, sendStartedAt: null },
      });
      return SENT;
    });
    await service.sweep();
    expect(await row(w.id)).toEqual(
      expect.objectContaining({
        deliveryStatus: 'sending',
        lastAttemptAt: reclaimedAt,
        sentAt: null,
      }),
    );
  });

  it('Retry once refuses every permanent class and accepts a failure without a class', async () => {
    const { service } = buildDelivery();
    const product = await createListing();
    for (const lastErrorClass of ['smtp_rejected', 'render_failed', 'invalid_request']) {
      const w = await watch(product.id);
      await prisma.harvestWatch.update({
        where: { id: w.id },
        data: { deliveryStatus: 'failed', attempts: 1, lastErrorClass },
      });
      await expect(service.retryOnce(w.id, 'admin-1')).rejects.toBeInstanceOf(ConflictException);
    }
    const unknown = await watch(product.id);
    await prisma.harvestWatch.update({
      where: { id: unknown.id },
      data: { deliveryStatus: 'failed', attempts: 3, lastErrorClass: null },
    });
    await expect(service.retryOnce(unknown.id, 'admin-1')).resolves.toEqual({
      id: unknown.id,
      deliveryStatus: 'pending',
    });
  });

  it('a database error during a sweep is logged by code and never rejects', async () => {
    const { service } = buildDelivery();
    const failure = Object.assign(new Error('connect failed for buyer@example.com'), {
      code: 'P1001',
    });
    jest.spyOn(service, 'recoverStaleLeases').mockRejectedValueOnce(failure);
    const log = jest
      .spyOn((service as unknown as { logger: { error: (m: string) => void } }).logger, 'error')
      .mockImplementation(() => undefined);

    await expect(service.sweep()).resolves.toEqual({ recovered: 0, processed: 0 });
    expect(log).toHaveBeenCalledWith('harvest-watch sweep failed error=P1001');
    expect(JSON.stringify(log.mock.calls)).not.toContain('buyer@example.com');
  });

  it('skips a blocked recipient and sends nothing after an unwatch', async () => {
    const { service, mail } = buildDelivery();
    const product = await createListing();
    const blocked = await watch(product.id, { blockedAt: new Date() });
    const leaving = await watch(product.id);
    await becomeAvailable(service, product.id);
    await prisma.harvestWatch.delete({ where: { id: leaving.id } });

    advance(WATCH_DEBOUNCE_MS);
    await service.sweep();
    expect((await row(blocked.id)).deliveryStatus).toBe('skipped');
    expect(mail.sendSingleAttempt).not.toHaveBeenCalled();
  });

  it('Available → Limited → Available creates no event', async () => {
    const { service } = buildDelivery();
    const product = await createListing({ harvestStatus: 'available' });
    const w = await watch(product.id);
    for (const [previousStatus, nextStatus] of [
      ['available', 'limited'],
      ['limited', 'available'],
    ]) {
      await service.recordListingChange({
        productId: product.id,
        previousStatus,
        previousPreorder: false,
        nextStatus,
        nextPreorder: false,
        wasPublic: true,
        isPublic: true,
      });
    }
    expect((await row(w.id)).deliveryStatus).toBe('armed');
  });

  describe('watch eligibility and re-arm', () => {
    function products() {
      return new ProductsService(
        prisma as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
      );
    }
    const buyer = async () =>
      ({
        id: await createUser('buyer'),
        role: 'buyer',
        email: 'b@example.test',
        locale: 'en',
      }) as never;

    it.each([
      [{ harvestStatus: 'soldOut' }, true],
      [{ harvestStatus: 'growing', category: 'vegetables' }, true],
      [{ harvestStatus: 'growing', category: 'honey' }, false],
      [{ harvestStatus: 'available' }, false],
      [{ harvestStatus: 'limited' }, false],
      [{ harvestStatus: null }, false],
      [{ harvestStatus: 'soldOut', preorderEnabled: true }, false],
      [{ harvestStatus: 'soldOut', category: 'fertilizers', preorderEnabled: true }, true],
      [
        {
          harvestStatus: 'soldOut',
          category: 'fertilizers',
          preorderEnabled: true,
          supplyPreorderConfirmedCategory: 'fertilizers',
        },
        false,
      ],
    ])('%j eligible=%s', async (overrides, eligible) => {
      const product = await createListing(overrides);
      const call = products().watchProduct(await buyer(), product.id);
      if (eligible) await expect(call).resolves.toEqual({ watching: true, productId: product.id });
      else await expect(call).rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects the owner with 409', async () => {
      const product = await createListing();
      const owner = { id: product.ownerUserId, role: 'farmer' } as never;
      await expect(products().watchProduct(owner, product.id)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('reports a sent watch as inactive, re-arms it with a new cycle and leaves an armed one alone', async () => {
      const product = await createListing();
      const user = await buyer();
      await products().watchProduct(user, product.id);
      const first = await prisma.harvestWatch.findFirstOrThrow({
        where: { productId: product.id },
      });
      await prisma.harvestWatch.update({
        where: { id: first.id },
        data: { deliveryStatus: 'sent', attempts: 1, manualRetryUsed: true, sentAt: new Date() },
      });
      await expect(products().getWatchStatus(user, product.id)).resolves.toEqual({
        watching: false,
        productId: product.id,
      });
      await new Promise((resolve) => setTimeout(resolve, 5));
      await products().watchProduct(user, product.id);
      await expect(products().getWatchStatus(user, product.id)).resolves.toEqual({
        watching: true,
        productId: product.id,
      });
      const rearmed = await row(first.id);
      expect(rearmed).toEqual(
        expect.objectContaining({
          deliveryStatus: 'armed',
          attempts: 0,
          manualRetryUsed: false,
          sentAt: null,
        }),
      );
      expect(rearmed.armedAt.getTime()).toBeGreaterThan(first.armedAt.getTime());

      await products().watchProduct(user, product.id);
      expect((await row(first.id)).armedAt).toEqual(rearmed.armedAt);
    });
  });

  it('never writes an email address to the delivery logs', () => {
    const deliveryLines = logs.filter((line) => line.startsWith('harvest-watch'));
    expect(deliveryLines.length).toBeGreaterThan(10);
    expect(logs.join('\n')).not.toMatch(/@example\.test/);
  });
});
