const validators = {
  orders: {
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
        status: { enum: ['draft'] },
        createdBy: { bsonType: 'objectId' },
        createdAt: { bsonType: 'date' },
        updatedAt: { bsonType: 'date' },
      },
    },
  },
  order_events: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['orderId', 'partnerId', 'event', 'actorUserId', 'createdAt'],
      properties: {
        orderId: { bsonType: 'objectId' },
        partnerId: { bsonType: 'objectId' },
        event: { enum: ['draft_created'] },
        actorUserId: { bsonType: 'objectId' },
        createdAt: { bsonType: 'date' },
      },
    },
  },
};

const indexes = {
  orders: [
    [
      { partnerId: 1, idempotencyKey: 1 },
      { unique: true, name: 'orders_partner_idempotency_unique' },
    ],
    [{ partnerId: 1, createdAt: -1, _id: -1 }, { name: 'orders_partner_created' }],
  ],
  order_events: [[{ orderId: 1, createdAt: 1 }, { name: 'order_events_order_created' }]],
};

module.exports = {
  async up(db) {
    const immutableName = process.env.MONGODB_IMMUTABLE_DATABASE || 'crm_immutable';
    const collections = [
      [db, 'orders'],
      [db.client.db(immutableName), 'order_events'],
    ];
    for (const [targetDb, name] of collections) {
      const validator = validators[name];
      try {
        await targetDb.createCollection(name, {
          validator,
          validationLevel: 'strict',
          validationAction: 'error',
        });
      } catch (error) {
        if (error.codeName !== 'NamespaceExists' && error.code !== 48) throw error;
        await targetDb.command({
          collMod: name,
          validator,
          validationLevel: 'strict',
          validationAction: 'error',
        });
      }
    }
    for (const [targetDb, collection] of collections) {
      for (const [keys, options] of indexes[collection])
        await targetDb.collection(collection).createIndex(keys, options);
    }
  },

  async down(db) {
    const immutableName = process.env.MONGODB_IMMUTABLE_DATABASE || 'crm_immutable';
    const collections = [
      [db, 'orders'],
      [db.client.db(immutableName), 'order_events'],
    ];
    for (const [targetDb, collection] of collections) {
      for (const [, options] of indexes[collection]) {
        await targetDb
          .collection(collection)
          .dropIndex(options.name)
          .catch((error) => {
            if (error.codeName !== 'IndexNotFound' && error.code !== 27) throw error;
          });
      }
      await targetDb.command({ collMod: collection, validator: {} });
    }
  },
};
