const validator = {
  $jsonSchema: {
    bsonType: 'object',
    required: [
      'serviceId',
      'revision',
      'pricePaise',
      'gstRateBps',
      'taxTreatmentCode',
      'effectiveFrom',
      'pricingApproved',
      'approvedBy',
      'approvedAt',
      'approvedFormVersion',
      'formApprovedBy',
      'formApprovedAt',
      'createdBy',
      'createdAt',
      'updatedAt',
    ],
    properties: {
      serviceId: { bsonType: 'objectId' },
      revision: { bsonType: ['int', 'long', 'double'], minimum: 1, multipleOf: 1 },
      pricePaise: {
        bsonType: ['int', 'long', 'double'],
        minimum: 0,
        maximum: Number.MAX_SAFE_INTEGER,
        multipleOf: 1,
      },
      gstRateBps: {
        bsonType: ['int', 'long', 'double'],
        minimum: 0,
        maximum: 10000,
        multipleOf: 1,
      },
      taxTreatmentCode: { bsonType: 'string', pattern: '^[A-Z][A-Z0-9_-]{1,79}$' },
      effectiveFrom: { bsonType: 'date' },
      pricingApproved: { bsonType: 'bool' },
      approvedBy: { bsonType: ['objectId', 'null'] },
      approvedAt: { bsonType: ['date', 'null'] },
      approvedFormVersion: {
        bsonType: ['int', 'long', 'double', 'null'],
        minimum: 1,
        multipleOf: 1,
      },
      formApprovedBy: { bsonType: ['objectId', 'null'] },
      formApprovedAt: { bsonType: ['date', 'null'] },
      createdBy: { bsonType: 'objectId' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' },
    },
  },
};

const indexes = [
  [
    { serviceId: 1, revision: 1 },
    { unique: true, name: 'service_pricing_revision_unique' },
  ],
  [
    { serviceId: 1, pricingApproved: 1, effectiveFrom: -1, revision: -1 },
    { name: 'service_pricing_current_approved' },
  ],
];

module.exports = {
  async up(db) {
    try {
      await db.createCollection('service_pricing_settings', {
        validator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    } catch (error) {
      if (error.codeName !== 'NamespaceExists' && error.code !== 48) throw error;
      await db.command({
        collMod: 'service_pricing_settings',
        validator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    }
    for (const [keys, options] of indexes)
      await db.collection('service_pricing_settings').createIndex(keys, options);
  },

  async down(db) {
    for (const [, options] of indexes) {
      await db
        .collection('service_pricing_settings')
        .dropIndex(options.name)
        .catch((error) => {
          if (error.codeName !== 'IndexNotFound' && error.code !== 27) throw error;
        });
    }
    await db.command({ collMod: 'service_pricing_settings', validator: {} });
  },
};
