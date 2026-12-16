import { Injectable } from '@nestjs/common';
import type { CategoryConfigItem } from '@agrobridge/shared';
import { PRODUCT_CATEGORIES, mergeCategoryConfigs } from '@agrobridge/shared';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async listPublic(): Promise<CategoryConfigItem[]> {
    const rows = await this.prisma.categoryConfig.findMany();
    return mergeCategoryConfigs(rows).filter((row) => row.enabled);
  }

  /**
   * Known category ids visible in the catalog, or null when no config rows
   * exist (no filtering). A category without a config row counts as enabled,
   * so adding a category never hides its listings; only an explicit
   * `enabled: false` row hides one.
   */
  async enabledIds(): Promise<string[] | null> {
    const rows = await this.prisma.categoryConfig.findMany();
    if (rows.length === 0) {
      return null;
    }
    const disabled = new Set(rows.filter((row) => !row.enabled).map((row) => row.id));
    return PRODUCT_CATEGORIES.filter((id) => !disabled.has(id));
  }
}
