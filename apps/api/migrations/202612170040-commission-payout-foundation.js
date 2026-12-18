module.exports = {
  async up(db) {
    if ((await db.listCollections({ name: 'commission_rules' }).toArray()).length) {
      await db
        .collection('commission_rules')
        .createIndex(
          { priority: -1, effectiveFrom: -1 },
          { name: 'commission_rules_priority_effective' },
        );
    }
    const create = async (name, validator) => {
      if (!(await db.listCollections({ name }).toArray()).length)
        await db.createCollection(name, {
          validator,
          validationLevel: 'strict',
          validationAction: 'error',
        });
    };
    const paise = { bsonType: 'int', minimum: 0 };
    await create('payout_requests', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['partnerId', 'amountPaise', 'status'],
        properties: {
          partnerId: { bsonType: 'objectId' },
          amountPaise: paise,
          status: { enum: ['pending', 'batched', 'cancelled', 'paid'] },
        },
      },
    });
    await create('payout_batches', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['createdBy', 'totalPaise', 'status'],
        properties: {
          createdBy: { bsonType: 'objectId' },
          totalPaise: paise,
          status: { enum: ['draft', 'exported', 'paid', 'cancelled'] },
        },
      },
    });
    await create('payout_batch_entries', {
      $jsonSchema: {
        bsonType: 'object',
        required: ['batchId', 'requestId', 'partnerId', 'amountPaise'],
        properties: {
          batchId: { bsonType: 'objectId' },
          requestId: { bsonType: 'objectId' },
          partnerId: { bsonType: 'objectId' },
          amountPaise: paise,
        },
      },
    });
    await db
      .collection('payout_requests')
      .createIndex(
        { partnerId: 1, status: 1, createdAt: -1 },
        { name: 'payout_requests_partner_status_created' },
      );
    await db
      .collection('payout_batches')
      .createIndex({ status: 1, createdAt: -1 }, { name: 'payout_batches_status_created' });
    await db
      .collection('payout_batch_entries')
      .createIndex({ requestId: 1 }, { unique: true, name: 'payout_batch_entries_request_unique' });
    await db
      .collection('payout_batch_entries')
      .createIndex({ batchId: 1, partnerId: 1 }, { name: 'payout_batch_entries_batch_partner' });
  },
  async down(db) {
    if ((await db.listCollections({ name: 'commission_rules' }).toArray()).length)
      await db
        .collection('commission_rules')
        .dropIndex('commission_rules_priority_effective')
        .catch(() => undefined);
    for (const name of ['payout_batch_entries', 'payout_batches', 'payout_requests']) {
      if ((await db.listCollections({ name }).toArray()).length) await db.collection(name).drop();
    }
  },
};
