module.exports = {
  async up(db) {
    const settings = db.collection('payout_settings');
    const collections = await db.listCollections({ name: 'payout_settings' }).toArray();
    if (!collections.length) {
      await db.createCollection('payout_settings', {
        validator: {
          $jsonSchema: {
            bsonType: 'object',
            required: ['minimumPayoutPaise', 'approved', 'requestSequence'],
            properties: {
              minimumPayoutPaise: { bsonType: 'int', minimum: 1 },
              approved: { bsonType: 'bool' },
              requestSequence: { bsonType: 'int', minimum: 0 },
              tdsRateBps: { bsonType: 'int', minimum: 0, maximum: 10000 },
              tdsThresholdPaise: { bsonType: 'int', minimum: 0 },
            },
          },
          validationLevel: 'strict',
          validationAction: 'error',
        },
      });
      return;
    }
    const info = collections[0];
    const schema = info.options?.validator?.$jsonSchema ?? { bsonType: 'object', properties: {} };
    schema.required = Array.from(
      new Set([...(schema.required ?? []), 'minimumPayoutPaise', 'approved', 'requestSequence']),
    );
    schema.properties = {
      ...(schema.properties ?? {}),
      minimumPayoutPaise: { bsonType: 'int', minimum: 1 },
      approved: { bsonType: 'bool' },
      requestSequence: { bsonType: 'int', minimum: 0 },
      tdsRateBps: { bsonType: 'int', minimum: 0, maximum: 10000 },
      tdsThresholdPaise: { bsonType: 'int', minimum: 0 },
    };
    await db.runCommand({
      collMod: 'payout_settings',
      validator: { $jsonSchema: schema },
      validationLevel: 'strict',
      validationAction: 'error',
    });
    await settings.updateMany({ tdsRateBps: { $exists: false } }, { $set: { tdsRateBps: 0 } });
    await settings.updateMany(
      { tdsThresholdPaise: { $exists: false } },
      { $set: { tdsThresholdPaise: 0 } },
    );
    await settings.updateMany(
      { requestSequence: { $exists: false } },
      { $set: { requestSequence: 0 } },
    );
  },
  async down() {},
};
