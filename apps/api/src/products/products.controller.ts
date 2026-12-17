import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Request, Response } from 'express';
import {
  FARM_DOCUMENT_MAX_BYTES,
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_VIDEO_MAX_BYTES,
  isFarmDocumentMimeType,
} from '@agrobridge/shared';
import { CurrentUser } from '../auth/current-user.decorator';
import { clientIpOf } from '../http/client-ip';
import { EmailVerifiedGuard } from '../auth/email-verified.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/optional-jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import type { AuthenticatedUser } from '../auth/auth.types';
import { attachmentHeader } from '../farms/farm-documents.controller';
import { StorageService } from '../storage/storage.service';
import { STORAGE_VISIBILITY } from '../storage/storage.constants';
import { isPrivateProductCertificateKey } from '../storage/storage-location';
import { CatalogQueryDto } from './dto/catalog-query.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { isProductCertificateId } from './product-certificate-url';
import { MarketInsightService } from './market-insight.service';
import { RateLimit } from '../rate-limit/rate-limit.decorator';
import { RateLimitGuard } from '../rate-limit/rate-limit.guard';
import { ProductsService } from './products.service';

@Controller('products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly marketInsight: MarketInsightService,
    private readonly storage: StorageService,
  ) {}

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  catalog(@Query() query: CatalogQueryDto, @Req() req: Request & { user?: AuthenticatedUser }) {
    return this.productsService.catalog(query, req.user ?? null);
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard, RolesGuard)
  @Roles('farmer', 'buyer', 'admin')
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.productsService.listMine(user);
  }

  @Get('watches')
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard)
  listWatches(@CurrentUser() user: AuthenticatedUser) {
    return this.productsService.listMyWatches(user);
  }

  @Get(':id/market-insight')
  @UseGuards(OptionalJwtAuthGuard)
  getMarketInsight(
    @Param('id') id: string,
    @Req() req: Request & { user?: AuthenticatedUser },
    @Query('locale') locale?: string,
  ) {
    return this.marketInsight.forProduct(id, req.user ?? null, locale);
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  getById(
    @Param('id') id: string,
    @Req() req: Request & { user?: AuthenticatedUser },
    @Query('locale') locale?: string,
  ) {
    return this.productsService.getById(id, req.user ?? null, locale);
  }

  @Post(':id/views')
  @UseGuards(OptionalJwtAuthGuard, RateLimitGuard)
  @RateLimit('productViewPerVisitor')
  recordView(@Param('id') id: string, @Req() req: Request & { user?: AuthenticatedUser }) {
    const userAgentHeader = req.headers['user-agent'];
    return this.productsService.recordPublicProductView(id, req.user ?? null, {
      ip: clientIpOf(req),
      userAgent: typeof userAgentHeader === 'string' ? userAgentHeader : '',
    });
  }

  @Post()
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard, RolesGuard, RateLimitGuard)
  @RateLimit('contentCreatePerAccount')
  @Roles('farmer', 'buyer', 'admin')
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateProductDto) {
    return this.productsService.create(user, dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard, RolesGuard)
  @Roles('farmer', 'buyer', 'admin')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.productsService.update(user, id, dto);
  }

  @Get(':id/watch')
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard)
  getWatch(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.productsService.getWatchStatus(user, id);
  }

  @Post(':id/watch')
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard)
  watch(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.productsService.watchProduct(user, id);
  }

  @Delete(':id/watch')
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard)
  unwatch(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.productsService.unwatchProduct(user, id);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard, RolesGuard)
  @Roles('farmer', 'buyer', 'admin')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.productsService.remove(user, id);
  }

  @Post(':id/images')
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard, RolesGuard, RateLimitGuard)
  @RateLimit('mediaUploadPerAccount')
  @Roles('farmer', 'buyer', 'admin')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: PRODUCT_IMAGE_MAX_BYTES },
    }),
  )
  addImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @UploadedFile() file?: Express.Multer.File,
    @Body('kind') kind?: string,
  ) {
    return this.productsService.addImage(user, id, file, kind);
  }

  @Delete(':id/images/:imageId')
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard, RolesGuard)
  @Roles('farmer', 'buyer', 'admin')
  removeImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('imageId') imageId: string,
  ) {
    return this.productsService.removeImage(user, id, imageId);
  }

  @Patch(':id/images/:imageId/primary')
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard, RolesGuard)
  @Roles('farmer', 'buyer', 'admin')
  setPrimaryImage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('imageId') imageId: string,
  ) {
    return this.productsService.setPrimaryImage(user, id, imageId);
  }

  @Post(':id/videos')
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard, RolesGuard, RateLimitGuard)
  @RateLimit('mediaUploadPerAccount')
  @Roles('farmer', 'buyer', 'admin')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: PRODUCT_VIDEO_MAX_BYTES },
    }),
  )
  addVideo(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @UploadedFile() file?: Express.Multer.File,
    @Body('durationSeconds') durationSeconds?: string,
  ) {
    return this.productsService.addVideo(user, id, file, durationSeconds);
  }

  @Delete(':id/videos/:videoId')
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard, RolesGuard)
  @Roles('farmer', 'buyer', 'admin')
  removeVideo(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('videoId') videoId: string,
  ) {
    return this.productsService.removeVideo(user, id, videoId);
  }

  @Get(':id/certificates/:certificateId/file')
  @UseGuards(OptionalJwtAuthGuard)
  async downloadCertificate(
    @Param('id') productId: string,
    @Param('certificateId') certificateId: string,
    @Req() req: Request & { user?: AuthenticatedUser },
    @Res() res: Response,
  ) {
    if (!isProductCertificateId(productId) || !isProductCertificateId(certificateId)) {
      throw new NotFoundException('Certificate not found');
    }

    const document = await this.productsService.getCertificateDownload(
      productId,
      certificateId,
      req.user ?? null,
    );
    if (!isPrivateProductCertificateKey(document.key)) {
      throw new NotFoundException('Certificate not found');
    }

    const stream = await this.storage.openReadStream(document.key, STORAGE_VISIBILITY.PRIVATE);

    res.setHeader(
      'Content-Type',
      isFarmDocumentMimeType(document.mimeType) ? document.mimeType : 'application/octet-stream',
    );
    res.setHeader('Content-Disposition', attachmentHeader(document.fileName));
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    stream.pipe(res);
  }

  @Post(':id/certificates')
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard, RolesGuard, RateLimitGuard)
  @RateLimit('mediaUploadPerAccount')
  @Roles('farmer', 'buyer', 'admin')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: FARM_DOCUMENT_MAX_BYTES },
    }),
  )
  addCertificate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body('type') type: string,
    @Body('title') title: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.productsService.addCertificate(user, id, type, title, file);
  }

  @Delete(':id/certificates/:certificateId')
  @UseGuards(JwtAuthGuard, EmailVerifiedGuard, RolesGuard)
  @Roles('farmer', 'buyer', 'admin')
  removeCertificate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('certificateId') certificateId: string,
  ) {
    return this.productsService.removeCertificate(user, id, certificateId);
  }
}
