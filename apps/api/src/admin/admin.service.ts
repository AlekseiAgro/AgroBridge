import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type {
  AdminDeal,
  AdminFarm,
  AdminPurchaseRequest,
  AdminStats,
  AdminUser,
  CategoryConfigItem,
  FarmDocument,
  ModeratedProduct,
  ModerationStatus,
  ProductCertificate,
  ProductDetail,
  VerificationStatus,
} from '@agrobridge/shared';
import {
  PRODUCT_CATEGORIES,
  effectivePreorderEnabled,
  isPrimaryVerificationDocumentKind,
  isPubliclyListedProduct,
  mergeCategoryConfigs,
  productPhoneLikeFields,
  purchaseRequestPhoneLikeFields,
} from '@agrobridge/shared';
import {
  DocumentReviewStatus,
  ModerationStatus as PrismaModerationStatus,
  Prisma,
  PurchaseRequestStatus,
  RfqStatus,
  UserRole,
  VerificationStatus as PrismaVerificationStatus,
} from '@prisma/client';
import { IndexNowService } from '../indexnow/indexnow.service';
import { NotificationsService } from '../mail/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProductsService } from '../products/products.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { VerificationService } from '../verification/verification.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { farmDocumentFileUrl } from '../farms/farm-document-url';
import {
  isProductCertificateId,
  productCertificateFileUrl,
} from '../products/product-certificate-url';
import { BlockUserDto, RejectProductDto, ReviewNoteDto, UpdateCategoryDto } from './dto/admin.dto';

const productOwnerInclude = {
  owner: {
    select: {
      id: true,
      displayName: true,
      email: true,
      locale: true,
    },
  },
  farm: {
    select: {
      id: true,
      name: true,
      region: true,
    },
  },
} as const;

const ADMIN_REQUEST_LIST_LIMIT = 200;
const ADMIN_REQUEST_FLAG_SCAN_BATCH = 500;

const adminRequestOrder = [
  { createdAt: 'desc' },
  { id: 'desc' },
] satisfies Prisma.PurchaseRequestOrderByWithRelationInput[];

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly subscriptions: SubscriptionsService,
    private readonly verification: VerificationService,
    private readonly products: ProductsService,
    @Optional() private readonly indexNow?: IndexNowService,
  ) {}

  async stats(): Promise<AdminStats> {
    const now = new Date();
    const day7 = new Date(now);
    day7.setUTCDate(day7.getUTCDate() - 7);
    const day30 = new Date(now);
    day30.setUTCDate(day30.getUTCDate() - 30);
    const day14 = new Date(now);
    day14.setUTCDate(day14.getUTCDate() - 13);
    day14.setUTCHours(0, 0, 0, 0);

    const [
      productsPending,
      productsApproved,
      productsRejected,
      farmsTotal,
      farmsPendingVerification,
      farmsVerified,
      usersTotal,
      usersBuyers,
      usersFarmers,
      usersBlocked,
      registrationsLast7Days,
      registrationsLast30Days,
      dealsCompleted,
      dealsInProgress,
      purchaseRequestsOpen,
      purchaseRequestsFulfilled,
      documentsPending,
      recentUsers,
    ] = await Promise.all([
      this.prisma.product.count({
        where: { moderationStatus: PrismaModerationStatus.pending },
      }),
      this.prisma.product.count({
        where: { moderationStatus: PrismaModerationStatus.approved },
      }),
      this.prisma.product.count({
        where: { moderationStatus: PrismaModerationStatus.rejected },
      }),
      this.prisma.farm.count(),
      this.prisma.farm.count({
        where: { verificationStatus: PrismaVerificationStatus.pending },
      }),
      this.prisma.farm.count({
        where: { verificationStatus: PrismaVerificationStatus.approved },
      }),
      this.prisma.user.count(),
      this.prisma.user.count({ where: { role: UserRole.buyer } }),
      this.prisma.user.count({ where: { role: UserRole.farmer } }),
      this.prisma.user.count({ where: { blockedAt: { not: null } } }),
      this.prisma.user.count({ where: { createdAt: { gte: day7 } } }),
      this.prisma.user.count({ where: { createdAt: { gte: day30 } } }),
      this.prisma.rfq.count({ where: { status: RfqStatus.completed } }),
      this.prisma.rfq.count({ where: { status: RfqStatus.accepted } }),
      this.prisma.purchaseRequest.count({
        where: { status: PurchaseRequestStatus.open },
      }),
      this.prisma.purchaseRequest.count({
        where: { status: PurchaseRequestStatus.fulfilled },
      }),
      this.prisma.farmDocument.count({
        where: { reviewStatus: DocumentReviewStatus.pending },
      }),
      this.prisma.user.findMany({
        where: { createdAt: { gte: day14 } },
        select: { createdAt: true },
      }),
    ]);

    const byDay = new Map<string, number>();
    for (let i = 0; i < 14; i += 1) {
      const d = new Date(day14);
      d.setUTCDate(day14.getUTCDate() + i);
      byDay.set(d.toISOString().slice(0, 10), 0);
    }
    for (const user of recentUsers) {
      const key = user.createdAt.toISOString().slice(0, 10);
      if (byDay.has(key)) {
        byDay.set(key, (byDay.get(key) ?? 0) + 1);
      }
    }

    return {
      productsPending,
      productsApproved,
      productsRejected,
      farmsTotal,
      farmsPendingVerification,
      farmsVerified,
      usersTotal,
      usersBuyers,
      usersFarmers,
      usersBlocked,
      registrationsLast7Days,
      registrationsLast30Days,
      dealsCompleted,
      dealsInProgress,
      purchaseRequestsOpen,
      purchaseRequestsFulfilled,
      documentsPending,
      registrationsByDay: [...byDay.entries()].map(([date, count]) => ({ date, count })),
    };
  }

  async listProducts(status?: string): Promise<ModeratedProduct[]> {
    const where =
      status && Object.values(PrismaModerationStatus).includes(status as PrismaModerationStatus)
        ? { moderationStatus: status as PrismaModerationStatus }
        : { moderationStatus: PrismaModerationStatus.pending };

    const products = await this.prisma.product.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: productOwnerInclude,
    });

    return products.map((product) => this.toModerated(product));
  }

  /**
   * Full listing payload for an authorized moderator. Reuses ProductsService.getById
   * so pending cards stay hidden from the public catalog while admins see every field
   * a buyer would see after approval.
   */
  async getProduct(user: AuthenticatedUser, id: string): Promise<ProductDetail> {
    return this.products.getById(id, user);
  }

  async approve(user: AuthenticatedUser, id: string): Promise<ModeratedProduct> {
    const existing = await this.requireProduct(id);
    const wasPublic = isPubliclyListedProduct(existing);

    const product = await this.prisma.product.update({
      where: { id },
      data: {
        moderationStatus: PrismaModerationStatus.approved,
        moderationNote: null,
        moderatedAt: new Date(),
        moderatedById: user.id,
        isPublished: true,
      },
      include: productOwnerInclude,
    });

    // ProductCertificate.reviewStatus is independent of listing moderation
    // (same DocumentReviewStatus pattern as FarmDocument). Approving a listing
    // must not silently approve unseen certificate files. Use reviewCertificate.

    if (isPubliclyListedProduct(product)) {
      await this.notifications.notifyProductApproved({
        farmer: this.moderationRecipient(
          product.owner,
          user.id,
          existing.moderationStatus === PrismaModerationStatus.approved,
        ),
        productTitle: product.title,
        productId: product.id,
      });

      await this.subscriptions.notifyNewProduct({
        productId: product.id,
        productTitle: product.title,
        category: product.category,
        region: product.farm?.region ?? null,
        farmName: product.farm?.name || product.owner.displayName?.trim() || product.owner.email,
        ownerUserId: product.owner.id,
      });

      await this.products.dispatchHarvestWatchNotifications({
        productId: product.id,
        previousStatus: existing.harvestStatus,
        previousPreorder: effectivePreorderEnabled(existing),
        wasPublic,
      });
    }

    if (!wasPublic && isPubliclyListedProduct(product)) {
      this.notifyIndexNowProduct(product.id);
    }

    return this.toModerated(product);
  }

  async reject(
    user: AuthenticatedUser,
    id: string,
    dto: RejectProductDto,
  ): Promise<ModeratedProduct> {
    const existing = await this.requireProduct(id);

    const product = await this.prisma.product.update({
      where: { id },
      data: {
        moderationStatus: PrismaModerationStatus.rejected,
        moderationNote: dto.note?.trim() || 'Rejected by moderator',
        moderatedAt: new Date(),
        moderatedById: user.id,
      },
      include: productOwnerInclude,
    });

    await this.notifications.notifyProductRejected({
      farmer: this.moderationRecipient(
        product.owner,
        user.id,
        existing.moderationStatus === PrismaModerationStatus.rejected,
      ),
      productTitle: product.title,
      productId: product.id,
      note: product.moderationNote ?? 'Rejected by moderator',
    });

    if (isPubliclyListedProduct(existing)) {
      this.notifyIndexNowProduct(existing.id);
    }

    return this.toModerated(product);
  }

  async listUsers(params?: {
    role?: string;
    blocked?: string;
    q?: string;
    registeredWithin?: string;
    registeredOn?: string;
  }): Promise<AdminUser[]> {
    const role =
      params?.role && Object.values(UserRole).includes(params.role as UserRole)
        ? (params.role as UserRole)
        : undefined;
    const blocked =
      params?.blocked === 'true' ? true : params?.blocked === 'false' ? false : undefined;
    const q = params?.q?.trim();
    const withinDays = Number(params?.registeredWithin);
    const registeredOn = params?.registeredOn?.trim();

    let createdAtFilter: Prisma.DateTimeFilter | undefined;
    if (registeredOn && /^\d{4}-\d{2}-\d{2}$/.test(registeredOn)) {
      const start = new Date(`${registeredOn}T00:00:00.000Z`);
      const end = new Date(start);
      end.setUTCDate(end.getUTCDate() + 1);
      createdAtFilter = { gte: start, lt: end };
    } else if (Number.isFinite(withinDays) && withinDays > 0) {
      const since = new Date();
      since.setUTCDate(since.getUTCDate() - withinDays);
      createdAtFilter = { gte: since };
    }

    const users = await this.prisma.user.findMany({
      where: {
        ...(role ? { role } : {}),
        ...(blocked === true
          ? { blockedAt: { not: null } }
          : blocked === false
            ? { blockedAt: null }
            : {}),
        ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
        ...(q
          ? {
              OR: [
                { email: { contains: q, mode: 'insensitive' } },
                { displayName: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        farm: {
          select: { id: true, name: true, verificationStatus: true },
        },
      },
    });

    const dealCounts = await this.prisma.rfq.groupBy({
      by: ['buyerId'],
      where: {
        status: RfqStatus.completed,
        buyerId: { in: users.map((u) => u.id) },
      },
      _count: { _all: true },
    });
    const sellerDealCounts = await this.prisma.rfq.groupBy({
      by: ['productId'],
      where: {
        status: RfqStatus.completed,
        product: { ownerUserId: { in: users.map((u) => u.id) } },
      },
      _count: { _all: true },
    });
    const productOwners = await this.prisma.product.findMany({
      where: { id: { in: sellerDealCounts.map((row) => row.productId) } },
      select: { id: true, ownerUserId: true },
    });
    const productOwnerById = new Map(productOwners.map((p) => [p.id, p.ownerUserId]));
    const sellerDeals = new Map<string, number>();
    for (const row of sellerDealCounts) {
      const ownerId = productOwnerById.get(row.productId);
      if (!ownerId) continue;
      sellerDeals.set(ownerId, (sellerDeals.get(ownerId) ?? 0) + row._count._all);
    }

    const buyerDeals = new Map(dealCounts.map((row) => [row.buyerId, row._count._all]));

    return users.map((user) => ({
      id: user.id,
      email: user.email,
      role: user.role,
      displayName: user.displayName,
      locale: user.locale,
      createdAt: user.createdAt.toISOString(),
      blockedAt: user.blockedAt?.toISOString() ?? null,
      blockedReason: user.blockedReason,
      farm: user.farm
        ? {
            id: user.farm.id,
            name: user.farm.name,
            verificationStatus: user.farm.verificationStatus as VerificationStatus,
          }
        : null,
      completedDeals: (buyerDeals.get(user.id) ?? 0) + (sellerDeals.get(user.id) ?? 0),
    }));
  }

  async blockUser(
    admin: AuthenticatedUser,
    id: string,
    dto: BlockUserDto,
  ): Promise<AdminUser> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { farm: { select: { id: true, name: true, verificationStatus: true } } },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (user.role === UserRole.admin) {
      throw new ForbiddenException('Cannot block an administrator');
    }
    if (user.id === admin.id) {
      throw new BadRequestException('Cannot block yourself');
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        blockedAt: new Date(),
        blockedReason: dto.reason?.trim() || 'Blocked by administrator',
        blockedById: admin.id,
      },
      include: { farm: { select: { id: true, name: true, verificationStatus: true } } },
    });

    return {
      id: updated.id,
      email: updated.email,
      role: updated.role,
      displayName: updated.displayName,
      locale: updated.locale,
      createdAt: updated.createdAt.toISOString(),
      blockedAt: updated.blockedAt?.toISOString() ?? null,
      blockedReason: updated.blockedReason,
      farm: updated.farm
        ? {
            id: updated.farm.id,
            name: updated.farm.name,
            verificationStatus: updated.farm.verificationStatus as VerificationStatus,
          }
        : null,
      completedDeals: 0,
    };
  }

  async unblockUser(id: string): Promise<AdminUser> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { farm: { select: { id: true, name: true, verificationStatus: true } } },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        blockedAt: null,
        blockedReason: null,
        blockedById: null,
      },
      include: { farm: { select: { id: true, name: true, verificationStatus: true } } },
    });

    return {
      id: updated.id,
      email: updated.email,
      role: updated.role,
      displayName: updated.displayName,
      locale: updated.locale,
      createdAt: updated.createdAt.toISOString(),
      blockedAt: null,
      blockedReason: null,
      farm: updated.farm
        ? {
            id: updated.farm.id,
            name: updated.farm.name,
            verificationStatus: updated.farm.verificationStatus as VerificationStatus,
          }
        : null,
      completedDeals: 0,
    };
  }

  async listFarms(status?: string): Promise<AdminFarm[]> {
    const wantsDocuments = status === 'documents';
    const wantsAll = !status || status === 'all';
    const verificationStatus =
      !wantsDocuments &&
      !wantsAll &&
      status &&
      Object.values(PrismaVerificationStatus).includes(status as PrismaVerificationStatus)
        ? (status as PrismaVerificationStatus)
        : undefined;

    const farms = await this.prisma.farm.findMany({
      where: {
        ...(verificationStatus ? { verificationStatus } : {}),
        ...(wantsDocuments
          ? { documents: { some: { reviewStatus: DocumentReviewStatus.pending } } }
          : {}),
      },
      orderBy: [{ verificationStatus: 'asc' }, { updatedAt: 'desc' }],
      include: {
        owner: {
          select: {
            id: true,
            email: true,
            displayName: true,
            blockedAt: true,
          },
        },
        documents: { orderBy: { createdAt: 'desc' } },
        _count: { select: { products: true } },
      },
    });

    return farms.map((farm) => this.toAdminFarm(farm));
  }

  async verifyFarm(
    admin: AuthenticatedUser,
    id: string,
    approve: boolean,
    dto: ReviewNoteDto,
  ): Promise<AdminFarm> {
    const existing = await this.prisma.farm.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Farm not found');
    }

    // VerificationService owns the transition so the producer email is tied to a real status
    // change instead of to this endpoint being called.
    await this.verification.applyModeratorDecision({
      farmId: id,
      adminId: admin.id,
      approve,
      note: dto.note?.trim() || null,
    });

    const farm = await this.prisma.farm.findUniqueOrThrow({
      where: { id },
      include: {
        owner: {
          select: {
            id: true,
            email: true,
            displayName: true,
            blockedAt: true,
          },
        },
        documents: { orderBy: { createdAt: 'desc' } },
        _count: { select: { products: true } },
      },
    });

    return this.toAdminFarm(farm);
  }

  async reviewDocument(
    admin: AuthenticatedUser,
    documentId: string,
    approve: boolean,
    dto: ReviewNoteDto,
  ): Promise<FarmDocument> {
    const existing = await this.prisma.farmDocument.findUnique({
      where: { id: documentId },
      include: {
        farm: {
          select: {
            ownerId: true,
            owner: {
              select: { id: true, email: true, locale: true, displayName: true },
            },
          },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('Document not found');
    }

    const nextStatus = approve
      ? DocumentReviewStatus.approved
      : DocumentReviewStatus.rejected;
    const doc = await this.prisma.farmDocument.update({
      where: { id: documentId },
      data: approve
        ? {
            reviewStatus: DocumentReviewStatus.approved,
            reviewNote: dto.note?.trim() || null,
            reviewedAt: new Date(),
            reviewedById: admin.id,
          }
        : {
            reviewStatus: DocumentReviewStatus.rejected,
            reviewNote: dto.note?.trim() || 'Document rejected',
            reviewedAt: new Date(),
            reviewedById: admin.id,
          },
    });

    // Only the primary document of a seller type drives the farm-level state. Completion is
    // attempted first: whatever it cannot finish (registry check, unconfirmed contact) is then
    // reconciled so the farm never stays in moderation without a document under review.
    if (existing.reviewStatus !== nextStatus) {
      const note = approve ? dto.note?.trim() || null : doc.reviewNote;
      await this.notifications.notifyFarmDocumentReviewed({
        farmer: this.moderationRecipient(existing.farm.owner, admin.id, false),
        documentTitle: existing.title,
        approve,
        note,
      });
    }

    if (isPrimaryVerificationDocumentKind(existing.kind)) {
      if (approve) {
        await this.verification.tryCompleteVerification(existing.farm.ownerId);
      }
      await this.verification.syncPrimaryDocumentState(existing.farm.ownerId);
    }

    return this.toFarmDocument(doc);
  }

  async reviewCertificate(
    admin: AuthenticatedUser,
    certificateId: string,
    approve: boolean,
    dto: ReviewNoteDto,
  ): Promise<ProductCertificate> {
    if (!isProductCertificateId(certificateId)) {
      throw new NotFoundException('Certificate not found');
    }

    const existing = await this.prisma.productCertificate.findUnique({
      where: { id: certificateId },
      select: {
        id: true,
        productId: true,
        title: true,
        reviewStatus: true,
        product: {
          select: {
            title: true,
            owner: {
              select: { id: true, email: true, locale: true, displayName: true },
            },
          },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('Certificate not found');
    }

    const nextStatus = approve
      ? DocumentReviewStatus.approved
      : DocumentReviewStatus.rejected;
    const cert = await this.prisma.productCertificate.update({
      where: { id: certificateId },
      data: approve
        ? {
            reviewStatus: DocumentReviewStatus.approved,
            reviewNote: dto.note?.trim() || null,
            reviewedAt: new Date(),
            reviewedById: admin.id,
          }
        : {
            reviewStatus: DocumentReviewStatus.rejected,
            reviewNote: dto.note?.trim() || 'Certificate rejected',
            reviewedAt: new Date(),
            reviewedById: admin.id,
          },
    });

    if (existing.reviewStatus !== nextStatus) {
      await this.notifications.notifyProductCertificateReviewed({
        farmer: this.moderationRecipient(existing.product.owner, admin.id, false),
        certificateTitle: existing.title,
        productTitle: existing.product.title,
        productId: existing.productId,
        approve,
        note: approve ? dto.note?.trim() || null : cert.reviewNote,
      });
    }

    return {
      id: cert.id,
      type: cert.type,
      title: cert.title,
      fileName: cert.fileName,
      url: productCertificateFileUrl(cert.productId, cert.id),
      mimeType: cert.mimeType,
      reviewStatus: cert.reviewStatus,
      reviewNote: cert.reviewNote,
      createdAt: cert.createdAt.toISOString(),
    };
  }

  async listPurchaseRequests(status?: string): Promise<AdminPurchaseRequest[]> {
    const requestStatus =
      status &&
      Object.values(PurchaseRequestStatus).includes(status as PurchaseRequestStatus)
        ? (status as PurchaseRequestStatus)
        : undefined;

    const where = requestStatus ? { status: requestStatus } : undefined;
    const ids = await this.prioritizedPurchaseRequestIds(where);
    if (ids.length === 0) return [];

    const requests = await this.prisma.purchaseRequest.findMany({
      where: { id: { in: ids } },
      include: {
        buyer: { select: { id: true, email: true, displayName: true } },
        _count: { select: { quotes: true } },
      },
    });
    const byId = new Map(requests.map((request) => [request.id, request]));

    return ids.flatMap((id) => {
      const request = byId.get(id);
      return request ? [this.toAdminPurchaseRequest(request)] : [];
    });
  }

  /**
   * Phone detection runs in libphonenumber, not SQL, so the flag cannot be part of the
   * ORDER BY. Scan only the checked text columns in keyset batches (newest first), keep
   * every flagged id and the newest unflagged ids, then cut to the list limit. Flagged
   * requests therefore reach the list no matter how old they are.
   */
  private async prioritizedPurchaseRequestIds(
    where: Prisma.PurchaseRequestWhereInput | undefined,
  ): Promise<string[]> {
    const flagged: string[] = [];
    const unflagged: string[] = [];
    let cursor: string | undefined;

    for (;;) {
      const batch = await this.prisma.purchaseRequest.findMany({
        where,
        orderBy: adminRequestOrder,
        take: ADMIN_REQUEST_FLAG_SCAN_BATCH,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: { id: true, title: true, message: true, variety: true, packaging: true },
      });

      for (const row of batch) {
        if (purchaseRequestPhoneLikeFields(row).length > 0) {
          flagged.push(row.id);
        } else if (unflagged.length < ADMIN_REQUEST_LIST_LIMIT) {
          unflagged.push(row.id);
        }
      }

      if (batch.length < ADMIN_REQUEST_FLAG_SCAN_BATCH) break;
      if (flagged.length >= ADMIN_REQUEST_LIST_LIMIT) break;
      cursor = batch[batch.length - 1].id;
    }

    return [...flagged, ...unflagged].slice(0, ADMIN_REQUEST_LIST_LIMIT);
  }

  async cancelPurchaseRequest(
    admin: AuthenticatedUser,
    id: string,
    dto: ReviewNoteDto,
  ): Promise<AdminPurchaseRequest> {
    const existing = await this.prisma.purchaseRequest.findUnique({
      where: { id },
      include: {
        buyer: { select: { id: true, email: true, locale: true, displayName: true } },
        _count: { select: { quotes: true } },
      },
    });
    if (!existing) {
      throw new NotFoundException('Purchase request not found');
    }

    const request = await this.prisma.purchaseRequest.update({
      where: { id },
      data: {
        status: PurchaseRequestStatus.cancelled,
        moderationNote: dto.note?.trim() || 'Removed by administrator',
        moderatedAt: new Date(),
        moderatedById: admin.id,
      },
      include: {
        buyer: { select: { id: true, email: true, locale: true, displayName: true } },
        _count: { select: { quotes: true } },
      },
    });

    if (existing.status !== PurchaseRequestStatus.cancelled) {
      await this.notifications.notifyPurchaseRequestModerated({
        buyer: this.moderationRecipient(request.buyer, admin.id, false),
        title: request.title,
        note: request.moderationNote,
      });
    }

    if (existing.status === PurchaseRequestStatus.open) {
      this.notifyIndexNowRequest(request.id);
    }

    return this.toAdminPurchaseRequest(request);
  }

  async listDeals(status?: string): Promise<AdminDeal[]> {
    const wantsCompleted = status === 'completed';
    const wantsInProgress = status === 'accepted' || status === 'in_progress';
    const rfqStatuses = wantsCompleted
      ? [RfqStatus.completed]
      : wantsInProgress
        ? [RfqStatus.accepted]
        : [RfqStatus.completed, RfqStatus.accepted];

    const [rfqs, fulfilledRequests] = await Promise.all([
      this.prisma.rfq.findMany({
        where: {
          status: { in: rfqStatuses },
        },
        orderBy: { updatedAt: 'desc' },
        take: 100,
        include: {
          product: {
            select: {
              title: true,
              owner: { select: { id: true, email: true, displayName: true } },
            },
          },
          buyer: { select: { id: true, email: true, displayName: true } },
          farm: {
            select: {
              name: true,
            },
          },
        },
      }),
      wantsInProgress
        ? Promise.resolve([])
        : this.prisma.purchaseRequest.findMany({
            where: { status: PurchaseRequestStatus.fulfilled },
            orderBy: { updatedAt: 'desc' },
            take: 100,
            include: {
              buyer: { select: { id: true, email: true, displayName: true } },
              quotes: {
                where: { status: 'accepted' },
                take: 1,
                include: {
                  farm: {
                    select: {
                      name: true,
                      owner: { select: { id: true, email: true, displayName: true } },
                    },
                  },
                },
              },
            },
          }),
    ]);

    const deals: AdminDeal[] = [
      ...rfqs.map((rfq) => ({
        id: rfq.id,
        kind: 'rfq' as const,
        title: rfq.product.title,
        status: rfq.status,
        completedAt: rfq.completedAt?.toISOString() ?? null,
        createdAt: rfq.createdAt.toISOString(),
        buyer: rfq.buyer,
        seller: {
          id: rfq.product.owner.id,
          email: rfq.product.owner.email,
          displayName: rfq.product.owner.displayName,
          farmName: rfq.farm?.name || rfq.product.owner.displayName?.trim() || rfq.product.owner.email,
        },
      })),
      ...fulfilledRequests.map((request) => {
        const quote = request.quotes[0];
        return {
          id: request.id,
          kind: 'purchase_request' as const,
          title: request.title,
          status: request.status,
          completedAt: request.updatedAt.toISOString(),
          createdAt: request.createdAt.toISOString(),
          buyer: request.buyer,
          seller: quote
            ? {
                id: quote.farm.owner.id,
                email: quote.farm.owner.email,
                displayName: quote.farm.owner.displayName,
                farmName: quote.farm.name,
              }
            : null,
        };
      }),
    ];

    return deals.sort((a, b) => {
      const aTime = a.completedAt ?? a.createdAt;
      const bTime = b.completedAt ?? b.createdAt;
      return bTime.localeCompare(aTime);
    });
  }

  async listCategories(): Promise<CategoryConfigItem[]> {
    const rows = await this.prisma.categoryConfig.findMany();
    return mergeCategoryConfigs(rows);
  }

  async updateCategory(id: string, dto: UpdateCategoryDto): Promise<CategoryConfigItem[]> {
    if (!(PRODUCT_CATEGORIES as readonly string[]).includes(id)) {
      throw new BadRequestException('Unknown category');
    }

    const existing = await this.prisma.categoryConfig.findUnique({ where: { id } });
    const sortOrder =
      dto.sortOrder ?? existing?.sortOrder ?? PRODUCT_CATEGORIES.indexOf(id as never);

    await this.prisma.categoryConfig.upsert({
      where: { id },
      create: {
        id,
        enabled: dto.enabled ?? true,
        sortOrder,
      },
      update: {
        ...(dto.enabled === undefined ? {} : { enabled: dto.enabled }),
        ...(dto.sortOrder === undefined ? {} : { sortOrder: dto.sortOrder }),
      },
    });

    return this.listCategories();
  }

  async ensureCategoryConfigs(): Promise<void> {
    await Promise.all(
      PRODUCT_CATEGORIES.map((id, index) =>
        this.prisma.categoryConfig.upsert({
          where: { id },
          create: { id, enabled: true, sortOrder: index },
          update: {},
        }),
      ),
    );
  }

  /**
   * In-app rows are created only when the recipient has an id. Drop it for
   * self-actions and for repeated decisions so the email path stays unchanged.
   */
  private moderationRecipient<
    T extends { id: string; email: string; locale: string; displayName: string | null },
  >(
    user: T,
    actorId: string,
    alreadyNotified: boolean,
  ): { id?: string; email: string; locale: string; displayName: string | null } {
    if (alreadyNotified || user.id === actorId) {
      return {
        email: user.email,
        locale: user.locale,
        displayName: user.displayName,
      };
    }
    return user;
  }

  private notifyIndexNowProduct(id: string): void {
    if (!this.indexNow) return;
    void this.indexNow.submitProduct(id).catch(() => undefined);
  }

  private notifyIndexNowRequest(id: string): void {
    if (!this.indexNow) return;
    void this.indexNow.submitPurchaseRequest(id).catch(() => undefined);
  }

  private async requireProduct(id: string) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    return product;
  }

  private toFarmDocument(doc: {
    id: string;
    farmId: string;
    title: string;
    fileName: string;
    mimeType: string;
    kind: FarmDocument['kind'];
    reviewStatus: DocumentReviewStatus;
    reviewNote: string | null;
    reviewedAt: Date | null;
    createdAt: Date;
  }): FarmDocument {
    return {
      id: doc.id,
      farmId: doc.farmId,
      title: doc.title,
      fileName: doc.fileName,
      url: farmDocumentFileUrl(doc.id),
      mimeType: doc.mimeType,
      kind: doc.kind,
      reviewStatus: doc.reviewStatus,
      reviewNote: doc.reviewNote,
      reviewedAt: doc.reviewedAt?.toISOString() ?? null,
      createdAt: doc.createdAt.toISOString(),
    };
  }

  private toAdminFarm(farm: {
    id: string;
    name: string;
    region: string | null;
    description: string | null;
    verificationStatus: PrismaVerificationStatus;
    verificationNote: string | null;
    verifiedAt: Date | null;
    createdAt: Date;
    owner: {
      id: string;
      email: string;
      displayName: string | null;
      blockedAt: Date | null;
    };
    documents: Array<{
      id: string;
      farmId: string;
      title: string;
      fileName: string;
      url: string;
      mimeType: string;
      kind: FarmDocument['kind'];
      reviewStatus: DocumentReviewStatus;
      reviewNote: string | null;
      reviewedAt: Date | null;
      createdAt: Date;
    }>;
    _count: { products: number };
  }): AdminFarm {
    const documents = farm.documents.map((doc) => this.toFarmDocument(doc));
    return {
      id: farm.id,
      name: farm.name,
      region: farm.region,
      description: farm.description,
      verificationStatus: farm.verificationStatus as VerificationStatus,
      verificationNote: farm.verificationNote,
      verifiedAt: farm.verifiedAt?.toISOString() ?? null,
      createdAt: farm.createdAt.toISOString(),
      owner: {
        id: farm.owner.id,
        email: farm.owner.email,
        displayName: farm.owner.displayName,
        blockedAt: farm.owner.blockedAt?.toISOString() ?? null,
      },
      productCount: farm._count.products,
      pendingDocuments: documents.filter((doc) => doc.reviewStatus === 'pending').length,
      documents,
    };
  }

  private toAdminPurchaseRequest(request: {
    id: string;
    title: string;
    category: string;
    quantity: string;
    unit: string | null;
    variety: string | null;
    packaging: string | null;
    message: string | null;
    status: string;
    moderationNote: string | null;
    moderatedAt: Date | null;
    createdAt: Date;
    buyer: { id: string; email: string; displayName: string | null };
    _count: { quotes: number };
  }): AdminPurchaseRequest {
    return {
      id: request.id,
      title: request.title,
      category: request.category,
      quantity: request.quantity,
      unit: request.unit,
      status: request.status,
      moderationNote: request.moderationNote,
      moderatedAt: request.moderatedAt?.toISOString() ?? null,
      createdAt: request.createdAt.toISOString(),
      buyer: request.buyer,
      quoteCount: request._count.quotes,
      phoneLikeFields: purchaseRequestPhoneLikeFields(request),
    };
  }

  private toModerated(product: {
    id: string;
    title: string;
    description: string | null;
    variety: string | null;
    originPlace: string | null;
    customDelivery: string | null;
    category: string | null;
    unit: string | null;
    isPublished: boolean;
    moderationStatus: PrismaModerationStatus;
    moderationNote: string | null;
    moderatedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    owner: {
      id: string;
      displayName: string | null;
      email: string;
      locale: string;
    };
    farm: {
      id: string;
      name: string;
      region: string | null;
    } | null;
  }): ModeratedProduct {
    return {
      id: product.id,
      title: product.title,
      description: product.description,
      category: product.category,
      unit: product.unit,
      isPublished: product.isPublished,
      moderationStatus: product.moderationStatus as ModerationStatus,
      moderationNote: product.moderationNote,
      moderatedAt: product.moderatedAt?.toISOString() ?? null,
      createdAt: product.createdAt.toISOString(),
      updatedAt: product.updatedAt.toISOString(),
      owner: {
        id: product.owner.id,
        displayName: product.owner.displayName,
        email: product.owner.email,
      },
      farm: product.farm
        ? {
            id: product.farm.id,
            name: product.farm.name,
            region: product.farm.region,
          }
        : null,
      phoneLikeFields: productPhoneLikeFields(product),
    };
  }
}
