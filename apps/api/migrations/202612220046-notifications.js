module.exports = {
  async up(db) {
    for (const [name, validator, indexes] of [
      [
        'notifications',
        {
          $jsonSchema: {
            bsonType: 'object',
            required: ['partnerId', 'type', 'title', 'body', 'createdAt'],
            properties: {
              partnerId: { bsonType: 'objectId' },
              type: { enum: ['ticket', 'order', 'billing', 'system'] },
              title: { bsonType: 'string', minLength: 1, maxLength: 200 },
              body: { bsonType: 'string', minLength: 1, maxLength: 2000 },
              readAt: { bsonType: 'date' },
              createdAt: { bsonType: 'date' },
            },
          },
        },
        [
          {
            key: { partnerId: 1, createdAt: -1, _id: 1 },
            options: { name: 'notifications_partner_created' },
          },
        ],
      ],
      [
        'notification_preferences',
        {
          $jsonSchema: {
            bsonType: 'object',
            required: ['partnerId', 'type', 'emailEnabled', 'updatedAt'],
            properties: {
              partnerId: { bsonType: 'objectId' },
              type: { enum: ['ticket', 'order', 'billing', 'system'] },
              emailEnabled: { bsonType: 'bool' },
              updatedAt: { bsonType: 'date' },
            },
          },
        },
        [
          {
            key: { partnerId: 1, type: 1 },
            options: { name: 'notification_preferences_partner_type', unique: true },
          },
        ],
      ],
    ]) {
      if (!(await db.listCollections({ name }).toArray()).length) {
        await db.createCollection(name, {
          validator,
          validationLevel: 'strict',
          validationAction: 'error',
        });
        for (const index of indexes)
          await db.collection(name).createIndex(index.key, index.options);
      }
    }
  },
  async down(db) {
    await db
      .collection('notifications')
      .drop()
      .catch(() => undefined);
    await db
      .collection('notification_preferences')
      .drop()
      .catch(() => undefined);
  },
};
