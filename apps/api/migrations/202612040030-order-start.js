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

async function setTransition(db, enabled) {
  await update(db, 'orders', (fields) => {
    fields.status.enum = [
      'draft',
      'cancelled',
      'submitted',
      'assigned',
      ...(enabled ? ['in_process'] : []),
    ];
  });
  await update(eventsDb(db), 'order_events', (fields) => {
    fields.event.enum = [
      'draft_created',
      'draft_cancelled',
      'status_link_issued',
      'draft_submitted',
      'order_assigned',
      ...(enabled ? ['order_started'] : []),
    ];
  });
}

module.exports = {
  async up(db) {
    await setTransition(db, true);
  },
  async down(db) {
    if (
      (await db.collection('orders').findOne({ status: 'in_process' })) ||
      (await eventsDb(db).collection('order_events').findOne({ event: 'order_started' }))
    )
      throw new Error('Cannot remove work start support while start records exist.');
    await setTransition(db, false);
  },
};
