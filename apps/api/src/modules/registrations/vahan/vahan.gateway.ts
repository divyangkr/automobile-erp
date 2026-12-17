import type { IsoDate, IsoDateTime } from '@erp/shared-types';

/*
 * The boundary for a future VAHAN integration.
 *
 * VAHAN (MoRTH / NIC) is a government system. Access for a dealership depends on official authorisation and on
 * whatever interface is actually offered; nothing here assumes an API exists. This file only defines what the
 * Registrations module would need from such an integration, in our own terms. An authorised implementation would:
 *   1. implement VahanGateway (its own HTTP client, credentials kept server-side in apps/api/.env);
 *   2. map the official responses onto VahanApplicationUpdate (field names below are ours, not VAHAN's);
 *   3. be provided under VAHAN_GATEWAY in registrations.module.ts instead of NotConnectedVahanGateway.
 * The module then applies updates with applyVahanUpdate (registrations.calculations.ts), marked source 'vahan'.
 */

/** What the module can take from an authorised source for one application. Every field is optional. */
export interface VahanApplicationUpdate {
  applicationNumber: string;
  checkedAt: IsoDateTime;
  status?: 'submitted' | 'pending' | 'approved' | 'rejected';
  statusDate?: IsoDate;
  /** RTO remarks and pending requirements. */
  remarks?: { date: IsoDate; text: string; objection: boolean }[];
  registrationNumber?: string;
  numberAllottedOn?: IsoDate;
  /** Payment acknowledgement, if the source offers it. */
  feePaidOn?: IsoDate;
  feeReceipt?: string;
  /** RC generation, if the source offers it. */
  rcGeneratedOn?: IsoDate;
}

export interface VahanConnection {
  connected: boolean;
  message: string;
}

export interface VahanGateway {
  readonly connection: VahanConnection;
  /** Latest known state of an application. Only callable when connected. */
  fetchApplication(applicationNumber: string): Promise<VahanApplicationUpdate>;
}

/** Nest injection token for the gateway. */
export const VAHAN_GATEWAY = Symbol('VAHAN_GATEWAY');
