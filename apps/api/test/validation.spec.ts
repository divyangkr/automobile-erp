import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CreateVariantRequest, CreateVehicleRequest, Customer, NewRecord } from '@erp/shared-types';
import { validate, type Schema } from '../src/common/validation/schema';
import { ValidationException } from '../src/common/validation/validation.exception';
import { customerSchema } from '../src/modules/crm/customers.schema';
import { createVehicleSchema, variantSchema } from '../src/modules/inventory/vehicles.schema';

function fieldErrors(fn: () => unknown): Record<string, string> {
  try {
    fn();
  } catch (error) {
    assert.ok(error instanceof ValidationException, 'expected a ValidationException');
    return Object.fromEntries(error.details.map((d) => [d.field, d.message]));
  }
  assert.fail('expected validation to fail');
}

describe('validate()', () => {
  it('accepts a valid body and normalises formats', () => {
    const result = validate(customerSchema, { fullName: '  Anil Mehta ', phone: '+91 98765-01001', email: 'A@B.IN' }, 'create');
    assert.deepEqual(result, { fullName: 'Anil Mehta', phone: '9876501001', email: 'a@b.in' });
  });

  it('reports every missing required field on create', () => {
    const errors = fieldErrors(() => validate(customerSchema, {}, 'create'));
    assert.equal(errors.fullName, 'Full name is required');
    assert.equal(errors.phone, 'Phone is required');
    assert.equal(errors.email, undefined, 'optional fields are not required');
  });

  it('rejects unknown fields, including system fields', () => {
    const errors = fieldErrors(() => validate(customerSchema, { fullName: 'Ab', phone: '9876501001', id: 'X', admin: true }, 'create'));
    assert.match(errors.id ?? '', /not an allowed field/);
    assert.match(errors.admin ?? '', /not an allowed field/);
  });

  it('rejects bodies that are not objects', () => {
    for (const body of [null, 'text', 42, []]) {
      const errors = fieldErrors(() => validate(customerSchema, body, 'create'));
      assert.match(errors.body ?? '', /JSON object/);
    }
  });

  it('checks types, ranges and formats', () => {
    const body = { variantId: 'VAR-0001', vin: 'short', engineNumber: 'ENG001', colour: 'C', purchasePrice: 10.5, receivedOn: '2026-02-30' };
    const errors = fieldErrors(() => validate(createVehicleSchema, body, 'create'));
    assert.match(errors.vin ?? '', /17 letters/);
    assert.match(errors.purchasePrice ?? '', /whole number/);
    assert.match(errors.receivedOn ?? '', /valid date/);
    const variant = fieldErrors(() => validate(variantSchema, { fuelType: 'steam' }, 'update'));
    assert.match(variant.fuelType ?? '', /must be one of/);
  });

  it('lists are trimmed, non-empty and without duplicates', () => {
    assert.deepEqual(validate(variantSchema, { colours: [' Red ', 'Blue'] }, 'update'), { colours: ['Red', 'Blue'] });
    assert.match(fieldErrors(() => validate(variantSchema, { colours: 'Red' }, 'update')).colours ?? '', /list of text/);
    assert.match(fieldErrors(() => validate(variantSchema, { colours: ['Red', ' red'] }, 'update')).colours ?? '', /same value twice/);
    assert.match(fieldErrors(() => validate(variantSchema, { colours: ['Red', ''] }, 'update')).colours ?? '', /empty values/);
    assert.match(fieldErrors(() => validate(variantSchema, { colours: [] }, 'update')).colours ?? '', /cannot be empty/);
  });

  it('update mode accepts a subset and null clears optional fields', () => {
    const result = validate(customerSchema, { email: null, city: 'Pune' }, 'update');
    assert.deepEqual(result, { email: undefined, city: 'Pune' });
    assert.ok('email' in result, 'the cleared key is present so the repository removes it');
  });

  it('update mode refuses to clear required fields and empty bodies', () => {
    assert.match(fieldErrors(() => validate(customerSchema, { phone: null }, 'update')).phone ?? '', /cannot be empty/);
    assert.match(fieldErrors(() => validate(customerSchema, {}, 'update')).body ?? '', /at least one field/);
  });

  it('is type-checked against the shared models', () => {
    // Compile-time check: a schema must cover every field of the model.
    const schema: Schema<NewRecord<Customer>> = customerSchema;
    const vehicles: Schema<CreateVehicleRequest> = createVehicleSchema;
    const variants: Schema<CreateVariantRequest> = variantSchema;
    assert.ok(schema && vehicles && variants);
  });
});
