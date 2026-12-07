module.exports = {
  async up(db) {
    await db
      .collection('commission_rules')
      .createIndex(
        { active: 1, effectiveFrom: 1, effectiveTo: 1 },
        { name: 'commission_rules_effective' },
      );
    const immutable = db.client.db(process.env.MONGODB_IMMUTABLE_DATABASE || 'crm_immutable');
    await immutable
      .collection('commission_entries')
      .createIndex(
        { orderId: 1, type: 1 },
        { unique: true, name: 'commission_entries_order_type_unique' },
      );
    await immutable
      .collection('commission_entries')
      .createIndex({ partnerId: 1, createdAt: -1 }, { name: 'commission_entries_partner_created' });
  },
  async down(db) {
    await db
      .collection('commission_rules')
      .dropIndex('commission_rules_effective')
      .catch(() => undefined);
    const immutable = db.client.db(process.env.MONGODB_IMMUTABLE_DATABASE || 'crm_immutable');
    await immutable
      .collection('commission_entries')
      .dropIndex('commission_entries_order_type_unique')
      .catch(() => undefined);
    await immutable
      .collection('commission_entries')
      .dropIndex('commission_entries_partner_created')
      .catch(() => undefined);
  },
};
