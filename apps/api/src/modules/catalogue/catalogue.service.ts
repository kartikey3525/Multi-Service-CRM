import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Money,
  ServiceFormResponseSchema,
  ServiceFormSaveSchema,
  ServiceManagementInputSchema,
  ServiceManagementPatchSchema,
  ServiceManagementRecordSchema,
  ServicePricingDraftSchema,
  ServiceSchema,
} from '@franchise-crm/shared';
import mongoose from 'mongoose';
import type { Request } from 'express';
import type { Actor } from '../../common/actor';
import { AuditService } from '../identity/audit.service';
import { CatalogueRepository, type NeedsReviewCatalogueRow } from './catalogue.repository';
import type { CatalogueServiceRecord } from './models';

@Injectable()
export class CatalogueService {
  constructor(
    @Inject(CatalogueRepository) private readonly catalogue: CatalogueRepository,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async publicServices(pageValue?: string, pageSizeValue?: string) {
    const { page, pageSize } = pagination(pageValue, pageSizeValue);
    const result = await this.catalogue.listPublicServices(page, pageSize);
    return {
      items: result.items.map((service) => ServiceSchema.parse(toPublicService(service))),
      total: result.total,
      page,
      pageSize,
    };
  }

  async categories(pageValue?: string, pageSizeValue?: string) {
    const { page, pageSize } = pagination(pageValue, pageSizeValue);
    const result = await this.catalogue.listPublicCategories(page, pageSize);
    return { ...result, page, pageSize };
  }

  async adminServices(actor: Actor, pageValue?: string, pageSizeValue?: string) {
    const { page, pageSize } = pagination(pageValue, pageSizeValue);
    const result = await this.catalogue.listForManagement(actor, page, pageSize);
    return {
      items: result.items.map((service) =>
        ServiceManagementRecordSchema.parse(toManagementService(service)),
      ),
      total: result.total,
      page,
      pageSize,
    };
  }

  async needsReviewReport(actor: Actor, pageValue?: string, pageSizeValue?: string) {
    const { page, pageSize } = pagination(pageValue, pageSizeValue);
    const result = await this.catalogue.listNeedsReview(actor, page, pageSize);
    return {
      items: result.items.map((row: NeedsReviewCatalogueRow) => ({
        key: row.key,
        name: row.name,
        category: row.category,
        active: row.active,
        needsReview: row.needsReview,
        priceConfigured: row.priceConfigured,
        requiredDocuments: row.requiredDocuments,
        turnaroundHours: row.turnaroundHours,
      })),
      total: result.total,
      page,
      pageSize,
    };
  }

  async servicePricing(actor: Actor, serviceId: string) {
    if (!mongoose.Types.ObjectId.isValid(serviceId))
      throw new BadRequestException('Service ID is invalid.');
    const result = await this.catalogue.getServicePricing(actor, serviceId);
    if (!result) throw new NotFoundException('Service not found.');
    return {
      service: result.service,
      ...(result.pricing
        ? serializePricing(result.pricing)
        : {
            pricingApproved: false,
            approvedBy: null,
            approvedAt: null,
            revision: 0,
          }),
    };
  }

  async saveServicePricing(actor: Actor, request: Request, serviceId: string, body: unknown) {
    if (!mongoose.Types.ObjectId.isValid(serviceId))
      throw new BadRequestException('Service ID is invalid.');
    const parsed = ServicePricingDraftSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Service pricing details are invalid.');
    return this.withSession(async (session) => {
      const before = await this.catalogue.getServicePricing(actor, serviceId);
      if (!before) throw new NotFoundException('Service not found.');
      let draft;
      try {
        draft = await this.catalogue.createPricingDraft(
          actor,
          serviceId,
          {
            pricePaise: Money.fromPaise(parsed.data.pricePaise).paise,
            gstRateBps: parsed.data.gstRateBps,
            taxTreatmentCode: parsed.data.taxTreatmentCode,
            effectiveFrom: new Date(parsed.data.effectiveFrom),
          },
          session,
        );
      } catch (error) {
        if (isDuplicateKey(error))
          throw new ConflictException({
            code: 'PRICING_REVISION_CONFLICT',
            message: 'Service pricing changed concurrently; reload before saving.',
          });
        throw error;
      }
      if (!draft) throw new NotFoundException('Service not found.');
      await this.audit.record(
        request,
        {
          action: 'catalogue.service_pricing_draft_created',
          entity: 'service_pricing',
          entityId: serviceId,
          before: before.pricing ? serializePricing(before.pricing) : null,
          after: serializePricing(draft),
        },
        session,
      );
      return serializePricing(draft);
    });
  }

  async approveServicePricing(actor: Actor, request: Request, serviceId: string) {
    if (!mongoose.Types.ObjectId.isValid(serviceId))
      throw new BadRequestException('Service ID is invalid.');
    return this.withSession(async (session) => {
      const before = await this.catalogue.getServicePricing(actor, serviceId);
      if (!before) throw new NotFoundException('Service not found.');
      const approved = await this.catalogue.approvePricing(actor, serviceId, session);
      if (!approved) throw new ConflictException('No pending service pricing draft exists.');
      await this.audit.record(
        request,
        {
          action: 'catalogue.service_pricing_approved',
          entity: 'service_pricing',
          entityId: serviceId,
          before: before.pricing ? serializePricing(before.pricing) : null,
          after: serializePricing(approved),
        },
        session,
      );
      return serializePricing(approved);
    });
  }

  async approveFormVersion(
    actor: Actor,
    request: Request,
    serviceId: string,
    versionValue: string,
  ) {
    if (!mongoose.Types.ObjectId.isValid(serviceId))
      throw new BadRequestException('Service ID is invalid.');
    const version = Number(versionValue);
    if (!Number.isSafeInteger(version) || version < 1)
      throw new BadRequestException('Form version is invalid.');
    return this.withSession(async (session) => {
      const before = await this.catalogue.getServicePricing(actor, serviceId);
      if (!before) throw new NotFoundException('Service not found.');
      const approved = await this.catalogue.approveFormVersion(actor, serviceId, version, session);
      if (!approved)
        throw new ConflictException(
          'Approved pricing and the requested form version are required.',
        );
      await this.audit.record(
        request,
        {
          action: 'catalogue.service_form_version_approved',
          entity: 'service_form',
          entityId: serviceId,
          before: { approvedFormVersion: before.pricing?.approvedFormVersion ?? null },
          after: { approvedFormVersion: version, formApprovedAt: approved.formApprovedAt },
        },
        session,
      );
      return serializePricing(approved);
    });
  }

  async createService(actor: Actor, request: Request, body: unknown) {
    const parsed = ServiceManagementInputSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Service details are invalid.');
    return this.withSession(async (session) => {
      try {
        const created = await this.catalogue.createService(actor, parsed.data, session);
        await this.audit.record(
          request,
          {
            action: 'service.created',
            entity: 'service',
            entityId: String(created._id),
            after: created,
          },
          session,
        );
        return { service: ServiceManagementRecordSchema.parse(toManagementService(created)) };
      } catch (error) {
        if (isDuplicateKey(error))
          throw new ConflictException('A service with this key already exists.');
        throw error;
      }
    });
  }

  async updateService(actor: Actor, request: Request, serviceId: string, body: unknown) {
    if (!mongoose.Types.ObjectId.isValid(serviceId))
      throw new BadRequestException('Service ID is invalid.');
    const parsed = ServiceManagementPatchSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Service update is invalid.');
    return this.withSession(async (session) => {
      try {
        const before = await this.catalogue.findService(serviceId);
        if (!before) throw new NotFoundException('Service not found.');
        const merged = ServiceManagementInputSchema.safeParse({
          ...toManagementService(before),
          ...parsed.data,
        });
        if (!merged.success) throw new BadRequestException('Service configuration is invalid.');
        const updated = await this.catalogue.updateService(actor, serviceId, parsed.data, session);
        if (!updated) throw new NotFoundException('Service not found.');
        await this.audit.record(
          request,
          {
            action: 'service.updated',
            entity: 'service',
            entityId: serviceId,
            before,
            after: updated,
          },
          session,
        );
        return { service: ServiceManagementRecordSchema.parse(toManagementService(updated)) };
      } catch (error) {
        if (isDuplicateKey(error))
          throw new ConflictException('A service with this key already exists.');
        throw error;
      }
    });
  }

  async adminForms(actor: Actor, pageValue?: string, pageSizeValue?: string) {
    const { page, pageSize } = pagination(pageValue, pageSizeValue);
    return {
      ...(await this.catalogue.listFormsForManagement(actor, page, pageSize)),
      page,
      pageSize,
    };
  }

  async adminForm(actor: Actor, serviceId: string) {
    if (!mongoose.Types.ObjectId.isValid(serviceId))
      throw new BadRequestException('Service ID is invalid.');
    const result = await this.catalogue.findFormForManagement(actor, serviceId);
    if (!result) throw new NotFoundException('Service form not found.');
    if (!result.form)
      return { service: result.service, form: { version: 0, fields: [] }, versionCount: 0 };
    const current = result.form.versions.at(-1);
    if (!current)
      return { service: result.service, form: { version: 0, fields: [] }, versionCount: 0 };
    return {
      service: result.service,
      form: { version: current.version, fields: current.fields },
      versionCount: result.form.versions.length,
    };
  }

  async partnerForm(actor: Actor, serviceId: string) {
    if (!mongoose.Types.ObjectId.isValid(serviceId))
      throw new BadRequestException('Service ID is invalid.');
    const result = await this.catalogue.findPublishedFormForPartner(actor, serviceId);
    if (!result) throw new NotFoundException('Published service form not found.');
    return formatForm(result.service, result.form);
  }

  async saveForm(actor: Actor, request: Request, serviceId: string, body: unknown) {
    if (!mongoose.Types.ObjectId.isValid(serviceId))
      throw new BadRequestException('Service ID is invalid.');
    const parsed = ServiceFormSaveSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Service form definition is invalid.');
    return this.withSession(async (session) => {
      try {
        const before = await this.catalogue.findFormForManagement(actor, serviceId);
        if (!before) throw new NotFoundException('Service form not found.');
        const saved = await this.catalogue.appendFormVersion(
          actor,
          serviceId,
          parsed.data.expectedVersion,
          parsed.data.fields,
          session,
        );
        if (!saved) throw new NotFoundException('Service form not found.');
        const version = saved.versions.at(-1);
        if (!version) throw new Error('Saved service form has no current version.');
        await this.audit.record(
          request,
          {
            action: 'service.form_version_created',
            entity: 'service_form',
            entityId: serviceId,
            before: { version: before.form?.latestVersion ?? 0 },
            after: { version: version.version, fieldCount: version.fields.length },
          },
          session,
        );
        return {
          ...ServiceFormResponseSchema.parse({
            serviceId,
            serviceKey: before.service.key,
            serviceName: before.service.name,
            category: before.service.category,
            version: version.version,
            fields: version.fields,
            versionCount: saved.versions.length,
          }),
          form: version,
        };
      } catch (error) {
        if (error instanceof ConflictException || error instanceof NotFoundException) throw error;
        if (isDuplicateKey(error))
          throw new ConflictException('Service form changed; reload before saving.');
        throw error;
      }
    });
  }

  private async withSession<T>(
    operation: (session: mongoose.ClientSession) => Promise<T>,
  ): Promise<T> {
    const session = await mongoose.startSession();
    try {
      let result: T | undefined;
      await session.withTransaction(async () => {
        result = await operation(session);
      });
      if (result === undefined) throw new Error('Catalogue transaction did not return a result.');
      return result;
    } finally {
      await session.endSession();
    }
  }
}

function toPublicService(service: CatalogueServiceRecord) {
  const basePricePaise = service.basePricePaise;
  return {
    _id: String(service._id),
    key: service.key,
    name: service.name,
    category: service.category,
    active: service.active,
    priceConfigured: basePricePaise !== null,
    basePricePaise: basePricePaise ?? 0,
    gstRateBps: service.gstRateBps,
    requiredDocuments: service.requiredDocuments ?? [],
    turnaroundHours: service.turnaroundHours ?? null,
    createdAt: new Date(service.createdAt).toISOString(),
    updatedAt: new Date(service.updatedAt).toISOString(),
  };
}

function toManagementService(service: CatalogueServiceRecord) {
  return {
    _id: String(service._id),
    key: service.key,
    name: service.name,
    category: service.category,
    description: service.description ?? '',
    basePricePaise: service.basePricePaise ?? null,
    costPaise: service.costPaise ?? null,
    gstRateBps: service.gstRateBps,
    requiredDocuments: service.requiredDocuments ?? [],
    turnaroundHours: service.turnaroundHours ?? null,
    active: service.active,
    createdAt: new Date(service.createdAt).toISOString(),
    updatedAt: new Date(service.updatedAt).toISOString(),
  };
}

function formatForm(
  service: { _id: unknown; key: string; name: string; category: string },
  form: {
    latestVersion: number;
    versions: Array<{ version: number; fields: unknown[]; createdAt: Date }>;
  } | null,
) {
  const current = form?.versions.at(-1);
  if (!current) throw new NotFoundException('Service form has no published version.');
  return ServiceFormResponseSchema.parse({
    serviceId: String(service._id),
    serviceKey: service.key,
    serviceName: service.name,
    category: service.category,
    version: current.version,
    fields: current.fields,
    versionCount: form?.versions.length ?? 0,
  });
}

function isDuplicateKey(error: unknown): error is { code: number } {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 11000);
}

function serializePricing(pricing: {
  _id: unknown;
  revision: number;
  pricePaise: number;
  gstRateBps: number;
  taxTreatmentCode: string;
  effectiveFrom: Date;
  pricingApproved: boolean;
  approvedBy: unknown;
  approvedAt: Date | null;
  approvedFormVersion: number | null;
  formApprovedBy: unknown;
  formApprovedAt: Date | null;
}) {
  return {
    id: String(pricing._id),
    revision: pricing.revision,
    pricePaise: pricing.pricePaise,
    gstRateBps: pricing.gstRateBps,
    taxTreatmentCode: pricing.taxTreatmentCode,
    effectiveFrom: new Date(pricing.effectiveFrom).toISOString(),
    pricingApproved: pricing.pricingApproved,
    approvedBy: pricing.approvedBy ? String(pricing.approvedBy) : null,
    approvedAt: pricing.approvedAt ? new Date(pricing.approvedAt).toISOString() : null,
    approvedFormVersion: pricing.approvedFormVersion,
    formApprovedBy: pricing.formApprovedBy ? String(pricing.formApprovedBy) : null,
    formApprovedAt: pricing.formApprovedAt ? new Date(pricing.formApprovedAt).toISOString() : null,
  };
}

function pagination(pageValue?: string, pageSizeValue?: string) {
  const page = pageValue === undefined ? 1 : Number(pageValue);
  const pageSize = pageSizeValue === undefined ? 100 : Number(pageSizeValue);
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100
  )
    throw new BadRequestException('Page must be positive and pageSize must be between 1 and 100.');
  return { page, pageSize };
}
