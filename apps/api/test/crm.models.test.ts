import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { ActivityModel, LeadModel, ReminderModel } from '../src/modules/crm/models';

const partnerId = new mongoose.Types.ObjectId();

test('CRM models validate bounded partner-owned lead, activity, and reminder records', () => {
  const lead = new LeadModel({
    partnerId,
    name: 'SYNTHETIC Lead',
    businessName: 'SYNTHETIC Business',
    mobile: '9876543210',
    source: 'synthetic',
    stage: 'new',
  });
  assert.equal(lead.validateSync(), undefined);
  assert.deepEqual(
    (LeadModel.schema.path('stage') as unknown as { enumValues: string[] }).enumValues,
    ['new', 'contacted', 'qualified', 'won', 'lost'],
  );

  const activity = new ActivityModel({
    partnerId,
    leadId: lead._id,
    type: 'note',
    body: 'SYNTHETIC note',
    actorUserId: new mongoose.Types.ObjectId(),
    occurredAt: new Date(),
  });
  assert.equal(activity.validateSync(), undefined);

  const reminder = new ReminderModel({
    partnerId,
    customerId: new mongoose.Types.ObjectId(),
    title: 'SYNTHETIC follow-up',
    dueAt: new Date('2026-12-20T10:00:00.000Z'),
    status: 'open',
    deliveryKey: 'synthetic-reminder-1',
  });
  assert.equal(reminder.validateSync(), undefined);
  assert.deepEqual(
    (ReminderModel.schema.path('status') as unknown as { enumValues: string[] }).enumValues,
    ['open', 'completed'],
  );
});

test('CRM models expose deterministic partner and reminder idempotency indexes', () => {
  const indexNames = (schema: mongoose.Schema) =>
    schema
      .indexes()
      .map(([, options]) => options?.name)
      .filter(Boolean);
  assert.ok(indexNames(LeadModel.schema).includes('crm_leads_partner_stage_updated'));
  assert.ok(indexNames(ActivityModel.schema).includes('crm_activities_partner_occurred'));
  assert.ok(indexNames(ReminderModel.schema).includes('crm_reminders_delivery_key_unique'));
  assert.ok(indexNames(ReminderModel.schema).includes('crm_reminders_partner_due_status'));
});
