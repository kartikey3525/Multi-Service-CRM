// M6-02: persist fail-closed review metadata without activating synthetic services.
module.exports = {
  async up(db) {
    const services = await db.collection('services');
    await services.updateMany(
      { needsReview: { $exists: false } },
      { $set: { needsReview: false } },
    );
    const serviceOptions = await db.listCollections({ name: 'services' }).toArray();
    const serviceValidator = serviceOptions[0]?.options?.validator;
    if (serviceValidator?.$jsonSchema?.properties) {
      serviceValidator.$jsonSchema.properties.needsReview = { bsonType: 'bool' };
      await db.command({
        collMod: 'services',
        validator: serviceValidator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    }

    const forms = await db.collection('form_versions');
    await forms.updateMany(
      { 'versions.published': { $exists: false } },
      { $set: { 'versions.$[].published': false } },
    );
    const formOptions = await db.listCollections({ name: 'form_versions' }).toArray();
    const formValidator = formOptions[0]?.options?.validator;
    const versionFields = formValidator?.$jsonSchema?.properties?.versions?.items?.properties;
    if (versionFields) {
      versionFields.published = { bsonType: 'bool' };
      await db.command({
        collMod: 'form_versions',
        validator: formValidator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    }
  },

  async down() {
    // Metadata is retained on rollback to avoid destructive changes to catalogue records.
  },
};
