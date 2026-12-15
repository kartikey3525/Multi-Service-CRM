import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import {
  importCatalogue,
  type CatalogueImportRepository,
  type CatalogueImportState,
} from '../src/modules/catalogue/catalogue-import';

const validDocument = `
key: sample_service
name: Sample service
category:
  key: sample_category
  name: Sample category
  sortOrder: 10
description: Clearly marked test fixture
requiredDocuments:
  - identity
turnaroundHours: 48
pricePaise: 12345
gstRateBps: 1800
form:
  fields:
    - key: customer_name
      label: Customer name
      type: text
      required: true
`;

class MemoryImportRepository implements CatalogueImportRepository {
  readonly state: CatalogueImportState = { categories: [], services: [], forms: [], pricing: [] };
  applyCalls = 0;
  orderSnapshots = [{ serviceKey: 'sample_service', formVersion: 1 }];

  async apply(documents: CatalogueImportState): Promise<number> {
    this.applyCalls++;
    const before = JSON.stringify(this.state);
    const next = JSON.stringify(documents);
    if (before === next) return 0;
    this.state.categories = documents.categories.map((item) => ({ ...item }));
    this.state.services = documents.services.map((item) => ({ ...item }));
    this.state.forms = documents.forms.map((item) => {
      const previous = this.state.forms.find((form) => form.serviceKey === item.serviceKey);
      return {
        ...item,
        version:
          previous && JSON.stringify(previous.fields) !== JSON.stringify(item.fields)
            ? previous.version + 1
            : (previous?.version ?? item.version),
        fields: item.fields.map((field) => ({ ...field })),
      };
    });
    this.state.pricing = documents.pricing.map((item) => ({ ...item }));
    return before === next ? 0 : 1;
  }
}

async function fixtureDirectory(contents: string): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'catalogue-import-'));
  await writeFile(join(directory, 'sample.yaml'), contents, 'utf8');
  return directory;
}

test('imports every catalogue field and keeps newly imported services inactive', async () => {
  const repository = new MemoryImportRepository();
  const directory = await fixtureDirectory(validDocument);

  const result = await importCatalogue(directory, repository);

  assert.equal(result.files, 1);
  assert.equal(result.changed, 1);
  assert.equal(repository.applyCalls, 1);
  assert.deepEqual(repository.state.categories[0]!, {
    key: 'sample_category',
    name: 'Sample category',
    sortOrder: 10,
    active: true,
  });
  assert.deepEqual(repository.state.services[0]!, {
    key: 'sample_service',
    name: 'Sample service',
    category: 'sample_category',
    description: 'Clearly marked test fixture',
    requiredDocuments: ['identity'],
    turnaroundHours: 48,
    gstRateBps: 1800,
    active: false,
    needsReview: true,
  });
  assert.equal(repository.state.pricing[0]!.pricePaise, 12345);
  assert.equal(repository.state.pricing[0]!.gstRateBps, 1800);
  assert.equal(repository.state.forms[0]!.version, 1);
  assert.equal(repository.state.forms[0]!.published, false);
});

test('invalid files name the file and field and perform no writes', async () => {
  const repository = new MemoryImportRepository();
  const directory = await fixtureDirectory(
    validDocument.replace('pricePaise: 12345', 'pricePaise: 12.5'),
  );

  await assert.rejects(importCatalogue(directory, repository), /sample\.yaml.*pricePaise/i);
  assert.equal(repository.applyCalls, 0);
});

test('synthetic GST fixture is outside the release catalogue directory', async () => {
  const fixture = join(dirname(__filename), 'fixtures/synthetic-gst-registration.yaml');
  const releaseFiles = await readdir(join(process.cwd(), '../../ops/catalogue'));
  assert.equal(releaseFiles.includes('synthetic-gst-registration.yaml'), false);
  assert.match(await readFile(fixture, 'utf8'), /SYNTHETIC M6-02 fixture/);
});

test('synthetic salaried ITR fixture imports fail-closed and idempotently', async () => {
  const fixture = join(dirname(__filename), 'fixtures/synthetic-salaried-itr.yaml');
  const repository = new MemoryImportRepository();
  const directory = await fixtureDirectory(await readFile(fixture, 'utf8'));
  const first = await importCatalogue(directory, repository);
  const second = await importCatalogue(directory, repository);

  assert.equal(first.changed, 1);
  assert.equal(second.changed, 0);
  assert.equal(repository.state.services[0]!.active, false);
  assert.equal(repository.state.services[0]!.needsReview, true);
  assert.equal(repository.state.forms[0]!.published, false);
});

test('synthetic Udyam fixture imports fail-closed and idempotently', async () => {
  const fixture = join(dirname(__filename), 'fixtures/synthetic-udyam-registration.yaml');
  const repository = new MemoryImportRepository();
  const directory = await fixtureDirectory(await readFile(fixture, 'utf8'));
  const first = await importCatalogue(directory, repository);
  const second = await importCatalogue(directory, repository);

  assert.equal(first.changed, 1);
  assert.equal(second.changed, 0);
  assert.equal(repository.state.services[0]!.active, false);
  assert.equal(repository.state.services[0]!.needsReview, true);
  assert.equal(repository.state.forms[0]!.published, false);
});

test('synthetic monthly accounting fixture imports fail-closed and idempotently', async () => {
  const fixture = join(dirname(__filename), 'fixtures/synthetic-monthly-accounting.yaml');
  const repository = new MemoryImportRepository();
  const directory = await fixtureDirectory(await readFile(fixture, 'utf8'));
  const first = await importCatalogue(directory, repository);
  const second = await importCatalogue(directory, repository);

  assert.equal(first.changed, 1);
  assert.equal(second.changed, 0);
  assert.equal(repository.state.services[0]!.active, false);
  assert.equal(repository.state.services[0]!.needsReview, true);
  assert.equal(repository.state.forms[0]!.published, false);
});

test('synthetic one-page website fixture imports fail-closed and idempotently', async () => {
  const fixture = join(dirname(__filename), 'fixtures/synthetic-one-page-website.yaml');
  const repository = new MemoryImportRepository();
  const directory = await fixtureDirectory(await readFile(fixture, 'utf8'));
  const first = await importCatalogue(directory, repository);
  const second = await importCatalogue(directory, repository);

  assert.equal(first.changed, 1);
  assert.equal(second.changed, 0);
  assert.equal(repository.state.services[0]!.active, false);
  assert.equal(repository.state.services[0]!.needsReview, true);
  assert.equal(repository.state.forms[0]!.published, false);
});

test('unchanged imports are idempotent and changed forms append one version', async () => {
  const repository = new MemoryImportRepository();
  const directory = await fixtureDirectory(validDocument);

  const first = await importCatalogue(directory, repository);
  const second = await importCatalogue(directory, repository);
  assert.equal(first.changed, 1);
  assert.equal(second.changed, 0);
  assert.equal(repository.state.forms[0]!.version, 1);
  assert.deepEqual(repository.orderSnapshots, [{ serviceKey: 'sample_service', formVersion: 1 }]);

  await writeFile(
    join(directory, 'sample.yaml'),
    validDocument.replace('Customer name', 'Updated customer name'),
    'utf8',
  );
  const third = await importCatalogue(directory, repository);
  assert.equal(third.changed, 1);
  assert.equal(repository.state.forms[0]!.version, 2);
  assert.equal(repository.state.services[0]!.active, false);
  assert.deepEqual(repository.orderSnapshots, [{ serviceKey: 'sample_service', formVersion: 1 }]);
});
