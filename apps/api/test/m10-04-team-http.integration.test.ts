import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Permission } from '@franchise-crm/shared';
import type { Actor } from '../src/common/actor';
import { PartnerTeamController } from '../src/modules/partners/partner-team.controller';
import { PartnersRepository } from '../src/modules/partners/partners.repository';
import { AuditService } from '../src/modules/identity/audit.service';
import { PartnerModel, PartnerUserModel } from '../src/modules/partners/models';
import { AuditModel, RoleModel, UserModel } from '../src/modules/identity/models';

const sourceUri = process.env.MONGODB_TEST_URI;
const actorFor = (
  userId: Types.ObjectId,
  partnerId: Types.ObjectId,
  permissions: string[],
): Actor => ({
  userId: userId.toHexString(),
  kind: 'partner',
  partnerId: partnerId.toHexString(),
  partnerPath: [partnerId.toHexString()],
  roleKeys: ['master_distributor'],
  permissions: new Set(permissions),
});

@Module({ controllers: [PartnerTeamController], providers: [PartnersRepository, AuditService] })
class TestModule {}

test(
  'M10-04 partner team HTTP enforces invite, duplicate, disable, owner protection and isolation',
  { skip: sourceUri ? false : 'Set MONGODB_TEST_URI to a test-only MongoDB replica set.' },
  async () => {
    assert.ok(sourceUri);
    const parsed = new URL(sourceUri);
    parsed.pathname = `/crm_test_team_${randomUUID().replaceAll('-', '')}`;
    await mongoose.connect(parsed.toString());
    const app = await NestFactory.create(TestModule, { logger: false });
    const partnerA = new Types.ObjectId();
    const partnerB = new Types.ObjectId();
    const ownerA = new Types.ObjectId();
    const ownerB = new Types.ObjectId();
    let currentActor = actorFor(ownerA, partnerA, [Permission.teamRead, Permission.teamManage]);
    app.use((req: any, _res: any, next: any) => {
      req.actor = currentActor;
      next();
    });
    app.setGlobalPrefix('api');
    await app.init();
    try {
      const role = await RoleModel.create({
        key: 'partner_staff',
        name: 'Partner staff',
        kind: 'partner',
        permissions: [],
        system: true,
      });
      await Promise.all([
        PartnerModel.create({
          _id: partnerA,
          code: 'PA',
          path: [partnerA],
          tier: 'master_distributor',
          status: 'active',
          applicationId: new Types.ObjectId(),
          ownerUserId: ownerA,
          businessName: 'A',
          legalType: 'llp',
          mobile: '9999999999',
          email: 'a@example.test',
          city: 'A',
          state: 'MH',
          pin: '400001',
        }),
        PartnerModel.create({
          _id: partnerB,
          code: 'PB',
          path: [partnerB],
          tier: 'master_distributor',
          status: 'active',
          applicationId: new Types.ObjectId(),
          ownerUserId: ownerB,
          businessName: 'B',
          legalType: 'llp',
          mobile: '8888888888',
          email: 'b@example.test',
          city: 'B',
          state: 'DL',
          pin: '110001',
        }),
        UserModel.create({
          _id: ownerA,
          email: 'owner-a@example.test',
          name: 'Owner A',
          passwordHash: 'x',
          kind: 'partner',
          status: 'active',
          roleIds: [role._id],
          totpEnabled: false,
          recoveryCodeHashes: [],
          failedLogins: 0,
        }),
        UserModel.create({
          _id: ownerB,
          email: 'owner-b@example.test',
          name: 'Owner B',
          passwordHash: 'x',
          kind: 'partner',
          status: 'active',
          roleIds: [role._id],
          totpEnabled: false,
          recoveryCodeHashes: [],
          failedLogins: 0,
        }),
      ]);
      await PartnerUserModel.create([
        {
          partnerId: partnerA,
          userId: ownerA,
          role: 'owner',
          staffPermissions: [],
          status: 'active',
        },
        {
          partnerId: partnerB,
          userId: ownerB,
          role: 'owner',
          staffPermissions: [],
          status: 'active',
        },
      ]);
      const created = await request(app.getHttpServer())
        .post('/api/v1/partner/team')
        .send({
          name: 'Staff A',
          email: 'staff-a@example.test',
          staffPermissions: [Permission.ordersRead, Permission.ordersRead],
        })
        .expect(201);
      assert.ok(created.body.invitationId);
      const listed = await request(app.getHttpServer()).get('/api/v1/partner/team').expect(200);
      assert.equal(listed.body.items.length, 2);
      await request(app.getHttpServer())
        .post('/api/v1/partner/team')
        .send({ name: 'Duplicate', email: 'staff-a@example.test', staffPermissions: [] })
        .expect(409);
      await request(app.getHttpServer())
        .patch(`/api/v1/partner/team/${created.body.membershipId}`)
        .send({ status: 'disabled' })
        .expect(200);
      assert.equal(
        (await UserModel.findOne({ email: 'staff-a@example.test' }).lean())?.status,
        'disabled',
      );
      await request(app.getHttpServer())
        .patch(
          `/api/v1/partner/team/${(await PartnerUserModel.findOne({ partnerId: partnerA, role: 'owner' }).lean())?._id}`,
        )
        .send({ status: 'disabled' })
        .expect(403);
      currentActor = actorFor(ownerB, partnerB, [Permission.teamRead]);
      const isolated = await request(app.getHttpServer()).get('/api/v1/partner/team').expect(200);
      assert.equal(isolated.body.items.length, 1);
      assert.equal(isolated.body.items[0].email, 'owner-b@example.test');
      assert.equal(await AuditModel.countDocuments({ entity: 'partner_user' }), 2);
    } finally {
      await app.close();
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
