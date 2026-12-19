import { Module } from '@nestjs/common';
import { CatalogTranslationModule } from '../catalog/catalog-translation.module';
import { RatingsModule } from '../ratings/ratings.module';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [RatingsModule, CatalogTranslationModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
