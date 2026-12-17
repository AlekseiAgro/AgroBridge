import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { FarmsService } from './farms.service';

describe('FarmsService', () => {
  const storage = {
    upload: jest.fn(),
    delete: jest.fn(),
  };

  const prisma = {
    farm: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    farmImage: {
      count: jest.fn(),
      create: jest.fn(),
      findFirst: jest.fn(),
      delete: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    farmDocument: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
    },
    product: {
      updateMany: jest.fn(),
    },
    rfq: {
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma)),
  };

  const verification = {
    ensureIdentityReviewSubmitted: jest.fn().mockResolvedValue(undefined),
    syncPrimaryDocumentState: jest.fn().mockResolvedValue(undefined),
  };

  let service: FarmsService;

  beforeEach(() => {
    jest.clearAllMocks();
    verification.ensureIdentityReviewSubmitted.mockResolvedValue(undefined);
    verification.syncPrimaryDocumentState.mockResolvedValue(undefined);
    service = new FarmsService(
      prisma as never,
      {
        summaryForUser: jest.fn().mockResolvedValue({ average: null, count: 0 }),
        summariesForUsers: jest.fn().mockResolvedValue(new Map()),
      } as never,
      storage as never,
      verification as never,
    );
  });

  it('links existing products when a farm profile is created', async () => {
    prisma.farm.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'farm1',
        ownerId: 'u1',
        name: 'Test Farm',
        region: null,
        description: null,
        foundedYear: null,
        farmSizeHectares: null,
        ownershipType: null,
        exportMarkets: [],
        history: null,
        verificationStatus: 'unverified',
        verificationNote: null,
        verifiedAt: null,
        companyRegistrationNumber: null,
        companyRegistryValid: null,
        createdAt: new Date(),
        updatedAt: new Date('2026-01-02T00:00:00.000Z'),
        owner: { id: 'u1', displayName: 'Nino' },
        documents: [],
        images: [],
        products: [],
        _count: { products: 0 },
      });
    prisma.farm.create.mockResolvedValue({ id: 'farm1' });
    prisma.product.updateMany.mockResolvedValue({ count: 1 });
    prisma.rfq.updateMany.mockResolvedValue({ count: 0 });

    await service.create(
      {
        id: 'u1',
        email: 'f@example.com',
        role: 'farmer',
        locale: 'ka',
        displayName: 'Nino',
      },
      { name: 'Test Farm' },
    );

    expect(prisma.product.updateMany).toHaveBeenCalledWith({
      where: { ownerUserId: 'u1', farmId: null },
      data: { farmId: 'farm1' },
    });
  });

  it('shows the owner the stored status of their own products', async () => {
    const product = {
      id: 'p1',
      ownerUserId: 'u1',
      title: 'Honey',
      description: null,
      category: 'honey',
      variety: null,
      country: 'Georgia',
      originPlace: null,
      unit: 'kg',
      minQuantity: null,
      maxQuantity: null,
      currentStock: null,
      monthlyProduction: null,
      maxAnnualProduction: null,
      seasonMonths: [],
      harvestStartAt: null,
      harvestEndAt: null,
      forecastQuantity: null,
      harvestStatus: 'growing',
      preorderEnabled: false,
      attributes: {},
      packagingTypes: [],
      packagingWeights: [],
      palletSize: null,
      incoterms: [],
      carriers: [],
      customDelivery: null,
      nearestPort: null,
      deliveryAvailable: false,
      leadTimeDays: null,
      priceFrom: 10,
      priceCurrency: 'GEL',
      priceNegotiable: false,
      priceDependsOnVolume: false,
      isPublished: true,
      moderationStatus: 'approved',
      moderationNote: null,
      images: [],
      videos: [],
      certificates: [],
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    prisma.farm.findUnique.mockResolvedValue({
      id: 'farm1',
      ownerId: 'u1',
      name: 'Test Farm',
      region: null,
      description: null,
      foundedYear: null,
      farmSizeHectares: null,
      ownershipType: null,
      exportMarkets: [],
      history: null,
      verificationStatus: 'unverified',
      verificationNote: null,
      verifiedAt: null,
      companyRegistrationNumber: null,
      companyRegistryValid: null,
      createdAt: new Date(),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
      owner: { id: 'u1', displayName: 'Nino' },
      documents: [],
      images: [],
      products: [product],
      _count: { products: 1 },
    });

    const farm = await service.getMine({
      id: 'u1',
      email: 'f@example.com',
      role: 'farmer',
      locale: 'ka',
      displayName: 'Nino',
    });

    expect(farm?.products[0].harvestStatus).toBe('growing');
    expect(farm?.products[0].qualityScore?.score).toEqual(expect.any(Number));
    expect(farm?.products[0].opportunity).not.toBeNull();
  });

  it('omits listing assessment from a public farm product list', async () => {
    const product = {
      id: 'p1',
      ownerUserId: 'u1',
      title: 'Honey',
      description: null,
      category: 'honey',
      variety: null,
      country: 'Georgia',
      originPlace: null,
      unit: 'kg',
      minQuantity: null,
      maxQuantity: null,
      currentStock: null,
      monthlyProduction: null,
      maxAnnualProduction: null,
      seasonMonths: [],
      harvestStartAt: null,
      harvestEndAt: null,
      forecastQuantity: null,
      harvestStatus: 'available',
      preorderEnabled: false,
      attributes: {},
      packagingTypes: [],
      packagingWeights: [],
      palletSize: null,
      incoterms: [],
      carriers: [],
      customDelivery: null,
      nearestPort: null,
      deliveryAvailable: false,
      leadTimeDays: null,
      priceFrom: 10,
      priceCurrency: 'GEL',
      priceNegotiable: false,
      priceDependsOnVolume: false,
      isPublished: true,
      moderationStatus: 'approved',
      moderationNote: null,
      images: [],
      videos: [],
      certificates: [],
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    prisma.farm.findUnique.mockResolvedValue({
      id: 'farm1',
      ownerId: 'u1',
      name: 'Test Farm',
      region: null,
      description: null,
      foundedYear: null,
      farmSizeHectares: null,
      ownershipType: null,
      producerType: null,
      exportMarkets: [],
      history: null,
      sourceLocale: 'en',
      translations: [],
      verificationStatus: 'unverified',
      verificationNote: 'private note',
      verifiedAt: null,
      companyRegistryName: null,
      companyRegistrationNumber: null,
      companyRegistryValid: null,
      isDemo: false,
      createdAt: new Date(),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
      owner: { id: 'u1', displayName: 'Nino', locale: 'en' },
      images: [],
      products: [product],
      _count: { products: 1 },
    });

    const farm = await service.getById('farm1', 'en');
    expect(farm.products[0]).not.toHaveProperty('qualityScore');
    expect(farm.products[0]).not.toHaveProperty('opportunity');
    expect(farm.verificationNote).toBeNull();
  });

  it('stores a producer type and leaves legacy ownership text unchanged', async () => {
    const farmer = {
      id: 'u1',
      email: 'f@example.com',
      role: 'farmer' as const,
      locale: 'en' as const,
      displayName: 'Nino',
    };
    prisma.farm.findUnique.mockResolvedValue({
      id: 'farm1',
      ownerId: 'u1',
      name: 'Test Farm',
      region: null,
      description: 'Orchard',
      foundedYear: null,
      farmSizeHectares: null,
      ownershipType: 'llc',
      producerType: null,
      exportMarkets: [],
      history: null,
      sourceLocale: 'en',
      verificationStatus: 'unverified',
      verificationNote: null,
      verifiedAt: null,
      companyRegistrationNumber: null,
      companyRegistryValid: null,
      createdAt: new Date(),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
      owner: { id: 'u1', displayName: 'Nino' },
      documents: [],
      images: [],
      products: [],
      _count: { products: 0 },
    });
    prisma.farm.update.mockResolvedValue({});

    await service.updateMine(farmer, { producerType: 'family' });

    expect(prisma.farm.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          producerType: 'family',
          ownershipType: 'llc',
        }),
      }),
    );
  });

  it('returns farm updatedAt as an ISO string on the public list', async () => {
    prisma.farm.findMany.mockResolvedValue([
      {
        id: 'farm12345',
        name: 'Tea garden',
        region: 'kakheti',
        description: 'Leaves',
        foundedYear: null,
        farmSizeHectares: null,
        ownershipType: null,
        exportMarkets: [],
        history: 'Since 1990',
        verificationStatus: 'approved',
        owner: { id: 'u1', displayName: 'Nino' },
        images: [],
        _count: { products: 1 },
        updatedAt: new Date('2026-03-04T05:06:07.000Z'),
      },
    ]);

    const farms = await service.list();

    expect(farms).toHaveLength(1);
    expect(farms[0]?.updatedAt).toBe('2026-03-04T05:06:07.000Z');
    expect(farms[0]?.productCount).toBe(1);
  });

  it('rejects second farm for same owner', async () => {
    prisma.farm.findUnique.mockResolvedValue({ id: 'farm1' });

    await expect(
      service.create(
        {
          id: 'u1',
          email: 'f@example.com',
          role: 'farmer',
          locale: 'ka',
          displayName: 'Nino',
        },
        { name: 'Second Farm' },
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects a fourth farm photo', async () => {
    prisma.farm.findUnique.mockResolvedValue({ id: 'farm1', ownerId: 'u1' });
    prisma.farmImage.count.mockResolvedValue(3);

    await expect(
      service.uploadPhoto(
        {
          id: 'u1',
          email: 'f@example.com',
          role: 'farmer',
          locale: 'ka',
          displayName: 'Nino',
        },
        {
          buffer: Buffer.from('img'),
          mimetype: 'image/jpeg',
          originalname: 'farm.jpg',
          size: 1024,
        } as Express.Multer.File,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(storage.upload).not.toHaveBeenCalled();
  });

  it('uploads farm photos as public media', async () => {
    prisma.farm.findUnique.mockResolvedValue({ id: 'farm1', ownerId: 'u1' });
    prisma.farmImage.count.mockResolvedValue(0);
    storage.upload.mockResolvedValue({
      key: 'farms/farm1/photos/a.jpg',
      url: '/api/uploads/farms/farm1/photos/a.jpg',
    });
    prisma.farmImage.create.mockResolvedValue({ id: 'photo1' });
    prisma.farm.findUnique
      .mockResolvedValueOnce({ id: 'farm1', ownerId: 'u1' })
      .mockResolvedValueOnce({
        id: 'farm1',
        ownerId: 'u1',
        name: 'Test Farm',
        region: null,
        description: null,
        foundedYear: null,
        farmSizeHectares: null,
        ownershipType: null,
        exportMarkets: [],
        history: null,
        verificationStatus: 'unverified',
        verificationNote: null,
        verifiedAt: null,
        companyRegistrationNumber: null,
        companyRegistryValid: null,
        createdAt: new Date(),
        updatedAt: new Date('2026-01-02T00:00:00.000Z'),
        owner: { id: 'u1', displayName: 'Nino' },
        documents: [],
        images: [],
        products: [],
        _count: { products: 0 },
      });

    await service.uploadPhoto(
      {
        id: 'u1',
        email: 'f@example.com',
        role: 'farmer',
        locale: 'ka',
        displayName: 'Nino',
      } as AuthenticatedUser,
      {
        buffer: Buffer.from('img'),
        mimetype: 'image/jpeg',
        originalname: 'farm.jpg',
        size: 1024,
      } as Express.Multer.File,
    );

    expect(storage.upload).toHaveBeenCalledWith(
      expect.objectContaining({
        folder: 'farms/farm1/photos',
        visibility: 'public',
      }),
    );
  });

  describe('getDocumentDownload', () => {
    const storedDocument = {
      key: 'farms/farm1/documents/9f0e.bin',
      fileName: 'id-card.pdf',
      mimeType: 'application/pdf',
      farm: { ownerId: 'owner1' },
    };

    const user = (id: string, role: AuthenticatedUser['role']): AuthenticatedUser =>
      ({ id, email: `${id}@example.com`, role, locale: 'en' }) as AuthenticatedUser;

    it('returns the stored key for the farm owner', async () => {
      prisma.farmDocument.findUnique.mockResolvedValue(storedDocument);

      await expect(service.getDocumentDownload(user('owner1', 'farmer'), 'doc1')).resolves.toEqual({
        key: storedDocument.key,
        fileName: storedDocument.fileName,
        mimeType: storedDocument.mimeType,
      });
    });

    it('returns the stored key for an admin', async () => {
      prisma.farmDocument.findUnique.mockResolvedValue(storedDocument);

      await expect(
        service.getDocumentDownload(user('admin1', 'admin'), 'doc1'),
      ).resolves.toMatchObject({ key: storedDocument.key });
    });

    it('denies a farmer who owns a different farm', async () => {
      prisma.farmDocument.findUnique.mockResolvedValue(storedDocument);

      await expect(
        service.getDocumentDownload(user('farmer2', 'farmer'), 'doc1'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('denies a buyer', async () => {
      prisma.farmDocument.findUnique.mockResolvedValue(storedDocument);

      await expect(
        service.getDocumentDownload(user('buyer1', 'buyer'), 'doc1'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('denies an unknown document with the same error as an unauthorized one', async () => {
      prisma.farmDocument.findUnique.mockResolvedValue(null);

      await expect(
        service.getDocumentDownload(user('owner1', 'farmer'), 'missing'),
      ).rejects.toThrow('Document not found');
    });

    it('never derives the storage key from the requested id', async () => {
      prisma.farmDocument.findUnique.mockResolvedValue(storedDocument);

      const result = await service.getDocumentDownload(
        user('owner1', 'farmer'),
        '../../../etc/passwd',
      );

      expect(result.key).toBe(storedDocument.key);
      expect(prisma.farmDocument.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: '../../../etc/passwd' } }),
      );
    });
  });

  it('exposes documents through the private download path, not the storage url', async () => {
    prisma.farm.findUnique.mockResolvedValue({ id: 'farm1', ownerId: 'u1' });
    prisma.farmDocument.findMany.mockResolvedValue([
      {
        id: 'doc1',
        farmId: 'farm1',
        title: 'ID card',
        fileName: 'id.pdf',
        url: '/api/uploads/farms/farm1/documents/9f0e.bin',
        key: 'farms/farm1/documents/9f0e.bin',
        mimeType: 'application/pdf',
        kind: 'idCard',
        reviewStatus: 'pending',
        reviewNote: null,
        reviewedAt: null,
        createdAt: new Date(),
      },
    ]);

    const [document] = await service.listMyDocuments({
      id: 'u1',
      email: 'f@example.com',
      role: 'farmer',
      locale: 'ka',
      displayName: 'Nino',
    } as AuthenticatedUser);

    expect(document.url).toBe('/api/farms/documents/doc1/file');
    expect(document.url).not.toContain('/api/uploads/');
  });

  it('uploads verification documents as private objects without a public storage url', async () => {
    prisma.farm.findUnique.mockResolvedValue({ id: 'farm1', ownerId: 'u1' });
    prisma.farmDocument.count.mockResolvedValue(0);
    storage.upload.mockResolvedValue({
      key: 'farms/farm1/documents/abc.pdf',
      url: '',
    });
    const created = {
      id: 'doc1',
      farmId: 'farm1',
      title: 'ID card',
      fileName: 'id.pdf',
      url: '',
      key: 'farms/farm1/documents/abc.pdf',
      mimeType: 'application/pdf',
      kind: 'idCard',
      reviewStatus: 'pending',
      reviewNote: null,
      reviewedAt: null,
      createdAt: new Date(),
    };
    prisma.farmDocument.create.mockResolvedValue(created);

    const document = await service.uploadDocument(
      {
        id: 'u1',
        email: 'f@example.com',
        role: 'farmer',
        locale: 'ka',
        displayName: 'Nino',
      } as AuthenticatedUser,
      'ID card',
      {
        buffer: Buffer.from('pdf'),
        mimetype: 'application/pdf',
        originalname: 'id.pdf',
        size: 1024,
      } as Express.Multer.File,
      'idCard',
    );

    expect(storage.upload).toHaveBeenCalledWith(
      expect.objectContaining({
        folder: 'farms/farm1/documents',
        visibility: 'private',
      }),
    );
    expect(prisma.farmDocument.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          url: '',
          key: 'farms/farm1/documents/abc.pdf',
        }),
      }),
    );
    expect(document.url).toBe('/api/farms/documents/doc1/file');
    expect(document.url).not.toContain('/api/uploads/');
    expect(verification.ensureIdentityReviewSubmitted).toHaveBeenCalledWith('u1');
  });

  it('keeps the uploaded document when the submission hook fails', async () => {
    prisma.farm.findUnique.mockResolvedValue({ id: 'farm1', ownerId: 'u1' });
    prisma.farmDocument.count.mockResolvedValue(0);
    storage.upload.mockResolvedValue({
      key: 'farms/farm1/documents/abc.pdf',
      url: '',
    });
    prisma.farmDocument.create.mockResolvedValue({
      id: 'doc1',
      farmId: 'farm1',
      title: 'ID card',
      fileName: 'id.pdf',
      url: '',
      key: 'farms/farm1/documents/abc.pdf',
      mimeType: 'application/pdf',
      kind: 'idCard',
      reviewStatus: 'pending',
      reviewNote: null,
      reviewedAt: null,
      createdAt: new Date(),
    });
    verification.ensureIdentityReviewSubmitted.mockRejectedValue(new Error('mail down'));

    const document = await service.uploadDocument(
      {
        id: 'u1',
        email: 'f@example.com',
        role: 'farmer',
        locale: 'ka',
        displayName: 'Nino',
      } as AuthenticatedUser,
      'ID card',
      {
        buffer: Buffer.from('pdf'),
        mimetype: 'application/pdf',
        originalname: 'id.pdf',
        size: 1024,
      } as Express.Multer.File,
      'idCard',
    );

    expect(document.id).toBe('doc1');
    expect(storage.delete).not.toHaveBeenCalled();
    expect(prisma.farmDocument.delete).not.toHaveBeenCalled();
  });

  it('does not submit verification for supporting documents', async () => {
    prisma.farm.findUnique.mockResolvedValue({ id: 'farm1', ownerId: 'u1' });
    prisma.farmDocument.count.mockResolvedValue(0);
    storage.upload.mockResolvedValue({
      key: 'farms/farm1/documents/other.pdf',
      url: '',
    });
    prisma.farmDocument.create.mockResolvedValue({
      id: 'doc9',
      farmId: 'farm1',
      title: 'Price list',
      fileName: 'prices.pdf',
      url: '',
      key: 'farms/farm1/documents/other.pdf',
      mimeType: 'application/pdf',
      kind: 'other',
      reviewStatus: 'pending',
      reviewNote: null,
      reviewedAt: null,
      createdAt: new Date(),
    });

    await service.uploadDocument(
      {
        id: 'u1',
        email: 'f@example.com',
        role: 'farmer',
        locale: 'ka',
        displayName: 'Nino',
      } as AuthenticatedUser,
      'Price list',
      {
        buffer: Buffer.from('pdf'),
        mimetype: 'application/pdf',
        originalname: 'prices.pdf',
        size: 1024,
      } as Express.Multer.File,
      'other',
    );

    expect(verification.ensureIdentityReviewSubmitted).not.toHaveBeenCalled();
  });

  it('stores company registration uploads with kind businessRegistration', async () => {
    prisma.farm.findUnique.mockResolvedValue({ id: 'farm1', ownerId: 'u1' });
    prisma.farmDocument.count.mockResolvedValue(0);
    storage.upload.mockResolvedValue({
      key: 'farms/farm1/documents/reg.pdf',
      url: '',
    });
    prisma.farmDocument.create.mockResolvedValue({
      id: 'doc2',
      farmId: 'farm1',
      title: 'Company registration',
      fileName: 'reg.pdf',
      url: '',
      key: 'farms/farm1/documents/reg.pdf',
      mimeType: 'application/pdf',
      kind: 'businessRegistration',
      reviewStatus: 'pending',
      reviewNote: null,
      reviewedAt: null,
      createdAt: new Date(),
    });

    const document = await service.uploadDocument(
      {
        id: 'u1',
        email: 'f@example.com',
        role: 'farmer',
        locale: 'ka',
        displayName: 'Nino',
      } as AuthenticatedUser,
      'Company registration',
      {
        buffer: Buffer.from('pdf'),
        mimetype: 'application/pdf',
        originalname: 'reg.pdf',
        size: 1024,
      } as Express.Multer.File,
      'businessRegistration',
    );

    expect(prisma.farmDocument.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          kind: 'businessRegistration',
          key: 'farms/farm1/documents/reg.pdf',
        }),
      }),
    );
    expect(document.kind).toBe('businessRegistration');
    expect(document.url).toBe('/api/farms/documents/doc2/file');
    expect(verification.ensureIdentityReviewSubmitted).toHaveBeenCalledWith('u1');
  });

  it('deletes verification documents from private storage', async () => {
    prisma.farm.findUnique.mockResolvedValue({ id: 'farm1', ownerId: 'u1' });
    prisma.farmDocument.findFirst.mockResolvedValue({
      id: 'doc1',
      farmId: 'farm1',
      key: 'farms/farm1/documents/abc.pdf',
    });
    prisma.farmDocument.delete.mockResolvedValue({});

    await service.removeDocument(
      {
        id: 'u1',
        email: 'f@example.com',
        role: 'farmer',
        locale: 'ka',
        displayName: 'Nino',
      } as AuthenticatedUser,
      'doc1',
    );

    expect(storage.delete).toHaveBeenCalledWith(
      'farms/farm1/documents/abc.pdf',
      'private',
    );
    expect(prisma.farmDocument.delete).toHaveBeenCalledWith({ where: { id: 'doc1' } });
  });

  it('reconciles the farm when the submitted identity document is withdrawn', async () => {
    prisma.farm.findUnique.mockResolvedValue({ id: 'farm1', ownerId: 'u1' });
    prisma.farmDocument.findFirst.mockResolvedValue({
      id: 'doc1',
      farmId: 'farm1',
      kind: 'idCard',
      key: 'farms/farm1/documents/abc.pdf',
    });
    prisma.farmDocument.delete.mockResolvedValue({});

    await service.removeDocument(
      {
        id: 'u1',
        email: 'f@example.com',
        role: 'farmer',
        locale: 'ka',
        displayName: 'Nino',
      } as AuthenticatedUser,
      'doc1',
    );

    expect(verification.syncPrimaryDocumentState).toHaveBeenCalledWith('u1');
  });

  it('refuses to delete the approved document a verified producer rests on', async () => {
    prisma.farm.findUnique.mockResolvedValue({
      id: 'farm1',
      ownerId: 'u1',
      verificationStatus: 'approved',
    });
    prisma.farmDocument.findFirst.mockResolvedValue({
      id: 'doc1',
      farmId: 'farm1',
      kind: 'idCard',
      reviewStatus: 'approved',
      key: 'farms/farm1/documents/abc.pdf',
    });

    await expect(
      service.removeDocument(
        {
          id: 'u1',
          email: 'f@example.com',
          role: 'farmer',
          locale: 'ka',
          displayName: 'Nino',
        } as AuthenticatedUser,
        'doc1',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(storage.delete).not.toHaveBeenCalled();
    expect(prisma.farmDocument.delete).not.toHaveBeenCalled();
    expect(verification.syncPrimaryDocumentState).not.toHaveBeenCalled();
  });

  it('still deletes an approved primary document while the farm is not verified', async () => {
    prisma.farm.findUnique.mockResolvedValue({
      id: 'farm1',
      ownerId: 'u1',
      verificationStatus: 'unverified',
    });
    prisma.farmDocument.findFirst.mockResolvedValue({
      id: 'doc1',
      farmId: 'farm1',
      kind: 'idCard',
      reviewStatus: 'approved',
      key: 'farms/farm1/documents/abc.pdf',
    });
    prisma.farmDocument.delete.mockResolvedValue({});

    await service.removeDocument(
      {
        id: 'u1',
        email: 'f@example.com',
        role: 'farmer',
        locale: 'ka',
        displayName: 'Nino',
      } as AuthenticatedUser,
      'doc1',
    );

    expect(prisma.farmDocument.delete).toHaveBeenCalledWith({ where: { id: 'doc1' } });
  });

  it('still deletes a supporting document from a verified producer', async () => {
    prisma.farm.findUnique.mockResolvedValue({
      id: 'farm1',
      ownerId: 'u1',
      verificationStatus: 'approved',
    });
    prisma.farmDocument.findFirst.mockResolvedValue({
      id: 'doc9',
      farmId: 'farm1',
      kind: 'other',
      reviewStatus: 'approved',
      key: 'farms/farm1/documents/prices.pdf',
    });
    prisma.farmDocument.delete.mockResolvedValue({});

    await service.removeDocument(
      {
        id: 'u1',
        email: 'f@example.com',
        role: 'farmer',
        locale: 'ka',
        displayName: 'Nino',
      } as AuthenticatedUser,
      'doc9',
    );

    expect(prisma.farmDocument.delete).toHaveBeenCalledWith({ where: { id: 'doc9' } });
  });

  it('leaves verification alone when a supporting document is withdrawn', async () => {
    prisma.farm.findUnique.mockResolvedValue({ id: 'farm1', ownerId: 'u1' });
    prisma.farmDocument.findFirst.mockResolvedValue({
      id: 'doc9',
      farmId: 'farm1',
      kind: 'other',
      key: 'farms/farm1/documents/prices.pdf',
    });
    prisma.farmDocument.delete.mockResolvedValue({});

    await service.removeDocument(
      {
        id: 'u1',
        email: 'f@example.com',
        role: 'farmer',
        locale: 'ka',
        displayName: 'Nino',
      } as AuthenticatedUser,
      'doc9',
    );

    expect(verification.syncPrimaryDocumentState).not.toHaveBeenCalled();
  });

  it('keeps the document deleted when the verification sync fails', async () => {
    prisma.farm.findUnique.mockResolvedValue({ id: 'farm1', ownerId: 'u1' });
    prisma.farmDocument.findFirst.mockResolvedValue({
      id: 'doc1',
      farmId: 'farm1',
      kind: 'idCard',
      key: 'farms/farm1/documents/abc.pdf',
    });
    prisma.farmDocument.delete.mockResolvedValue({});
    verification.syncPrimaryDocumentState.mockRejectedValue(new Error('db down'));

    await expect(
      service.removeDocument(
        {
          id: 'u1',
          email: 'f@example.com',
          role: 'farmer',
          locale: 'ka',
          displayName: 'Nino',
        } as AuthenticatedUser,
        'doc1',
      ),
    ).resolves.toBeUndefined();
    expect(prisma.farmDocument.delete).toHaveBeenCalledWith({ where: { id: 'doc1' } });
  });
});
