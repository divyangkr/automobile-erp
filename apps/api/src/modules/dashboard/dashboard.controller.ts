import { Controller, Get, Query } from '@nestjs/common';
import type {
  ActivitySummary,
  ApiResponse,
  AuthUser,
  BookingsSummary,
  LeadsSummary,
  MonthTargets,
  SalesSummary,
  StockSummary,
  TasksSummary,
  TeamSummary,
} from '@erp/shared-types';
import { CurrentUser, RequirePermissions } from '../../auth/auth.decorators';
import { ok } from '../../common/http/responses';
import { parseActivityRange, parseDateRange } from './dashboard.schema';
import { DashboardService } from './dashboard.service';

/**
 * Dashboard module: read-only summaries under /api/dashboard.
 * Each endpoint needs read access to the records it summarises, so every role
 * sees only the dashboard sections that match its permissions.
 * Date-filtered endpoints accept ?from=YYYY-MM-DD&to=YYYY-MM-DD (default: month to date).
 */
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('sales')
  @RequirePermissions('invoices:read')
  async sales(@Query() query: unknown): Promise<ApiResponse<SalesSummary>> {
    return ok(await this.dashboard.sales(parseDateRange(query, this.dashboard.today())));
  }

  @Get('bookings')
  @RequirePermissions('bookings:read')
  async bookings(@Query() query: unknown): Promise<ApiResponse<BookingsSummary>> {
    return ok(await this.dashboard.bookingsSummary(parseDateRange(query, this.dashboard.today())));
  }

  @Get('leads')
  @RequirePermissions('leads:read')
  async leads(@Query() query: unknown): Promise<ApiResponse<LeadsSummary>> {
    return ok(await this.dashboard.leadsSummary(parseDateRange(query, this.dashboard.today())));
  }

  /** Current stock position; not date-filtered. */
  @Get('stock')
  @RequirePermissions('vehicles:read')
  async stock(): Promise<ApiResponse<StockSummary>> {
    return ok(await this.dashboard.stock());
  }

  /** Head counts and today's attendance; current, not date-filtered. */
  @Get('team')
  @RequirePermissions('employees:read')
  async team(): Promise<ApiResponse<TeamSummary>> {
    return ok(await this.dashboard.team());
  }

  /** Open to every signed-in user; the list holds only tasks the user's role can act on. */
  @Get('tasks')
  async tasks(@CurrentUser() user: AuthUser): Promise<ApiResponse<TasksSummary>> {
    return ok(await this.dashboard.tasks(user.permissions));
  }

  /** This month against its targets. Open to every signed-in user; holds only targets whose records the role may read. */
  @Get('targets')
  async targets(@CurrentUser() user: AuthUser): Promise<ApiResponse<MonthTargets>> {
    return ok(await this.dashboard.targets(user.permissions));
  }

  /**
   * What happened each day of ?from=&to= (at most a year). Open to every signed-in user; each series (enquiries,
   * bookings and deliveries, money received) is included only when the role may read those records.
   */
  @Get('activity')
  async activity(@Query() query: unknown, @CurrentUser() user: AuthUser): Promise<ApiResponse<ActivitySummary>> {
    return ok(await this.dashboard.activity(parseActivityRange(query, this.dashboard.today()), user.permissions));
  }
}
