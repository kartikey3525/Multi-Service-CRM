const validator = {
  $jsonSchema: {
    bsonType: 'object',
    required: [
      'partnerId',
      'balancePaise',
      'heldPaise',
      'currency',
      'status',
      'createdAt',
      'updatedAt',
    ],
    properties: {
      partnerId: { bsonType: 'objectId' },
      balancePaise: {
        bsonType: ['int', 'long', 'double'],
        minimum: 0,
        maximum: Number.MAX_SAFE_INTEGER,
        multipleOf: 1,
      },
      heldPaise: {
        bsonType: ['int', 'long', 'double'],
        minimum: 0,
        maximum: Number.MAX_SAFE_INTEGER,
        multipleOf: 1,
      },
      currency: { enum: ['INR'] },
      status: { enum: ['active', 'frozen'] },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' },
    },
  },
};

module.exports = {
  async up(db) {
    try {
      await db.createCollection('wallets', {
        validator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    } catch (error) {
      if (error.codeName !== 'NamespaceExists' && error.code !== 48) throw error;
      await db.command({
        collMod: 'wallets',
        validator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    }
    await db
      .collection('wallets')
      .createIndex({ partnerId: 1 }, { unique: true, name: 'wallets_partner_unique' });
  },

  async down(db) {
    await db
      .collection('wallets')
      .dropIndex('wallets_partner_unique')
      .catch((error) => {
        if (error.codeName !== 'IndexNotFound' && error.code !== 27) throw error;
      });
    await db.command({ collMod: 'wallets', validator: {} });
  },
};
