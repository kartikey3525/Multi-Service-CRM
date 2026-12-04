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
      fields.status.enum = ['draft', 'cancelled', 'submitted', 'assigned'];
      fields.assignedTo = { bsonType: 'objectId' };
      fields.slaStartedAt = { bsonType: 'date' };
    });
    await update(eventsDb(db), 'order_events', (fields) => {
      fields.event.enum = [
        'draft_created',
        'draft_cancelled',
        'status_link_issued',
        'draft_submitted',
        'order_assigned',
      ];
    });
  },
  async down(db) {
    const events = eventsDb(db);
    if (
      (await db.collection('orders').findOne({ status: 'assigned' })) ||
      (await events.collection('order_events').findOne({ event: 'order_assigned' }))
    )
      throw new Error('Cannot remove assignment support while assignments exist.');
    await update(db, 'orders', (fields) => {
      fields.status.enum = ['draft', 'cancelled', 'submitted'];
      delete fields.assignedTo;
      delete fields.slaStartedAt;
    });
    await update(events, 'order_events', (fields) => {
      fields.event.enum = [
        'draft_created',
        'draft_cancelled',
        'status_link_issued',
        'draft_submitted',
      ];
    });
  },
};
