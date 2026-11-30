const COLLECTION = 'wallet_reconciliation_alerts';

module.exports = {
  async up(db) {
    const options = {
      validator: {
        $jsonSchema: {
          bsonType: 'object',
          required: [
            'fingerprint',
            'partnerId',
            'walletId',
            'kind',
            'details',
            'firstRunId',
            'lastRunId',
            'firstSeenAt',
            'lastSeenAt',
            'createdAt',
            'updatedAt',
          ],
          properties: {
            fingerprint: { bsonType: 'string', minLength: 1, maxLength: 240 },
            partnerId: { bsonType: 'objectId' },
            walletId: { bsonType: 'objectId' },
            kind: {
              enum: [
                'balance_mismatch',
                'orphan_hold',
                'duplicate_reference',
                'missing_business_record',
              ],
            },
            details: { bsonType: 'object' },
            firstRunId: { bsonType: 'string', minLength: 1 },
            lastRunId: { bsonType: 'string', minLength: 1 },
            firstSeenAt: { bsonType: 'date' },
            lastSeenAt: { bsonType: 'date' },
            createdAt: { bsonType: 'date' },
            updatedAt: { bsonType: 'date' },
          },
        },
      },
      validationLevel: 'strict',
      validationAction: 'error',
    };
    const existing = await db.listCollections({ name: COLLECTION }).next();
    if (existing) await db.command({ collMod: COLLECTION, ...options });
    else await db.createCollection(COLLECTION, options);
    await db
      .collection(COLLECTION)
      .createIndex(
        { fingerprint: 1 },
        { unique: true, name: 'wallet_reconciliation_fingerprint_unique' },
      );
    await db
      .collection(COLLECTION)
      .createIndex(
        { partnerId: 1, createdAt: -1, _id: -1 },
        { name: 'wallet_reconciliation_partner_created' },
      );
  },

  async down(db) {
    await db.collection(COLLECTION).dropIndex('wallet_reconciliation_fingerprint_unique');
    await db.collection(COLLECTION).dropIndex('wallet_reconciliation_partner_created');
    // Alert records are operational audit evidence and intentionally survive rollback.
  },
};
