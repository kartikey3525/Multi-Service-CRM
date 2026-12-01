import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { ClientSession } from 'mongoose';
import { Types } from 'mongoose';
import type { Actor } from '../../common/actor';
import {
  CatalogueServiceModel,
  ServiceCategoryModel,
  ServiceFormModel,
  type CatalogueServiceRecord,
  type ServiceCategoryRecord,
  type ServiceFormRecord,
  type ServiceFormVersionRecord,
} from './models';

const publicServiceFields =
  '_id key name category description basePricePaise gstRateBps requiredDocuments turnaroundHours active createdAt updatedAt';

/**
 * Catalogue collections are global configuration, not partner-owned records.
 * This repository therefore does not apply scopeToActor; every management
 * method repeats its permission check before any model access.
 */
@Injectable()
export class CatalogueRepository {
  async listPublicServices(page = 1, pageSize = 100) {
    const filter = { active: true, basePricePaise: { $ne: null } };
    const [items, total] = await Promise.all([
      CatalogueServiceModel.find(filter)
        .select(publicServiceFields)
        .sort({ category: 1, key: 1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean<CatalogueServiceRecord[]>(),
      CatalogueServiceModel.countDocuments(filter),
    ]);
    return { items, total };
  }

  async listPublicCategories(page = 1, pageSize = 100) {
    const filter = { active: true };
    const [items, total] = await Promise.all([
      ServiceCategoryModel.find(filter)
        .select('_id key name active sortOrder createdAt updatedAt')
        .sort({ sortOrder: 1, key: 1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean<ServiceCategoryRecord[]>(),
      ServiceCategoryModel.countDocuments(filter),
    ]);
    return { items, total };
  }

  async listForManagement(actor: Actor, page = 1, pageSize = 100) {
    requireAdmin(actor, Permission.servicesManage);
    const [items, total] = await Promise.all([
      CatalogueServiceModel.find({})
        .select(
          '_id key name category description basePricePaise costPaise gstRateBps requiredDocuments turnaroundHours active createdAt updatedAt',
        )
        .sort({ category: 1, key: 1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean<CatalogueServiceRecord[]>(),
      CatalogueServiceModel.countDocuments({}),
    ]);
    return { items, total };
  }

  async createService(actor: Actor, input: Record<string, unknown>, session: ClientSession) {
    requireAdmin(actor, Permission.servicesManage);
    await this.ensureCategory(actor, String(input.category), session);
    const [service] = await CatalogueServiceModel.create([input], { session });
    if (!service) throw new Error('Service creation returned no record.');
    return service.toObject() as CatalogueServiceRecord;
  }

  async updateService(
    actor: Actor,
    serviceId: string,
    patch: Record<string, unknown>,
    session: ClientSession,
  ) {
    requireAdmin(actor, Permission.servicesManage);
    if (typeof patch.category === 'string')
      await this.ensureCategory(actor, patch.category, session);
    return CatalogueServiceModel.findOneAndUpdate(
      { _id: new Types.ObjectId(serviceId) },
      { $set: patch },
      { session, returnDocument: 'after', runValidators: true },
    ).lean<CatalogueServiceRecord>();
  }

  findService(serviceId: string) {
    return CatalogueServiceModel.findById(serviceId)
      .select(
        '_id key name category description basePricePaise costPaise gstRateBps requiredDocuments turnaroundHours active createdAt updatedAt',
      )
      .lean<CatalogueServiceRecord>();
  }

  listFormsForManagement(actor: Actor, page = 1, pageSize = 100) {
    requireAdmin(actor, Permission.servicesRead);
    return this.listFormRows(page, pageSize);
  }

  async findFormForManagement(actor: Actor, serviceId: string) {
    requireAdmin(actor, Permission.servicesRead);
    const service = await CatalogueServiceModel.findById(serviceId)
      .select('_id key name category')
      .lean<Pick<CatalogueServiceRecord, '_id' | 'key' | 'name' | 'category'> | null>();
    if (!service) return null;
    const form = await ServiceFormModel.findOne({
      serviceId: service._id,
    }).lean<ServiceFormRecord>();
    return { service, form };
  }

  async findPublishedFormForPartner(actor: Actor, serviceId: string) {
    requirePartner(actor, Permission.servicesRead);
    const service = await CatalogueServiceModel.findOne({
      _id: serviceId,
      active: true,
      basePricePaise: { $ne: null },
    })
      .select('_id key name category')
      .lean<Pick<CatalogueServiceRecord, '_id' | 'key' | 'name' | 'category'> | null>();
    if (!service) return null;
    const form = await ServiceFormModel.findOne({
      serviceId: service._id,
    }).lean<ServiceFormRecord>();
    return { service, form };
  }

  async appendFormVersion(
    actor: Actor,
    serviceId: string,
    expectedVersion: number,
    fields: ServiceFormVersionRecord['fields'],
    session: ClientSession,
  ) {
    requireAdmin(actor, Permission.servicesManage);
    const service = await CatalogueServiceModel.findById(serviceId)
      .select('_id')
      .session(session)
      .lean();
    if (!service) return null;
    const version: ServiceFormVersionRecord = {
      version: expectedVersion + 1,
      fields,
      createdAt: new Date(),
    };
    const current = await ServiceFormModel.findOne({ serviceId: service._id })
      .session(session)
      .lean<ServiceFormRecord>();
    if (!current) {
      if (expectedVersion !== 0)
        throw new ConflictException('Service form changed; reload before saving.');
      try {
        const [created] = await ServiceFormModel.create(
          [{ serviceId: service._id, latestVersion: 1, versions: [version] }],
          { session },
        );
        if (!created) throw new Error('Form version insert returned no record.');
        return created.toObject() as ServiceFormRecord;
      } catch (error) {
        if (isDuplicateKey(error))
          throw new ConflictException('Service form changed; reload before saving.');
        throw error;
      }
    }
    if (current.latestVersion !== expectedVersion)
      throw new ConflictException('Service form changed; reload before saving.');
    const updated = await ServiceFormModel.findOneAndUpdate(
      { _id: current._id, latestVersion: expectedVersion },
      { $inc: { latestVersion: 1 }, $push: { versions: version } },
      { session, returnDocument: 'after', runValidators: true },
    ).lean<ServiceFormRecord>();
    if (!updated) throw new ConflictException('Service form changed; reload before saving.');
    return updated;
  }

  private async ensureCategory(actor: Actor, name: string, session: ClientSession): Promise<void> {
    requireAdmin(actor, Permission.servicesManage);
    const normalized = name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!normalized) throw new TypeError('Category name must contain letters or numbers.');
    await ServiceCategoryModel.updateOne(
      { key: normalized },
      { $setOnInsert: { key: normalized, name: name.trim(), active: true, sortOrder: 0 } },
      { upsert: true, session, runValidators: true },
    );
  }

  private async listFormRows(page: number, pageSize: number) {
    const [services, total] = await Promise.all([
      CatalogueServiceModel.find({})
        .select('_id key name category')
        .sort({ category: 1, key: 1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean<Array<Pick<CatalogueServiceRecord, '_id' | 'key' | 'name' | 'category'>>>(),
      CatalogueServiceModel.countDocuments({}),
    ]);
    if (!services.length) return { items: [], total };
    const forms = await ServiceFormModel.find({
      serviceId: { $in: services.map((service) => service._id) },
    })
      .select('serviceId latestVersion versions')
      .lean<ServiceFormRecord[]>();
    const byService = new Map(forms.map((form) => [String(form.serviceId), form]));
    const items = services.map((service) => {
      const form = byService.get(String(service._id));
      const latest = form?.versions.at(-1);
      return {
        serviceId: String(service._id),
        key: service.key,
        serviceName: service.name,
        category: service.category,
        version: latest?.version ?? 0,
        fields: latest?.fields ?? [],
        versionCount: form?.versions.length ?? 0,
      };
    });
    return { items, total };
  }
}

function requireAdmin(actor: Actor, permission: string): void {
  if (actor.kind !== 'admin' || !actor.permissions.has(permission))
    throw new ForbiddenException('Permission denied.');
}

function requirePartner(actor: Actor, permission: string): void {
  if (actor.kind !== 'partner' || !actor.permissions.has(permission))
    throw new ForbiddenException('Permission denied.');
}

function isDuplicateKey(error: unknown): error is { code: number } {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 11000);
}
