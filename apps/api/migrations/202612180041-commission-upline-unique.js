module.exports = {
  async up(db) {
    if (!(await db.listCollections({ name: 'commission_entries' }).toArray()).length) return;
    const collection = db.collection('commission_entries');
    try {
      await collection.dropIndex('commission_entries_order_type_unique');
    } catch (error) {
      if (error?.codeName !== 'IndexNotFound') throw error;
    }
    await collection.createIndex(
      { orderId: 1, partnerId: 1, type: 1 },
      { unique: true, name: 'commission_entries_order_partner_type_unique' },
    );
  },
  async down(db) {
    if (!(await db.listCollections({ name: 'commission_entries' }).toArray()).length) return;
    const collection = db.collection('commission_entries');
    try {
      await collection.dropIndex('commission_entries_order_partner_type_unique');
    } catch (error) {
      if (error?.codeName !== 'IndexNotFound') throw error;
    }
    await collection.createIndex(
      { orderId: 1, type: 1 },
      { unique: true, name: 'commission_entries_order_type_unique' },
    );
  },
};
