import 'reflect-metadata';
import mongoose from 'mongoose';
import { loadConfig } from './config';
import {
  importCatalogue,
  MongooseCatalogueImportRepository,
} from './modules/catalogue/catalogue-import';

async function main(): Promise<void> {
  const config = loadConfig();
  await mongoose.connect(config.MONGODB_URI);
  try {
    const directory = process.env.CATALOGUE_DIR ?? '/workspace/ops/catalogue';
    const result = await importCatalogue(directory, new MongooseCatalogueImportRepository());
    console.log(JSON.stringify({ level: 'info', message: 'catalogue_imported', ...result }));
  } finally {
    await mongoose.disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Catalogue import failed.');
  process.exitCode = 1;
});
