import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { LeadPagesController } from '../src/modules/crm/lead-pages.controller';
import { LeadPageModel } from '../src/modules/crm/lead-pages.models';
import { LeadModel } from '../src/modules/crm/models';
const uri = process.env.MONGODB_TEST_URI;
@Module({ controllers: [LeadPagesController] })
class TestModule {}
test(
  'M10-03 disposable Mongo HTTP lead-page contract',
  { skip: uri ? false : 'Set MONGODB_TEST_URI' },
  async () => {
    if (!uri) return;
    const db = new URL(uri);
    db.pathname = `/crm_test_m1003_${randomUUID().replaceAll('-', '')}`;
    await mongoose.connect(db.toString());
    const app = await NestFactory.create(TestModule, { logger: false });
    app.init();
    try {
      await Promise.all([LeadPageModel.init(), LeadModel.init()]);
      const partnerId = new Types.ObjectId();
      await LeadPageModel.create({
        partnerId,
        slug: 'published',
        title: 'Published',
        published: true,
      });
      await LeadPageModel.create({ partnerId, slug: 'draft', title: 'Draft', published: false });
      await request(app.getHttpServer()).get('/v1/public/lead-pages/draft').expect(400);
      await request(app.getHttpServer()).get('/v1/public/lead-pages/published').expect(200);
      await request(app.getHttpServer())
        .post('/v1/public/lead-pages/published/leads')
        .send({ name: 'No consent', mobile: '123456789', businessName: 'B', consent: false })
        .expect(400);
      const before = await LeadModel.countDocuments();
      await request(app.getHttpServer())
        .post('/v1/public/lead-pages/published/leads')
        .send({ name: 'Bot', mobile: '123456789', businessName: 'B', consent: true, honeypot: 'x' })
        .expect(201);
      assert.equal(await LeadModel.countDocuments(), before);
      for (let i = 0; i < 5; i++)
        await request(app.getHttpServer())
          .post('/v1/public/lead-pages/published/leads')
          .send({ name: `Valid ${i}`, mobile: '123456789', businessName: 'B', consent: true })
          .expect(201);
      await request(app.getHttpServer())
        .post('/v1/public/lead-pages/published/leads')
        .send({ name: 'Limited', mobile: '123456789', businessName: 'B', consent: true })
        .expect(400);
      await request(app.getHttpServer())
        .post('/v1/public/lead-pages/published/leads')
        .send({ name: 'x', mobile: '1', businessName: 'B', consent: true })
        .expect(400);
    } finally {
      await app.close();
      await mongoose.connection.db?.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
