import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/auth.decorators';
import type { HealthCheckResponse } from '@erp/shared-types';
import { HealthService } from './health.service';

/** Public so monitoring tools and the web app can check the API without signing in. */
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  check(): HealthCheckResponse {
    return this.healthService.check();
  }
}
