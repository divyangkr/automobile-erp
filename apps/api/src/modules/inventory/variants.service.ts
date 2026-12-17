import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateVariantRequest, UpdateVariantRequest, VariantView, VehicleVariant } from '@erp/shared-types';
import { ValidationException, FieldConflictException } from '../../common/validation/validation.exception';
import { assertNotCleared } from '../crm/crm.rules';
import { BookingsRepository } from '../sales/bookings.repository';
import { QuotationsRepository } from '../sales/quotations.repository';
import { variantKey, variantStock } from './inventory.calculations';
import type { VariantQuery } from './vehicles.schema';
import { VariantsRepository } from './variants.repository';
import { VehiclesRepository } from './vehicles.repository';

/** The vehicle catalogue: models and variants with their specifications, colours and indicative price. */
@Injectable()
export class VariantsService {
  constructor(
    private readonly variants: VariantsRepository,
    private readonly vehicles: VehiclesRepository,
    private readonly bookings: BookingsRepository,
    private readonly quotations: QuotationsRepository,
  ) {}

  async findAll(query: VariantQuery = {}): Promise<VariantView[]> {
    const [variants, vehicles, bookings] = await Promise.all([
      this.variants.findAll(),
      this.vehicles.findAll(),
      this.bookings.findAll(),
    ]);
    const search = query.search?.toLowerCase();
    return variants
      .filter((v) => query.active === undefined || v.active === (query.active === 'true'))
      .filter((v) => !search || `${v.manufacturer} ${v.model} ${v.variant}`.toLowerCase().includes(search))
      .map((v) => ({ ...v, ...variantStock(v, vehicles, bookings) }))
      .sort((a, b) => a.model.localeCompare(b.model) || a.exShowroomPrice - b.exShowroomPrice);
  }

  async findOne(id: string): Promise<VariantView> {
    const variant = await this.getRecord(id);
    const [vehicles, bookings] = await Promise.all([this.vehicles.findAll(), this.bookings.findAll()]);
    return { ...variant, ...variantStock(variant, vehicles, bookings) };
  }

  async create(input: CreateVariantRequest): Promise<VariantView> {
    await this.assertUniqueName(input);
    const created = await this.variants.create({ ...input, active: input.active ?? true });
    return this.findOne(created.id);
  }

  async update(id: string, changes: UpdateVariantRequest): Promise<VariantView> {
    const existing = await this.getRecord(id);
    assertNotCleared(changes, [
      'manufacturer',
      'model',
      'variant',
      'bodyType',
      'fuelType',
      'transmission',
      'colours',
      'exShowroomPrice',
      'seatingCapacity',
      'active',
    ]);
    const next = { ...existing, ...changes } as VehicleVariant;
    const renamed = variantKey(next) !== variantKey(existing) || next.fuelType !== existing.fuelType;
    if (renamed && (await this.isReferenced(existing))) {
      throw ValidationException.forField(
        'model',
        'Vehicles, quotations or bookings use this model and variant, so its name and fuel type cannot change. Add a new variant instead',
      );
    }
    if (variantKey(next) !== variantKey(existing)) await this.assertUniqueName(next, id);

    const vehicles = (await this.vehicles.findAll()).filter((v) => v.variantId === id);
    const removedColour = existing.colours.find(
      (c) => !next.colours.some((n) => n.toLowerCase() === c.toLowerCase()) && vehicles.some((v) => v.colour === c && v.status !== 'sold'),
    );
    if (removedColour) {
      throw ValidationException.forField('colours', `${removedColour} cannot be removed: vehicles in stock or on order have it`);
    }

    await this.variants.update(id, changes as Partial<VehicleVariant>);
    // Vehicles carry the model, variant and fuel type of their variant: keep them in step.
    if (renamed) {
      await Promise.all(
        vehicles.map((v) => this.vehicles.update(v.id, { model: next.model, variant: next.variant, fuelType: next.fuelType })),
      );
    }
    return this.findOne(id);
  }

  /** Only a variant nothing refers to can be deleted; otherwise mark it inactive. */
  async remove(id: string): Promise<void> {
    const variant = await this.getRecord(id);
    if (await this.isReferenced(variant)) {
      throw new ConflictException(
        'Vehicles, quotations or bookings use this model and variant, so it is kept. Mark it inactive to stop new sales',
      );
    }
    await this.variants.delete(id);
  }

  async getRecord(id: string): Promise<VehicleVariant> {
    const variant = await this.variants.findById(id);
    if (!variant) throw new NotFoundException(`Catalogue variant ${id} was not found`);
    return variant;
  }

  private async isReferenced(variant: VehicleVariant): Promise<boolean> {
    const [vehicles, quotations, bookings] = await Promise.all([
      this.vehicles.findAll(),
      this.quotations.findAll(),
      this.bookings.findAll(),
    ]);
    const key = variantKey(variant);
    return (
      vehicles.some((v) => v.variantId === variant.id) ||
      quotations.some((q) => variantKey(q) === key) ||
      bookings.some((b) => variantKey(b) === key)
    );
  }

  /** Model + variant names identify a catalogue entry (Sales quotes by name). */
  private async assertUniqueName(input: { model: string; variant: string }, exceptId?: string): Promise<void> {
    const key = variantKey(input);
    const clash = (await this.variants.findAll()).find((v) => variantKey(v) === key && v.id !== exceptId);
    if (clash) throw new FieldConflictException('variant', `${clash.model} ${clash.variant} is already in the catalogue`);
  }
}
