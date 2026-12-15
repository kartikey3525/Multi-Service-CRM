module.exports = {
  async up(db) {
    const [collection] = await db.listCollections({ name: 'crm_leads' }).toArray();
    const validator = collection?.options?.validator;
    if (!validator?.$jsonSchema?.properties) throw new Error('Missing crm_leads validator');
    validator.$jsonSchema.properties.customerId = { bsonType: 'objectId' };
    await db.command({
      collMod: 'crm_leads',
      validator,
      validationLevel: 'strict',
      validationAction: 'error',
    });
  },
  async down(db) {
    const [collection] = await db.listCollections({ name: 'crm_leads' }).toArray();
    const validator = collection?.options?.validator;
    if (!validator?.$jsonSchema?.properties) throw new Error('Missing crm_leads validator');
    delete validator.$jsonSchema.properties.customerId;
    await db.command({
      collMod: 'crm_leads',
      validator,
      validationLevel: 'strict',
      validationAction: 'error',
    });
  },
};
