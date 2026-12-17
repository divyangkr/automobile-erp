import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { HealthCheckResponse } from '@erp/shared-types';
import { appConfig } from '../config/configuration';

const SERVICE_NAME = 'automobile-erp-api';
const SERVICE_VERSION = '0.1.0';

@Injectable()
export class HealthService {
  constructor(
    @Inject(appConfig.KEY)
    private readonly config: ConfigType<typeof appConfig>,
  ) {}

  check(): HealthCheckResponse {
    return {
      status: 'ok',
      service: SERVICE_NAME,
      version: SERVICE_VERSION,
      environment: this.config.nodeEnv,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }
}
