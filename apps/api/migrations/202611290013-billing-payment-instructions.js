const validator = {
  $jsonSchema: {
    bsonType: 'object',
    required: [
      '_id',
      'beneficiaryName',
      'bankName',
      'accountNumber',
      'ifscCode',
      'upiVpa',
      'updatedBy',
      'createdAt',
      'updatedAt',
    ],
    properties: {
      _id: { enum: ['payment_instructions'] },
      beneficiaryName: { bsonType: 'string', minLength: 1 },
      bankName: { bsonType: 'string', minLength: 1 },
      accountNumber: { bsonType: 'string', minLength: 6, maxLength: 34 },
      ifscCode: { bsonType: 'string', minLength: 6, maxLength: 20 },
      upiVpa: { bsonType: 'string', minLength: 3 },
      updatedBy: { bsonType: 'objectId' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' },
    },
  },
};

module.exports = {
  async up(db) {
    try {
      await db.createCollection('billing_settings', {
        validator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    } catch (error) {
      if (error.codeName !== 'NamespaceExists' && error.code !== 48) throw error;
      await db.command({
        collMod: 'billing_settings',
        validator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    }
  },

  // Keep configured billing instructions and remove only the schema guard.
  async down(db) {
    await db.command({ collMod: 'billing_settings', validator: {} });
  },
};
