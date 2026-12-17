import { Injectable } from '@nestjs/common';
import type { CatalogueItem, SalesOverview } from '@erp/shared-types';
import { inRange, monthToDate, todayInIndia } from '../../common/dates';
import { GstRatesRepository } from '../finance/gst-rates.repository';
import { VariantsRepository } from '../inventory/variants.repository';
import { VehiclesRepository } from '../inventory/vehicles.repository';
import { BookingsRepository } from './bookings.repository';
import { BookingsService } from './bookings.service';
import { QuotationsRepository } from './quotations.repository';
import { bookingRate, catalogue, effectiveQuotationStatus, isActiveBooking, revenueOf } from './sales.calculations';

/** /api/sales/summary and /api/sales/catalogue. */
@Injectable()
export class SalesOverviewService {
  constructor(
    private readonly quotations: QuotationsRepository,
    private readonly bookingsRepo: BookingsRepository,
    private readonly bookings: BookingsService,
    private readonly vehicles: VehiclesRepository,
    private readonly variants: VariantsRepository,
    private readonly gstRates: GstRatesRepository,
  ) {}

  async summary(): Promise<SalesOverview> {
    const today = todayInIndia();
    const month = monthToDate(today);
    const [quotations, views, rates] = await Promise.all([this.quotations.findAll(), this.bookings.list(), this.gstRates.findAll()]);
    const open = quotations.filter((q) => ['draft', 'sent'].includes(effectiveQuotationStatus(q, today)));
    const active = views.filter(isActiveBooking);
    const completed = views.filter((b) => b.status === 'completed' && b.completedOn && inRange(b.completedOn, month));
    return {
      today,
      quotations: {
        open: open.length,
        openValue: open.reduce((sum, q) => sum + q.totalAmount, 0),
        acceptedNotBooked: quotations.filter((q) => q.status === 'accepted' && !q.bookingId).length,
      },
      bookings: {
        active: active.length,
        awaitingAllocation: active.filter((b) => !b.vehicleId).length,
        readyForDelivery: active.filter((b) => b.handoverStatus === 'ready' || b.handoverStatus === 'scheduled').length,
      },
      outstandingBalance: active.reduce((sum, b) => sum + b.outstanding, 0),
      completedThisMonth: completed.length,
      revenueThisMonth: completed.reduce((sum, b) => sum + revenueOf(b, bookingRate(b, rates)), 0),
    };
  }

  async catalogue(): Promise<CatalogueItem[]> {
    const [variants, vehicles, bookings] = await Promise.all([
      this.variants.findAll(),
      this.vehicles.findAll(),
      this.bookingsRepo.findAll(),
    ]);
    return catalogue(variants, vehicles, bookings);
  }
}
