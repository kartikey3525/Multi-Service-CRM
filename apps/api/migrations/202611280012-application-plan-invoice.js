const APPLICATION_INVOICE_INDEX = 'invoices_application_unique';

module.exports = {
  async up(db) {
    await db
      .collection('invoices')
      .createIndex(
        { applicationId: 1 },
        { unique: true, sparse: true, name: APPLICATION_INVOICE_INDEX },
      );
  },

  async down(db) {
    try {
      await db.collection('invoices').dropIndex(APPLICATION_INVOICE_INDEX);
    } catch (error) {
      if (error.codeName !== 'IndexNotFound' && error.code !== 27) throw error;
    }
  },
};
