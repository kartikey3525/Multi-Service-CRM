import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { Permission } from '@franchise-crm/shared';
import type { ClientSession } from 'mongoose';
import { Types } from 'mongoose';
import type { Actor } from '../../common/actor';
import {
  CatalogueServiceModel,
  ServiceCategoryModel,
  ServiceFormModel,
  ServicePricingModel,
  type CatalogueServiceRecord,
  type ServiceCategoryRecord,
  type ServiceFormRecord,
  type ServiceFormVersionRecord,
  type ServicePricingRecord,
} from './models';

/**
 * Catalogue collections are global configuration, not partner-owned records.
 * This repository therefore does not apply scopeToActor; every management
 * method repeats its permission check before any model access.
 */
export function assertServiceActivationAllowed(needsReview: boolean): void {
  if (needsReview)
    throw new ConflictException('Owner-approved service terms (OA-03) are required.');
}

export interface NeedsReviewCatalogueRow {
  key: string;
  name: string;
  category: string;
  active: boolean;
  needsReview: boolean;
  priceConfigured: boolean;
  requiredDocuments: string[];
  turnaroundHours: number | null;
}

@Injectable()
export class CatalogueRepository {
  async listPublicServices(page = 1, pageSize = 100) {
    const now = new Date();
    const [result] = await CatalogueServiceModel.aggregate<{
      items: CatalogueServiceRecord[];
      total: Array<{ value: number }>;
    }>([
      { $match: { active: true, needsReview: { $ne: true } } },
      {
        $lookup: {
          from: 'service_pricing_settings',
          let: { serviceId: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ['$serviceId', '$$serviceId'] },
                pricingApproved: true,
                effectiveFrom: { $lte: now },
              },
            },
            { $sort: { effectiveFrom: -1, revision: -1 } },
            { $limit: 1 },
          ],
          as: 'approvedPricing',
        },
      },
      { $unwind: '$approvedPricing' },
      {
        $facet: {
          items: [
            { $sort: { category: 1, key: 1 } },
            { $skip: (page - 1) * pageSize },
            { $limit: pageSize },
            {
              $project: {
                _id: 1,
                key: 1,
                name: 1,
                category: 1,
                description: 1,
                active: 1,
                requiredDocuments: 1,
                turnaroundHours: 1,
                createdAt: 1,
                updatedAt: 1,
                basePricePaise: '$approvedPricing.pricePaise',
                gstRateBps: '$approvedPricing.gstRateBps',
              },
            },
          ],
          total: [{ $count: 'value' }],
        },
      },
    ]);
    return { items: result?.items ?? [], total: result?.total[0]?.value ?? 0 };
  }

  async getServicePricing(actor: Actor, serviceId: string) {
    requireAdmin(actor, Permission.servicesRead);
    const service = await CatalogueServiceModel.findById(serviceId).select('_id key name').lean();
    if (!service) return null;
    const pricing = await ServicePricingModel.findOne({ serviceId: service._id })
      .sort({ revision: -1 })
      .lean<ServicePricingRecord>();
    return { service, pricing };
  }

  async createPricingDraft(
    actor: Actor,
    serviceId: string,
    draft: Omit<
      ServicePricingRecord,
      | '_id'
      | 'serviceId'
      | 'revision'
      | 'pricingApproved'
      | 'approvedBy'
      | 'approvedAt'
      | 'approvedFormVersion'
      | 'formApprovedBy'
      | 'formApprovedAt'
      | 'createdBy'
      | 'createdAt'
      | 'updatedAt'
    >,
    session: ClientSession,
  ) {
    requireAdmin(actor, Permission.servicesManage);
    const service = await CatalogueServiceModel.findById(serviceId)
      .select('_id')
      .session(session)
      .lean();
    if (!service) return null;
    const current = await ServicePricingModel.findOne({ serviceId: service._id })
      .sort({ revision: -1 })
      .session(session)
      .lean();
    const record = {
      serviceId: service._id,
      revision: (current?.revision ?? 0) + 1,
      ...draft,
      pricingApproved: false,
      approvedBy: null,
      approvedAt: null,
      approvedFormVersion: null,
      formApprovedBy: null,
      formApprovedAt: null,
      createdBy: new Types.ObjectId(actor.userId),
    };
    const [created] = await ServicePricingModel.create([record], { session });
    if (!created) throw new Error('Pricing draft insert returned no document.');
    return created.toObject() as ServicePricingRecord;
  }

  async approvePricing(actor: Actor, serviceId: string, session: ClientSession) {
    requireAdmin(actor, Permission.settingsManage);
    const service = await CatalogueServiceModel.findById(serviceId)
      .select('_id')
      .session(session)
      .lean();
    if (!service) return null;
    const draft = await ServicePricingModel.findOne({
      serviceId: service._id,
      pricingApproved: false,
    })
      .sort({ revision: -1 })
      .session(session)
      .lean<ServicePricingRecord>();
    if (!draft) return null;
    return ServicePricingModel.findOneAndUpdate(
      { _id: draft._id, pricingApproved: false },
      {
        $set: {
          pricingApproved: true,
          approvedBy: new Types.ObjectId(actor.userId),
          approvedAt: new Date(),
        },
      },
      { session, returnDocument: 'after', runValidators: true },
    ).lean<ServicePricingRecord>();
  }

  async currentApprovedPricing(serviceId: Types.ObjectId, session?: ClientSession) {
    return ServicePricingModel.findOne({
      serviceId,
      pricingApproved: true,
      effectiveFrom: { $lte: new Date() },
    })
      .sort({ effectiveFrom: -1, revision: -1 })
      .session(session ?? null)
      .lean<ServicePricingRecord>();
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

  async listNeedsReview(actor: Actor, page = 1, pageSize = 100) {
    requireAdmin(actor, Permission.servicesManage);
    const [items, total] = await Promise.all([
      CatalogueServiceModel.find({ needsReview: true })
        .select(
          'key name category active needsReview basePricePaise requiredDocuments turnaroundHours',
        )
        .sort({ category: 1, key: 1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean<CatalogueServiceRecord[]>(),
      CatalogueServiceModel.countDocuments({ needsReview: true }),
    ]);
    return {
      items: items.map<NeedsReviewCatalogueRow>((service) => ({
        key: service.key,
        name: service.name,
        category: service.category,
        active: service.active,
        needsReview: service.needsReview,
        priceConfigured: service.basePricePaise !== null,
        requiredDocuments: service.requiredDocuments ?? [],
        turnaroundHours: service.turnaroundHours ?? null,
      })),
      total,
    };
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
    if (patch.active === true) {
      const current = await CatalogueServiceModel.findById(serviceId)
        .select('needsReview')
        .session(session)
        .lean<Pick<CatalogueServiceRecord, 'needsReview'> | null>();
      if (current) assertServiceActivationAllowed(current.needsReview);
    }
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
      needsReview: { $ne: true },
    })
      .select('_id key name category')
      .lean<Pick<CatalogueServiceRecord, '_id' | 'key' | 'name' | 'category'> | null>();
    if (!service) return null;
    const pricing = await this.currentApprovedPricing(service._id);
    if (!pricing?.approvedFormVersion) return null;
    const form = await ServiceFormModel.findOne({
      serviceId: service._id,
    }).lean<ServiceFormRecord>();
    const approved = form?.versions.find(
      (version) => version.version === pricing.approvedFormVersion,
    );
    return approved
      ? { service, form: { latestVersion: approved.version, versions: [approved] } }
      : null;
  }

  async findOrderableServiceForm(serviceId: string, formVersion: number, session?: ClientSession) {
    const service = await CatalogueServiceModel.findOne({
      _id: serviceId,
      active: true,
      needsReview: { $ne: true },
    })
      .select('_id key name category requiredDocuments')
      .session(session ?? null)
      .lean();
    if (!service) return null;
    const pricing = await this.currentApprovedPricing(service._id, session);
    if (!pricing || pricing.approvedFormVersion !== formVersion) return null;
    const form = await ServiceFormModel.findOne({ serviceId: service._id })
      .session(session ?? null)
      .lean<ServiceFormRecord>();
    const version = form?.versions.find((entry) => entry.version === formVersion);
    return version ? { service, pricing, version } : null;
  }

  async approveFormVersion(
    actor: Actor,
    serviceId: string,
    version: number,
    session: ClientSession,
  ) {
    requireAdmin(actor, Permission.settingsManage);
    const service = await CatalogueServiceModel.findById(serviceId)
      .select('_id')
      .session(session)
      .lean();
    if (!service) return null;
    const form = await ServiceFormModel.findOne({ serviceId: service._id })
      .session(session)
      .lean<ServiceFormRecord>();
    if (!form?.versions.some((entry) => entry.version === version)) return null;
    const pricing = await ServicePricingModel.findOne({
      serviceId: service._id,
      pricingApproved: true,
      effectiveFrom: { $lte: new Date() },
    })
      .sort({ effectiveFrom: -1, revision: -1 })
      .session(session)
      .lean<ServicePricingRecord>();
    if (!pricing) return null;
    return ServicePricingModel.findOneAndUpdate(
      { _id: pricing._id },
      {
        $set: {
          approvedFormVersion: version,
          formApprovedBy: new Types.ObjectId(actor.userId),
          formApprovedAt: new Date(),
        },
      },
      { session, returnDocument: 'after', runValidators: true },
    ).lean<ServicePricingRecord>();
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
