import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import { EmailVerifiedGuard } from '../auth/email-verified.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import type { AuthenticatedUser } from '../auth/auth.types';
import { RateLimit } from '../rate-limit/rate-limit.decorator';
import { RateLimitGuard } from '../rate-limit/rate-limit.guard';
import { CreateOfferDto } from './dto/create-offer.dto';
import { CreateRfqDto } from './dto/create-rfq.dto';
import { RfqsService } from './rfqs.service';

@Controller('rfqs')
@UseGuards(JwtAuthGuard, EmailVerifiedGuard, RolesGuard, RateLimitGuard)
export class RfqsController {
  constructor(private readonly rfqsService: RfqsService) {}

  @Post()
  @RateLimit('contentCreatePerAccount')
  @Roles('farmer', 'buyer', 'admin')
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateRfqDto) {
    return this.rfqsService.create(user, dto);
  }

  @Get('mine')
  @Roles('farmer', 'buyer', 'admin')
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.rfqsService.listMine(user);
  }

  @Get('inbox')
  @Roles('farmer', 'buyer', 'admin')
  listInbox(@CurrentUser() user: AuthenticatedUser, @Query('preorder') preorder?: string) {
    return this.rfqsService.listInbox(user, { preorder: preorder === 'true' });
  }

  @Get('completed')
  @Roles('farmer', 'buyer', 'admin')
  listCompleted(@CurrentUser() user: AuthenticatedUser) {
    return this.rfqsService.listCompleted(user);
  }

  @Get('inbox/unread-count')
  @Roles('farmer', 'buyer', 'admin')
  pendingInboxCount(@CurrentUser() user: AuthenticatedUser) {
    return this.rfqsService.pendingInboxCount(user);
  }

  @Get(':id')
  @Roles('buyer', 'farmer', 'admin')
  getById(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.rfqsService.getById(user, id);
  }

  @Delete(':id')
  @Roles('farmer', 'buyer', 'admin')
  removeFromInbox(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.rfqsService.removeFromInbox(user, id);
  }

  @Post(':id/offer')
  @RateLimit('tradeActionPerAccount')
  @Roles('farmer', 'buyer', 'admin')
  createOffer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CreateOfferDto,
  ) {
    return this.rfqsService.createOffer(user, id, dto);
  }

  @Post(':id/accept')
  @Roles('farmer', 'buyer', 'admin')
  accept(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.rfqsService.accept(user, id);
  }

  @Post(':id/decline')
  @Roles('buyer', 'farmer', 'admin')
  decline(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.rfqsService.decline(user, id);
  }

  @Post(':id/cancel')
  @Roles('farmer', 'buyer', 'admin')
  cancel(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.rfqsService.cancel(user, id);
  }

  @Post(':id/complete')
  @Roles('buyer', 'farmer', 'admin')
  complete(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.rfqsService.complete(user, id);
  }
}
