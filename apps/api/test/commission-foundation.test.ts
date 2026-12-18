import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import {
  PayoutBatchEntryModel,
  PayoutBatchModel,
  PayoutRequestModel,
} from '../src/modules/commissions/payout.models';
import { CommissionRuleModel } from '../src/modules/commissions/commission.models';

test('payout foundation models validate statuses, references and integer paise', () => {
  const partnerId = new mongoose.Types.ObjectId();
  const request = new PayoutRequestModel({
    partnerId,
    amountPaise: 5000,
    status: 'pending',
    idempotencyKey: 'fixture-1',
  });
  const batch = new PayoutBatchModel({
    createdBy: new mongoose.Types.ObjectId(),
    status: 'draft',
    totalPaise: 5000,
  });
  assert.equal(request.validateSync(), undefined);
  assert.equal(batch.validateSync(), undefined);
  assert.ok(
    new PayoutRequestModel({
      partnerId,
      amountPaise: 1.5,
      status: 'pending',
      idempotencyKey: 'fixture-2',
    }).validateSync(),
  );
  assert.ok(
    new PayoutBatchModel({
      createdBy: new mongoose.Types.ObjectId(),
      totalPaise: -1,
      status: 'draft',
    }).validateSync(),
  );
  assert.ok(
    new PayoutRequestModel({
      partnerId,
      amountPaise: 1,
      status: 'unknown',
      idempotencyKey: 'fixture-3',
    }).validateSync(),
  );
});

test('commission rules persist a bounded priority for later admin rule management', () => {
  const rule = new CommissionRuleModel({
    priority: 10,
    rateBps: 500,
    effectiveFrom: new Date('2026-01-01'),
    approvedAt: new Date('2026-01-01'),
    version: 1,
    active: true,
  });
  assert.equal(rule.validateSync(), undefined);
  assert.ok(
    new CommissionRuleModel({
      priority: -1,
      rateBps: 500,
      effectiveFrom: new Date('2026-01-01'),
      approvedAt: new Date('2026-01-01'),
      version: 1,
    }).validateSync(),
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
  assert.ok(
    PayoutRequestModel.schema
      .indexes()
      .some(([, options]) => options?.name === 'payout_requests_partner_idempotency_unique'),
  );
});
