module.exports = {
  async up(db) {
    await db
      .collection('invoice_clients')
      .createIndex(
        { partnerId: 1, mobile: 1 },
        { unique: true, name: 'invoice_clients_partner_mobile_unique' },
      );
    await db
      .collection('tool_invoices')
      .createIndex(
        { partnerId: 1, number: 1 },
        { unique: true, name: 'tool_invoices_partner_number_unique' },
      );
    await db
      .collection('tool_invoices')
      .createIndex({ partnerId: 1, createdAt: -1 }, { name: 'tool_invoices_partner_created' });
    await db
      .collection('tool_invoice_sequences')
      .createIndex(
        { partnerId: 1, financialYear: 1 },
        { unique: true, name: 'tool_invoice_sequences_unique' },
      );
  },
  async down(db) {
    for (const [collection, index] of [
      ['invoice_clients', 'invoice_clients_partner_mobile_unique'],
      ['tool_invoices', 'tool_invoices_partner_number_unique'],
      ['tool_invoices', 'tool_invoices_partner_created'],
      ['tool_invoice_sequences', 'tool_invoice_sequences_unique'],
    ]) {
      try {
        await db.collection(collection).dropIndex(index);
      } catch (error) {
        if (error?.codeName !== 'IndexNotFound') throw error;
      }
    }
  },
};
