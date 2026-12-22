module.exports = {
  async up(db) {
    if ((await db.listCollections({ name: 'company_settings' }).toArray()).length) return;
    await db.createCollection('company_settings', {
      validator: {
        $jsonSchema: {
          bsonType: 'object',
          required: ['key', 'companyName', 'address', 'gstin', 'updatedBy'],
          properties: {
            key: { enum: ['company'] },
            companyName: { bsonType: 'string', minLength: 1, maxLength: 200 },
            address: { bsonType: 'string', minLength: 1, maxLength: 500 },
            gstin: { bsonType: 'string', pattern: '^[0-9A-Z]{15}$' },
            updatedBy: { bsonType: 'objectId' },
          },
        },
      },
      validationLevel: 'strict',
      validationAction: 'error',
    });
    await db
      .collection('company_settings')
      .createIndex({ key: 1 }, { unique: true, name: 'company_settings_key_unique' });
  },
  async down(db) {
    await db
      .collection('company_settings')
      .drop()
      .catch(() => undefined);
  },
};
