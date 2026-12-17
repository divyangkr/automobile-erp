import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { VahanApplicationUpdate, VahanConnection, VahanGateway } from './vahan.gateway';

/**
 * The gateway in use today: no VAHAN connection. It makes no network calls and returns no data, so every
 * registration update is recorded by hand. Replace it only with an officially authorised integration.
 */
@Injectable()
export class NotConnectedVahanGateway implements VahanGateway {
  readonly connection: VahanConnection = {
    connected: false,
    message: 'Not connected to VAHAN. Record RTO updates by hand.',
  };

  fetchApplication(_applicationNumber: string): Promise<VahanApplicationUpdate> {
    return Promise.reject(new ServiceUnavailableException('VAHAN is not connected'));
  }
}
