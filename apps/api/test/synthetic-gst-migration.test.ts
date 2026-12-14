import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const migration = createRequire(__filename)(
  '../migrations/202612140034-synthetic-gst-review.js',
) as {
  up(db: {
    collection(name: string): { updateMany(filter: unknown, update: unknown): Promise<void> };
    listCollections(filter: unknown): {
      toArray(): Promise<Array<{ options: { validator: unknown } }>>;
    };
    command(command: { collMod: string }): Promise<void>;
  }): Promise<void>;
};

test('synthetic GST review migration defaults services and forms to fail-closed metadata', async () => {
  const updates: Array<{ collection: string; filter: unknown; update: unknown }> = [];
  const commands: Array<{ collMod: string }> = [];
  const validators = {
    services: { $jsonSchema: { properties: {} } },
    form_versions: {
      $jsonSchema: { properties: { versions: { items: { properties: {} } } } },
    },
  };
  await migration.up({
    collection: (name) => ({
      updateMany: async (filter, update) => {
        updates.push({ collection: name, filter, update });
      },
    }),
    listCollections: (filter: { name: 'services' | 'form_versions' }) => ({
      toArray: async () => [{ options: { validator: validators[filter.name] } }],
    }),
    command: async (command) => {
      commands.push(command);
    },
  });
  assert.equal(updates.length, 2);
  assert.equal(
    (validators.services.$jsonSchema.properties as Record<string, unknown>).needsReview !==
      undefined,
    true,
  );
  assert.equal(
    (
      validators.form_versions.$jsonSchema.properties.versions.items.properties as Record<
        string,
        unknown
      >
    ).published !== undefined,
    true,
  );
  assert.deepEqual(
    commands.map((command) => command.collMod),
    ['services', 'form_versions'],
  );
});
