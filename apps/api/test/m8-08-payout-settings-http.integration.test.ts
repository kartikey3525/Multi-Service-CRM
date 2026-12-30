import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { PayoutSettingsController } from '../src/modules/commissions/payout-settings.controller';
import { PayoutAdminService } from '../src/modules/commissions/payout-admin.service';
import { PayoutAdminRepository } from '../src/modules/commissions/payout-admin.repository';
import { WalletRepository } from '../src/modules/wallet/wallet.repository';
import { LedgerRepository } from '../src/modules/wallet/ledger.repository';
import { AuditService } from '../src/modules/identity/audit.service';
import { PayoutSettingsModel } from '../src/modules/commissions/payout.models';
import { Permission } from '@franchise-crm/shared';

const uri = process.env.MONGODB_TEST_URI;
const admin = (permissions: Permission[]) => ({
  userId: new Types.ObjectId().toString(),
  kind: 'admin' as const,
  roleKeys: ['test'],
  permissions: new Set(permissions),
});
@Module({
  controllers: [PayoutSettingsController],
  providers: [
    PayoutAdminService,
    PayoutAdminRepository,
    WalletRepository,
    LedgerRepository,
    AuditService,
  ],
})
class TestModule {}

test(
  'M8-08 disposable Mongo HTTP payout settings contract',
  { skip: uri ? false : 'Set MONGODB_TEST_URI' },
  async () => {
    if (!uri) return;
    const db = new URL(uri);
    db.pathname = `/crm_test_m808_${randomUUID().replaceAll('-', '')}`;
    process.env.MONGODB_URI = db.toString();
    await mongoose.connect(db.toString());
    const app = await NestFactory.create(TestModule, { logger: false });
    let actor = admin([Permission.settingsRead, Permission.settingsManage]);
    app.use((req: any, _res: any, next: any) => {
      req.actor = actor;
      next();
    });
    app.setGlobalPrefix('api');
    await app.init();
    const service = app.get(PayoutAdminService);
    const repo = app.get(PayoutAdminRepository);
    const audit = app.get(AuditService);
    (app.get(PayoutSettingsController) as unknown as { service: PayoutAdminService }).service =
      service;
    Object.assign(service, {
      repo,
      audit,
      wallets: app.get(WalletRepository),
      ledger: app.get(LedgerRepository),
    });
    try {
      await PayoutSettingsModel.init();
      const defaults = await request(app.getHttpServer())
        .get('/api/v1/admin/payouts/settings')
        .expect(200);
      assert.equal(defaults.body.approved, false);
      assert.equal(defaults.body.tdsRateBps, 0);
      actor = admin([Permission.settingsRead]);
      await request(app.getHttpServer())
        .put('/api/v1/admin/payouts/settings')
        .send({
          minimumPayoutPaise: 1_000,
          tdsRateBps: 200,
          tdsThresholdPaise: 2_000_000,
          approved: true,
        })
        .expect(403);
      actor = admin([Permission.settingsRead, Permission.settingsManage]);
      await request(app.getHttpServer())
        .put('/api/v1/admin/payouts/settings')
        .send({
          minimumPayoutPaise: 0,
          tdsRateBps: 200,
          tdsThresholdPaise: 2_000_000,
          approved: true,
        })
        .expect(400);
      const before = await (
        await import('../src/modules/identity/models')
      ).AuditModel.countDocuments({ action: 'payout_settings_updated' });
      await request(app.getHttpServer())
        .put('/api/v1/admin/payouts/settings')
        .send({
          minimumPayoutPaise: 1_000,
          tdsRateBps: 200,
          tdsThresholdPaise: 2_000_000,
          approved: true,
        })
        .expect(200);
      const after = await (
        await import('../src/modules/identity/models')
      ).AuditModel.countDocuments({ action: 'payout_settings_updated' });
      assert.equal(after, before + 1);
      assert.equal((await PayoutSettingsModel.findOne().lean())?.tdsRateBps, 200);
      const migration = await mongoose.connection
        .db!.listCollections({ name: 'payout_settings' })
        .toArray();
      assert.equal(migration.length, 1);
    } finally {
      await app.close();
      await mongoose.connection.db?.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
