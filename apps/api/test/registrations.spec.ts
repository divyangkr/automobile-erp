import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Booking, Registration } from '@erp/shared-types';
import {
  applyVahanUpdate,
  checklistProgress,
  feeStatus,
  formatRegistrationNumber,
  isValidRegistrationNumber,
  newChecklist,
  newRegistration,
  nextRegistrationNumber,
  normaliseRegistrationNumber,
  openObjections,
  registrationStage,
  registrationWait,
  submissionBlockers,
  withVehicle,
} from '../src/modules/registrations/registrations.calculations';
import { NotConnectedVahanGateway } from '../src/modules/registrations/vahan/not-connected.gateway';

function reg(extra: Partial<Registration> = {}): Registration {
  return {
    id: 'REG-1', bookingId: 'BKG-1', customerId: 'CUS-1', vehicleId: 'VEH-1', rtoOffice: 'MH-12 Pune', registrationType: 'permanent',
    checklist: newChecklist(), status: 'preparing', remarks: [], history: [],
    createdAt: '2026-12-01T09:30:00.000Z', updatedAt: '2026-12-01T09:30:00.000Z', ...extra,
  };
}

const allDone = () => newChecklist().map((i) => ({ ...i, done: true, doneOn: '2026-12-01' }));

describe('registration checklist', () => {
  it('needs Form 34 only for a car on a loan', () => {
    assert.deepEqual(checklistProgress(reg()), { done: 0, total: 8, missing: checklistProgress(reg()).missing });
    assert.equal(checklistProgress(reg({ hypothecatedTo: 'Demo Bank' })).total, 9);
    const noForm34 = allDone().map((i) => (i.key === 'form_34' ? { key: i.key, done: false } : i));
    assert.deepEqual(checklistProgress(reg({ checklist: noForm34 })).missing, []);
    assert.deepEqual(checklistProgress(reg({ checklist: noForm34, hypothecatedTo: 'Demo Bank' })).missing, ['form_34']);
  });

  it('cannot be submitted until every document is ticked and the policy is recorded', () => {
    assert.equal(submissionBlockers(reg()).length, 2);
    assert.deepEqual(submissionBlockers(reg({ checklist: allDone() })), ['Record the insurance policy number']);
    assert.deepEqual(submissionBlockers(reg({ checklist: allDone(), policyNumber: 'P-1' })), []);
  });
});

describe('starting and waiting', () => {
  const booking = {
    id: 'BKG-1', customerId: 'CUS-1', vehicleId: 'VEH-1', registrationCharges: 75_400,
    customerDocuments: [{ key: 'identity_proof', doneOn: '2026-11-20' }],
  } as Booking;
  const started = { id: 'REG-1', createdAt: '', updatedAt: '', ...newRegistration(booking, {}, { name: 'Sneha Iyer' }, '2026-12-01', 'Started when invoiced') };

  it('takes the fees and the papers already collected from the booking', () => {
    assert.deepEqual([started.rtoOffice, started.feeAmount, started.status, started.history[0].by], ['MH-12 Pune', 75_400, 'preparing', 'Sneha Iyer']);
    assert.deepEqual(started.checklist.filter((i) => i.done), [{ key: 'identity_proof', done: true, doneOn: '2026-11-20' }]);
  });

  it("another car: its own papers are collected again, the customer's stay", () => {
    const changed = withVehicle({ checklist: allDone() }, 'VEH-2');
    assert.equal(changed.vehicleId, 'VEH-2');
    assert.deepEqual(changed.checklist.filter((i) => i.done).map((i) => i.key), ['identity_proof', 'address_proof', 'pan_or_form_60']);
  });

  it('is stuck after 3 days when the next move is ours, 7 when it is the RTO, never once the RC is in', () => {
    assert.deepEqual(registrationWait(started, '2026-12-04'), { daysWaiting: 3, stuck: false });
    assert.deepEqual(registrationWait(started, '2026-12-05'), { daysWaiting: 4, stuck: true });
    const ticked = { ...started, checklist: newChecklist([{ key: 'address_proof', doneOn: '2026-12-04' }]) };
    assert.equal(registrationWait(ticked, '2026-12-05').daysWaiting, 1, 'ticking a document is progress');
    const withRto = { ...started, status: 'submitted' as const };
    assert.equal(registrationWait(withRto, '2026-12-08').stuck, false);
    assert.equal(registrationWait(withRto, '2026-12-09').stuck, true);
    const done = { ...started, status: 'approved' as const, registrationNumber: 'MH12AB1234', rcGeneratedOn: '2026-12-02', rcReceivedOn: '2026-12-03' };
    assert.deepEqual(registrationWait(done, '2027-01-01'), { daysWaiting: 0, stuck: false });
  });
});

describe('registration stage, fees and objections', () => {
  it('follows the application, then the number and RC after approval', () => {
    assert.equal(registrationStage(reg({ status: 'pending' })), 'pending');
    assert.equal(registrationStage(reg({ status: 'approved' })), 'approved');
    assert.equal(registrationStage(reg({ status: 'approved', registrationNumber: 'MH12AB1234' })), 'number_allotted');
    assert.equal(registrationStage(reg({ status: 'approved', registrationNumber: 'MH12AB1234', rcGeneratedOn: '2026-12-05' })), 'rc_generated');
    assert.equal(registrationStage(reg({ status: 'approved', registrationNumber: 'MH12AB1234', rcGeneratedOn: '2026-12-05', rcReceivedOn: '2026-12-07' })), 'rc_received');
  });

  it('fee status and open objections', () => {
    assert.equal(feeStatus({}), 'not_recorded');
    assert.equal(feeStatus({ feeAmount: 75_400 }), 'unpaid');
    assert.equal(feeStatus({ feeAmount: 75_400, feePaidOn: '2026-12-01' }), 'paid');
    const remarks = [
      { id: 1, recordedOn: '2026-12-02', text: 'Address mismatch', objection: true, source: 'manual' as const },
      { id: 2, recordedOn: '2026-12-02', text: 'Noted', objection: false, source: 'manual' as const },
      { id: 3, recordedOn: '2026-12-02', text: 'Photo unclear', objection: true, resolvedOn: '2026-12-03', source: 'manual' as const },
    ];
    assert.equal(openObjections({ remarks }), 1);
  });
});

describe('registration numbers', () => {
  it('normalises, checks and formats state and Bharat series numbers', () => {
    assert.equal(normaliseRegistrationNumber(' mh 12-ab 1234 '), 'MH12AB1234');
    for (const ok of ['MH12AB1234', 'DL3CAB1234', 'MH121234', '22BH1234AA']) assert.ok(isValidRegistrationNumber(ok), ok);
    for (const bad of ['MH12AB123', 'M12AB1234', 'MH12ABCD1234', '22BH123AA', '']) assert.ok(!isValidRegistrationNumber(bad), bad);
    assert.equal(formatRegistrationNumber('MH12AB1234'), 'MH 12 AB 1234');
    assert.equal(formatRegistrationNumber('22BH1234AA'), '22BH1234AA');
  });

  it('allots the first free number for the RTO office (used while VAHAN is not connected)', () => {
    assert.equal(nextRegistrationNumber('MH-12 Pune', new Set()), 'MH12AA0001');
    assert.equal(nextRegistrationNumber('MH 14 Pimpri', new Set(['MH14AA0001', 'MH14AA0002'])), 'MH14AA0003');
    assert.equal(nextRegistrationNumber('KA-5 Bengaluru', new Set()), 'KA05AA0001');
    assert.equal(nextRegistrationNumber('Pune', new Set()), 'MH12AA0001');
    assert.ok(isValidRegistrationNumber(nextRegistrationNumber('MH-12 Pune', new Set())));
  });
});

describe('VAHAN integration boundary', () => {
  it('is not connected and makes no calls', async () => {
    const gateway = new NotConnectedVahanGateway();
    assert.equal(gateway.connection.connected, false);
    await assert.rejects(gateway.fetchApplication('ANY'));
  });

  // The update below is a hand-built object in our own shape, testing only how the module would apply one.
  const submitted = reg({ status: 'submitted', applicationNumber: 'APP1', submittedOn: '2026-12-01', checklist: allDone(), policyNumber: 'P-1' });

  it('ignores an update for another application', () => {
    assert.deepEqual(applyVahanUpdate(submitted, { applicationNumber: 'OTHER', checkedAt: '2026-12-05T06:00:00.000Z', status: 'approved' }), { changes: {}, changed: false });
  });

  it('takes new facts, logs them as source vahan, and never overwrites what was recorded by hand', () => {
    const { changes, changed } = applyVahanUpdate(
      { ...submitted, remarks: [{ id: 1, recordedOn: '2026-12-02', text: 'Address mismatch', objection: true, source: 'manual' }] },
      {
        applicationNumber: 'APP1',
        checkedAt: '2026-12-05T06:00:00.000Z',
        status: 'pending',
        statusDate: '2026-12-04',
        remarks: [
          { date: '2026-12-02', text: 'Address mismatch', objection: true },
          { date: '2026-12-04', text: 'Upload Form 22 again', objection: true },
        ],
        feePaidOn: '2026-12-01',
      },
    );
    assert.ok(changed);
    assert.equal(changes.status, 'pending');
    assert.deepEqual(changes.remarks?.map((r) => [r.id, r.source]), [[1, 'manual'], [2, 'vahan']]);
    assert.deepEqual(changes.history?.map((h) => [h.kind, h.source]), [['pending', 'vahan'], ['fee_paid', 'vahan']]);
    assert.equal(changes.vahanCheckedAt, '2026-12-05T06:00:00.000Z');

    const numbered = applyVahanUpdate({ ...submitted, status: 'approved', registrationNumber: 'MH12AB1234' }, {
      applicationNumber: 'APP1', checkedAt: '2026-12-06T06:00:00.000Z', status: 'approved', registrationNumber: 'MH12ZZ9999',
    });
    assert.equal(numbered.changed, false);
    assert.equal(numbered.changes.registrationNumber, undefined);
  });
});
