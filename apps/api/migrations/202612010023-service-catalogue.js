const validators = {
  service_categories: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['key', 'name', 'active', 'sortOrder', 'createdAt', 'updatedAt'],
      properties: {
        key: { bsonType: 'string', pattern: '^[a-z][a-z0-9_]{1,39}$' },
        name: { bsonType: 'string', minLength: 2, maxLength: 120 },
        active: { bsonType: 'bool' },
        sortOrder: {
          bsonType: ['int', 'long', 'double'],
          minimum: 0,
          maximum: Number.MAX_SAFE_INTEGER,
          multipleOf: 1,
        },
        createdAt: { bsonType: 'date' },
        updatedAt: { bsonType: 'date' },
      },
    },
  },
  services: {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'key',
        'name',
        'category',
        'description',
        'gstRateBps',
        'requiredDocuments',
        'active',
        'createdAt',
        'updatedAt',
      ],
      properties: {
        key: { bsonType: 'string', pattern: '^[a-z][a-z0-9_]{1,39}$' },
        name: { bsonType: 'string', minLength: 2, maxLength: 120 },
        category: { bsonType: 'string', minLength: 2, maxLength: 120 },
        description: { bsonType: 'string', maxLength: 1000 },
        basePricePaise: {
          bsonType: ['int', 'long', 'double', 'null'],
          minimum: 0,
          maximum: Number.MAX_SAFE_INTEGER,
          multipleOf: 1,
        },
        costPaise: {
          bsonType: ['int', 'long', 'double', 'null'],
          minimum: 0,
          maximum: Number.MAX_SAFE_INTEGER,
          multipleOf: 1,
        },
        gstRateBps: {
          bsonType: ['int', 'long', 'double'],
          minimum: 0,
          maximum: 10000,
          multipleOf: 1,
        },
        requiredDocuments: {
          bsonType: 'array',
          maxItems: 30,
          items: { bsonType: 'string', minLength: 1, maxLength: 120 },
        },
        turnaroundHours: {
          bsonType: ['int', 'long', 'double', 'null'],
          minimum: 1,
          maximum: 8760,
          multipleOf: 1,
        },
        active: { bsonType: 'bool' },
        createdAt: { bsonType: 'date' },
        updatedAt: { bsonType: 'date' },
      },
    },
  },
  form_versions: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['serviceId', 'latestVersion', 'versions', 'createdAt', 'updatedAt'],
      properties: {
        serviceId: { bsonType: 'objectId' },
        latestVersion: {
          bsonType: ['int', 'long', 'double'],
          minimum: 1,
          maximum: Number.MAX_SAFE_INTEGER,
          multipleOf: 1,
        },
        versions: {
          bsonType: 'array',
          minItems: 1,
          items: {
            bsonType: 'object',
            required: ['version', 'fields', 'createdAt'],
            properties: {
              version: {
                bsonType: ['int', 'long', 'double'],
                minimum: 1,
                maximum: Number.MAX_SAFE_INTEGER,
                multipleOf: 1,
              },
              createdAt: { bsonType: 'date' },
              fields: {
                bsonType: 'array',
                minItems: 1,
                maxItems: 40,
                items: {
                  bsonType: 'object',
                  required: ['key', 'label', 'type', 'required'],
                  properties: {
                    key: { bsonType: 'string', pattern: '^[a-z][a-zA-Z0-9_]{0,39}$' },
                    label: { bsonType: 'string', minLength: 1, maxLength: 120 },
                    type: {
                      enum: [
                        'text',
                        'textarea',
                        'number',
                        'email',
                        'phone',
                        'date',
                        'select',
                        'checkbox',
                      ],
                    },
                    required: { bsonType: 'bool' },
                    options: {
                      bsonType: 'array',
                      maxItems: 50,
                      items: { bsonType: 'string', minLength: 1, maxLength: 120 },
                    },
                  },
                },
              },
            },
          },
        },
        createdAt: { bsonType: 'date' },
        updatedAt: { bsonType: 'date' },
      },
    },
  },
};

const indexDefinitions = {
  service_categories: [
    [{ key: 1 }, { unique: true, name: 'service_categories_key_unique' }],
    [{ active: 1, sortOrder: 1, key: 1 }, { name: 'service_categories_public_order' }],
  ],
  services: [
    [{ key: 1 }, { unique: true, name: 'services_key_unique' }],
    [{ active: 1, category: 1, key: 1 }, { name: 'services_public_catalogue' }],
  ],
  form_versions: [[{ serviceId: 1 }, { unique: true, name: 'form_versions_service_unique' }]],
};

module.exports = {
  async up(db) {
    for (const [name, validator] of Object.entries(validators)) {
      try {
        await db.createCollection(name, {
          validator,
          validationLevel: 'strict',
          validationAction: 'error',
        });
      } catch (error) {
        if (error.codeName !== 'NamespaceExists' && error.code !== 48) throw error;
        await db.command({
          collMod: name,
          validator,
          validationLevel: 'strict',
          validationAction: 'error',
        });
      }
      for (const [keys, options] of indexDefinitions[name])
        await db.collection(name).createIndex(keys, options);
    }
  },

  async down(db) {
    for (const [name, definitions] of Object.entries(indexDefinitions)) {
      for (const [, options] of definitions) {
        await db
          .collection(name)
          .dropIndex(options.name)
          .catch((error) => {
            if (error.codeName !== 'IndexNotFound' && error.code !== 27) throw error;
          });
      }
      await db.command({ collMod: name, validator: {} });
    }
  },
};
