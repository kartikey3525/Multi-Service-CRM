const PAYMENT_REFERENCE_INDEX = 'payments_reference_key_unique';
const LEGACY_PAYMENT_REFERENCE_INDEX = 'payments_method_reference_unique';

function referenceKey(value) {
  return String(value ?? '')
    .trim()
    .toUpperCase();
}

module.exports = {
  async up(db) {
    const payments = db.collection('payments');
    const rows = await payments.find({}, { projection: { _id: 1, reference: 1 } }).toArray();
    const seen = new Map();
    const updates = [];
    for (const row of rows) {
      const key = referenceKey(row.reference);
      if (!key) throw new Error(`Payment ${row._id} has an empty reference; cannot normalize.`);
      const previous = seen.get(key);
      if (previous)
        throw new Error(
          `Payment references collide after normalization: ${previous} and ${row._id}.`,
        );
      seen.set(key, String(row._id));
      updates.push({
        updateOne: { filter: { _id: row._id }, update: { $set: { referenceKey: key } } },
      });
    }
    if (updates.length) await payments.bulkWrite(updates, { ordered: true });
    try {
      await payments.dropIndex(LEGACY_PAYMENT_REFERENCE_INDEX);
    } catch (error) {
      if (error.codeName !== 'IndexNotFound' && error.code !== 27) throw error;
    }
    await payments.createIndex(
      { referenceKey: 1 },
      { unique: true, name: PAYMENT_REFERENCE_INDEX },
    );
  },

  async down(db) {
    const payments = db.collection('payments');
    try {
      await payments.dropIndex(PAYMENT_REFERENCE_INDEX);
    } catch (error) {
      if (error.codeName !== 'IndexNotFound' && error.code !== 27) throw error;
    }
    await payments.updateMany({}, { $unset: { referenceKey: '' } });
    await payments.createIndex(
      { method: 1, reference: 1 },
      { unique: true, name: LEGACY_PAYMENT_REFERENCE_INDEX },
    );
  },
};
