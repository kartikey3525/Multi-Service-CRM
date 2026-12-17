import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import {
  PayoutBatchEntryModel,
  PayoutBatchModel,
  PayoutRequestModel,
} from '../src/modules/commissions/payout.models';

test('payout foundation models validate statuses, references and integer paise', () => {
  const partnerId = new mongoose.Types.ObjectId();
  const request = new PayoutRequestModel({ partnerId, amountPaise: 5000, status: 'pending' });
  const batch = new PayoutBatchModel({
    createdBy: new mongoose.Types.ObjectId(),
    status: 'draft',
    totalPaise: 5000,
  });
  assert.equal(request.validateSync(), undefined);
  assert.equal(batch.validateSync(), undefined);
  assert.ok(
    new PayoutRequestModel({ partnerId, amountPaise: 1.5, status: 'pending' }).validateSync(),
  );
  assert.ok(
    new PayoutBatchModel({
      createdBy: new mongoose.Types.ObjectId(),
      totalPaise: -1,
      status: 'draft',
    }).validateSync(),
  );
  assert.ok(
    new PayoutRequestModel({ partnerId, amountPaise: 1, status: 'unknown' }).validateSync(),
  );
});

test('payout request indexes enforce actor scope and single batch membership', () => {
  const names = PayoutRequestModel.schema
    .indexes()
    .map(([, options]) => options?.name)
    .filter(Boolean);
  assert.ok(names.includes('payout_requests_partner_status_created'));
  assert.ok(
    PayoutBatchModel.schema
      .indexes()
      .some(([, options]) => options?.name === 'payout_batches_status_created'),
  );
  assert.ok(
    PayoutBatchEntryModel.schema
      .indexes()
      .some(([, options]) => options?.name === 'payout_batch_entries_request_unique'),
  );
});
