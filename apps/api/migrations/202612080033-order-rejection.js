module.exports = {
  async up(db) {
    const extend = async (target, name, edit) => {
      const [collection] = await target.listCollections({ name }).toArray();
      const validator = collection?.options?.validator;
      if (!validator?.$jsonSchema?.properties) return;
      edit(validator.$jsonSchema.properties);
      await target.command({
        collMod: name,
        validator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    };
    await extend(db, 'orders', (fields) => {
      fields.status.enum = [...new Set([...(fields.status.enum ?? []), 'rejected'])];
      fields.rejectionReason = { bsonType: 'string', maxLength: 500 };
      fields.rejectedAt = { bsonType: 'date' };
    });
    const immutable = db.client.db(process.env.MONGODB_IMMUTABLE_DATABASE || 'crm_immutable');
    await extend(immutable, 'order_events', (fields) => {
      fields.event.enum = [...new Set([...(fields.event.enum ?? []), 'order_rejected'])];
    });
    await extend(immutable, 'ledger_entries', (fields) => {
      fields.type.enum = [...new Set([...(fields.type.enum ?? []), 'order_hold_release'])];
    });
    await extend(db, 'order_holds', (fields) => {
      fields.status.enum = [...new Set([...(fields.status.enum ?? []), 'released'])];
    });
    await db
      .collection('orders')
      .createIndex(
        { partnerId: 1, status: 1, updatedAt: -1 },
        { name: 'orders_partner_status_updated' },
      );
    await db
      .collection('order_holds')
      .createIndex({ orderId: 1, status: 1 }, { name: 'order_holds_order_status' });
    await db.client
      .db(process.env.MONGODB_IMMUTABLE_DATABASE || 'crm_immutable')
      .collection('ledger_entries')
      .createIndex(
        { referenceId: 1, type: 1 },
        {
          unique: true,
          name: 'ledger_order_type_unique',
          partialFilterExpression: { type: 'order_hold_release' },
        },
      );
  },
  async down(db) {
    await db
      .collection('orders')
      .dropIndex('orders_partner_status_updated')
      .catch(() => undefined);
    await db
      .collection('order_holds')
      .dropIndex('order_holds_order_status')
      .catch(() => undefined);
    await db.client
      .db(process.env.MONGODB_IMMUTABLE_DATABASE || 'crm_immutable')
      .collection('ledger_entries')
      .dropIndex('ledger_order_type_unique')
      .catch(() => undefined);
  },
};
