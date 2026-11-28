const validator = {
  $jsonSchema: {
    bsonType: 'object',
    required: [
      'partnerId',
      'walletId',
      'amountPaise',
      'paymentDate',
      'reference',
      'status',
      'proofFileKey',
      'proofContentType',
      'proofSizeBytes',
      'createdAt',
      'updatedAt',
    ],
    properties: {
      partnerId: { bsonType: 'objectId' },
      walletId: { bsonType: 'objectId' },
      amountPaise: {
        bsonType: ['int', 'long', 'double'],
        minimum: 1,
        maximum: Number.MAX_SAFE_INTEGER,
        multipleOf: 1,
      },
      paymentDate: { bsonType: 'date' },
      reference: { bsonType: 'string', minLength: 1, maxLength: 120 },
      status: { enum: ['pending', 'approved', 'rejected'] },
      proofFileKey: { bsonType: 'string', pattern: '^wallet-topups/' },
      proofContentType: { enum: ['application/pdf', 'image/jpeg', 'image/png'] },
      proofSizeBytes: {
        bsonType: ['int', 'long', 'double'],
        minimum: 1,
        maximum: 10485760,
        multipleOf: 1,
      },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' },
    },
  },
};

module.exports = {
  async up(db) {
    try {
      await db.createCollection('topups', {
        validator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    } catch (error) {
      if (error.codeName !== 'NamespaceExists' && error.code !== 48) throw error;
      await db.command({
        collMod: 'topups',
        validator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    }
    await db
      .collection('topups')
      .createIndex({ partnerId: 1, createdAt: -1 }, { name: 'topups_partner_created' });
    await db
      .collection('topups')
      .createIndex({ status: 1, createdAt: 1 }, { name: 'topups_status_created' });
  },

  async down(db) {
    const topups = db.collection('topups');
    await topups.dropIndex('topups_partner_created').catch((error) => {
      if (error.codeName !== 'IndexNotFound' && error.code !== 27) throw error;
    });
    await topups.dropIndex('topups_status_created').catch((error) => {
      if (error.codeName !== 'IndexNotFound' && error.code !== 27) throw error;
    });
    await db.command({ collMod: 'topups', validator: {} });
  },
};
