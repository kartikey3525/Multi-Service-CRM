import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

type Migration = {
  up(db: {
    createCollection(name: string, options: unknown): Promise<void>;
    collection(name: string): {
      createIndex(keys: unknown, options: { name: string }): Promise<void>;
    };
  }): Promise<void>;
  down(db: {
    collection(name: string): { dropIndex(name: string): Promise<void> };
    command(command: unknown): Promise<void>;
  }): Promise<void>;
};

const migration = createRequire(__filename)(
  '../migrations/202612010023-service-catalogue.js',
) as Migration;

test('catalogue migration validates collections and creates stable unique indexes', async () => {
  const collections: Array<{
    name: string;
    options: {
      validator?: { $jsonSchema?: { properties?: Record<string, { multipleOf?: number }> } };
    };
  }> = [];
  const indexes: Array<{ collection: string; keys: unknown; name: string }> = [];
  await migration.up({
    createCollection: async (name, options) => {
      collections.push({ name, options: options as (typeof collections)[number]['options'] });
    },
    collection: (name) => ({
      createIndex: async (keys, options) => {
        indexes.push({ collection: name, keys, name: options.name });
      },
    }),
  });
  assert.deepEqual(
    collections.map((item) => item.name),
    ['service_categories', 'services', 'form_versions'],
  );
  const serviceValidator = collections.find((item) => item.name === 'services')?.options.validator
    ?.$jsonSchema;
  assert.equal(serviceValidator?.properties?.basePricePaise?.multipleOf, 1);
  assert.equal(serviceValidator?.properties?.costPaise?.multipleOf, 1);
  assert.equal(
    indexes.find((item) => item.name === 'services_key_unique')?.name,
    'services_key_unique',
  );
  assert.deepEqual(indexes.find((item) => item.name === 'form_versions_service_unique')?.keys, {
    serviceId: 1,
  });
});

test('catalogue migration rollback removes only named indexes and keeps collection records', async () => {
  const dropped: Array<{ collection: string; name: string }> = [];
  const commands: unknown[] = [];
  await migration.down({
    collection: (collection) => ({
      dropIndex: async (name) => {
        dropped.push({ collection, name });
      },
    }),
    command: async (command) => {
      commands.push(command);
    },
  });
  assert.equal(dropped.length, 5);
  assert.equal(commands.length, 3);
  assert.ok(commands.every((command) => Object.keys(command as object).includes('collMod')));
});
