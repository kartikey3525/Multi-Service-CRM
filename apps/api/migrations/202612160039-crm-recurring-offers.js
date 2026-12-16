module.exports = {
  async up(db) {
    const names = await db.listCollections({ name: 'crm_recurring_offers' }).toArray();
    if (!names.length) {
      await db.createCollection('crm_recurring_offers', {
        validator: {
          $jsonSchema: {
            bsonType: 'object',
            required: [
              'partnerId',
              'customerId',
              'sourceOrderId',
              'cadence',
              'nextDueAt',
              'status',
            ],
            properties: {
              partnerId: { bsonType: 'objectId' },
              customerId: { bsonType: 'objectId' },
              sourceOrderId: { bsonType: 'objectId' },
              cadence: { enum: ['monthly', 'quarterly', 'annual'] },
              nextDueAt: { bsonType: 'date' },
              status: { enum: ['offered'] },
            },
          },
        },
        validationLevel: 'strict',
        validationAction: 'error',
      });
    }
    const collection = db.collection('crm_recurring_offers');
    await collection.createIndex(
      { partnerId: 1, sourceOrderId: 1 },
      { unique: true, name: 'crm_recurring_offers_partner_order_unique' },
    );
    await collection.createIndex(
      { partnerId: 1, nextDueAt: 1 },
      { name: 'crm_recurring_offers_partner_due' },
    );
  },
  async down(db) {
    const names = await db.listCollections({ name: 'crm_recurring_offers' }).toArray();
    if (names.length) await db.collection('crm_recurring_offers').drop();
  },
};
