import { PrismaClient } from '@prisma/client';
import { CatalogTranslationService } from './catalog-translation.service';
import { createTestPrismaClient, hasTestDatabase } from '../test-support/database';
import { UsersService } from '../users/users.service';
import type { PrismaService } from '../prisma/prisma.service';

const LOCK_ID = 'catalog-source-locale';

function mockTranslation() {
  return {
    providerName: 'mock',
    translateText: jest.fn(),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

async function readLock(prisma: PrismaClient) {
  const rows = await prisma.$queryRaw<
    Array<{
      lockedAt: Date | null;
      lockedBy: string | null;
      fence: number;
      status: string;
    }>
  >`SELECT "lockedAt", "lockedBy", "fence", "status" FROM "CatalogReconciliationLock" WHERE "id" = ${LOCK_ID}`;
  return rows[0] ?? null;
}

async function resetLock(prisma: PrismaClient) {
  await prisma.$executeRaw`
    INSERT INTO "CatalogReconciliationLock" ("id", "status", "fence", "updatedAt")
    VALUES (${LOCK_ID}, 'idle', 0, NOW())
    ON CONFLICT ("id") DO UPDATE
    SET "lockedAt" = NULL, "lockedBy" = NULL, "status" = 'idle', "completedAt" = NULL, "updatedAt" = NOW()
  `;
}

describe('catalog reconciliation concurrency', () => {
  let prismaA: PrismaClient;
  let prismaB: PrismaClient;

  beforeAll(() => {
    if (!hasTestDatabase()) {
      throw new Error('PostgreSQL is required for catalog reconciliation concurrency tests');
    }
    prismaA = createTestPrismaClient();
    prismaB = createTestPrismaClient();
  });

  afterAll(async () => {
    await resetLock(prismaA);
    await prismaA.$disconnect();
    await prismaB.$disconnect();
  });

  beforeEach(async () => {
    await resetLock(prismaA);
  });

  function service(prisma: PrismaClient) {
    return new CatalogTranslationService(
      prisma as unknown as PrismaService,
      mockTranslation() as never,
    );
  }

  it('lets only one of two instances reconcile, and the waiter becomes ready after success', async () => {
    const first = service(prismaA);
    const second = service(prismaB);
    const gate = deferred<void>();
    const originalFindMany = prismaA.product.findMany.bind(prismaA.product);
    let blocked = false;
    prismaA.product.findMany = ((args?: unknown) => {
      if (!blocked) {
        blocked = true;
        return gate.promise.then(() => originalFindMany(args as never));
      }
      return originalFindMany(args as never);
    }) as typeof prismaA.product.findMany;

    const firstRun = first.backfill();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(first.reconciliationStatus()).toBe('running');
    expect((await readLock(prismaA))?.lockedBy).toBeTruthy();

    const secondRun = second.backfill();
    let secondReady = false;
    const secondWait = second.whenReady().then(() => {
      secondReady = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(second.reconciliationStatus()).toBe('running');
    expect(secondReady).toBe(false);

    gate.resolve();
    await firstRun;
    await secondRun;
    await secondWait;

    expect(first.reconciliationStatus()).toBe('complete');
    expect(second.reconciliationStatus()).toBe('complete');
    expect(await readLock(prismaA)).toMatchObject({
      status: 'complete',
      lockedAt: null,
      lockedBy: null,
    });
  });

  it('keeps the waiting instance pending for more than 60 seconds, then marks it complete', async () => {
    const first = service(prismaA);
    const second = service(prismaB);
    first.configureReconciliationTiming({ lockHeartbeatMs: 1_000, lockWaitPollMs: 200 });
    second.configureReconciliationTiming({ lockWaitPollMs: 200 });

    const gate = deferred<void>();
    const originalFindMany = prismaA.product.findMany.bind(prismaA.product);
    let blocked = false;
    prismaA.product.findMany = ((args?: unknown) => {
      if (!blocked) {
        blocked = true;
        return gate.promise.then(() => originalFindMany(args as never));
      }
      return originalFindMany(args as never);
    }) as typeof prismaA.product.findMany;

    const firstRun = first.backfill();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const secondRun = second.backfill();
    const started = Date.now();
    await new Promise((resolve) => setTimeout(resolve, 61_000));
    expect(Date.now() - started).toBeGreaterThan(60_000);
    expect(second.reconciliationStatus()).toBe('running');
    await expect(
      Promise.race([
        second.whenReady().then(() => 'ready'),
        new Promise((resolve) => setTimeout(() => resolve('waiting'), 50)),
      ]),
    ).resolves.toBe('waiting');

    gate.resolve();
    await firstRun;
    await secondRun;
    expect(second.reconciliationStatus()).toBe('complete');
    await expect(second.whenReady()).resolves.toBeUndefined();
  }, 90_000);

  it('keeps the lease alive with heartbeats while processing lasts longer than the stale window', async () => {
    const first = service(prismaA);
    const second = service(prismaB);
    first.configureReconciliationTiming({ lockStaleMs: 1_200, lockHeartbeatMs: 250 });
    second.configureReconciliationTiming({ lockStaleMs: 1_200, lockWaitPollMs: 100 });

    const gate = deferred<void>();
    const originalFindMany = prismaA.product.findMany.bind(prismaA.product);
    let blocked = false;
    prismaA.product.findMany = ((args?: unknown) => {
      if (!blocked) {
        blocked = true;
        return gate.promise.then(() => originalFindMany(args as never));
      }
      return originalFindMany(args as never);
    }) as typeof prismaA.product.findMany;

    const firstRun = first.backfill();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const fenceBefore = (await readLock(prismaA))?.fence;
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    const held = await readLock(prismaA);
    expect(held?.lockedBy).toBeTruthy();
    expect(held?.fence).toBe(fenceBefore);
    expect(Date.now() - new Date(held!.lockedAt!).getTime()).toBeLessThan(1_200);

    const secondRun = second.backfill();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect((await readLock(prismaB))?.fence).toBe(fenceBefore);
    expect(second.reconciliationStatus()).toBe('running');

    gate.resolve();
    await firstRun;
    await secondRun;
    expect(second.reconciliationStatus()).toBe('complete');
  });

  it('lets another instance take over after the lease expires', async () => {
    const first = service(prismaA);
    const second = service(prismaB);
    first.configureReconciliationTiming({ lockStaleMs: 800, lockHeartbeatMs: 60_000 });
    second.configureReconciliationTiming({ lockStaleMs: 800, lockWaitPollMs: 100 });

    const gate = deferred<void>();
    const originalFindMany = prismaA.product.findMany.bind(prismaA.product);
    let blocked = false;
    prismaA.product.findMany = ((args?: unknown) => {
      if (!blocked) {
        blocked = true;
        return gate.promise.then(() => originalFindMany(args as never));
      }
      return originalFindMany(args as never);
    }) as typeof prismaA.product.findMany;

    const firstRun = first.backfill();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const before = await readLock(prismaA);
    first.pauseReconciliationHeartbeat();
    await new Promise((resolve) => setTimeout(resolve, 1_000));

    const secondRun = second.backfill();
    const deadline = Date.now() + 3_000;
    let after = await readLock(prismaB);
    while ((after?.fence ?? 0) <= (before?.fence ?? 0) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      after = await readLock(prismaB);
    }
    expect(after?.fence).toBeGreaterThan(before!.fence);

    gate.resolve();
    await secondRun;
    await firstRun;
    expect(second.reconciliationStatus()).toBe('complete');
    expect(first.reconciliationStatus()).toBe('complete');
  });

  it('lets the new owner write through the fenced path and rejects the paused owner write', async () => {
    const first = service(prismaA);
    const second = service(prismaB);
    first.configureReconciliationTiming({ lockStaleMs: 800, lockHeartbeatMs: 60_000 });
    second.configureReconciliationTiming({ lockStaleMs: 800, lockWaitPollMs: 100 });

    const suffix = `${Date.now()}`;
    const productId = `lease-race-${suffix}`;
    const owner = await prismaA.user.create({
      data: {
        email: `lease-race-${suffix}@example.test`,
        role: 'farmer',
        locale: 'en',
      },
    });
    await prismaA.product.create({
      data: {
        id: productId,
        ownerUserId: owner.id,
        title: 'ყურძენი სარეკონსილაციო',
        description: 'ქართული პროდუქტი',
        category: 'fruits',
        unit: 'kg',
        sourceLocale: 'en',
        isPublished: false,
      },
    });

    const pause = first.armCriticalWritePause();
    const firstRun = first.backfill();
    const farmGate = deferred<void>();
    const originalFarmFindMany = prismaB.farm.findMany.bind(prismaB.farm);
    let farmsBlocked = false;
    let secondRun: Promise<void> | undefined;
    prismaB.farm.findMany = ((args?: unknown) => {
      if (!farmsBlocked) {
        farmsBlocked = true;
        return farmGate.promise.then(() => originalFarmFindMany(args as never));
      }
      return originalFarmFindMany(args as never);
    }) as typeof prismaB.farm.findMany;

    try {
      await Promise.race([
        pause.reached,
        firstRun.then(() => {
          throw new Error('Instance A finished before the critical write pause');
        }),
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error('Instance A did not reach the critical write pause')),
            10_000,
          ),
        ),
      ]);

      const pausedProduct = await prismaA.product.findUnique({ where: { id: productId } });
      expect(pausedProduct?.sourceLocale).toBe('en');

      const before = await readLock(prismaA);
      expect(before?.lockedBy).toBeTruthy();
      first.pauseReconciliationHeartbeat();
      await new Promise((resolve) => setTimeout(resolve, 1_000));

      // A already decided to write ka. Give B different source copy so its fenced
      // write stores ru, which A would overwrite with ka if the stale write landed.
      await prismaA.product.update({
        where: { id: productId },
        data: {
          title: 'Русский виноград для сверки',
          description: 'Русский продукт',
        },
      });

      secondRun = second.backfill();
      const takeoverDeadline = Date.now() + 3_000;
      let afterTakeover = await readLock(prismaB);
      while ((afterTakeover?.fence ?? 0) <= (before?.fence ?? 0) && Date.now() < takeoverDeadline) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        afterTakeover = await readLock(prismaB);
      }
      expect(afterTakeover?.fence).toBeGreaterThan(before!.fence);
      expect(afterTakeover?.lockedBy).toBeTruthy();
      expect(afterTakeover?.lockedBy).not.toBe(before!.lockedBy);

      const writeDeadline = Date.now() + 10_000;
      let afterOwnerWrite = await prismaB.product.findUnique({ where: { id: productId } });
      while (afterOwnerWrite?.sourceLocale !== 'ru' && Date.now() < writeDeadline) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        afterOwnerWrite = await prismaB.product.findUnique({ where: { id: productId } });
      }
      expect(afterOwnerWrite?.sourceLocale).toBe('ru');
      expect(first.reconciliationStatus()).toBe('running');
      expect(second.reconciliationStatus()).toBe('running');
      expect((await readLock(prismaB))?.fence).toBe(afterTakeover!.fence);
      expect((await readLock(prismaB))?.lockedBy).toBe(afterTakeover!.lockedBy);

      pause.resume();
      await new Promise((resolve) => setTimeout(resolve, 400));

      const afterResume = await prismaA.product.findUnique({ where: { id: productId } });
      expect(afterResume?.sourceLocale).toBe('ru');
      expect((await readLock(prismaA))?.fence).toBe(afterTakeover!.fence);
      expect(first.reconciliationStatus()).toBe('running');

      farmGate.resolve();
      await secondRun;
      await firstRun;

      const finished = await prismaA.product.findUnique({ where: { id: productId } });
      expect(finished?.sourceLocale).toBe('ru');
      expect(first.reconciliationStatus()).toBe('complete');
      expect(second.reconciliationStatus()).toBe('complete');
    } finally {
      pause.resume();
      farmGate.resolve();
      prismaB.farm.findMany = originalFarmFindMany;
      await secondRun?.catch(() => undefined);
      await firstRun.catch(() => undefined);
      await prismaA.product.delete({ where: { id: productId } }).catch(() => undefined);
      await prismaA.user.delete({ where: { id: owner.id } }).catch(() => undefined);
    }
  }, 60_000);

  it('holds a public profile request until reconciliation finishes', async () => {
    const catalog = service(prismaA);
    const gate = deferred<void>();
    const originalFindMany = prismaA.product.findMany.bind(prismaA.product);
    let blocked = false;
    prismaA.product.findMany = ((args?: unknown) => {
      if (!blocked) {
        blocked = true;
        return gate.promise.then(() => originalFindMany(args as never));
      }
      return originalFindMany(args as never);
    }) as typeof prismaA.product.findMany;

    const users = new UsersService(
      prismaB as unknown as PrismaService,
      { summaryForUser: jest.fn() } as never,
      catalog,
    );
    const run = catalog.backfill();
    await new Promise((resolve) => setTimeout(resolve, 50));

    let settled = false;
    const profile = users.getPublicProfile('missing-user').then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(settled).toBe(false);

    gate.resolve();
    await run;
    await profile;
    expect(settled).toBe(true);
  });
});
