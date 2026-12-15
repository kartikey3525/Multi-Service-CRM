const collections = [
  [
    'crm_customers',
    [{ key: { partnerId: 1, createdAt: -1, _id: -1 }, name: 'crm_customers_partner_created' }],
  ],
  [
    'crm_customer_businesses',
    [
      {
        key: { customerId: 1, gstin: 1 },
        name: 'crm_customer_business_gstin_unique',
        unique: true,
      },
      { key: { partnerId: 1, customerId: 1 }, name: 'crm_customer_business_partner_customer' },
    ],
  ],
  [
    'crm_customer_notes',
    [
      {
        key: { customerId: 1, createdAt: -1, _id: -1 },
        name: 'crm_customer_notes_customer_created',
      },
    ],
  ],
];

async function ensureCollection(db, name) {
  const exists = await db.listCollections({ name }).toArray();
  if (!exists.length) await db.createCollection(name);
}

module.exports = {
  async up(db) {
    for (const [name, indexes] of collections) {
      await ensureCollection(db, name);
      for (const index of indexes) await db.collection(name).createIndex(index.key, index);
    }
  },
  async down(db) {
    for (const [name, indexes] of collections) {
      const exists = await db.listCollections({ name }).toArray();
      if (!exists.length) continue;
      for (const index of indexes) {
        try {
          await db.collection(name).dropIndex(index.name);
        } catch (error) {
          if (error?.codeName !== 'IndexNotFound') throw error;
        }
      }
    }
  },
};
