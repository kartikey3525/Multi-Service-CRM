module.exports = {
  async up(db) {
    const requests = db.collection('payout_requests');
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
              batchId: { bsonType: 'objectId' },
            },
          },
        },
        validationLevel: 'strict',
        validationAction: 'error',
      })
      .catch((error) => {
        if (error?.codeName !== 'NamespaceNotFound') throw error;
      });
    await requests.createIndex({ batchId: 1 }, { name: 'payout_requests_batch' });
    if ((await db.listCollections({ name: 'payout_batch_entries' }).toArray()).length) {
      const info = (await db.listCollections({ name: 'payout_batch_entries' }).toArray())[0];
      const schema = info.options?.validator?.$jsonSchema ?? { bsonType: 'object', properties: {} };
      schema.properties = {
        ...(schema.properties ?? {}),
        tdsPaise: { bsonType: 'int', minimum: 0 },
        netPaise: { bsonType: 'int', minimum: 0 },
      };
      await db.runCommand({
        collMod: 'payout_batch_entries',
        validator: { $jsonSchema: schema },
        validationLevel: 'strict',
        validationAction: 'error',
      });
    }
    const batches = db.collection('payout_batches');
    await batches.createIndex(
      { status: 1, createdAt: -1 },
      { name: 'payout_batches_status_created' },
    );
    const ledgerInfo = await db.listCollections({ name: 'ledger_entries' }).toArray();
    if (ledgerInfo.length) {
      const validator = ledgerInfo[0].options?.validator ?? {
        $jsonSchema: { bsonType: 'object', properties: {} },
      };
      const schema = validator.$jsonSchema ??
        validator.$and?.[0]?.$jsonSchema ?? { bsonType: 'object', properties: {} };
      schema.properties = {
        ...(schema.properties ?? {}),
        referenceType: { enum: ['topup', 'order', 'adjustment', 'commission', 'payout'] },
      };
      await db.runCommand({
        collMod: 'ledger_entries',
        validator: { $jsonSchema: schema },
        validationLevel: 'strict',
        validationAction: 'error',
      });
      await db
        .collection('ledger_entries')
        .createIndex({ idempotencyKey: 1 }, { unique: true, name: 'ledger_idempotency_unique' });
    }
  },
  async down(db) {
    await db
      .collection('payout_requests')
      .dropIndex('payout_requests_batch')
      .catch(() => undefined);
  },
};
