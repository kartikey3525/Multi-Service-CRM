module.exports = {
  async up(db) {
    await db
      .collection('orders')
      .createIndex(
        { partnerId: 1, status: 1, totalPaise: 1 },
        { name: 'orders_partner_status_total' },
      );
  },
  async down(db) {
    try {
      await db.collection('orders').dropIndex('orders_partner_status_total');
    } catch (error) {
      if (error?.codeName !== 'IndexNotFound') throw error;
    }
  },
};
