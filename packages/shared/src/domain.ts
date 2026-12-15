import { z } from 'zod';
import { ApplicationStatus, OrderStatus, PartnerStatus, PayoutStatus } from './status.js';

const id = z.string().regex(/^[a-f\d]{24}$/i);
const isoDate = z.string().datetime({ offset: true });
const paise = z.number().int().safe();

export const PartnerSchema = z.object({
  _id: id,
  code: z.string(),
  parentId: id.nullable(),
  path: z.array(id),
  tier: z.enum(['master_distributor', 'distributor', 'retailer']),
  status: z.enum(Object.values(PartnerStatus) as [string, ...string[]]),
  businessName: z.string(),
  legalName: z.string(),
  ownerUserId: id,
  city: z.string(),
  state: z.string(),
  pin: z.string().length(6),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type PartnerRecord = z.infer<typeof PartnerSchema>;

export const WalletSchema = z.object({
  _id: id,
  partnerId: id,
  balancePaise: paise,
  heldPaise: paise.default(0),
  currency: z.literal('INR'),
  status: z.enum(['active', 'frozen']),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type WalletRecord = z.infer<typeof WalletSchema>;

export const LedgerEntrySchema = z.object({
  _id: id,
  partnerId: id,
  walletId: id,
  type: z.enum(['credit', 'debit']),
  amountPaise: paise.positive(),
  balanceAfterPaise: paise,
  referenceType: z.string(),
  referenceId: id,
  description: z.string(),
  createdAt: isoDate,
  createdBy: id,
});
export type LedgerEntryRecord = z.infer<typeof LedgerEntrySchema>;

export const OrderSchema = z.object({
  _id: id,
  orderNumber: z.string(),
  partnerId: id,
  customerId: id.nullable(),
  serviceId: id,
  status: z.enum(Object.values(OrderStatus) as [string, ...string[]]),
  amountPaise: paise.nonnegative(),
  gstPaise: paise.nonnegative(),
  totalPaise: paise.nonnegative(),
  formVersion: z.number().int().safe().positive().optional(),
  formData: z.record(z.string(), z.unknown()).optional(),
  assignedTo: id.nullable(),
  customerName: z.string(),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type OrderRecord = z.infer<typeof OrderSchema>;

export const AdminOrderQueueResponseSchema = z
  .object({
    items: z.array(
      z
        .object({
          _id: id,
          orderNumber: id,
          partnerId: id,
          partner: z.object({ code: z.string(), businessName: z.string() }).strict().nullable(),
          customerName: z.string(),
          serviceId: id,
          serviceName: z.string(),
          status: z.enum([
            'draft',
            'cancelled',
            'submitted',
            'assigned',
            'in_process',
            'query',
            'completed',
          ]),
          totalPaise: z.number().int().safe().positive().nullable(),
          createdAt: isoDate,
          updatedAt: isoDate,
        })
        .strict(),
    ),
    total: z.number().int().safe().nonnegative(),
    page: z.number().int().positive().safe(),
    pageSize: z.number().int().positive().max(100).safe(),
  })
  .strict();
export type AdminOrderQueueResponse = z.infer<typeof AdminOrderQueueResponseSchema>;

export const OrderEventSchema = z.object({
  _id: id,
  orderId: id,
  fromStatus: z.string().nullable(),
  toStatus: z.string(),
  note: z.string(),
  actorUserId: id,
  createdAt: isoDate,
});
export type OrderEventRecord = z.infer<typeof OrderEventSchema>;

export const ServiceSchema = z.object({
  _id: id,
  key: z.string(),
  name: z.string(),
  category: z.string(),
  active: z.boolean(),
  priceConfigured: z.boolean().default(true),
  basePricePaise: paise.nonnegative(),
  gstRateBps: z.number().int().nonnegative(),
  requiredDocuments: z.array(z.string()).default([]),
  turnaroundHours: z.number().int().positive().nullable().default(null),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type ServiceRecord = z.infer<typeof ServiceSchema>;

const catalogueKey = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9_]{1,39}$/, 'Use a lowercase key with letters, digits, and underscores.');
const catalogueName = z.string().trim().min(2).max(120);

export const ServiceCategorySchema = z
  .object({
    _id: id,
    key: catalogueKey,
    name: catalogueName,
    active: z.boolean(),
    sortOrder: z.number().int().safe().nonnegative(),
    createdAt: isoDate,
    updatedAt: isoDate,
  })
  .strict();
export type ServiceCategoryRecord = z.infer<typeof ServiceCategorySchema>;

export const ServiceCategoryInputSchema = z
  .object({
    key: catalogueKey,
    name: catalogueName,
    active: z.boolean().default(true),
    sortOrder: z.number().int().safe().nonnegative().default(0),
  })
  .strict();
export type ServiceCategoryInput = z.infer<typeof ServiceCategoryInputSchema>;

const serviceManagementObject = z
  .object({
    key: catalogueKey,
    name: catalogueName,
    category: catalogueName,
    description: z.string().trim().max(1000).default(''),
    basePricePaise: paise.nonnegative().nullable().default(null),
    costPaise: paise.nonnegative().nullable().default(null),
    gstRateBps: paise.nonnegative().max(10000),
    requiredDocuments: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
    turnaroundHours: z.number().int().safe().positive().max(8760).nullable().default(null),
    active: z.boolean().default(true),
  })
  .strict();

export const ServiceManagementInputSchema = serviceManagementObject.refine(
  (service) =>
    service.basePricePaise === null ||
    service.costPaise === null ||
    service.costPaise <= service.basePricePaise,
  { message: 'Internal cost cannot exceed the configured customer price.', path: ['costPaise'] },
);
export type ServiceManagementInput = z.infer<typeof ServiceManagementInputSchema>;

export const ServiceManagementPatchSchema = serviceManagementObject
  .partial()
  .strict()
  .refine((patch) => Object.keys(patch).length > 0, {
    message: 'At least one service field is required.',
  })
  .refine(
    (patch) =>
      patch.basePricePaise === undefined ||
      patch.costPaise === undefined ||
      patch.basePricePaise === null ||
      patch.costPaise === null ||
      patch.costPaise <= patch.basePricePaise,
    { message: 'Internal cost cannot exceed the configured customer price.', path: ['costPaise'] },
  );
export type ServiceManagementPatch = z.infer<typeof ServiceManagementPatchSchema>;

export const ServiceManagementRecordSchema = serviceManagementObject
  .extend({
    _id: id,
    createdAt: isoDate,
    updatedAt: isoDate,
  })
  .strict();
export type ServiceManagementRecord = z.infer<typeof ServiceManagementRecordSchema>;

export const ServiceFormFieldSchema = z
  .object({
    key: z
      .string()
      .trim()
      .regex(/^[a-z][a-zA-Z0-9_]{0,39}$/),
    label: z.string().trim().min(1).max(120),
    type: z.enum(['text', 'textarea', 'number', 'email', 'phone', 'date', 'select', 'checkbox']),
    required: z.boolean(),
    options: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
  })
  .strict()
  .superRefine((field, context) => {
    if (field.type === 'select' && (!field.options || field.options.length === 0)) {
      context.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Select fields require options.',
      });
    }
    if (field.type !== 'select' && field.options?.length) {
      context.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Only select fields can define options.',
      });
    }
  });
export type ServiceFormField = z.infer<typeof ServiceFormFieldSchema>;

export const ServiceFormFieldsSchema = z
  .array(ServiceFormFieldSchema)
  .min(1)
  .max(40)
  .superRefine((fields, context) => {
    const keys = new Set<string>();
    fields.forEach((field, index) => {
      if (keys.has(field.key))
        context.addIssue({
          code: 'custom',
          path: [index, 'key'],
          message: 'Field keys must be unique.',
        });
      keys.add(field.key);
    });
  });

/** Source contract for the idempotent ops/catalogue YAML importer. */
export const CatalogueImportDocumentSchema = z
  .object({
    key: catalogueKey,
    name: catalogueName,
    category: z
      .object({
        key: catalogueKey,
        name: catalogueName,
        sortOrder: z.number().int().safe().nonnegative().default(0),
      })
      .strict(),
    description: z.string().trim().max(1000).default(''),
    requiredDocuments: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
    turnaroundHours: z.number().int().safe().positive().max(8760).nullable().default(null),
    pricePaise: paise.nonnegative(),
    gstRateBps: z.number().int().min(0).max(10_000).safe(),
    form: z.object({ fields: ServiceFormFieldsSchema }).strict(),
  })
  .strict();
export type CatalogueImportDocument = z.infer<typeof CatalogueImportDocumentSchema>;

export const ServiceFormSaveSchema = z
  .object({
    expectedVersion: z.number().int().safe().nonnegative(),
    fields: ServiceFormFieldsSchema,
  })
  .strict();

export const ServiceFormVersionSchema = z
  .object({
    version: z.number().int().safe().positive(),
    fields: ServiceFormFieldsSchema,
    createdAt: isoDate,
  })
  .strict();

export const ServiceFormResponseSchema = z
  .object({
    serviceId: id,
    serviceKey: catalogueKey,
    serviceName: catalogueName,
    category: catalogueName,
    version: z.number().int().safe().positive(),
    fields: ServiceFormFieldsSchema,
    versionCount: z.number().int().safe().positive(),
  })
  .strict();

export const ServicePricingDraftSchema = z
  .object({
    pricePaise: z.number().int().nonnegative().safe(),
    gstRateBps: z.number().int().min(0).max(10_000).safe(),
    taxTreatmentCode: z
      .string()
      .trim()
      .regex(/^[A-Z][A-Z0-9_-]{1,79}$/),
    effectiveFrom: isoDate,
  })
  .strict();
export type ServicePricingDraft = z.infer<typeof ServicePricingDraftSchema>;

export const OrderDraftInputSchema = z
  .object({
    idempotencyKey: z
      .string()
      .trim()
      .min(8)
      .max(120)
      .regex(/^[A-Za-z0-9._:-]+$/),
    serviceId: id,
    formVersion: z.number().int().positive().safe(),
    customer: z
      .object({
        customerId: id.optional(),
        name: z.string().trim().min(1).max(120),
        email: z.union([z.string().trim().email().max(254), z.literal('')]).optional(),
        mobile: z.string().trim().min(7).max(24).optional(),
      })
      .strict(),
    answers: z.record(
      z.string().regex(/^[a-z][a-zA-Z0-9_]{0,39}$/),
      z.union([z.string().max(2000), z.number().finite(), z.boolean()]),
    ),
  })
  .strict();
export type OrderDraftInput = z.infer<typeof OrderDraftInputSchema>;

export const OrderAssignmentInputSchema = z
  .object({
    processorId: z.string().regex(/^[a-f0-9]{24}$/i),
    reason: z.string().trim().min(1).max(300),
  })
  .strict();

export const OrderQueryInputSchema = z
  .object({
    reason: z.string().trim().min(1).max(300),
    dueAt: isoDate,
  })
  .strict();

export const OrderResumeInputSchema = z
  .object({ reason: z.string().trim().min(1).max(300) })
  .strict();

export const OrderCancelInputSchema = z
  .object({ reason: z.string().trim().min(1).max(300) })
  .strict();
export type OrderCancelInput = z.infer<typeof OrderCancelInputSchema>;

export const PartnerOrderStatusLinkResponseSchema = z
  .object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), expiresAt: isoDate })
  .strict();
export type PartnerOrderStatusLinkResponse = z.infer<typeof PartnerOrderStatusLinkResponseSchema>;

export const PartnerOrderStatusLinkRevocationSchema = z
  .object({ status: z.literal('revoked') })
  .strict();
export type PartnerOrderStatusLinkRevocation = z.infer<
  typeof PartnerOrderStatusLinkRevocationSchema
>;

export const PartnerOrderListStatusSchema = z.enum([
  'draft',
  'cancelled',
  'submitted',
  'assigned',
  'in_process',
  'query',
]);
export type PartnerOrderListStatus = z.infer<typeof PartnerOrderListStatusSchema>;

export const PublicOrderStatusResponseSchema = z
  .object({
    orderNumber: z.string().min(1).max(8),
    status: z.enum([
      'draft',
      'cancelled',
      'submitted',
      'assigned',
      'in_process',
      'query',
      'completed',
    ]),
    serviceName: z.string().min(1).max(160),
    updatedAt: isoDate,
    events: z.array(
      z
        .object({
          status: z.enum([
            'draft',
            'cancelled',
            'submitted',
            'assigned',
            'in_process',
            'query',
            'completed',
          ]),
          date: isoDate,
          note: z.string().max(80),
        })
        .strict(),
    ),
  })
  .strict();
export type PublicOrderStatusResponse = z.infer<typeof PublicOrderStatusResponseSchema>;

export const PartnerOrderDetailResponseSchema = z
  .object({
    order: z
      .object({
        id,
        status: z.enum(['draft', 'cancelled', 'submitted', 'assigned', 'in_process', 'query']),
        serviceSnapshot: z
          .object({ key: z.string(), name: z.string(), category: z.string() })
          .strict(),
        customer: z
          .object({ name: z.string(), email: z.string().optional(), mobile: z.string().optional() })
          .strict(),
        formSnapshot: z
          .object({
            version: z.number().int().safe().positive(),
            fields: z.array(z.unknown()),
            answers: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
          })
          .strict(),
        totalPaise: z.number().int().safe().positive().nullable(),
        createdAt: isoDate,
      })
      .strict(),
    events: z.array(
      z
        .object({
          event: z.enum([
            'draft_created',
            'draft_cancelled',
            'draft_submitted',
            'order_assigned',
            'order_started',
            'order_query',
            'order_resumed',
          ]),
          reason: z.string().optional(),
          createdAt: isoDate,
        })
        .strict(),
    ),
  })
  .strict();
export type PartnerOrderDetailResponse = z.infer<typeof PartnerOrderDetailResponseSchema>;

export type ServiceFormSubmissionResult = {
  success: boolean;
  errors: Array<{ field: string; message: string }>;
};

/** Validates submitted dynamic fields without evaluating money or executable expressions. */
export function validateServiceFormSubmission(
  inputFields: readonly ServiceFormField[],
  inputValues: Record<string, unknown>,
): ServiceFormSubmissionResult {
  const errors: ServiceFormSubmissionResult['errors'] = [];
  const fields = ServiceFormFieldsSchema.safeParse(inputFields);
  if (!fields.success)
    return { success: false, errors: [{ field: '', message: 'Form definition is invalid.' }] };
  const allowedKeys = new Set(fields.data.map((field) => field.key));
  for (const key of Object.keys(inputValues)) {
    if (!allowedKeys.has(key))
      errors.push({ field: key, message: 'This field is not part of the approved form.' });
  }
  for (const field of fields.data) {
    const value = inputValues[field.key];
    const empty = value === undefined || value === null || value === '';
    if (empty) {
      if (field.required) errors.push({ field: field.key, message: 'This field is required.' });
      continue;
    }
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
      errors.push({ field: field.key, message: 'Enter a valid value.' });
      continue;
    }
    const stringValue = String(value).trim();
    if (
      field.type === 'number' &&
      (!Number.isFinite(Number(stringValue)) || stringValue.length > 40)
    )
      errors.push({ field: field.key, message: 'Enter a valid number.' });
    else if (
      field.type === 'phone' &&
      (!/^[+]?[-\d\s().]{7,24}$/.test(stringValue) ||
        stringValue.replace(/\D/g, '').length < 7 ||
        stringValue.replace(/\D/g, '').length > 15)
    )
      errors.push({ field: field.key, message: 'Enter a valid phone number.' });
    else if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(stringValue))
      errors.push({ field: field.key, message: 'Enter a valid email address.' });
    else if (field.type !== 'number' && stringValue.length > 2000)
      errors.push({ field: field.key, message: 'This value is too long.' });
    else if (field.type === 'select' && !field.options?.includes(stringValue))
      errors.push({ field: field.key, message: 'Choose one of the listed options.' });
    else if (field.type === 'checkbox' && !['true', 'false', 'on', 'off'].includes(stringValue))
      errors.push({ field: field.key, message: 'Choose a valid checkbox value.' });
    else if (
      field.type === 'date' &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(stringValue) ||
        Number.isNaN(Date.parse(`${stringValue}T00:00:00Z`)) ||
        new Date(`${stringValue}T00:00:00Z`).toISOString().slice(0, 10) !== stringValue)
    )
      errors.push({ field: field.key, message: 'Enter a valid date.' });
  }
  return { success: errors.length === 0, errors };
}

export const CommissionSchema = z.object({
  _id: id,
  partnerId: id,
  orderId: id,
  amountPaise: paise.nonnegative(),
  status: z.enum(['accrued', 'payable', 'paid', 'reversed']),
  createdAt: isoDate,
});
export type CommissionRecord = z.infer<typeof CommissionSchema>;

export const PayoutSchema = z.object({
  _id: id,
  partnerId: id,
  amountPaise: paise.positive(),
  status: z.enum(Object.values(PayoutStatus) as [string, ...string[]]),
  requestedAt: isoDate,
  processedAt: isoDate.nullable(),
  reference: z.string().nullable(),
});
export type PayoutRecord = z.infer<typeof PayoutSchema>;

export const TicketSchema = z.object({
  _id: id,
  partnerId: id,
  ticketNumber: z.string(),
  subject: z.string(),
  category: z.string(),
  status: z.enum(['open', 'in_progress', 'waiting', 'resolved', 'closed']),
  priority: z.enum(['low', 'normal', 'high', 'urgent']),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type TicketRecord = z.infer<typeof TicketSchema>;

export const KycDocumentSchema = z.object({
  _id: id,
  ownerType: z.enum(['application', 'partner']),
  ownerId: id,
  docType: z.string(),
  objectKey: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int().positive(),
  status: z.enum(['pending', 'verified', 'rejected', 'expired']),
  expiresAt: isoDate.nullable(),
  createdAt: isoDate,
});
export type KycDocumentRecord = z.infer<typeof KycDocumentSchema>;

export const NotificationSchema = z.object({
  _id: id,
  userId: id,
  type: z.string(),
  title: z.string(),
  body: z.string(),
  readAt: isoDate.nullable(),
  createdAt: isoDate,
});
export type NotificationRecord = z.infer<typeof NotificationSchema>;

export const ApplicationRecordSchema = z.object({
  _id: id,
  applicantName: z.string(),
  email: z.string().email(),
  mobile: z.string(),
  businessName: z.string(),
  requestedTier: z.enum(['master_distributor', 'distributor', 'retailer']),
  status: z.enum(Object.values(ApplicationStatus) as [string, ...string[]]),
  parentId: id.nullable(),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type ApplicationRecord = z.infer<typeof ApplicationRecordSchema>;

export const AuditRecordSchema = z.object({
  _id: id,
  actorUserId: id,
  action: z.string(),
  entity: z.string(),
  entityId: id,
  createdAt: isoDate,
  metadata: z.record(z.string(), z.unknown()).default({}),
});
export type AuditRecord = z.infer<typeof AuditRecordSchema>;

export const WalletTopupSchema = z.object({
  _id: id,
  partnerId: id,
  amountPaise: paise.positive(),
  status: z.enum(['pending', 'approved', 'rejected']),
  reference: z.string(),
  requestedAt: isoDate,
  reviewedAt: isoDate.nullable(),
  reviewedBy: id.nullable(),
});
export type WalletTopupRecord = z.infer<typeof WalletTopupSchema>;

export const CustomerSchema = z.object({
  _id: id,
  partnerId: id,
  fullName: z.string(),
  mobile: z.string(),
  email: z.string().email().nullable(),
  consentAt: isoDate,
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type CustomerRecord = z.infer<typeof CustomerSchema>;

export const PartnerLeadSchema = z.object({
  _id: id,
  partnerId: id,
  name: z.string().min(2),
  businessName: z.string().min(1),
  mobile: z.string(),
  source: z.string(),
  stage: z.enum(['new', 'contacted', 'qualified', 'won', 'lost']),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type PartnerLeadRecord = z.infer<typeof PartnerLeadSchema>;

export const PartnerLeadPageSchema = z.object({
  _id: id,
  partnerId: id,
  title: z.string().min(1),
  headline: z.string().min(1),
  description: z.string().min(1),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  status: z.enum(['draft', 'published']),
  createdAt: isoDate,
});
export type PartnerLeadPageRecord = z.infer<typeof PartnerLeadPageSchema>;

export const LearningProgressSchema = z.object({
  userId: id,
  completed: z.array(z.enum(['onboarding', 'documents', 'wallet-orders'])),
  quizScores: z
    .array(
      z.object({
        lessonId: z.enum(['onboarding', 'documents', 'wallet-orders']),
        score: z.number().int().min(0).max(100),
        passed: z.boolean(),
        completedAt: isoDate,
      }),
    )
    .default([]),
  certificateIssuedAt: isoDate.nullable().optional(),
});
export type LearningProgressRecord = z.infer<typeof LearningProgressSchema>;

export const InvoiceClientSchema = z.object({
  _id: id,
  partnerId: id,
  name: z.string().min(2),
  businessName: z.string().min(1),
  email: z.string().email().nullable(),
  mobile: z.string().regex(/^\+?[0-9]{10,15}$/),
  state: z.string().min(2),
  gstin: z.string().nullable(),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type InvoiceClientRecord = z.infer<typeof InvoiceClientSchema>;

export const PartnerToolInvoiceSchema = z.object({
  _id: id,
  partnerId: id,
  clientId: id,
  number: z.string(),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  lines: z
    .array(
      z.object({
        description: z.string().min(1),
        quantity: z.number().int().positive(),
        unitAmountPaise: paise.nonnegative(),
        gstRateBps: z.number().int().min(0).max(2800),
      }),
    )
    .min(1),
  subtotalPaise: paise.nonnegative(),
  cgstPaise: paise.nonnegative(),
  sgstPaise: paise.nonnegative(),
  igstPaise: paise.nonnegative(),
  totalPaise: paise.nonnegative(),
  createdAt: isoDate,
});
export type PartnerToolInvoiceRecord = z.infer<typeof PartnerToolInvoiceSchema>;

export const PaymentMethodValues = ['bank_transfer', 'upi', 'cheque'] as const;
export const PaymentMethodSchema = z.enum(PaymentMethodValues);
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

const InvoiceSummaryBucketSchema = z.object({
  count: z.number().int().safe().nonnegative(),
  totalPaise: paise.nonnegative(),
});

export const InvoiceSummarySchema = z
  .object({
    currency: z.literal('INR'),
    invoiceCount: z.number().int().safe().nonnegative(),
    totalPaise: paise.nonnegative(),
    byStatus: z.object({
      draft: InvoiceSummaryBucketSchema,
      issued: InvoiceSummaryBucketSchema,
      paid: InvoiceSummaryBucketSchema,
      void: InvoiceSummaryBucketSchema,
    }),
  })
  .superRefine((summary, context) => {
    const buckets = Object.values(summary.byStatus);
    const invoiceCount = buckets.reduce((total, bucket) => total + BigInt(bucket.count), 0n);
    const totalPaise = buckets.reduce((total, bucket) => total + BigInt(bucket.totalPaise), 0n);
    if (invoiceCount !== BigInt(summary.invoiceCount)) {
      context.addIssue({ code: 'custom', message: 'Invoice status counts must reconcile.' });
    }
    if (totalPaise !== BigInt(summary.totalPaise)) {
      context.addIssue({ code: 'custom', message: 'Invoice status totals must reconcile.' });
    }
  });
export type InvoiceSummary = z.infer<typeof InvoiceSummarySchema>;

export const PartnerPlanIdEntitlementStatusSchema = z.enum(['awaiting_payment', 'policy_required']);

export const PartnerPlanIdEntitlementsResponseSchema = z
  .object({
    items: z.array(
      z
        .object({
          quotaSnapshot: z.number().int().safe().nonnegative().nullable(),
          status: PartnerPlanIdEntitlementStatusSchema,
          createdAt: z.string().datetime(),
          updatedAt: z.string().datetime(),
        })
        .strict(),
    ),
  })
  .strict();

export type PartnerPlanIdEntitlementsResponse = z.infer<
  typeof PartnerPlanIdEntitlementsResponseSchema
>;

export const BillingPlanTierSchema = z.enum(['master_distributor', 'distributor', 'retailer']);
export const BillingPlanCatalogItemSchema = z
  .object({
    _id: id,
    key: z.string().min(1),
    name: z.string().min(1),
    tier: BillingPlanTierSchema,
    priceMinPaise: paise.nonnegative(),
    priceMaxPaise: paise.nonnegative(),
    idQuota: paise.nonnegative().nullable(),
    gstRateBp: paise.nonnegative(),
  })
  .refine((plan) => plan.priceMaxPaise >= plan.priceMinPaise, {
    message: 'Plan price maximum cannot be below its minimum.',
  });
export type BillingPlanCatalogItem = z.infer<typeof BillingPlanCatalogItemSchema>;

const planKey = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_-]{1,79}$/, 'Plan key must be 2–80 lowercase letters, digits, _ or -.');
const planName = z.string().trim().min(1).max(120);
const planPriceBand = {
  priceMinPaise: paise.nonnegative(),
  priceMaxPaise: paise.nonnegative(),
};

export const PlanManagementInputSchema = z
  .object({
    key: planKey,
    name: planName,
    tier: BillingPlanTierSchema,
    ...planPriceBand,
    idQuota: paise.nonnegative().nullable(),
    gstRateBp: paise.nonnegative(),
    features: z.record(z.string(), z.unknown()),
    active: z.boolean().default(true),
  })
  .strict()
  .refine((plan) => plan.priceMaxPaise >= plan.priceMinPaise, {
    message: 'Plan price maximum cannot be below its minimum.',
    path: ['priceMaxPaise'],
  });
export type PlanManagementInput = z.infer<typeof PlanManagementInputSchema>;

export const PlanManagementPatchSchema = z
  .object({
    key: planKey.optional(),
    name: planName.optional(),
    tier: BillingPlanTierSchema.optional(),
    priceMinPaise: paise.nonnegative().optional(),
    priceMaxPaise: paise.nonnegative().optional(),
    idQuota: paise.nonnegative().nullable().optional(),
    gstRateBp: paise.nonnegative().optional(),
    features: z.record(z.string(), z.unknown()).optional(),
    active: z.boolean().optional(),
  })
  .strict()
  .refine((patch) => Object.keys(patch).length > 0, {
    message: 'At least one plan field is required.',
  })
  .refine(
    (patch) =>
      patch.priceMinPaise === undefined ||
      patch.priceMaxPaise === undefined ||
      patch.priceMaxPaise >= patch.priceMinPaise,
    { message: 'Plan price maximum cannot be below its minimum.', path: ['priceMaxPaise'] },
  );
export type PlanManagementPatch = z.infer<typeof PlanManagementPatchSchema>;

export const PlanManagementRecordSchema = z
  .object({
    _id: id,
    key: z.string().min(2).max(80),
    name: planName,
    tier: BillingPlanTierSchema,
    ...planPriceBand,
    idQuota: paise.nonnegative().nullable(),
    gstRateBp: paise.nonnegative(),
    features: z.record(z.string(), z.unknown()),
    active: z.boolean(),
  })
  .strict()
  .refine((plan) => plan.priceMaxPaise >= plan.priceMinPaise, {
    message: 'Plan price maximum cannot be below its minimum.',
  });
export type PlanManagementRecord = z.infer<typeof PlanManagementRecordSchema>;

const configText = (maximum: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(maximum)
    .regex(/^[^\r\n]+$/, 'Line breaks are not allowed.');

export const BillingPaymentInstructionsSchema = z
  .object({
    beneficiaryName: configText(120),
    bankName: configText(100),
    accountNumber: z
      .string()
      .trim()
      .regex(/^\d{6,34}$/),
    ifscCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{6,20}$/),
    upiVpa: z
      .string()
      .trim()
      .regex(/^[^\s@]{1,64}@[a-zA-Z0-9.-]{2,64}$/),
  })
  .strict();
export type BillingPaymentInstructions = z.infer<typeof BillingPaymentInstructionsSchema>;

export const PlanQuoteInputSchema = z.object({ amountPaise: paise.nonnegative() }).strict();
export type PlanQuoteInput = z.infer<typeof PlanQuoteInputSchema>;

export const PlanQuoteSchema = z
  .object({
    planId: id,
    planName: z.string().min(1),
    tier: BillingPlanTierSchema,
    amountPaise: paise.nonnegative(),
    gstRateBp: paise.nonnegative(),
    gstPaise: paise.nonnegative(),
    totalPaise: paise.nonnegative(),
    currency: z.literal('INR'),
  })
  .superRefine((quote, context) => {
    if (BigInt(quote.amountPaise) + BigInt(quote.gstPaise) !== BigInt(quote.totalPaise)) {
      context.addIssue({ code: 'custom', message: 'Quote total must equal amount plus GST.' });
    }
  });
export type PlanQuote = z.infer<typeof PlanQuoteSchema>;

export const LeadStage = {
  New: 'new',
  Contacted: 'contacted',
  Qualified: 'qualified',
  Won: 'won',
  Lost: 'lost',
} as const;

export const IdentityUserSchema = z.object({
  _id: id,
  email: z.string().email(),
  name: z.string(),
  kind: z.enum(['admin', 'partner']),
  status: z.enum(['active', 'locked', 'disabled']),
  roleIds: z.array(id),
  partnerId: id.nullable(),
  totpEnabled: z.boolean(),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type IdentityUserRecord = z.infer<typeof IdentityUserSchema>;

export const PartnerUserSchema = z.object({
  _id: id,
  partnerId: id,
  userId: id,
  role: z.enum(['owner', 'staff']),
  staffPermissions: z.array(z.string()),
  status: z.enum(['active', 'disabled']),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type PartnerUserRecord = z.infer<typeof PartnerUserSchema>;

export const RoleSchema = z.object({
  _id: id,
  key: z.string(),
  name: z.string(),
  kind: z.enum(['admin', 'partner']),
  permissions: z.array(z.string()),
});
export type RoleRecord = z.infer<typeof RoleSchema>;

// Stable API view types are shared too; the web app must not redefine records locally.
export type PartnerSummary = Pick<
  PartnerRecord,
  'code' | 'parentId' | 'tier' | 'status' | 'businessName' | 'city' | 'state'
> & { id: string; depth: number };
export type ApplicationSummary = Pick<
  ApplicationRecord,
  'applicantName' | 'email' | 'businessName' | 'requestedTier' | 'status'
> & { id: string; receivedAt: string };
export type KycDocumentSummary = Pick<
  KycDocumentRecord,
  'docType' | 'contentType' | 'sizeBytes' | 'status'
> & { id: string; expiresAt?: string | null };
export type DemoUser = {
  id: string;
  email: string;
  name: string;
  kind: 'admin' | 'partner';
  roleNames: string[];
  permissions: string[];
  totpEnabled: boolean;
  mustChangePassword?: boolean;
  partner?: {
    id: string;
    code: string;
    tier: PartnerSummary['tier'];
    status: PartnerSummary['status'];
  };
};
