import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import type { Request } from 'express';
import { PermissionGuard } from '../src/modules/identity/permission.guard';
import { AuditModel, EmailOutboxModel, UserModel } from '../src/modules/identity/models';
import { PartnerModel, PartnerUserModel, KycDocumentModel } from '../src/modules/partners/models';
import { NotificationModel } from '../src/modules/notifications/notification.models';

const testUri = process.env.MONGODB_TEST_URI;

test(
  'B2 seats, KYC reminders, and 2FA reset work through the real HTTP API',
  { skip: testUri ? false : 'Set MONGODB_TEST_URI to a test-only MongoDB replica set.' },
  async () => {
    if (!testUri) throw new Error('MONGODB_TEST_URI is required.');
    const uri = new URL(testUri.replace(/^['"]|['"]$/g, ''));
    const database = `crm_test_b2_${randomUUID().replaceAll('-', '')}`;
    uri.pathname = `/${database}`;
    process.env.MONGODB_URI = uri.toString();
    process.env.MONGODB_IMMUTABLE_DATABASE = `${database}_immutable`;
    const partnerId = new Types.ObjectId();
    const adminId = new Types.ObjectId();
    const partnerUserId = new Types.ObjectId();
    const originalGuard = PermissionGuard.prototype.canActivate;
    PermissionGuard.prototype.canActivate = async function (context) {
      const req = context.switchToHttp().getRequest<Request & { actor?: unknown }>();
      req.actor = {
        userId: String(adminId),
        kind: 'admin',
        roleKeys: ['admin'],
        permissions: new Set(['partners.read', 'partners.manage', 'admin_users.manage']),
      };
      return true;
    };
    let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
    try {
      await mongoose.connect(uri.toString());
      const partner = await PartnerModel.create({
        _id: partnerId,
        code: 'B2TEST',
        path: [partnerId],
        tier: 'retailer',
        status: 'active',
        applicationId: new Types.ObjectId(),
        ownerUserId: partnerUserId,
        businessName: 'B2 Test',
        legalType: 'llp',
        mobile: '9876543210',
        email: 'b2@example.test',
        city: 'Pune',
        state: 'MH',
        pin: '411001',
      });
      await PartnerUserModel.create({
        partnerId,
        userId: partnerUserId,
        role: 'owner',
        status: 'active',
        staffPermissions: [],
      });
      await EmailOutboxModel.create({
        to: partner.email,
        template: 'partner_welcome',
        variables: {},
        status: 'pending',
        attempts: 0,
        nextAttemptAt: new Date(),
      });
      await UserModel.create({
        _id: partnerUserId,
        email: partner.email,
        passwordHash: 'hash',
        name: 'Partner',
        kind: 'partner',
        status: 'active',
        roleIds: [],
        totpEnabled: true,
        recoveryCodeHashes: [],
        failedLogins: 0,
      });
      const kyc = await KycDocumentModel.create({
        ownerType: 'partner',
        ownerId: partnerId,
        docType: 'gst',
        fileKey: 'kyc/test.pdf',
        contentType: 'application/pdf',
        sizeBytes: 100,
        status: 'verified',
        expiresAt: new Date(Date.now() + 30 * 86_400_000),
      });
      await UserModel.create({
        _id: adminId,
        email: 'admin-b2@example.test',
        passwordHash: 'hash',
        name: 'Admin',
        kind: 'admin',
        status: 'active',
        roleIds: [],
        totpEnabled: true,
        recoveryCodeHashes: ['hash'],
        failedLogins: 0,
      });
      const { AppModule } = await import('../src/app.module');
      app = await NestFactory.create(AppModule, { logger: false });
      app.setGlobalPrefix('api');
      await app.init();

      const seats = await request(app.getHttpServer())
        .get(`/api/v1/admin/partners/${partnerId}/seats`)
        .expect(200);
      assert.deepEqual(
        {
          limit: seats.body.limit,
          activeUsers: seats.body.activeUsers,
          pendingInvites: seats.body.pendingInvites,
        },
        { limit: 5, activeUsers: 1, pendingInvites: 1 },
      );
      await request(app.getHttpServer())
        .put(`/api/v1/admin/partners/${partnerId}/seats`)
        .send({ limit: 8 })
        .expect(200);
      const updatedSeats = await request(app.getHttpServer())
        .get(`/api/v1/admin/partners/${partnerId}/seats`)
        .expect(200);
      assert.equal(updatedSeats.body.limit, 8);

      const firstReminder = await request(app.getHttpServer())
        .post('/api/v1/admin/partners/kyc-reminders/run')
        .expect(201);
      const secondReminder = await request(app.getHttpServer())
        .post('/api/v1/admin/partners/kyc-reminders/run')
        .expect(201);
      assert.equal(firstReminder.body.created, 1);
      assert.equal(secondReminder.body.created, 0);
      assert.equal(
        await NotificationModel.countDocuments({
          'metadata.reminderKey': `kyc:${String(kyc._id)}:30d`,
        }),
        1,
      );
      assert.equal(await EmailOutboxModel.countDocuments({ template: 'kyc_expiry_reminder' }), 1);

      const reset = await request(app.getHttpServer())
        .post(`/api/v1/admin/users/${partnerUserId}/2fa-reset`)
        .send({ reason: 'Partner requested reset' })
        .expect(201);
      assert.equal(reset.body.reEnrollmentRequired, true);
      const resetUser = await UserModel.findById(partnerUserId)
        .select('totpEnabled totpSecretEnc recoveryCodeHashes')
        .lean();
      assert.equal(resetUser?.totpEnabled, false);
      assert.equal(
        await EmailOutboxModel.countDocuments({ to: partner.email, template: 'two_factor_reset' }),
        1,
      );
      assert.equal(
        await AuditModel.countDocuments({
          action: 'identity.two_factor_reset',
          entityId: String(partnerUserId),
        }),
        1,
      );
    } finally {
      PermissionGuard.prototype.canActivate = originalGuard;
      if (app) await app.close();
      await mongoose.disconnect();
    }
  },
);
