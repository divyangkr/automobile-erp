import { Controller, Get } from '@nestjs/common';
import type { ApiListResponse, ApiResponse, CrmSummary, SalesExecutive } from '@erp/shared-types';
import { RequirePermissions } from '../../auth/auth.decorators';
import { list, ok } from '../../common/http/responses';
import { CrmOverviewService } from './crm-overview.service';

/** /api/crm/summary and /api/crm/sales-executives */
@Controller('crm')
export class CrmController {
  constructor(private readonly overview: CrmOverviewService) {}

  @Get('summary')
  @RequirePermissions('leads:read')
  async summary(): Promise<ApiResponse<CrmSummary>> {
    return ok(await this.overview.summary());
  }

  /**
   * Staff names for every page that shows who a lead, quotation, booking or hand-over belongs to (CRM, Sales,
   * Inventory, Finance), so any signed-in user. Names only; `assignable` marks who can be given new work.
   */
  @Get('sales-executives')
  async salesExecutives(): Promise<ApiListResponse<SalesExecutive>> {
    return list(await this.overview.salesExecutives());
  }
}
