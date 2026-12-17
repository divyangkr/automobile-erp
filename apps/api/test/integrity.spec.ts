import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SEED_DIR } from './helpers';
import { integrityProblems, loadDataSet } from './integrity';

describe('seed data integrity (across modules)', () => {
  it('every reference resolves and the modules agree with each other', async () => {
    assert.deepEqual(integrityProblems(await loadDataSet(SEED_DIR)), []);
  });

  it('detects broken links between modules', async () => {
    const data = await loadDataSet(SEED_DIR);
    const allocated = data.bookings.find((b) => b.status === 'allocated' && b.vehicleId)!;
    const vehicle = data.vehicles.find((v) => v.id === allocated.vehicleId)!;
    vehicle.status = 'in_stock';
    const payment = data.payments.find((p) => p.invoiceId)!;
    payment.invoiceId = undefined;
    const problems = integrityProblems(data);
    assert.ok(problems.some((p) => p.startsWith(`${vehicle.id} is in_stock`)), problems.join('\n'));
    assert.ok(problems.some((p) => p.startsWith(`${payment.id} should be linked`)), problems.join('\n'));
  });
});
