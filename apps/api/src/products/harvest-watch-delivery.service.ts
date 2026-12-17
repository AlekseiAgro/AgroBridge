import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Prisma,
  WatchDeliveryStatus as PrismaWatchDeliveryStatus,
  type WatchEventType as PrismaWatchEventType,
} from '@prisma/client';
import {
  effectivePreorderEnabled,
  isPubliclyListedProduct,
  WATCH_DELIVERY_STATUSES,
  type HarvestWatchDeliveryOverview,
  type WatchDeliveryStatus,
} from '@agrobridge/shared';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../mail/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { recordIsDemo } from '../demo-data/demo-listing.guard';
import {
  currentWatchEvent,
  decideAfterAttempt,
  listingWatchEvent,
  manualRetryAllowed,
  watchIdempotencyKey,
  WATCH_DEBOUNCE_MS,
  WATCH_MAX_AUTOMATIC_ATTEMPTS,
  PERMANENT_WATCH_ERROR_CLASSES,
  WATCH_SENDING_LEASE_MS,
  WATCH_SHUTDOWN_GRACE_MS,
  WATCH_SWEEP_BATCH,
  WATCH_SWEEP_BATCH_SMTP,
  WATCH_SWEEP_INTERVAL_MS,
  type MailAttemptResult,
} from './harvest-watch-delivery.policy';

type StoredPayload = { to: string; subject: string; text: string; from?: string };

/** Error name or Prisma code only: messages can echo query arguments, including addresses. */
function errorLabel(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    return error.code;
  }
  return error instanceof Error ? error.name : 'unknown';
}

const S = PrismaWatchDeliveryStatus;

/** Columns reset whenever a watch starts a new armed cycle. */
export function rearmedWatchData(now: Date): Prisma.HarvestWatchUpdateManyMutationInput {
  return {
    deliveryStatus: S.armed,
    armedAt: now,
    eventType: null,
    eventAt: null,
    nextAttemptAt: null,
    attempts: 0,
    manualRetryUsed: false,
    lastAttemptAt: null,
    lastErrorClass: null,
    providerMessageId: null,
    payload: Prisma.DbNull,
    sentAt: null,
    failedAt: null,
  };
}

@Injectable()
export class HarvestWatchDeliveryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(HarvestWatchDeliveryService.name);
  private timer: NodeJS.Timeout | null = null;
  private sweeping = false;
  private stopping = false;
  private currentSweep: Promise<unknown> | null = null;
  /** Rows this instance claimed but has not started, with the lease time the database stored. */
  private readonly unstarted = new Map<string, Date>();
  private now: () => Date = () => new Date();
  private random: () => number = Math.random;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
  ) {}

  get deliveryDisabled(): boolean {
    const raw = this.config.get<string>('HARVEST_WATCH_DELIVERY_DISABLED')?.trim().toLowerCase();
    return raw === 'true' || raw === '1';
  }

  onModuleInit() {
    if (this.config.get<string>('NODE_ENV') === 'test') return;
    if (this.deliveryDisabled) {
      this.logger.warn('Harvest watch delivery disabled (HARVEST_WATCH_DELIVERY_DISABLED)');
      return;
    }
    this.timer = setInterval(() => void this.sweep(), WATCH_SWEEP_INTERVAL_MS);
    this.timer.unref?.();
  }

  /**
   * Stops claiming, hands rows not yet started back at once, then lets the send in
   * flight finish (bounded: the platform may kill the process sooner).
   */
  async onModuleDestroy() {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.releaseUnstarted().catch((error) => {
      this.logger.error(`harvest-watch release failed error=${errorLabel(error)}`);
    });
    if (!this.currentSweep) return;
    let timeout: NodeJS.Timeout | undefined;
    await Promise.race([
      this.currentSweep,
      new Promise((resolve) => {
        timeout = setTimeout(resolve, WATCH_SHUTDOWN_GRACE_MS);
      }),
    ]);
    clearTimeout(timeout);
  }

  /**
   * Called after a product save or an admin approval. Only moves armed watches
   * to pending; nothing is sent inside the request.
   */
  async recordListingChange(args: {
    productId: string;
    previousStatus: string | null;
    previousPreorder: boolean;
    nextStatus: string | null;
    nextPreorder: boolean;
    wasPublic: boolean;
    isPublic: boolean;
  }): Promise<number> {
    const event = listingWatchEvent(args);
    if (!event) return 0;
    const now = this.now();
    const result = await this.prisma.harvestWatch.updateMany({
      where: { productId: args.productId, deliveryStatus: S.armed },
      data: {
        deliveryStatus: S.pending,
        eventType: event,
        eventAt: now,
        nextAttemptAt: new Date(now.getTime() + WATCH_DEBOUNCE_MS),
      },
    });
    return result.count;
  }

  /**
   * One sweeper pass. Safe to run concurrently on several instances. Never
   * rejects: it runs from a timer, where an unhandled rejection would stop the API.
   */
  sweep(): Promise<{ recovered: number; processed: number }> {
    if (this.sweeping || this.stopping) return Promise.resolve({ recovered: 0, processed: 0 });
    this.sweeping = true;
    const run = this.runSweep().finally(() => {
      this.sweeping = false;
    });
    this.currentSweep = run;
    return run;
  }

  private async runSweep(): Promise<{ recovered: number; processed: number }> {
    try {
      const recovered = await this.recoverStaleLeases();
      const claimed = await this.claimDue(
        this.mail.driver === 'smtp' ? WATCH_SWEEP_BATCH_SMTP : WATCH_SWEEP_BATCH,
      );
      for (const row of claimed) this.unstarted.set(row.id, row.claimedAt);
      let processed = 0;
      for (const { id, claimedAt } of claimed) {
        if (this.stopping) break;
        if (!this.unstarted.delete(id)) continue;
        await this.deliver(id, claimedAt).catch((error) => {
          this.logger.error(
            `harvest-watch delivery crashed watch=${id} error=${errorLabel(error)}`,
          );
        });
        processed += 1;
      }
      if (this.stopping) await this.releaseUnstarted();
      return { recovered, processed };
    } catch (error) {
      this.logger.error(`harvest-watch sweep failed error=${errorLabel(error)}`);
      return { recovered: 0, processed: 0 };
    }
  }

  /** Claimed rows this instance will not start go back unspent, unless the lease moved on. */
  private async releaseUnstarted(): Promise<void> {
    const rows = [...this.unstarted.entries()];
    this.unstarted.clear();
    let released = 0;
    for (const [id, claimedAt] of rows) {
      const result = await this.prisma.harvestWatch.updateMany({
        where: { id, deliveryStatus: S.sending, lastAttemptAt: claimedAt, sendStartedAt: null },
        data: { deliveryStatus: S.pending, attempts: { decrement: 1 } },
      });
      released += result.count;
    }
    if (rows.length > 0) this.logger.log(`harvest-watch delivery released=${released}`);
  }

  /**
   * Claims due rows. Attempts are counted at claim, so a crash mid-send still
   * uses up the attempt.
   */
  async claimDue(limit = WATCH_SWEEP_BATCH): Promise<Array<{ id: string; claimedAt: Date }>> {
    const now = this.now();
    // The lease is fenced on the value Postgres stored and returned, not on `now`,
    // so the fence holds whatever the session time zone is.
    const rows = await this.prisma.$queryRaw<Array<{ id: string; claimedAt: Date }>>`
      UPDATE "harvest_watches"
      SET "deliveryStatus" = 'sending'::"WatchDeliveryStatus",
          "attempts" = "attempts" + 1,
          "lastAttemptAt" = ${now},
          "sendStartedAt" = NULL
      WHERE "id" IN (
        SELECT "id" FROM "harvest_watches"
        WHERE "deliveryStatus" = 'pending'::"WatchDeliveryStatus"
          AND "nextAttemptAt" <= ${now}
        ORDER BY "nextAttemptAt"
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING "id", "lastAttemptAt" AS "claimedAt"`;
    return rows;
  }

  /** A "sending" row whose lease expired: the process died mid-attempt. */
  async recoverStaleLeases(): Promise<number> {
    const cutoff = new Date(this.now().getTime() - WATCH_SENDING_LEASE_MS);
    const smtp = this.mail.driver === 'smtp';
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{ id: string; attempts: number; manualRetryUsed: boolean; unsent: boolean }>
      >`
        SELECT "id", "attempts", "manualRetryUsed", "sendStartedAt" IS NULL AS "unsent"
        FROM "harvest_watches"
        WHERE "deliveryStatus" = 'sending'::"WatchDeliveryStatus"
          AND "lastAttemptAt" < ${cutoff}
        LIMIT 50
        FOR UPDATE SKIP LOCKED`;
      for (const row of rows) {
        if (row.unsent) {
          // The attempt never reached the provider: give it back and retry now.
          await tx.harvestWatch.update({
            where: { id: row.id },
            data: {
              deliveryStatus: S.pending,
              attempts: { decrement: 1 },
              nextAttemptAt: this.now(),
              lastErrorClass: 'stale_lease',
            },
          });
          this.logger.warn(
            `harvest-watch delivery watch=${row.id} outcome=stale_unsent next=pending`,
          );
          continue;
        }
        // The provider call may have gone out. Only Resend's idempotency key makes a retry safe.
        const result: MailAttemptResult = smtp
          ? { kind: 'ambiguous', errorClass: 'ambiguous', providerStatus: 'none' }
          : { kind: 'temporary', errorClass: 'stale_lease', providerStatus: 'none' };
        const decision = decideAfterAttempt({
          result,
          attempts: row.attempts,
          manual: row.manualRetryUsed,
          now: this.now(),
          random: this.random,
        });
        await tx.harvestWatch.update({
          where: { id: row.id },
          data: this.decisionData(decision, result),
        });
        this.logAttempt({
          watchId: row.id,
          productId: null,
          attempt: row.attempts,
          manual: row.manualRetryUsed,
          result,
          next: decision.status,
          durationMs: 0,
        });
      }
      return rows.length;
    });
  }

  /** `claimedAt` is this instance's lease; the row is skipped if the lease has moved on. */
  async deliver(watchId: string, claimedAt: Date): Promise<void> {
    const watch = await this.prisma.harvestWatch.findUnique({
      where: { id: watchId },
      include: {
        user: {
          select: { id: true, email: true, locale: true, displayName: true, blockedAt: true },
        },
        product: {
          select: {
            id: true,
            title: true,
            category: true,
            harvestStatus: true,
            preorderEnabled: true,
            supplyPreorderConfirmedCategory: true,
            isPublished: true,
            moderationStatus: true,
            ownerUserId: true,
            isDemo: true,
            owner: { select: { displayName: true } },
            farm: { select: { name: true, isDemo: true } },
            images: { take: 1, select: { id: true } },
          },
        },
      },
    });
    if (!watch || watch.deliveryStatus !== S.sending) return;
    // Renew the lease for this row, and fence every later write on it, so a row
    // another instance recovered (or recovered and re-claimed) is left alone.
    const leaseAt = this.now();
    const renewed = await this.prisma.harvestWatch.updateMany({
      where: { id: watch.id, deliveryStatus: S.sending, lastAttemptAt: claimedAt },
      data: { lastAttemptAt: leaseAt },
    });
    if (renewed.count !== 1) return;
    const sending = { id: watch.id, deliveryStatus: S.sending, lastAttemptAt: leaseAt };

    if (
      watch.user.blockedAt ||
      watch.user.id === watch.product.ownerUserId ||
      recordIsDemo(watch.product)
    ) {
      await this.prisma.harvestWatch.updateMany({
        where: sending,
        data: { deliveryStatus: S.skipped, nextAttemptAt: null },
      });
      this.logger.log(`harvest-watch delivery watch=${watch.id} outcome=skipped`);
      return;
    }

    const event = currentWatchEvent({
      isPublic: isPubliclyListedProduct(watch.product),
      harvestStatus: watch.product.harvestStatus,
      preorderEnabled: effectivePreorderEnabled(watch.product),
    });
    if (!event) {
      await this.prisma.harvestWatch.updateMany({
        where: sending,
        data: rearmedWatchData(this.now()),
      });
      this.logger.log(`harvest-watch delivery watch=${watch.id} outcome=withdrawn`);
      return;
    }

    let payload = watch.payload as unknown as StoredPayload | null;
    if (!payload) {
      payload = await this.renderAndRecordEvent(watch, event, sending);
      if (!payload) return;
    }

    const marked = await this.prisma.harvestWatch.updateMany({
      where: sending,
      data: { sendStartedAt: this.now() },
    });
    if (marked.count !== 1) {
      this.logger.warn(`harvest-watch delivery watch=${watch.id} outcome=fenced_out`);
      return;
    }

    const message = { to: payload.to, subject: payload.subject, text: payload.text };
    const started = Date.now();
    const result = await this.mail.sendSingleAttempt(message, {
      idempotencyKey: watchIdempotencyKey(watch.id, watch.armedAt),
      from: payload.from,
    });
    const decision = decideAfterAttempt({
      result,
      attempts: watch.attempts,
      manual: watch.manualRetryUsed,
      now: this.now(),
      random: this.random,
    });
    const recorded = await this.prisma.harvestWatch.updateMany({
      where: sending,
      data: this.decisionData(decision, result),
    });
    this.logAttempt({
      watchId: watch.id,
      productId: watch.product.id,
      attempt: watch.attempts,
      manual: watch.manualRetryUsed,
      result,
      next: recorded.count === 1 ? decision.status : 'fenced_out',
      durationMs: Date.now() - started,
    });
  }

  /**
   * First attempt of an event: render the email once and create the in-app
   * notification in the same transaction, so neither happens twice.
   */
  private async renderAndRecordEvent(
    watch: {
      id: string;
      userId: string;
      armedAt: Date;
      attempts: number;
      manualRetryUsed: boolean;
      user: { email: string; locale: string; displayName: string | null };
      product: {
        id: string;
        title: string;
        category: string | null;
        harvestStatus: string | null;
        owner: { displayName: string | null };
        farm: { name: string } | null;
      };
    },
    event: PrismaWatchEventType,
    sending: Prisma.HarvestWatchWhereInput,
  ): Promise<StoredPayload | null> {
    let rendered;
    try {
      rendered = this.notifications.renderHarvestWatchEvent({
        user: watch.user,
        productId: watch.product.id,
        productTitle: watch.product.title,
        farmName: watch.product.farm?.name || watch.product.owner.displayName?.trim() || 'Seller',
        category: watch.product.category,
        harvestStatus: watch.product.harvestStatus,
        eventType: event,
      });
    } catch {
      const result: MailAttemptResult = {
        kind: 'permanent',
        errorClass: 'render_failed',
        providerStatus: 'none',
      };
      await this.prisma.harvestWatch.updateMany({
        where: sending,
        data: this.decisionData({ status: 'failed' }, result),
      });
      this.logAttempt({
        watchId: watch.id,
        productId: watch.product.id,
        attempt: watch.attempts,
        manual: watch.manualRetryUsed,
        result,
        next: 'failed',
        durationMs: 0,
      });
      return null;
    }

    // The sender is stored too: a retry with a different From would not match
    // the idempotency key's original request.
    const payload: StoredPayload = { ...rendered.email, from: this.mail.fromAddress };
    const recorded = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.harvestWatch.updateMany({
        where: { ...sending, payload: { equals: Prisma.DbNull } },
        data: { payload, eventType: event },
      });
      if (updated.count !== 1) return false;
      await tx.userNotification.create({
        data: {
          userId: watch.userId,
          type: rendered.inApp.type,
          productId: watch.product.id,
          title: rendered.inApp.title,
          body: rendered.inApp.body,
          href: rendered.inApp.href,
        },
      });
      return true;
    });
    return recorded ? payload : null;
  }

  private decisionData(
    decision: ReturnType<typeof decideAfterAttempt>,
    result: MailAttemptResult,
  ): Prisma.HarvestWatchUpdateManyMutationInput {
    const now = this.now();
    if (decision.status === 'sent') {
      return {
        deliveryStatus: S.sent,
        sentAt: now,
        nextAttemptAt: null,
        lastErrorClass: null,
        providerMessageId: result.kind === 'sent' ? result.providerMessageId : null,
      };
    }
    const errorClass = result.kind === 'sent' ? null : result.errorClass;
    if (decision.status === 'pending') {
      return {
        deliveryStatus: S.pending,
        nextAttemptAt: decision.nextAttemptAt,
        lastErrorClass: errorClass,
      };
    }
    return {
      deliveryStatus: S.failed,
      failedAt: now,
      nextAttemptAt: null,
      lastErrorClass: errorClass,
    };
  }

  private logAttempt(args: {
    watchId: string;
    productId: string | null;
    attempt: number;
    manual: boolean;
    result: MailAttemptResult;
    next: string;
    durationMs: number;
  }) {
    const { result } = args;
    const detail =
      result.kind === 'sent'
        ? `outcome=sent deduplicated=${result.deduplicated}`
        : `outcome=${result.kind} class=${result.errorClass} status=${result.providerStatus}`;
    const attempt = args.manual ? 'manual' : `${args.attempt}/${WATCH_MAX_AUTOMATIC_ATTEMPTS}`;
    const line = `harvest-watch delivery watch=${args.watchId} product=${args.productId ?? '-'} attempt=${attempt} driver=${this.mail.driver} ${detail} next=${args.next} durationMs=${args.durationMs}`;
    if (result.kind !== 'sent' && result.errorClass === 'credentials') {
      this.logger.error(line);
    } else if (result.kind === 'sent') {
      this.logger.log(line);
    } else {
      this.logger.warn(line);
    }
  }

  async overview(): Promise<HarvestWatchDeliveryOverview> {
    const [groups, failed] = await Promise.all([
      this.prisma.harvestWatch.groupBy({ by: ['deliveryStatus'], _count: { _all: true } }),
      this.prisma.harvestWatch.findMany({
        where: { deliveryStatus: S.failed },
        orderBy: { failedAt: 'desc' },
        take: 50,
        select: {
          id: true,
          eventType: true,
          lastErrorClass: true,
          attempts: true,
          manualRetryUsed: true,
          lastAttemptAt: true,
          failedAt: true,
          deliveryStatus: true,
          product: { select: { id: true, title: true } },
          user: { select: { displayName: true } },
        },
      }),
    ]);
    const counts = Object.fromEntries(WATCH_DELIVERY_STATUSES.map((s) => [s, 0])) as Record<
      WatchDeliveryStatus,
      number
    >;
    for (const group of groups) counts[group.deliveryStatus] = group._count._all;
    return {
      counts,
      deliveryDisabled: this.deliveryDisabled,
      failed: failed.map((row) => ({
        id: row.id,
        productId: row.product.id,
        productTitle: row.product.title,
        buyerDisplayName: row.user.displayName,
        eventType: row.eventType,
        lastErrorClass: row.lastErrorClass,
        attempts: row.attempts,
        manualRetryUsed: row.manualRetryUsed,
        lastAttemptAt: row.lastAttemptAt?.toISOString() ?? null,
        failedAt: row.failedAt?.toISOString() ?? null,
        retryAllowed: manualRetryAllowed(row),
      })),
    };
  }

  /**
   * Admin "Retry once": schedules exactly one more attempt for a failed event,
   * with the same idempotency key and stored payload.
   */
  async retryOnce(
    watchId: string,
    adminUserId: string,
  ): Promise<{ id: string; deliveryStatus: 'pending' }> {
    const watch = await this.prisma.harvestWatch.findUnique({
      where: { id: watchId },
      select: { id: true, deliveryStatus: true, manualRetryUsed: true, lastErrorClass: true },
    });
    if (!watch) throw new NotFoundException('Watch not found');
    if (!manualRetryAllowed(watch)) {
      throw new ConflictException('This delivery cannot be retried');
    }
    const updated = await this.prisma.harvestWatch.updateMany({
      where: {
        id: watchId,
        deliveryStatus: S.failed,
        manualRetryUsed: false,
        OR: [
          { lastErrorClass: null },
          { lastErrorClass: { notIn: [...PERMANENT_WATCH_ERROR_CLASSES] } },
        ],
      },
      data: {
        deliveryStatus: S.pending,
        manualRetryUsed: true,
        nextAttemptAt: this.now(),
        failedAt: null,
      },
    });
    if (updated.count !== 1) throw new ConflictException('This delivery cannot be retried');
    this.logger.log(`harvest-watch delivery watch=${watchId} retry-once admin=${adminUserId}`);
    return { id: watchId, deliveryStatus: 'pending' };
  }
}
