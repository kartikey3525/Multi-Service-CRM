import test from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { CommissionEngineService } from './commission-engine.service';

test('M8-04 credits partner and explicit upline matches with deterministic keys', async () => {
  const created: Array<{ partnerId: Types.ObjectId; idempotencyKey: string }> = [];
  const serviceId = new Types.ObjectId();
  const rules = {
    findEntry: async (
      _actor: unknown,
      _orderId: Types.ObjectId,
      _session: unknown,
      partnerId?: Types.ObjectId,
    ) => created.find((entry) => entry.partnerId.equals(partnerId ?? new Types.ObjectId())) ?? null,
    findRules: async () => [
      {
        _id: new Types.ObjectId(),
        serviceId,
        rateBps: 1000,
        effectiveFrom: new Date('2026-01-01'),
        version: 1,
        active: true,
      },
      {
        _id: new Types.ObjectId(),
        partnerId: new Types.ObjectId('000000000000000000000001'),
        rateBps: 1000,
        effectiveFrom: new Date('2026-01-01'),
        version: 1,
        active: true,
      },
      {
        _id: new Types.ObjectId(),
        tier: 'distributor',
        rateBps: 500,
        effectiveFrom: new Date('2026-01-01'),
        version: 1,
        active: true,
      },
    ],
    createEntry: async (
      _actor: unknown,
      entry: { partnerId: Types.ObjectId; idempotencyKey: string },
    ) => {
      created.push(entry);
      return { _id: new Types.ObjectId(), amountPaise: 10 };
    },
  };
  const wallets = {
    creditCommission: async () => ({ balancePaise: 110 }),
    findCommissionWallet: async () => ({ _id: new Types.ObjectId() }),
  };
  const ledger = { appendCommissionCredit: async () => undefined };
  const partners = {
    findTierForOrder: async () => ({ tier: 'retailer' }),
    listCommissionUplines: async () => [
      { partnerId: new Types.ObjectId('000000000000000000000001'), tier: 'distributor', level: 1 },
    ],
  };
  const service = new CommissionEngineService(
    rules as never,
    wallets as never,
    ledger as never,
    partners as never,
  );
  const orderId = new Types.ObjectId();
  const order = {
    _id: orderId,
    partnerId: new Types.ObjectId('000000000000000000000002'),
    serviceId,
    createdAt: new Date('2026-02-01'),
  } as never;
  await service.creditForCompletion(
    {
      kind: 'admin',
      userId: new Types.ObjectId().toHexString(),
      permissions: new Set(['orders.process']),
      roleKeys: [],
    },
    order,
    100,
    {} as never,
    new Types.ObjectId(),
  );
  assert.equal(created.length, 2);
  assert.equal(created[0]?.idempotencyKey, `order-commission:${orderId.toHexString()}`);
  assert.match(created[1]?.idempotencyKey ?? '', /^commission:.*:000000000000000000000001:1$/);
});
