const statusLinkValidator = {
  $jsonSchema: {
    bsonType: 'object',
    required: [
      'partnerId',
      'orderId',
      'tokenHash',
      'expiresAt',
      'revokedAt',
      'createdBy',
      'createdAt',
    ],
    properties: {
      partnerId: { bsonType: 'objectId' },
      orderId: { bsonType: 'objectId' },
      tokenHash: { bsonType: 'string', pattern: '^[a-f0-9]{64}$' },
      expiresAt: { bsonType: 'date' },
      revokedAt: { bsonType: ['date', 'null'] },
      createdBy: { bsonType: 'objectId' },
      createdAt: { bsonType: 'date' },
    },
  },
};

const eventValidator = {
  $jsonSchema: {
    bsonType: 'object',
    required: ['orderId', 'partnerId', 'event', 'actorUserId', 'createdAt'],
    properties: {
      orderId: { bsonType: 'objectId' },
      partnerId: { bsonType: 'objectId' },
      event: { enum: ['draft_created', 'draft_cancelled', 'status_link_issued'] },
      actorUserId: { bsonType: 'objectId' },
      createdAt: { bsonType: 'date' },
      reason: { bsonType: 'string', minLength: 1, maxLength: 300 },
    },
  },
};

module.exports = {
  async up(db) {
    try {
      await db.createCollection('order_status_links', {
        validator: statusLinkValidator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    } catch (error) {
      if (error.codeName !== 'NamespaceExists' && error.code !== 48) throw error;
      await db.command({
        collMod: 'order_status_links',
        validator: statusLinkValidator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    }
    const links = db.collection('order_status_links');
    await links.createIndex(
      { tokenHash: 1 },
      { unique: true, name: 'order_status_link_token_unique' },
    );
    await links.createIndex(
      { orderId: 1 },
      {
        unique: true,
        name: 'order_status_link_active_order_unique',
        partialFilterExpression: { revokedAt: null },
      },
    );
    const immutableName = process.env.MONGODB_IMMUTABLE_DATABASE || 'crm_immutable';
    await db.client.db(immutableName).command({
      collMod: 'order_events',
      validator: eventValidator,
      validationLevel: 'strict',
      validationAction: 'error',
    });
  },

  async down(db) {
    const links = db.collection('order_status_links');
    if ((await links.countDocuments({})) > 0)
      throw new Error('Cannot remove order status link support while link records exist.');
    const immutableName = process.env.MONGODB_IMMUTABLE_DATABASE || 'crm_immutable';
    const immutableDb = db.client.db(immutableName);
    if (
      (await immutableDb
        .collection('order_events')
        .countDocuments({ event: 'status_link_issued' })) > 0
    )
      throw new Error('Cannot remove order status link support while issuance events exist.');
    for (const name of [
      'order_status_link_token_unique',
      'order_status_link_active_order_unique',
    ]) {
      await links.dropIndex(name).catch((error) => {
        if (error.codeName !== 'IndexNotFound' && error.code !== 27) throw error;
      });
    }
    await db.command({ collMod: 'order_status_links', validator: {} });
    await immutableDb.command({
      collMod: 'order_events',
      validator: {
        $jsonSchema: {
          bsonType: 'object',
          required: ['orderId', 'partnerId', 'event', 'actorUserId', 'createdAt'],
          properties: {
            orderId: { bsonType: 'objectId' },
            partnerId: { bsonType: 'objectId' },
            event: { enum: ['draft_created', 'draft_cancelled'] },
            actorUserId: { bsonType: 'objectId' },
            createdAt: { bsonType: 'date' },
            reason: { bsonType: 'string', minLength: 1, maxLength: 300 },
          },
        },
      },
      validationLevel: 'strict',
      validationAction: 'error',
    });
    await db.dropCollection('order_status_links');
  },
};
