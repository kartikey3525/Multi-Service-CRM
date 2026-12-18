module.exports = {
  async up(db) {
    const requests = db.collection('payout_requests');
    await requests.updateMany({ idempotencyKey: { $exists: false } }, [
      { $set: { idempotencyKey: { $concat: ['legacy-', { $toString: '$_id' }] } } },
    ]);
    await db
      .runCommand({
        collMod: 'payout_requests',
        validator: {
          $jsonSchema: {
            bsonType: 'object',
            required: ['partnerId', 'amountPaise', 'status', 'idempotencyKey'],
            properties: {
              partnerId: { bsonType: 'objectId' },
              amountPaise: { bsonType: 'int', minimum: 0 },
              status: { enum: ['pending', 'batched', 'cancelled', 'paid'] },
              idempotencyKey: { bsonType: 'string', minLength: 1 },
            },
          },
        },
        validationLevel: 'strict',
        validationAction: 'error',
      })
      .catch((error) => {
        if (error?.codeName !== 'NamespaceNotFound') throw error;
      });
    await requests.createIndex(
      { partnerId: 1, idempotencyKey: 1 },
      { unique: true, name: 'payout_requests_partner_idempotency_unique' },
    );
    if (!(await db.listCollections({ name: 'payout_settings' }).toArray()).length) {
      await db.createCollection('payout_settings', {
        validator: {
          $jsonSchema: {
            bsonType: 'object',
            required: ['minimumPayoutPaise', 'approved'],
            properties: {
              minimumPayoutPaise: { bsonType: 'int', minimum: 1 },
              approved: { bsonType: 'bool' },
            },
          },
        },
        validationLevel: 'strict',
        validationAction: 'error',
      });
    }
  },
  async down(db) {
    await db
      .collection('payout_requests')
      .dropIndex('payout_requests_partner_idempotency_unique')
      .catch(() => undefined);
    await db
      .collection('payout_settings')
      .drop()
      .catch(() => undefined);
  },
};
