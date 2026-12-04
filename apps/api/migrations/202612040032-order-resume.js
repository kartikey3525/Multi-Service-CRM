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

const eventValues = [
  'draft_created',
  'draft_cancelled',
  'draft_submitted',
  'order_assigned',
  'order_started',
  'order_query',
  'order_resumed',
  'status_link_issued',
];

module.exports = {
  async up(db) {
    await update(db, 'orders', (fields) => {
      fields.slaResumedAt = { bsonType: 'date' };
    });
    await update(eventsDb(db), 'order_events', (fields) => {
      fields.event.enum = eventValues;
    });
  },

  async down(db) {
    const events = eventsDb(db).collection('order_events');
    if (await events.findOne({ event: 'order_resumed' })) {
      throw new Error('Cannot roll back order resume migration while order_resumed events exist.');
    }
    await update(db, 'orders', (fields) => {
      delete fields.slaResumedAt;
    });
    await update(eventsDb(db), 'order_events', (fields) => {
      fields.event.enum = eventValues.filter((value) => value !== 'order_resumed');
    });
  },
};
