const validator = {
  $jsonSchema: {
    bsonType: 'object',
    required: [
      'partnerId',
      'invoiceId',
      'planId',
      'quotaSnapshot',
      'status',
      'createdAt',
      'updatedAt',
    ],
    properties: {
      partnerId: { bsonType: 'objectId' },
      applicationId: { bsonType: 'objectId' },
      invoiceId: { bsonType: 'objectId' },
      planId: { bsonType: 'objectId' },
      quotaSnapshot: {
        bsonType: ['int', 'long', 'double', 'null'],
        minimum: 0,
        maximum: Number.MAX_SAFE_INTEGER,
        multipleOf: 1,
      },
      status: { enum: ['awaiting_payment', 'policy_required'] },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' },
    },
  },
};

async function createOrUpdateValidator(db) {
  try {
    await db.createCollection('plan_id_entitlements', {
      validator,
      validationLevel: 'strict',
      validationAction: 'error',
    });
  } catch (error) {
    if (error.codeName !== 'NamespaceExists' && error.code !== 48) throw error;
    await db.command({
      collMod: 'plan_id_entitlements',
      validator,
      validationLevel: 'strict',
      validationAction: 'error',
    });
  }
}

module.exports = {
  async up(db) {
    await createOrUpdateValidator(db);
    await db
      .collection('plan_id_entitlements')
      .createIndex({ invoiceId: 1 }, { unique: true, name: 'plan_id_entitlements_invoice_unique' });
    await db.collection('plan_id_entitlements').createIndex(
      { applicationId: 1 },
      {
        unique: true,
        sparse: true,
        name: 'plan_id_entitlements_application_unique',
      },
    );
    await db
      .collection('plan_id_entitlements')
      .createIndex(
        { partnerId: 1, status: 1, createdAt: -1 },
        { name: 'plan_id_entitlements_partner_status_created' },
      );
  },

  async down(db) {
    for (const name of [
      'plan_id_entitlements_invoice_unique',
      'plan_id_entitlements_application_unique',
      'plan_id_entitlements_partner_status_created',
    ]) {
      await db
        .collection('plan_id_entitlements')
        .dropIndex(name)
        .catch((error) => {
          if (error.codeName !== 'IndexNotFound' && error.code !== 27) throw error;
        });
    }
    await db.command({ collMod: 'plan_id_entitlements', validator: {} });
  },
};
