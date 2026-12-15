// M7-01: partner-scoped CRM foundation models and delivery-safe indexes.
const collections = {
  crm_leads: {
    bsonType: 'object',
    required: ['partnerId', 'name', 'businessName', 'mobile', 'source', 'stage'],
    properties: {
      partnerId: { bsonType: 'objectId' },
      name: { bsonType: 'string', minLength: 2, maxLength: 160 },
      businessName: { bsonType: 'string', maxLength: 160 },
      mobile: { bsonType: 'string', maxLength: 32 },
      source: { bsonType: 'string', maxLength: 80 },
      stage: { enum: ['new', 'contacted', 'qualified', 'won', 'lost'] },
    },
  },
  crm_activities: {
    bsonType: 'object',
    required: ['partnerId', 'type', 'body', 'actorUserId', 'occurredAt'],
    properties: {
      partnerId: { bsonType: 'objectId' },
      type: { enum: ['note', 'call', 'email', 'meeting', 'status_change'] },
      body: { bsonType: 'string', minLength: 1, maxLength: 4000 },
      actorUserId: { bsonType: 'objectId' },
      occurredAt: { bsonType: 'date' },
    },
  },
  crm_reminders: {
    bsonType: 'object',
    required: ['partnerId', 'title', 'dueAt', 'status', 'deliveryKey'],
    properties: {
      partnerId: { bsonType: 'objectId' },
      title: { bsonType: 'string', minLength: 1, maxLength: 200 },
      dueAt: { bsonType: 'date' },
      status: { enum: ['open', 'completed'] },
      deliveryKey: { bsonType: 'string', maxLength: 160 },
    },
  },
};

async function ensureCollection(db, name, validator) {
  const existing = await db.listCollections({ name }).toArray();
  if (existing.length === 0)
    await db.createCollection(name, { validator: { $jsonSchema: validator } });
  else
    await db.command({
      collMod: name,
      validator: { $jsonSchema: validator },
      validationLevel: 'strict',
      validationAction: 'error',
    });
}

module.exports = {
  async up(db) {
    await Promise.all(
      Object.entries(collections).map(([name, validator]) => ensureCollection(db, name, validator)),
    );
    await db
      .collection('crm_leads')
      .createIndex(
        { partnerId: 1, stage: 1, updatedAt: -1 },
        { name: 'crm_leads_partner_stage_updated' },
      );
    await db
      .collection('crm_activities')
      .createIndex({ partnerId: 1, occurredAt: -1 }, { name: 'crm_activities_partner_occurred' });
    await db
      .collection('crm_reminders')
      .createIndex({ deliveryKey: 1 }, { unique: true, name: 'crm_reminders_delivery_key_unique' });
    await db
      .collection('crm_reminders')
      .createIndex(
        { partnerId: 1, dueAt: 1, status: 1 },
        { name: 'crm_reminders_partner_due_status' },
      );
  },

  async down(db) {
    await db
      .collection('crm_leads')
      .dropIndex('crm_leads_partner_stage_updated')
      .catch(() => undefined);
    await db
      .collection('crm_activities')
      .dropIndex('crm_activities_partner_occurred')
      .catch(() => undefined);
    await db
      .collection('crm_reminders')
      .dropIndex('crm_reminders_delivery_key_unique')
      .catch(() => undefined);
    await db
      .collection('crm_reminders')
      .dropIndex('crm_reminders_partner_due_status')
      .catch(() => undefined);
    // Keep CRM records on rollback; this migration never hard-deletes business data.
  },
};
