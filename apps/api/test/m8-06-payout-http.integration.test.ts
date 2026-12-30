import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { Controller, Injectable, Module } from '@nestjs/common';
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
    if (code !== '123456') throw new Error('step-up');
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
@Controller('v1/partner/payouts')
class HttpPayoutController extends PayoutPartnerController {}
@Module({
  controllers: [HttpPayoutController],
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
    await mongoose.connect(db.toString());
    const app = await NestFactory.create(TestModule, { logger: false });
    app.use((req: any, _res: any, next: any) => {
      req.actor = actor;
      next();
    });
    app.setGlobalPrefix('api');
    await app.init();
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
      const first = await request(app.getHttpServer())
        .post('/api/v1/partner/payouts')
        .send(base)
        .expect(201);
      assert.equal(first.body.amountPaise, 100);
      const duplicate = await request(app.getHttpServer())
        .post('/api/v1/partner/payouts')
        .send({ ...base, amountPaise: 200 })
        .expect(409);
      assert.match(duplicate.text, /Idempotency key/);
      await request(app.getHttpServer())
        .post('/api/v1/partner/payouts')
        .send({ amountPaise: 901, idempotencyKey: randomUUID(), code: '123456' })
        .expect(409);
      await request(app.getHttpServer())
        .post('/api/v1/partner/payouts')
        .send({ amountPaise: 100, idempotencyKey: randomUUID(), code: '000000' })
        .expect(500);
      const missing = app.get(FakePartners);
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
            .send({ amountPaise: 400, idempotencyKey: randomUUID(), code: '123456' }),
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
