module.exports = {
  async up(db) {
    if ((await db.listCollections({ name: 'content_items' }).toArray()).length) return;
    await db.createCollection('content_items', {
      validator: {
        $jsonSchema: {
          bsonType: 'object',
          required: ['title', 'body', 'type', 'audience', 'status', 'createdBy'],
          properties: {
            title: { bsonType: 'string', minLength: 1, maxLength: 200 },
            body: { bsonType: 'string', minLength: 1, maxLength: 10000 },
            type: { enum: ['lesson'] },
            audience: { enum: ['all', 'partner'] },
            status: { enum: ['draft', 'published'] },
            createdBy: { bsonType: 'objectId' },
          },
        },
      },
      validationLevel: 'strict',
      validationAction: 'error',
    });
    await db
      .collection('content_items')
      .createIndex(
        { status: 1, audience: 1, createdAt: -1 },
        { name: 'content_status_audience_created' },
      );
  },
  async down(db) {
    await db
      .collection('content_items')
      .drop()
      .catch(() => undefined);
  },
};
