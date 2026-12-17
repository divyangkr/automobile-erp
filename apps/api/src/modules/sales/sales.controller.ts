import { Controller, Get } from '@nestjs/common';
import type { ApiListResponse, ApiResponse, CatalogueItem, SalesOverview } from '@erp/shared-types';
import { RequirePermissions } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { SalesOverviewService } from './sales-overview.service';

/** /api/sales/summary (overview counts) and /api/sales/catalogue (models and variants on sale, with availability). */
@Controller('sales')
export class SalesController {
  constructor(private readonly overview: SalesOverviewService) {}

  @Get('summary')
  @RequirePermissions('bookings:read')
  async summary(): Promise<ApiResponse<SalesOverview>> {
    return ok(await this.overview.summary());
  }

  @Get('catalogue')
  @RequirePermissions('bookings:read')
  async catalogue(): Promise<ApiListResponse<CatalogueItem>> {
    return list(await this.overview.catalogue());
  }
}
