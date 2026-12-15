module.exports = {
  async up(db) {
    const [collection] = await db.listCollections({ name: 'orders' }).toArray();
    const validator = collection?.options?.validator;
    if (!validator?.$jsonSchema?.properties) throw new Error('Missing orders validator');
    validator.$jsonSchema.properties.customerId = { bsonType: 'objectId' };
    await db.command({
      collMod: 'orders',
      validator,
      validationLevel: 'strict',
      validationAction: 'error',
    });
  },
  async down(db) {
    const [collection] = await db.listCollections({ name: 'orders' }).toArray();
    const validator = collection?.options?.validator;
    if (!validator?.$jsonSchema?.properties) throw new Error('Missing orders validator');
    delete validator.$jsonSchema.properties.customerId;
    await db.command({
      collMod: 'orders',
      validator,
      validationLevel: 'strict',
      validationAction: 'error',
    });
  },
};
