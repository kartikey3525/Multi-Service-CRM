const COLLECTION = 'wallet_adjustments';
const validator = {
  $jsonSchema: {
    bsonType: 'object',
    required: [
      'partnerId',
      'walletId',
      'direction',
      'reasonCode',
      'amountPaise',
      'note',
      'status',
      'requestedByUserId',
      'createdAt',
      'updatedAt',
    ],
    properties: {
      _id: { bsonType: 'objectId' },
      partnerId: { bsonType: 'objectId' },
      walletId: { bsonType: 'objectId' },
      direction: { enum: ['credit', 'debit'] },
      reasonCode: { enum: ['manual_credit', 'manual_debit', 'correction'] },
      amountPaise: {
        bsonType: ['int', 'long', 'double'],
        minimum: 1,
        maximum: Number.MAX_SAFE_INTEGER,
        multipleOf: 1,
      },
      note: { bsonType: 'string', minLength: 1, maxLength: 500 },
      status: { enum: ['pending', 'approved', 'rejected'] },
      requestedByUserId: { bsonType: 'objectId' },
      approvedByUserId: { bsonType: 'objectId' },
      approvedAt: { bsonType: 'date' },
      rejectedByUserId: { bsonType: 'objectId' },
      rejectedAt: { bsonType: 'date' },
      decisionNote: { bsonType: 'string', minLength: 1, maxLength: 500 },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' },
    },
  },
};

module.exports = {
  async up(db) {
    await db.command({
      collMod: COLLECTION,
      validator,
      validationLevel: 'strict',
      validationAction: 'error',
    });
  },

  async down() {
    // Rejected requests are durable finance decisions; do not invalidate or delete them.
  },
};
