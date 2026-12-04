const positiveInteger = {
  bsonType: ['int', 'long', 'double'],
  minimum: 1,
  maximum: Number.MAX_SAFE_INTEGER,
  multipleOf: 1,
};

const holdValidator = {
  $jsonSchema: {
    bsonType: 'object',
    required: ['orderId', 'walletId', 'partnerId', 'amountPaise', 'pricingRevision', 'status'],
    properties: {
      orderId: { bsonType: 'objectId' },
      walletId: { bsonType: 'objectId' },
      partnerId: { bsonType: 'objectId' },
      amountPaise: positiveInteger,
      pricingRevision: positiveInteger,
      status: { enum: ['active'] },
    },
  },
};

async function applyValidator(db, name, edit) {
  const [collection] = await db.listCollections({ name }).toArray();
  const validator = collection?.options?.validator;
  if (!validator?.$jsonSchema?.properties) throw new Error(`Missing validator for ${name}`);
  edit(validator.$jsonSchema.properties);
  await db.command({
    collMod: name,
    validator,
    validationLevel: 'strict',
    validationAction: 'error',
  });
}

function immutableDb(db) {
  return db.client.db(process.env.MONGODB_IMMUTABLE_DATABASE || 'crm_immutable');
}

module.exports = {
  async up(db) {
    try {
      await db.createCollection('order_holds', { validator: holdValidator });
    } catch (error) {
      if (error.code !== 48) throw error;
      await db.command({ collMod: 'order_holds', validator: holdValidator });
    }
    const holds = db.collection('order_holds');
    await holds.createIndex({ orderId: 1 }, { unique: true, name: 'order_holds_order_unique' });
    await holds.createIndex(
      { walletId: 1, partnerId: 1, status: 1 },
      { name: 'order_holds_wallet_partner_status' },
    );
    await applyValidator(db, 'orders', (fields) => {
      fields.status.enum = ['draft', 'cancelled', 'submitted'];
      fields.totalPaise = { anyOf: [{ bsonType: 'null' }, positiveInteger] };
    });
    await applyValidator(immutableDb(db), 'order_events', (fields) => {
      fields.event.enum = [
        'draft_created',
        'draft_cancelled',
        'status_link_issued',
        'draft_submitted',
      ];
    });
  },

  async down(db) {
    const events = immutableDb(db);
    if (
      (await db.collection('order_holds').findOne({})) ||
      (await db.collection('orders').findOne({ status: 'submitted' })) ||
      (await events.collection('order_events').findOne({ event: 'draft_submitted' }))
    )
      throw new Error(
        'Cannot remove submission support while order hold or submission records exist.',
      );
    await applyValidator(db, 'orders', (fields) => {
      fields.status.enum = ['draft', 'cancelled'];
      fields.totalPaise = { bsonType: 'null' };
    });
    await applyValidator(events, 'order_events', (fields) => {
      fields.event.enum = ['draft_created', 'draft_cancelled', 'status_link_issued'];
    });
    await db.collection('order_holds').drop();
  },
};
