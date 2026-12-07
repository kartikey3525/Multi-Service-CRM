module.exports = {
  async up(db) {
    const [collection] = await db.listCollections({ name: 'order_holds' }).toArray();
    const validator = collection?.options?.validator;
    if (!validator?.$jsonSchema?.properties) return;
    validator.$jsonSchema.properties.status = { enum: ['active', 'settled'] };
    validator.$jsonSchema.properties.settledAt = { bsonType: 'date' };
    await db.command({
      collMod: 'order_holds',
      validator,
      validationLevel: 'strict',
      validationAction: 'error',
    });
  },
  async down() {},
};
