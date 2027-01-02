import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { Module, NotFoundException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { OrdersController } from '../src/modules/orders/orders.controller';
import { AdminOrdersController } from '../src/modules/orders/admin-orders.controller';
import { OrdersRepository } from '../src/modules/orders/orders.repository';
import { OrdersService } from '../src/modules/orders/orders.service';
import { OrderModel, OrderEventModel } from '../src/modules/orders/models';
import { OrderDocumentModel } from '../src/modules/orders/order-document.models';
import { Permission } from '@franchise-crm/shared';

const sourceUri = process.env.MONGODB_TEST_URI;
const partnerA = new Types.ObjectId();
const partnerB = new Types.ObjectId();
const partnerUser = new Types.ObjectId();
const adminUser = new Types.ObjectId();

const actor = (kind: 'partner' | 'admin', userId: Types.ObjectId, partnerId?: Types.ObjectId) => ({
  userId: userId.toHexString(),
  kind,
  partnerId: partnerId?.toHexString(),
  partnerPath: partnerId ? [partnerId.toHexString()] : undefined,
  roleKeys: ['test'],
  permissions: new Set(
    kind === 'partner'
      ? [Permission.ordersCreate, Permission.ordersRead]
      : [Permission.ordersProcess, Permission.ordersRead],
  ),
});

class DocumentTestService {
  constructor(private readonly repo: OrdersRepository) {}
  async attachPartnerDocument(a: any, id: string, body: any) {
    const s = await mongoose.startSession();
    try {
      let result: any;
      await s.withTransaction(async () => {
        result = await this.repo.attachPartnerDocument(a, new Types.ObjectId(id), body, s);
      });
      return {
        id: String(result._id),
        contentType: result.contentType,
        sizeBytes: result.sizeBytes,
        visibility: result.visibility,
        status: result.status,
      };
    } finally {
      await s.endSession();
    }
  }
  async attachAdminDocument(a: any, id: string, body: any) {
    const s = await mongoose.startSession();
    try {
      let result: any;
      await s.withTransaction(async () => {
        result = await this.repo.attachOutputDocument(a, new Types.ObjectId(id), body, s);
      });
      return {
        id: String(result._id),
        contentType: result.contentType,
        sizeBytes: result.sizeBytes,
        visibility: result.visibility,
        status: result.status,
      };
    } finally {
      await s.endSession();
    }
  }
  async listDocuments(a: any, id: string) {
    const order = await this.repo.findPartnerOrderForRead(a, new Types.ObjectId(id));
    if (!order) throw new NotFoundException('Order not found.');
    const s = await mongoose.startSession();
    try {
      const docs = await this.repo.listOrderDocuments(a, order, s);
      return docs.map((d) => ({
        id: String(d._id),
        contentType: d.contentType,
        sizeBytes: d.sizeBytes,
        visibility: d.visibility,
        status: d.status,
      }));
    } finally {
      await s.endSession();
    }
  }
}

@Module({
  controllers: [OrdersController, AdminOrdersController],
  providers: [
    OrdersRepository,
    {
      provide: OrdersService,
      useFactory: (r: OrdersRepository) => new DocumentTestService(r),
      inject: [OrdersRepository],
    },
  ],
})
class TestModule {}

test(
  'order private documents are HTTP-scoped and stored without public URLs',
  { skip: sourceUri ? false : 'Set MONGODB_TEST_URI' },
  async () => {
    if (!sourceUri) return;
    const db = new URL(sourceUri);
    db.pathname = `/crm_test_order_docs_${randomUUID().replaceAll('-', '')}`;
    await mongoose.connect(db.toString());
    const app = await NestFactory.create(TestModule, { logger: false });
    let currentActor: any = actor('partner', partnerUser, partnerA);
    app.use((req: any, _res: any, next: any) => {
      req.actor = currentActor;
      next();
    });
    app.setGlobalPrefix('api');
    await app.init();
    try {
      const order = await OrderModel.create({
        partnerId: partnerA,
        idempotencyKey: randomUUID(),
        requestHash: 'a'.repeat(64),
        serviceId: new Types.ObjectId(),
        serviceSnapshot: { key: 'svc', name: 'Service', category: 'cat' },
        customer: { name: 'Customer' },
        formSnapshot: { version: 1, fields: [], answers: {} },
        pricingRevision: 1,
        status: 'draft',
        createdBy: partnerUser,
      });
      await OrderModel.create({
        partnerId: partnerB,
        idempotencyKey: randomUUID(),
        requestHash: 'b'.repeat(64),
        serviceId: new Types.ObjectId(),
        serviceSnapshot: { key: 'svc', name: 'Service', category: 'cat' },
        customer: { name: 'Customer' },
        formSnapshot: { version: 1, fields: [], answers: {} },
        pricingRevision: 1,
        status: 'draft',
        createdBy: partnerUser,
      });
      const created = await request(app.getHttpServer())
        .post(`/api/v1/partner/orders/drafts/${order._id}/documents`)
        .send({
          fileKey: `orders/${order._id}/a.pdf`,
          contentType: 'application/pdf',
          sizeBytes: 12,
        })
        .expect(201);
      assert.equal(created.body.visibility, 'private');
      assert.equal(created.body.fileKey, undefined);
      const listed = await request(app.getHttpServer())
        .get(`/api/v1/partner/orders/${order._id}/documents`)
        .expect(200);
      assert.equal(listed.body.length, 1);
      assert.equal(listed.body[0].fileKey, undefined);
      currentActor = actor('partner', new Types.ObjectId(), partnerB);
      await request(app.getHttpServer())
        .get(`/api/v1/partner/orders/${order._id}/documents`)
        .expect(404);
      currentActor = actor('admin', adminUser);
      await OrderModel.updateOne({ _id: order._id }, { $set: { assignedTo: adminUser } });
      await request(app.getHttpServer())
        .post(`/api/v1/admin/orders/${order._id}/documents`)
        .send({
          fileKey: `orders/${order._id}/out.pdf`,
          contentType: 'application/pdf',
          sizeBytes: 14,
        })
        .expect(201);
      assert.equal(await OrderDocumentModel.countDocuments({ orderId: order._id }), 2);
    } finally {
      await app.close();
      await mongoose.connection.db?.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
