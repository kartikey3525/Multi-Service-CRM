module.exports = {
  async up(db) {
    await db.collection('payout_requests').updateMany({}, { $setOnInsert: {} });
    await db.createCollection('payout_tds_locks').catch((error) => {
      if (error.codeName !== 'NamespaceExists') throw error;
    });
    await db
      .collection('payout_tds_locks')
      .createIndex(
        { partnerId: 1, financialYear: 1 },
        { unique: true, name: 'payout_tds_lock_unique' },
      );
  },
  async down(db) {
    await db
      .collection('payout_tds_locks')
      .drop()
      .catch(() => undefined);
  },
};
