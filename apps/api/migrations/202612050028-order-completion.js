module.exports = {
  async up(db) {
    await db
      .collection('orders')
      .createIndex(
        { partnerId: 1, status: 1, completedAt: 1 },
        { name: 'orders_partner_status_completed' },
      );
    await db
      .collection('order_documents')
      .createIndex({ orderId: 1, status: 1 }, { name: 'order_documents_order_status' });
  },
  async down(db) {
    await db
      .collection('orders')
      .dropIndex('orders_partner_status_completed')
      .catch(() => undefined);
    await db
      .collection('order_documents')
      .dropIndex('order_documents_order_status')
      .catch(() => undefined);
  },
};
