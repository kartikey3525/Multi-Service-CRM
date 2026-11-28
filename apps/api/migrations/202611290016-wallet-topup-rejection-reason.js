function updateValidator(db, includeField) {
  return db
    .listCollections({ name: 'topups' })
    .toArray()
    .then(async (collections) => {
      const validator = collections[0]?.options?.validator;
      const jsonSchema = validator?.$jsonSchema;
      if (!jsonSchema?.properties) {
        throw new Error('Expected the existing topups JSON schema before updating its validator.');
      }
      const properties = { ...jsonSchema.properties };
      if (includeField) {
        properties.rejectionReason = {
          bsonType: 'string',
          minLength: 1,
          maxLength: 500,
          pattern: '^[^\\r\\n]+$',
        };
      } else {
        delete properties.rejectionReason;
      }
      await db.command({
        collMod: 'topups',
        validator: { ...validator, $jsonSchema: { ...jsonSchema, properties } },
        validationLevel: 'strict',
        validationAction: 'error',
      });
    });
}

module.exports = {
  async up(db) {
    await updateValidator(db, true);
  },

  async down(db) {
    await updateValidator(db, false);
  },
};
