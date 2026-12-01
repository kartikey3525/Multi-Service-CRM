const orderValidator = {
  $jsonSchema: {
    bsonType: 'object',
    required: [
      'partnerId',
      'idempotencyKey',
      'requestHash',
      'serviceId',
      'serviceSnapshot',
      'customer',
      'formSnapshot',
      'pricingRevision',
      'totalPaise',
      'status',
      'createdBy',
      'createdAt',
      'updatedAt',
    ],
    properties: {
      partnerId: { bsonType: 'objectId' },
      idempotencyKey: { bsonType: 'string', minLength: 8, maxLength: 120 },
      requestHash: { bsonType: 'string', pattern: '^[a-f0-9]{64}$' },
      serviceId: { bsonType: 'objectId' },
      serviceSnapshot: {
        bsonType: 'object',
        required: ['key', 'name', 'category'],
        properties: {
          key: { bsonType: 'string' },
          name: { bsonType: 'string' },
          category: { bsonType: 'string' },
        },
      },
      customer: {
        bsonType: 'object',
        required: ['name'],
        properties: {
          name: { bsonType: 'string' },
          email: { bsonType: 'string' },
          mobile: { bsonType: 'string' },
        },
      },
      formSnapshot: {
        bsonType: 'object',
        required: ['version', 'fields', 'answers'],
        properties: {
          version: { bsonType: ['int', 'long', 'double'], minimum: 1, multipleOf: 1 },
          fields: { bsonType: 'array' },
          answers: { bsonType: 'object' },
        },
      },
      pricingRevision: { bsonType: ['int', 'long', 'double'], minimum: 1, multipleOf: 1 },
      totalPaise: { bsonType: 'null' },
      status: { enum: ['draft', 'cancelled'] },
      createdBy: { bsonType: 'objectId' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' },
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
      event: { enum: ['draft_created', 'draft_cancelled'] },
      actorUserId: { bsonType: 'objectId' },
      createdAt: { bsonType: 'date' },
      reason: { bsonType: 'string', minLength: 1, maxLength: 300 },
    },
  },
};

module.exports = {
  async up(db) {
    await db.command({
      collMod: 'orders',
      validator: orderValidator,
      validationLevel: 'strict',
      validationAction: 'error',
    });
    const immutableName = process.env.MONGODB_IMMUTABLE_DATABASE || 'crm_immutable';
    await db.client.db(immutableName).command({
      collMod: 'order_events',
      validator: eventValidator,
      validationLevel: 'strict',
      validationAction: 'error',
    });
  },

  async down(db) {
    const cancelled = await db.collection('orders').countDocuments({ status: 'cancelled' });
    if (cancelled > 0)
      throw new Error('Cannot roll back draft cancellation while cancelled orders exist.');
    const immutableName = process.env.MONGODB_IMMUTABLE_DATABASE || 'crm_immutable';
    const cancelledEvents = await db.client
      .db(immutableName)
      .collection('order_events')
      .countDocuments({ event: 'draft_cancelled' });
    if (cancelledEvents > 0)
      throw new Error('Cannot roll back draft cancellation while cancellation events exist.');

    orderValidator.$jsonSchema.properties.status.enum = ['draft'];
    eventValidator.$jsonSchema.properties.event.enum = ['draft_created'];
    delete eventValidator.$jsonSchema.properties.reason;
    await db.command({
      collMod: 'orders',
      validator: orderValidator,
      validationLevel: 'strict',
      validationAction: 'error',
    });
    await db.client.db(immutableName).command({
      collMod: 'order_events',
      validator: eventValidator,
      validationLevel: 'strict',
      validationAction: 'error',
    });
  },
};
