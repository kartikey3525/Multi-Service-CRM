const TOPUP_REFERENCE_INDEX = 'topups_reference_unique';
const LEDGER_IDEMPOTENCY_INDEX = 'ledger_idempotency_unique';

function normalizeReference(reference) {
  return String(reference)
    .trim()
    .toLocaleLowerCase('en-US')
    .replace(/[^a-z0-9]/g, '');
}

async function updateTopupValidator(db, includeReferenceKey) {
  const [collection] = await db.listCollections({ name: 'topups' }).toArray();
  const validator = collection?.options?.validator;
  const jsonSchema = validator?.$jsonSchema;
  if (!jsonSchema?.properties) throw new Error('Expected topups validator before M4-06 migration.');
  const properties = { ...jsonSchema.properties };
  const required = [...(jsonSchema.required ?? [])];
  if (includeReferenceKey) {
    properties.referenceKey = {
      bsonType: 'string',
      minLength: 1,
      maxLength: 120,
      pattern: '^[a-z0-9]+$',
    };
    for (const field of ['requestedByUserId', 'approvedByUserId'])
      properties[field] = { bsonType: 'objectId' };
    properties.approvedAt = { bsonType: 'date' };
    if (!required.includes('referenceKey')) required.push('referenceKey');
  } else {
    delete properties.referenceKey;
    delete properties.requestedByUserId;
    delete properties.approvedByUserId;
    delete properties.approvedAt;
    const index = required.indexOf('referenceKey');
    if (index >= 0) required.splice(index, 1);
  }
  await db.command({
    collMod: 'topups',
    validator: { ...validator, $jsonSchema: { ...jsonSchema, properties, required } },
    validationLevel: 'strict',
    validationAction: 'error',
  });
}

module.exports = {
  async up(db) {
    const topups = db.collection('topups');
    const existing = await topups
      .find({}, { projection: { _id: 1, reference: 1, referenceKey: 1 } })
      .toArray();
    const seen = new Map();
    const updates = [];
    for (const record of existing) {
      const referenceKey = normalizeReference(record.reference);
      if (!referenceKey)
        throw new Error(`Cannot normalize an empty top-up reference for ${record._id}.`);
      const priorId = seen.get(referenceKey);
      if (priorId && String(priorId) !== String(record._id)) {
        throw new Error(
          `Top-up references collide after normalization for ${priorId} and ${record._id}; resolve before applying M4-06.`,
        );
      }
      seen.set(referenceKey, record._id);
      if (record.referenceKey !== referenceKey)
        updates.push({
          updateOne: { filter: { _id: record._id }, update: { $set: { referenceKey } } },
        });
    }
    if (updates.length) await topups.bulkWrite(updates, { ordered: true });
    await topups.createIndex({ referenceKey: 1 }, { unique: true, name: TOPUP_REFERENCE_INDEX });
    await updateTopupValidator(db, true);

    const immutableDb = db.client.db(process.env.MONGODB_IMMUTABLE_DATABASE || 'crm_immutable');
    const ledgerValidator = {
      $jsonSchema: {
        bsonType: 'object',
        required: [
          'partnerId',
          'walletId',
          'type',
          'amountPaise',
          'balanceAfterPaise',
          'referenceType',
          'referenceId',
          'idempotencyKey',
          'description',
          'createdBy',
          'createdAt',
        ],
        properties: {
          partnerId: { bsonType: 'objectId' },
          walletId: { bsonType: 'objectId' },
          type: { enum: ['credit', 'debit'] },
          amountPaise: {
            bsonType: ['int', 'long', 'double'],
            minimum: 1,
            maximum: Number.MAX_SAFE_INTEGER,
            multipleOf: 1,
          },
          balanceAfterPaise: {
            bsonType: ['int', 'long', 'double'],
            minimum: 0,
            maximum: Number.MAX_SAFE_INTEGER,
            multipleOf: 1,
          },
          referenceType: { enum: ['topup', 'order', 'adjustment'] },
          referenceId: { bsonType: 'objectId' },
          idempotencyKey: { bsonType: 'string', minLength: 1, maxLength: 200 },
          description: { bsonType: 'string', minLength: 1, maxLength: 240 },
          createdBy: { bsonType: 'objectId' },
          createdAt: { bsonType: 'date' },
        },
      },
    };
    try {
      await immutableDb.createCollection('ledger_entries', {
        validator: ledgerValidator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    } catch (error) {
      if (error.codeName !== 'NamespaceExists' && error.code !== 48) throw error;
      await immutableDb.command({
        collMod: 'ledger_entries',
        validator: ledgerValidator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    }
    await immutableDb
      .collection('ledger_entries')
      .createIndex({ idempotencyKey: 1 }, { unique: true, name: LEDGER_IDEMPOTENCY_INDEX });
    await immutableDb
      .collection('ledger_entries')
      .createIndex({ partnerId: 1, createdAt: -1 }, { name: 'ledger_partner_created' });
  },

  async down(db) {
    await db
      .collection('topups')
      .dropIndex(TOPUP_REFERENCE_INDEX)
      .catch((error) => {
        if (error.codeName !== 'IndexNotFound' && error.code !== 27) throw error;
      });
    await updateTopupValidator(db, false);
    const immutableDb = db.client.db(process.env.MONGODB_IMMUTABLE_DATABASE || 'crm_immutable');
    for (const name of [LEDGER_IDEMPOTENCY_INDEX, 'ledger_partner_created']) {
      await immutableDb
        .collection('ledger_entries')
        .dropIndex(name)
        .catch((error) => {
          if (error.codeName !== 'IndexNotFound' && error.code !== 27) throw error;
        });
    }
    // This down migration deliberately leaves the append-only collection and its data intact.
  },
};
