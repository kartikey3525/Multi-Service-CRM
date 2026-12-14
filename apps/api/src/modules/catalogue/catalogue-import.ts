import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import mongoose, { Types } from 'mongoose';
import { parse as parseYaml } from 'yaml';
import {
  CatalogueImportDocumentSchema,
  type CatalogueImportDocument,
  type ServiceFormField,
} from '@franchise-crm/shared';
import {
  CatalogueServiceModel,
  ServiceCategoryModel,
  ServiceFormModel,
  ServicePricingModel,
} from './models';

export type CatalogueImportState = {
  categories: Array<{ key: string; name: string; sortOrder: number; active: boolean }>;
  services: Array<{
    key: string;
    name: string;
    category: string;
    description: string;
    requiredDocuments: string[];
    turnaroundHours: number | null;
    gstRateBps: number;
    active: boolean;
    needsReview: boolean;
  }>;
  forms: Array<{
    serviceKey: string;
    version: number;
    fields: ServiceFormField[];
    published: boolean;
  }>;
  pricing: Array<{ serviceKey: string; pricePaise: number; gstRateBps: number }>;
};

export interface CatalogueImportRepository {
  apply(documents: CatalogueImportState): Promise<number>;
}

export type CatalogueImportResult = { files: number; changed: number };

function formatValidationError(fileName: string, error: unknown): Error {
  if (error && typeof error === 'object' && 'issues' in error) {
    const issues = (error as { issues: Array<{ path: PropertyKey[]; message: string }> }).issues;
    const details = issues
      .map((issue) => `${issue.path.join('.') || '(document)'}: ${issue.message}`)
      .join('; ');
    return new Error(`${fileName}: ${details}`);
  }
  return new Error(
    `${fileName}: invalid YAML (${error instanceof Error ? error.message : 'unknown error'})`,
  );
}

function parseDocument(fileName: string, source: string): CatalogueImportDocument {
  try {
    return CatalogueImportDocumentSchema.parse(parseYaml(source));
  } catch (error) {
    throw formatValidationError(fileName, error);
  }
}

function buildState(documents: CatalogueImportDocument[]): CatalogueImportState {
  const categories = new Map<string, CatalogueImportState['categories'][number]>();
  const services: CatalogueImportState['services'] = [];
  const forms: CatalogueImportState['forms'] = [];
  const pricing: CatalogueImportState['pricing'] = [];
  for (const document of documents) {
    if (categories.has(document.category.key)) {
      const existing = categories.get(document.category.key);
      if (
        existing?.name !== document.category.name ||
        existing.sortOrder !== document.category.sortOrder
      ) {
        throw new Error(
          `duplicate category ${document.category.key}: definitions differ between files`,
        );
      }
    } else {
      categories.set(document.category.key, {
        key: document.category.key,
        name: document.category.name,
        sortOrder: document.category.sortOrder,
        active: true,
      });
    }
    if (services.some((service) => service.key === document.key)) {
      throw new Error(`duplicate service key ${document.key}`);
    }
    services.push({
      key: document.key,
      name: document.name,
      category: document.category.key,
      description: document.description,
      requiredDocuments: document.requiredDocuments,
      turnaroundHours: document.turnaroundHours,
      gstRateBps: document.gstRateBps,
      active: false,
      needsReview: true,
    });
    forms.push({
      serviceKey: document.key,
      version: 1,
      fields: document.form.fields,
      published: false,
    });
    pricing.push({
      serviceKey: document.key,
      pricePaise: document.pricePaise,
      gstRateBps: document.gstRateBps,
    });
  }
  return { categories: [...categories.values()], services, forms, pricing };
}

export async function importCatalogue(
  directory: string,
  repository: CatalogueImportRepository,
): Promise<CatalogueImportResult> {
  const files = (await readdir(directory))
    .filter((file) => file.endsWith('.yaml') || file.endsWith('.yml'))
    .sort();
  if (files.length === 0) throw new Error(`No catalogue YAML files found in ${directory}.`);
  const documents = [];
  for (const file of files) {
    const fileName = join(directory, file);
    documents.push(parseDocument(file, await readFile(fileName, 'utf8')));
  }
  return { files: files.length, changed: await repository.apply(buildState(documents)) };
}

const IMPORT_ACTOR_ID = new Types.ObjectId('000000000000000000000001');

export class MongooseCatalogueImportRepository implements CatalogueImportRepository {
  async apply(documents: CatalogueImportState): Promise<number> {
    const session = await mongoose.startSession();
    let changed = 0;
    try {
      await session.withTransaction(async () => {
        for (const category of documents.categories) {
          const existing = await ServiceCategoryModel.findOne({ key: category.key })
            .session(session)
            .lean();
          if (!existing) {
            await ServiceCategoryModel.create([category], { session });
            changed++;
          } else if (existing.name !== category.name || existing.sortOrder !== category.sortOrder) {
            await ServiceCategoryModel.updateOne(
              { _id: existing._id },
              { $set: { name: category.name, sortOrder: category.sortOrder } },
              { session, runValidators: true },
            );
            changed++;
          }
        }
        for (const service of documents.services) {
          let existing = await CatalogueServiceModel.findOne({ key: service.key })
            .session(session)
            .lean();
          if (!existing) {
            const [created] = await CatalogueServiceModel.create(
              [{ ...service, basePricePaise: null, costPaise: null }],
              { session },
            );
            if (!created) throw new Error(`service ${service.key} was not persisted`);
            existing = created.toObject();
            changed++;
          } else {
            const update = {
              name: service.name,
              category: service.category,
              description: service.description,
              requiredDocuments: service.requiredDocuments,
              turnaroundHours: service.turnaroundHours,
              gstRateBps: service.gstRateBps,
              needsReview: true,
            };
            const differs =
              existing.name !== update.name ||
              existing.category !== update.category ||
              existing.description !== update.description ||
              JSON.stringify(existing.requiredDocuments) !==
                JSON.stringify(update.requiredDocuments) ||
              existing.turnaroundHours !== update.turnaroundHours ||
              existing.gstRateBps !== update.gstRateBps;
            if (differs) {
              await CatalogueServiceModel.updateOne(
                { _id: existing._id },
                { $set: update },
                { session },
              );
              changed++;
            }
          }
          if (!existing) throw new Error(`service ${service.key} was not persisted`);
          const sourcePricing = documents.pricing.find((item) => item.serviceKey === service.key);
          if (sourcePricing) {
            const currentPricing = await ServicePricingModel.findOne({ serviceId: existing._id })
              .sort({ revision: -1 })
              .session(session)
              .lean();
            if (
              !currentPricing ||
              currentPricing.pricePaise !== sourcePricing.pricePaise ||
              currentPricing.gstRateBps !== sourcePricing.gstRateBps
            ) {
              await ServicePricingModel.create(
                [
                  {
                    serviceId: existing._id,
                    revision: (currentPricing?.revision ?? 0) + 1,
                    pricePaise: sourcePricing.pricePaise,
                    gstRateBps: sourcePricing.gstRateBps,
                    taxTreatmentCode: 'IMPORT_SAMPLE',
                    effectiveFrom: new Date(),
                    pricingApproved: false,
                    approvedBy: null,
                    approvedAt: null,
                    approvedFormVersion: null,
                    formApprovedBy: null,
                    formApprovedAt: null,
                    createdBy: IMPORT_ACTOR_ID,
                  },
                ],
                { session },
              );
              changed++;
            }
          }
          const sourceForm = documents.forms.find((item) => item.serviceKey === service.key);
          if (sourceForm) {
            const form = await ServiceFormModel.findOne({ serviceId: existing._id }).session(
              session,
            );
            const current = form?.versions.at(-1);
            const same =
              current && JSON.stringify(current.fields) === JSON.stringify(sourceForm.fields);
            if (!form) {
              await ServiceFormModel.create(
                [
                  {
                    serviceId: existing._id,
                    latestVersion: 1,
                    versions: [
                      {
                        version: 1,
                        fields: sourceForm.fields,
                        published: false,
                        createdAt: new Date(),
                      },
                    ],
                  },
                ],
                { session },
              );
              changed++;
            } else if (!same) {
              const version = form.latestVersion + 1;
              await ServiceFormModel.updateOne(
                { _id: form._id },
                {
                  $set: { latestVersion: version },
                  $push: {
                    versions: {
                      version,
                      fields: sourceForm.fields,
                      published: false,
                      createdAt: new Date(),
                    },
                  },
                },
                { session, runValidators: true },
              );
              changed++;
            }
          }
        }
      });
    } finally {
      await session.endSession();
    }
    return changed;
  }
}
