import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { Injectable, Module, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { PayoutPartnerController } from '../src/modules/commissions/payout-partner.controller';
import { PayoutPartnerService } from '../src/modules/commissions/payout-partner.service';
import { CommissionFoundationRepository } from '../src/modules/commissions/commission-foundation.repository';
import { PartnersRepository } from '../src/modules/partners/partners.repository';
import { AuthService } from '../src/modules/identity/auth.service';
import { PayoutRequestModel, PayoutSettingsModel } from '../src/modules/commissions/payout.models';
import { CommissionEntryModel } from '../src/modules/commissions/commission.models';
import { WalletModel } from '../src/modules/wallet/models';
import { Permission } from '@franchise-crm/shared';
import dns from 'node:dns/promises';

const uri = process.env.MONGODB_TEST_URI;
const partnerId = new Types.ObjectId();
const otherPartnerId = new Types.ObjectId();
const actor = {
  userId: new Types.ObjectId().toString(),
  kind: 'partner' as const,
  partnerId: partnerId.toString(),
  partnerPath: [partnerId.toString()],
  roleKeys: ['retailer'],
  permissions: new Set([Permission.payoutsRead]),
};

@Injectable()
class FakeAuth {
  async verifyPartnerStepUp(_userId: string, code: string) {
    if (code !== '123456') throw new UnauthorizedException('Invalid authenticator code.');
  }
}
@Injectable()
class FakePartners {
  eligible = true;
  async payoutEligibility() {
    return this.eligible
      ? {
          _id: partnerId,
          status: 'active',
          panEnc: 'pan',
          bankAccountEnc: 'bank',
          bankIfscEnc: 'ifsc',
          email: 'partner@example.test',
        }
      : { _id: partnerId, status: 'active', email: 'partner@example.test' };
  }
}
@Module({
  controllers: [PayoutPartnerController],
  providers: [
    PayoutPartnerService,
    CommissionFoundationRepository,
    { provide: PartnersRepository, useClass: FakePartners },
    { provide: AuthService, useClass: FakeAuth },
  ],
})
class TestModule {}

test(
  'M8-06 disposable Mongo HTTP payout request contract',
  { skip: uri ? false : 'Set MONGODB_TEST_URI' },
  async () => {
    if (!uri) return;
    const db = new URL(uri);
    db.pathname = `/crm_test_m806_${randomUUID().replaceAll('-', '')}`;
    process.env.MONGODB_IMMUTABLE_DATABASE = `${db.pathname.slice(1)}_immutable`;
    const deadline = Date.now() + 120_000;
    while (true) {
      try {
        await mongoose.connect(db.toString(), { serverSelectionTimeoutMS: 1_000 });
        const hello = await mongoose.connection.db!.command({ hello: 1 });
        await dns.lookup('db');
        if (hello.isWritablePrimary === true) break;
      } catch {
        await mongoose.disconnect().catch(() => undefined);
      }
      if (Date.now() >= deadline)
        throw new Error('Mongo replica set did not become writable primary.');
    }
    const app = await NestFactory.create(TestModule, { logger: ['error'] });
    app.use((req: any, _res: any, next: any) => {
      req.actor = actor;
      next();
    });
    app.setGlobalPrefix('api');
    await app.init();
    (app.get(PayoutPartnerController) as unknown as { service: PayoutPartnerService }).service =
      app.get(PayoutPartnerService);
    Object.assign(app.get(PayoutPartnerService), {
      foundation: app.get(CommissionFoundationRepository),
      partners: app.get(PartnersRepository),
      auth: app.get(AuthService),
    });
    try {
      await Promise.all([
        PayoutSettingsModel.init(),
        PayoutRequestModel.init(),
        CommissionEntryModel.init(),
        WalletModel.init(),
      ]);
      await PayoutSettingsModel.create({
        minimumPayoutPaise: 100,
        approved: true,
        requestSequence: 0,
        tdsRateBps: 0,
        tdsThresholdPaise: 2_000_000,
      });
      const wallet = await WalletModel.create({
        partnerId,
        balancePaise: 1_000,
        heldPaise: 0,
        currency: 'INR',
        status: 'active',
      });
      await CommissionEntryModel.create({
        walletId: wallet._id,
        partnerId,
        orderId: new Types.ObjectId(),
        type: 'commission',
        direction: 'credit',
        amountPaise: 1_000,
        sourcePaise: 1_000,
        ruleVersion: 1,
        idempotencyKey: randomUUID(),
        createdBy: new Types.ObjectId(actor.userId),
      });
      const base = { amountPaise: 100, idempotencyKey: randomUUID(), code: '123456' };
      const first = await request(app.getHttpServer()).post('/api/v1/partner/payouts').send(base);
      assert.equal(first.status, 201, first.text);
      assert.equal(first.body.amountPaise, 100);
      const duplicate = await request(app.getHttpServer())
        .post('/api/v1/partner/payouts')
        .send({ ...base, amountPaise: 200 })
        .expect(409);
      assert.match(duplicate.text, /Idempotency key/);
      const beforeRejected = await Promise.all([
        PayoutRequestModel.countDocuments({ partnerId }),
        (await import('../src/modules/identity/models')).AuditModel.countDocuments({
          action: 'payout.requested',
        }),
        (await import('../src/modules/identity/models')).EmailOutboxModel.countDocuments({
          template: 'payout_requested',
        }),
        WalletModel.findOne({ partnerId }).lean(),
      ]);
      await request(app.getHttpServer())
        .post('/api/v1/partner/payouts')
        .send({ amountPaise: 901, idempotencyKey: randomUUID(), code: '123456' })
        .expect(409, /available commission balance/);
      const afterRejected = await Promise.all([
        PayoutRequestModel.countDocuments({ partnerId }),
        (await import('../src/modules/identity/models')).AuditModel.countDocuments({
          action: 'payout.requested',
        }),
        (await import('../src/modules/identity/models')).EmailOutboxModel.countDocuments({
          template: 'payout_requested',
        }),
        WalletModel.findOne({ partnerId }).lean(),
      ]);
      assert.equal(afterRejected[0], beforeRejected[0]);
      assert.equal(afterRejected[1], beforeRejected[1]);
      assert.equal(afterRejected[2], beforeRejected[2]);
      assert.equal(afterRejected[3]?.balancePaise, beforeRejected[3]?.balancePaise);
      await request(app.getHttpServer())
        .post('/api/v1/partner/payouts')
        .send({ amountPaise: 100, idempotencyKey: randomUUID(), code: '000000' })
        .expect(401, /Invalid authenticator code/);
      const missing = app.get(PartnersRepository) as unknown as FakePartners;
      missing.eligible = false;
      await request(app.getHttpServer())
        .post('/api/v1/partner/payouts')
        .send({ amountPaise: 100, idempotencyKey: randomUUID(), code: '123456' })
        .expect(409);
      missing.eligible = true;
      const concurrent = await Promise.all(
        [1, 2].map(() =>
          request(app.getHttpServer())
            .post('/api/v1/partner/payouts')
            .send({ amountPaise: 500, idempotencyKey: randomUUID(), code: '123456' }),
        ),
      );
      assert.equal(concurrent.filter((response) => response.status === 201).length, 1);
      assert.equal(await PayoutRequestModel.countDocuments({ partnerId }), 2);
      assert.equal(await PayoutRequestModel.countDocuments({ partnerId: otherPartnerId }), 0);
    } finally {
      await app.close();
      await mongoose.connection.db?.dropDatabase();
      await mongoose.connection.useDb(process.env.MONGODB_IMMUTABLE_DATABASE!).dropDatabase();
      await mongoose.disconnect();
    }
  },
);
