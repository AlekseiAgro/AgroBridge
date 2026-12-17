import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { RfqsService } from './rfqs.service';

describe('RfqsService', () => {
  const prisma = {
    product: { findUnique: jest.fn() },
    farm: { findUnique: jest.fn() },
    rfq: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
      delete: jest.fn(),
    },
    rfqOffer: { create: jest.fn() },
  };

  const notifications = {
    notifyRfqCreated: jest.fn().mockResolvedValue(undefined),
    notifyRfqOfferCreated: jest.fn().mockResolvedValue(undefined),
    notifyRfqAccepted: jest.fn().mockResolvedValue(undefined),
    notifyRfqDeclinedByBuyer: jest.fn().mockResolvedValue(undefined),
    notifyRfqDeclinedByFarmer: jest.fn().mockResolvedValue(undefined),
    notifyRfqCancelled: jest.fn().mockResolvedValue(undefined),
  };

  let service: RfqsService;

  const buyer = {
    id: 'buyer1',
    email: 'buyer@example.com',
    role: 'buyer' as const,
    locale: 'en' as const,
    displayName: 'Buyer',
  };

  const farmer = {
    id: 'farmer1',
    email: 'farmer@example.com',
    role: 'farmer' as const,
    locale: 'ka' as const,
    displayName: 'Farmer',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new RfqsService(prisma as never, notifications as never);
  });

  it('rejects RFQ for own product', async () => {
    prisma.product.findUnique.mockResolvedValue({
      id: 'p1',
      title: 'Hazelnuts',
      ownerUserId: farmer.id,
      farmId: null,
      unit: 'kg',
      isPublished: true,
      moderationStatus: 'approved',
      owner: {
        id: farmer.id,
        email: farmer.email,
        locale: farmer.locale,
        displayName: farmer.displayName,
      },
      farm: null,
    });

    await expect(
      service.create(farmer, { productId: 'p1', quantity: '100' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a quote request for a demo product', async () => {
    prisma.product.findUnique.mockResolvedValue({
      id: 'p1',
      title: 'Hazelnuts',
      ownerUserId: farmer.id,
      farmId: 'f1',
      unit: 'kg',
      isPublished: true,
      moderationStatus: 'approved',
      isDemo: true,
      owner: {
        id: farmer.id,
        email: farmer.email,
        locale: farmer.locale,
        displayName: farmer.displayName,
      },
      farm: { id: 'f1', name: 'Demo farm', isDemo: true },
    });

    await expect(
      service.create(buyer, { productId: 'p1', quantity: '100' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.rfq.create).not.toHaveBeenCalled();
  });

  it('rejects a quote when the product is demo and its farm is not', async () => {
    prisma.product.findUnique.mockResolvedValue({
      id: 'p1',
      title: 'Hazelnuts',
      ownerUserId: farmer.id,
      farmId: 'f1',
      unit: 'kg',
      category: 'nuts',
      isPublished: true,
      moderationStatus: 'approved',
      isDemo: true,
      harvestStatus: 'available',
      preorderEnabled: false,
      supplyPreorderConfirmedCategory: null,
      images: [{ id: 'img1' }],
      owner: {
        id: farmer.id,
        email: farmer.email,
        locale: farmer.locale,
        displayName: farmer.displayName,
      },
      farm: { id: 'f1', name: 'Real farm', isDemo: false },
    });

    await expect(
      service.create(buyer, { productId: 'p1', quantity: '100' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.product.findUnique).toHaveBeenCalledWith({
      where: { id: 'p1' },
      select: expect.objectContaining({
        isDemo: true,
        farm: { select: { id: true, name: true, isDemo: true } },
      }),
    });
    expect(prisma.rfq.create).not.toHaveBeenCalled();
  });

  it('creates an RFQ for a published approved product with a real title', async () => {
    const createdAt = new Date('2026-08-01T10:00:00.000Z');
    prisma.product.findUnique.mockResolvedValue({
      id: 'p1',
      title: 'Hazelnuts',
      ownerUserId: farmer.id,
      farmId: 'f1',
      unit: 'kg',
      isPublished: true,
      moderationStatus: 'approved',
      owner: {
        id: farmer.id,
        email: farmer.email,
        locale: farmer.locale,
        displayName: farmer.displayName,
      },
      farm: { id: 'f1', name: 'Farm' },
    });
    prisma.rfq.create.mockResolvedValue({
      id: 'rfq1',
      buyerId: buyer.id,
      status: 'pending',
      quantity: '100',
      unit: 'kg',
      message: null,
      createdAt,
      updatedAt: createdAt,
      completedAt: null,
      product: {
        id: 'p1',
        title: 'Hazelnuts',
        ownerUserId: farmer.id,
        owner: {
          id: farmer.id,
          email: farmer.email,
          locale: farmer.locale,
          displayName: farmer.displayName,
        },
      },
      farm: { id: 'f1', name: 'Farm', region: null, ownerId: farmer.id },
      buyer: {
        id: buyer.id,
        displayName: buyer.displayName,
        email: buyer.email,
        locale: buyer.locale,
      },
      offer: null,
      ratings: [],
    });

    const result = await service.create(buyer, { productId: 'p1', quantity: '100' });
    expect(result.id).toBe('rfq1');
    expect(result.product.title).toBe('Hazelnuts');
    expect(prisma.rfq.create).toHaveBeenCalledTimes(1);
    expect(notifications.notifyRfqCreated).toHaveBeenCalledWith(
      expect.objectContaining({ productTitle: 'Hazelnuts', rfqId: 'rfq1' }),
    );
  });

  it('rejects RFQ for unpublished product', async () => {
    prisma.product.findUnique.mockResolvedValue(null);

    await expect(
      service.create(buyer, { productId: 'missing', quantity: '100' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.rfq.create).not.toHaveBeenCalled();
  });

  it('rejects RFQ for a published draft title and does not create a row', async () => {
    prisma.product.findUnique.mockResolvedValue({
      id: 'p1',
      title: 'Новый товар',
      ownerUserId: farmer.id,
      farmId: null,
      unit: 'kg',
      isPublished: true,
      moderationStatus: 'approved',
      owner: {
        id: farmer.id,
        email: farmer.email,
        locale: farmer.locale,
        displayName: farmer.displayName,
      },
      farm: null,
    });

    await expect(
      service.create(buyer, { productId: 'p1', quantity: '100' }),
    ).rejects.toMatchObject({ message: 'Product not found' });
    expect(prisma.rfq.create).not.toHaveBeenCalled();
    expect(notifications.notifyRfqCreated).not.toHaveBeenCalled();
  });

  function listedProduct(harvestStatus: string | null) {
    return {
      id: 'p1',
      title: 'Hazelnuts',
      ownerUserId: farmer.id,
      farmId: 'f1',
      unit: 'kg',
      isPublished: true,
      moderationStatus: 'approved',
      harvestStatus,
      owner: {
        id: farmer.id,
        email: farmer.email,
        locale: farmer.locale,
        displayName: farmer.displayName,
      },
      farm: { id: 'f1', name: 'Farm' },
    };
  }

  it.each(['available', 'limited'] as const)(
    'allows an RFQ when harvest status is %s',
    async (harvestStatus) => {
      prisma.product.findUnique.mockResolvedValue(listedProduct(harvestStatus));
      prisma.rfq.create.mockResolvedValue({
        id: 'rfq1',
        buyerId: buyer.id,
        status: 'pending',
        quantity: '100',
        unit: 'kg',
        message: null,
        createdAt: new Date('2026-08-01T10:00:00.000Z'),
        updatedAt: new Date('2026-08-01T10:00:00.000Z'),
        completedAt: null,
        product: {
          id: 'p1',
          title: 'Hazelnuts',
          ownerUserId: farmer.id,
          owner: {
            id: farmer.id,
            email: farmer.email,
            locale: farmer.locale,
            displayName: farmer.displayName,
          },
        },
        farm: { id: 'f1', name: 'Farm', region: null, ownerId: farmer.id },
        buyer: {
          id: buyer.id,
          displayName: buyer.displayName,
          email: buyer.email,
          locale: buyer.locale,
        },
        offer: null,
        ratings: [],
      });

      const result = await service.create(buyer, { productId: 'p1', quantity: '100' });
      expect(result.id).toBe('rfq1');
      expect(prisma.rfq.create).toHaveBeenCalledTimes(1);
    },
  );

  it('rejects a direct RFQ create when the product is sold out', async () => {
    prisma.product.findUnique.mockResolvedValue(listedProduct('soldOut'));

    await expect(
      service.create(buyer, { productId: 'p1', quantity: '100' }),
    ).rejects.toMatchObject({
      message: 'This product is currently unavailable',
    });
    expect(prisma.rfq.create).not.toHaveBeenCalled();
    expect(notifications.notifyRfqCreated).not.toHaveBeenCalled();
  });

  it('allows an RFQ again after the harvest returns to available or limited', async () => {
    prisma.rfq.create.mockResolvedValue({
      id: 'rfq-back',
      buyerId: buyer.id,
      status: 'pending',
      quantity: '100',
      unit: 'kg',
      message: null,
      createdAt: new Date('2026-08-02T10:00:00.000Z'),
      updatedAt: new Date('2026-08-02T10:00:00.000Z'),
      completedAt: null,
      product: {
        id: 'p1',
        title: 'Hazelnuts',
        ownerUserId: farmer.id,
        owner: {
          id: farmer.id,
          email: farmer.email,
          locale: farmer.locale,
          displayName: farmer.displayName,
        },
      },
      farm: { id: 'f1', name: 'Farm', region: null, ownerId: farmer.id },
      buyer: {
        id: buyer.id,
        displayName: buyer.displayName,
        email: buyer.email,
        locale: buyer.locale,
      },
      offer: null,
      ratings: [],
    });

    prisma.product.findUnique.mockResolvedValue(listedProduct('soldOut'));
    await expect(service.create(buyer, { productId: 'p1', quantity: '10' })).rejects.toBeInstanceOf(
      BadRequestException,
    );

    for (const harvestStatus of ['available', 'limited'] as const) {
      prisma.rfq.create.mockClear();
      prisma.product.findUnique.mockResolvedValue(listedProduct(harvestStatus));
      const result = await service.create(buyer, { productId: 'p1', quantity: '10' });
      expect(result.id).toBe('rfq-back');
      expect(prisma.rfq.create).toHaveBeenCalledTimes(1);
    }
  });

  describe('pre-order quote requests', () => {
    function createdRow(isPreorder: boolean) {
      return {
        id: 'rfq-po',
        buyerId: buyer.id,
        status: 'pending',
        quantity: '100',
        unit: 'kg',
        message: null,
        isPreorder,
        createdAt: new Date('2026-08-01T10:00:00.000Z'),
        updatedAt: new Date('2026-08-01T10:00:00.000Z'),
        completedAt: null,
        product: {
          id: 'p1',
          title: 'Hazelnuts',
          ownerUserId: farmer.id,
          owner: {
            id: farmer.id,
            email: farmer.email,
            locale: farmer.locale,
            displayName: farmer.displayName,
          },
        },
        farm: { id: 'f1', name: 'Farm', region: null, ownerId: farmer.id },
        buyer: {
          id: buyer.id,
          displayName: buyer.displayName,
          email: buyer.email,
          locale: buyer.locale,
        },
        offer: null,
        ratings: [],
      };
    }

    const MATRIX: Array<
      [string | null, boolean, boolean | undefined, 'blocked' | 'closed' | boolean]
    > = [
      ['soldOut', false, undefined, 'blocked'],
      ['soldOut', false, true, 'closed'],
      ['soldOut', true, undefined, true],
      ['soldOut', true, false, true],
      ['growing', true, undefined, true],
      ['growing', true, false, true],
      [null, true, undefined, true],
      ['available', true, undefined, false],
      ['available', true, false, false],
      ['available', true, true, true],
      ['limited', true, true, true],
      ['limited', true, undefined, false],
      ['available', false, true, 'closed'],
      ['growing', false, true, 'closed'],
      ['available', false, false, false],
      ['growing', false, undefined, false],
      [null, false, undefined, false],
    ];

    it.each(MATRIX)(
      'status %s, pre-order %s, buyer choice %s → %s',
      async (harvestStatus, preorderEnabled, requested, expected) => {
        prisma.product.findUnique.mockResolvedValue({
          ...listedProduct(harvestStatus),
          preorderEnabled,
        });
        prisma.rfq.create.mockImplementation(({ data }: { data: { isPreorder: boolean } }) =>
          Promise.resolve(createdRow(data.isPreorder)),
        );
        const dto = {
          productId: 'p1',
          quantity: '100',
          ...(requested === undefined ? {} : { isPreorder: requested }),
        };
        if (expected === 'blocked') {
          await expect(service.create(buyer, dto)).rejects.toMatchObject({
            message: 'This product is currently unavailable',
          });
          expect(prisma.rfq.create).not.toHaveBeenCalled();
          return;
        }
        if (expected === 'closed') {
          // The buyer chose future supply after the seller closed pre-orders.
          await expect(service.create(buyer, dto)).rejects.toBeInstanceOf(ConflictException);
          expect(prisma.rfq.create).not.toHaveBeenCalled();
          return;
        }
        const result = await service.create(buyer, dto);
        expect(prisma.rfq.create).toHaveBeenCalledWith(
          expect.objectContaining({ data: expect.objectContaining({ isPreorder: expected }) }),
        );
        expect(result.isPreorder).toBe(expected);
        expect(notifications.notifyRfqCreated).toHaveBeenCalledWith(
          expect.objectContaining({ isPreorder: expected }),
        );
      },
    );

    it('rejects a pre-order request for a supply pre-order the seller has not confirmed', async () => {
      prisma.product.findUnique.mockResolvedValue({
        ...listedProduct('available'),
        category: 'fertilizers',
        preorderEnabled: true,
        supplyPreorderConfirmedCategory: null,
      });
      await expect(
        service.create(buyer, { productId: 'p1', quantity: '100', isPreorder: true }),
      ).rejects.toBeInstanceOf(ConflictException);

      prisma.product.findUnique.mockResolvedValue({
        ...listedProduct('soldOut'),
        category: 'packaging',
        preorderEnabled: true,
        supplyPreorderConfirmedCategory: 'fertilizers',
      });
      await expect(
        service.create(buyer, { productId: 'p1', quantity: '100' }),
      ).rejects.toMatchObject({
        message: 'This product is currently unavailable',
      });
      expect(prisma.rfq.create).not.toHaveBeenCalled();
    });

    it('accepts a pre-order request once the supply pre-order is confirmed for its category', async () => {
      prisma.product.findUnique.mockResolvedValue({
        ...listedProduct('soldOut'),
        category: 'fertilizers',
        preorderEnabled: true,
        supplyPreorderConfirmedCategory: 'fertilizers',
      });
      prisma.rfq.create.mockImplementation(({ data }: { data: { isPreorder: boolean } }) =>
        Promise.resolve(createdRow(data.isPreorder)),
      );
      const result = await service.create(buyer, { productId: 'p1', quantity: '100' });
      expect(result.isPreorder).toBe(true);
    });

    it('accepts the mobile payload without isPreorder', async () => {
      prisma.product.findUnique.mockResolvedValue({
        ...listedProduct('available'),
        preorderEnabled: false,
      });
      prisma.rfq.create.mockResolvedValue(createdRow(false));
      const result = await service.create(buyer, {
        productId: 'p1',
        quantity: '100',
        unit: 'kg',
        message: 'Hello',
      });
      expect(result.isPreorder).toBe(false);
    });

    it('filters the seller inbox to pre-order requests on request', async () => {
      prisma.rfq.findMany.mockResolvedValue([]);
      await service.listInbox(farmer, { preorder: true });
      expect(prisma.rfq.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { product: { ownerUserId: farmer.id }, isPreorder: true },
        }),
      );
      await service.listInbox(farmer);
      expect(prisma.rfq.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: { product: { ownerUserId: farmer.id } } }),
      );
    });
  });

  it('rejects RFQ for a hidden draft product', async () => {
    prisma.product.findUnique.mockResolvedValue({
      id: 'p1',
      title: 'Hazelnuts',
      ownerUserId: farmer.id,
      farmId: null,
      unit: 'kg',
      isPublished: false,
      moderationStatus: 'draft',
      owner: {
        id: farmer.id,
        email: farmer.email,
        locale: farmer.locale,
        displayName: farmer.displayName,
      },
      farm: null,
    });

    await expect(
      service.create(buyer, { productId: 'p1', quantity: '100' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.rfq.create).not.toHaveBeenCalled();
  });

  it('rejects accepting when no offer exists', async () => {
    prisma.rfq.findUnique.mockResolvedValue({
      id: 'rfq1',
      buyerId: buyer.id,
      status: 'pending',
      offer: null,
      product: {
        id: 'p1',
        title: 'Hazelnuts',
        ownerUserId: farmer.id,
        owner: {
          id: farmer.id,
          email: farmer.email,
          locale: farmer.locale,
          displayName: farmer.displayName,
        },
      },
      farm: {
        id: 'f1',
        name: 'Farm',
        region: null,
        ownerId: farmer.id,
      },
      buyer: {
        id: buyer.id,
        displayName: 'Buyer',
        email: buyer.email,
        locale: buyer.locale,
      },
      ratings: [],
      quantity: '100',
      unit: 'kg',
      message: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      completedAt: null,
    });

    await expect(service.accept(buyer, 'rfq1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('counts pending inbox RFQs for the farmer', async () => {
    prisma.rfq.count.mockResolvedValue(3);

    await expect(service.pendingInboxCount(farmer)).resolves.toEqual({ count: 3 });
    expect(prisma.rfq.count).toHaveBeenCalledWith({
      where: {
        product: { ownerUserId: farmer.id },
        status: 'pending',
      },
    });
  });

  it('lists completed deals for buyer or seller', async () => {
    prisma.rfq.findMany.mockResolvedValue([]);
    await expect(service.listCompleted(farmer)).resolves.toEqual([]);
    expect(prisma.rfq.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'completed',
          OR: [{ buyerId: farmer.id }, { product: { ownerUserId: farmer.id } }],
        },
      }),
    );
  });

  it('deletes cancelled inbox RFQs for the seller', async () => {
    prisma.rfq.findUnique.mockResolvedValue({
      id: 'rfq1',
      buyerId: buyer.id,
      status: 'cancelled',
      product: {
        id: 'p1',
        title: 'Hazelnuts',
        ownerUserId: farmer.id,
        owner: {
          id: farmer.id,
          email: farmer.email,
          locale: farmer.locale,
          displayName: farmer.displayName,
        },
      },
      farm: null,
      buyer: {
        id: buyer.id,
        displayName: 'Buyer',
        email: buyer.email,
        locale: buyer.locale,
      },
      offer: null,
      ratings: [],
      quantity: '100',
      unit: 'kg',
      message: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      completedAt: null,
    });
    prisma.rfq.delete.mockResolvedValue({});

    await expect(service.removeFromInbox(farmer, 'rfq1')).resolves.toEqual({ ok: true });
    expect(prisma.rfq.delete).toHaveBeenCalledWith({ where: { id: 'rfq1' } });
  });

  it('rejects deleting non-cancelled inbox RFQs', async () => {
    prisma.rfq.findUnique.mockResolvedValue({
      id: 'rfq1',
      buyerId: buyer.id,
      status: 'pending',
      product: {
        id: 'p1',
        title: 'Hazelnuts',
        ownerUserId: farmer.id,
        owner: {
          id: farmer.id,
          email: farmer.email,
          locale: farmer.locale,
          displayName: farmer.displayName,
        },
      },
      farm: null,
      buyer: {
        id: buyer.id,
        displayName: 'Buyer',
        email: buyer.email,
        locale: buyer.locale,
      },
      offer: null,
      ratings: [],
      quantity: '100',
      unit: 'kg',
      message: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      completedAt: null,
    });

    await expect(service.removeFromInbox(farmer, 'rfq1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.rfq.delete).not.toHaveBeenCalled();
  });
});
