async function update(db, name, edit) {
  const [collection] = await db.listCollections({ name }).toArray();
  const validator = collection?.options?.validator;
  if (!validator?.$jsonSchema?.properties) throw new Error(`Missing validator for ${name}`);
  edit(validator.$jsonSchema.properties);
  await db.command({
    collMod: name,
    validator,
    validationLevel: 'strict',
    validationAction: 'error',
  });
}

function eventsDb(db) {
  return db.client.db(process.env.MONGODB_IMMUTABLE_DATABASE || 'crm_immutable');
}

module.exports = {
  async up(db) {
    await update(db, 'orders', (fields) => {
      fields.status.enum = ['draft', 'cancelled', 'submitted', 'assigned', 'in_process', 'query'];
      fields.queryAt = { bsonType: 'date' };
      fields.queryDueAt = { bsonType: 'date' };
      fields.queryReason = { bsonType: 'string', maxLength: 300 };
      fields.slaPausedAt = { bsonType: 'date' };
    });
    await update(eventsDb(db), 'order_events', (fields) => {
      fields.event.enum = [
        'draft_created',
        'draft_cancelled',
        'status_link_issued',
        'draft_submitted',
        'order_assigned',
        'order_started',
        'order_query',
      ];
    });
  },
  async down(db) {
    if (
      (await db.collection('orders').findOne({ status: 'query' })) ||
      (await eventsDb(db).collection('order_events').findOne({ event: 'order_query' }))
    )
      throw new Error('Cannot remove query support while query records exist.');
    await update(db, 'orders', (fields) => {
      fields.status.enum = ['draft', 'cancelled', 'submitted', 'assigned', 'in_process'];
      delete fields.queryAt;
      delete fields.queryDueAt;
      delete fields.queryReason;
      delete fields.slaPausedAt;
    });
    await update(eventsDb(db), 'order_events', (fields) => {
      fields.event.enum = [
        'draft_created',
        'draft_cancelled',
        'status_link_issued',
        'draft_submitted',
        'order_assigned',
        'order_started',
      ];
    });
  },
};
