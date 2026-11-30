const COLLECTION = 'wallet_adjustments';
const INDEXES = [
  {
    keys: { partnerId: 1, createdAt: -1, _id: -1 },
    options: { name: 'wallet_adjustments_partner_created' },
  },
  {
    keys: { status: 1, createdAt: 1, _id: 1 },
    options: { name: 'wallet_adjustments_status_created' },
  },
];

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
      status: { enum: ['pending', 'approved'] },
      requestedByUserId: { bsonType: 'objectId' },
      approvedByUserId: { bsonType: 'objectId' },
      approvedAt: { bsonType: 'date' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' },
    },
  },
};

module.exports = {
  async up(db) {
    try {
      await db.createCollection(COLLECTION, {
        validator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    } catch (error) {
      if (error.codeName !== 'NamespaceExists' && error.code !== 48) throw error;
      await db.command({
        collMod: COLLECTION,
        validator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    }
    for (const index of INDEXES)
      await db.collection(COLLECTION).createIndex(index.keys, index.options);
  },

  async down(db) {
    // Preserve business records. Rollback removes only indexes introduced here.
    for (const { options } of INDEXES) {
      await db
        .collection(COLLECTION)
        .dropIndex(options.name)
        .catch((error) => {
          if (error.codeName !== 'IndexNotFound' && error.code !== 27) throw error;
        });
    }
  },
};
