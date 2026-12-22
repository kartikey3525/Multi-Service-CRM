module.exports = {
  async up(db) {
    if ((await db.listCollections({ name: 'support_tickets' }).toArray()).length) return;
    await db.createCollection('support_tickets', {
      validator: {
        $jsonSchema: {
          bsonType: 'object',
          required: ['partnerId', 'createdBy', 'category', 'description', 'status'],
          properties: {
            partnerId: { bsonType: 'objectId' },
            createdBy: { bsonType: 'objectId' },
            category: { enum: ['billing', 'order', 'technical', 'other'] },
            description: { bsonType: 'string', minLength: 1, maxLength: 4000 },
            orderId: { bsonType: 'objectId' },
            status: { enum: ['open'] },
          },
        },
        validationLevel: 'strict',
        validationAction: 'error',
      },
    });
    await db
      .collection('support_tickets')
      .createIndex(
        { partnerId: 1, createdAt: -1, _id: 1 },
        { name: 'support_tickets_partner_created' },
      );
  },
  async down(db) {
    await db
      .collection('support_tickets')
      .drop()
      .catch(() => undefined);
  },
};
