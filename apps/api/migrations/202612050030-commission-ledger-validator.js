module.exports = {
  async up(db) {
    const immutable = db.client.db(process.env.MONGODB_IMMUTABLE_DATABASE || 'crm_immutable');
    const collections = await immutable.listCollections({ name: 'ledger_entries' }).toArray();
    if (!collections.length) return;
    const validator = collections[0].options?.validator?.$jsonSchema;
    if (!validator) return;
    const properties = {
      ...validator.properties,
      type: { enum: ['credit', 'debit', 'commission'] },
      direction: { enum: ['credit'] },
      referenceType: { enum: ['topup', 'order', 'adjustment', 'commission'] },
      sourcePaise: {
        bsonType: ['int', 'long', 'double'],
        minimum: 0,
        maximum: Number.MAX_SAFE_INTEGER,
        multipleOf: 1,
      },
      ruleId: { bsonType: 'objectId' },
      ruleVersion: {
        bsonType: ['int', 'long', 'double'],
        minimum: 0,
        maximum: Number.MAX_SAFE_INTEGER,
        multipleOf: 1,
      },
    };
    await immutable.command({
      collMod: 'ledger_entries',
      validator: { $jsonSchema: { ...validator, properties } },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  },
  async down() {},
};
