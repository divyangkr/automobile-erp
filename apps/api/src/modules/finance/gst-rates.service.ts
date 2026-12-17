import { Injectable, NotFoundException } from '@nestjs/common';
import type { CreateGstRateRequest, GstRate, UpdateGstRateRequest } from '@erp/shared-types';
import { FieldConflictException } from '../../common/validation/validation.exception';
import { GstRatesRepository } from './gst-rates.repository';

/**
 * The per-model GST and cess table. Demo rates are illustrative, not verified. Changing a rate affects new invoices
 * and Sales/Dashboard revenue figures; issued invoices keep the rate they were raised with.
 */
@Injectable()
export class GstRatesService {
  constructor(private readonly rates: GstRatesRepository) {}

  async list(): Promise<GstRate[]> {
    return (await this.rates.findAll()).sort(
      (a, b) => a.model.localeCompare(b.model) || (a.fuelType ?? '').localeCompare(b.fuelType ?? ''),
    );
  }

  async create(input: CreateGstRateRequest): Promise<GstRate> {
    const model = input.model.trim();
    const clash = (await this.rates.findAll()).find(
      (r) => r.model.toLowerCase() === model.toLowerCase() && (r.fuelType ?? '') === (input.fuelType ?? ''),
    );
    if (clash) {
      throw new FieldConflictException('model', `${model}${input.fuelType ? ` (${input.fuelType})` : ''} already has a rate`);
    }
    return this.rates.create({ ...input, model });
  }

  async update(id: string, input: UpdateGstRateRequest): Promise<GstRate> {
    await this.getRecord(id);
    const changes = Object.fromEntries(Object.entries(input).map(([k, v]) => [k, v ?? undefined])) as Partial<GstRate>;
    return (await this.rates.update(id, changes)) as GstRate;
  }

  async remove(id: string): Promise<void> {
    await this.getRecord(id);
    await this.rates.delete(id);
  }

  private async getRecord(id: string): Promise<GstRate> {
    const rate = await this.rates.findById(id);
    if (!rate) throw new NotFoundException(`GST rate ${id} was not found`);
    return rate;
  }
}
