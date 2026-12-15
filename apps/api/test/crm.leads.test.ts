import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { LeadModel, ActivityModel } from '../src/modules/crm/models';
import { canTransitionLead, normalizeLeadSearch } from '../src/modules/crm/lead.transitions';

test('lead models validate synthetic pipeline records and append-only activities', () => {
  const lead = new LeadModel({
    partnerId: new mongoose.Types.ObjectId(),
    name: 'SYNTHETIC Lead',
    businessName: 'SYNTHETIC Business',
    mobile: '9876543210',
    source: 'synthetic',
    stage: 'new',
  });
  assert.equal(lead.validateSync(), undefined);
  const activity = new ActivityModel({
    partnerId: lead.partnerId,
    leadId: lead._id,
    type: 'status_change',
    body: 'contacted',
    actorUserId: new mongoose.Types.ObjectId(),
    occurredAt: new Date(),
  });
  assert.equal(activity.validateSync(), undefined);
});

test('lead stage transitions are ordered and terminal outcomes are stable', () => {
  assert.equal(canTransitionLead('new', 'contacted'), true);
  assert.equal(canTransitionLead('contacted', 'qualified'), true);
  assert.equal(canTransitionLead('qualified', 'won'), true);
  assert.equal(canTransitionLead('contacted', 'lost'), true);
  assert.equal(canTransitionLead('won', 'lost'), false);
  assert.equal(canTransitionLead('lost', 'new'), false);
  assert.equal(normalizeLeadSearch('  SYNTHETIC  '), 'synthetic');
});
