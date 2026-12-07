async function extend(db, name, edit) {
  const [collection] = await db.listCollections({ name }).toArray();
  const validator = collection?.options?.validator;
  if (!validator?.$jsonSchema?.properties) return;
  edit(validator.$jsonSchema.properties, validator.$jsonSchema);
  await db.command({
    collMod: name,
    validator,
    validationLevel: 'strict',
    validationAction: 'error',
  });
}

module.exports = {
  async up(db) {
    await extend(db, 'orders', (fields) => {
      fields.status.enum = [
        'draft',
        'cancelled',
        'submitted',
        'assigned',
        'in_process',
        'query',
        'completed',
      ];
      fields.completedAt = { bsonType: 'date' };
      fields.approvedAt = { bsonType: 'date' };
      fields.totalPaise = {
        bsonType: ['null', 'int', 'long', 'double'],
        minimum: 0,
        multipleOf: 1,
      };
    });
    await extend(
      db.client.db(process.env.MONGODB_IMMUTABLE_DATABASE || 'crm_immutable'),
      'order_events',
      (fields) => {
        fields.event.enum = [
          'draft_created',
          'draft_cancelled',
          'status_link_issued',
          'draft_submitted',
          'order_assigned',
          'order_started',
          'order_query',
          'order_resumed',
          'order_completed',
        ];
      },
    );
  },
  async down() {},
};
