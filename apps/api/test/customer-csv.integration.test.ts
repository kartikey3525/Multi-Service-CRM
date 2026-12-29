import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import type { NextFunction, Request, Response } from 'express';
import { HttpExceptionFilter } from '../src/common/http-exception.filter';
import { PermissionGuard } from '../src/modules/identity/permission.guard';
import { CustomerModel } from '../src/modules/crm/customer.models';
import { AuditModel } from '../src/modules/identity/models';

const testUri = process.env.MONGODB_TEST_URI;

test(
  'customer CSV HTTP import/export is partner-scoped, audited, and safe',
  { skip: testUri ? false : 'Set MONGODB_TEST_URI to a test-only MongoDB replica set.' },
  async () => {
    if (!testUri) throw new Error('MONGODB_TEST_URI is required.');
    const uri = new URL(testUri.replace(/^['"]|['"]$/g, ''));
    const database = `crm_test_csv_${randomUUID().replaceAll('-', '')}`;
    uri.pathname = `/${database}`;
    process.env.MONGODB_IMMUTABLE_DATABASE = `${database}_immutable`;
    const partnerId = new Types.ObjectId();
    const foreignPartnerId = new Types.ObjectId();
    const userId = new Types.ObjectId();
    const originalGuard = PermissionGuard.prototype.canActivate;
    PermissionGuard.prototype.canActivate = async function (context) {
      const req = context.switchToHttp().getRequest<Request & { actor?: unknown }>();
      req.actor = {
        userId: String(userId),
        kind: 'partner',
        roleKeys: ['owner'],
        permissions: new Set(['customers.read', 'customers.manage']),
        partnerId: String(partnerId),
        partnerPath: [String(partnerId)],
        partnerStatus: 'active',
      };
      return true;
    };
    let app: Awaited<ReturnType<typeof NestFactory.create>> | undefined;
    try {
      await mongoose.connect(uri.toString());
      await Promise.all([CustomerModel.init(), AuditModel.init()]);
      const { AppModule } = await import('../src/app.module');
      app = await NestFactory.create(AppModule);
      app.use((req: Request, _res: Response, next: NextFunction) => {
        Object.defineProperty(req, 'ip', { value: '198.51.100.10', configurable: true });
        next();
      });
      app.setGlobalPrefix('api');
      app.useGlobalFilters(new HttpExceptionFilter());
      await app.init();
      await CustomerModel.create({
        partnerId,
        fullName: 'Scoped customer',
        mobile: '9876543210',
        email: 'scoped@example.test',
        consent: true,
      });
      await CustomerModel.create({
        partnerId: foreignPartnerId,
        fullName: 'Foreign customer',
        mobile: '9876543211',
        consent: true,
      });
      const auditExportBefore = await AuditModel.countDocuments({
        action: 'customer.csv_exported',
      });
      const auditImportBefore = await AuditModel.countDocuments({
        action: 'customer.csv_imported',
      });

      const exported = await request(app.getHttpServer()).get(
        '/api/v1/partner/customers/csv/export',
      );
      assert.equal(exported.status, 200, exported.text);
      assert.match(exported.text, /Scoped customer/);
      assert.doesNotMatch(exported.text, /Foreign customer/);

      const imported = await request(app.getHttpServer())
        .post('/api/v1/partner/customers/csv/import')
        .send({
          csv: [
            'fullName,mobile,email,consent',
            'Duplicate,9876543210,,true',
            'Formula,=1+1,,true',
            'Bad row,9876543212,,maybe',
            'New customer,9876543213,new@example.test,true',
          ].join('\n'),
        })
        .expect(201);
      assert.equal(imported.body.imported, 1);
      assert.equal(imported.body.skipped.length, 1);
      assert.equal(imported.body.errors.length, 2);
      assert.equal(await CustomerModel.countDocuments({ partnerId }), 2);
      assert.equal(await CustomerModel.countDocuments({ partnerId: foreignPartnerId }), 1);
      assert.equal(
        await AuditModel.countDocuments({ action: 'customer.csv_exported' }),
        auditExportBefore + 1,
      );
      assert.equal(
        await AuditModel.countDocuments({ action: 'customer.csv_imported' }),
        auditImportBefore + 1,
      );
    } finally {
      PermissionGuard.prototype.canActivate = originalGuard;
      if (app) await app.close();
      await mongoose.disconnect();
    }
  },
);
