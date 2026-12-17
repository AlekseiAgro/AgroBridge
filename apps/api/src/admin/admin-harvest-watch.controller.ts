import { Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { EmailVerifiedGuard } from '../auth/email-verified.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { HarvestWatchDeliveryService } from '../products/harvest-watch-delivery.service';

@Controller('admin/harvest-watch-delivery')
@UseGuards(JwtAuthGuard, EmailVerifiedGuard, RolesGuard)
@Roles('admin')
export class AdminHarvestWatchController {
  constructor(private readonly watchDelivery: HarvestWatchDeliveryService) {}

  @Get()
  overview() {
    return this.watchDelivery.overview();
  }

  @Post(':id/retry')
  retryOnce(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.watchDelivery.retryOnce(id, user.id);
  }
}
