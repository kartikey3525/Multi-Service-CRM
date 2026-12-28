import type { DemoUser } from './contracts';
import {
  appendLedgerEntry,
  authorizeMockAction,
  calculateLineGst,
  canTransitionOrder,
  Money,
  scopedPartnerIds,
  type LearningProgressRecord,
  type InvoiceClientRecord,
  type PartnerToolInvoiceRecord,
  type PartnerLeadPageRecord,
  type PartnerLeadRecord,
  type OrderStatusValue,
} from '@franchise-crm/shared';
import { OrderStatus } from '@franchise-crm/shared';
import messages from '../messages/en.json';
import { demoDocuments, demoRoles, demoLoginUsers, demoUsers } from './demo-fixtures';
import {
  demoApplications as allDemoApplications,
  demoPartners as allDemoPartners,
} from './demo-fixtures';
import {
  demoAudit,
  demoCommissions,
  demoCustomers,
  demoLedger,
  demoNotifications,
  demoOrderEvents,
  demoOrders,
  demoPayouts,
  demoServices,
  type DemoServiceRecord,
  demoTickets,
  demoTopups,
  demoWallets,
} from './demo-business-fixtures';

const sessionKey = 'franchise-crm-demo-user';
let csrfToken = 'demo-csrf-token';
const dataKey = 'franchise-crm-demo-store';
const leadRateKey = 'franchise-crm-lead-rates';
let lastMockId = 0n;
const leadRateLimit = 3;
const leadRateWindowMs = 60_000;
const normalizeTopupReference = (reference: string) =>
  reference
    .trim()
    .toLocaleLowerCase('en-US')
    .replace(/[^a-z0-9]/g, '');
type MockAdminUser = {
  _id: string;
  email: string;
  name: string;
  kind: 'admin' | 'partner';
  status: 'active' | 'disabled';
  roleIds: string[];
  createdAt: string;
};

function seededAdminUsers(): MockAdminUser[] {
  return demoLoginUsers.map((user) => {
    const roleName = user.roleNames[0]?.toLowerCase() ?? '';
    const role = demoRoles.find(
      (candidate) =>
        candidate.kind === user.kind &&
        (roleName === candidate.name.toLowerCase() ||
          roleName.startsWith(candidate.name.split(' ')[0]!.toLowerCase()) ||
          roleName.includes(candidate.key.replaceAll('_', ' '))),
    );
    return {
      _id: user.id,
      email: user.email,
      name: user.name,
      kind: user.kind,
      status: 'active',
      roleIds: role ? [role._id] : [],
      createdAt: '2026-11-20T10:00:00.000Z',
    };
  });
}

function leadRateLimited(key: string): boolean {
  const now = Date.now();
  let rateData: Record<string, number[]> = {};
  try {
    const value = window.localStorage.getItem(leadRateKey);
    if (value) rateData = JSON.parse(value) as Record<string, number[]>;
  } catch {
    rateData = {};
  }
  const recent = (rateData[key] ?? []).filter((time) => now - time < leadRateWindowMs);
  if (recent.length >= leadRateLimit) return true;
  window.localStorage.setItem(
    leadRateKey,
    JSON.stringify({ ...rateData, [key]: [...recent, now] }),
  );
  return false;
}

function currentDemoUser(): DemoUser | null {
  if (typeof window === 'undefined') return null;
  const stored = window.localStorage.getItem(sessionKey);
  const user =
    stored === 'admin' || stored === 'partner'
      ? demoUsers[stored]
      : (demoLoginUsers.find((candidate) => candidate.id === stored) ?? null);
  if (!user) return null;
  const userRecord = readMockData().adminUsers.find((candidate) => candidate._id === user.id);
  if (userRecord?.status === 'disabled') return null;
  if (!user.partner) return user;
  const currentPartner = readMockData().partners.find((partner) => partner.id === user.partner!.id);
  return currentPartner
    ? { ...user, partner: { ...user.partner, status: currentPartner.status } }
    : user;
}

function mockId(): string {
  const candidate = BigInt(Date.now()) * 1000n;
  lastMockId = candidate > lastMockId ? candidate : lastMockId + 1n;
  return lastMockId.toString(16).padStart(24, '0');
}

function requiredPermission(path: string, method: string): string | null {
  if (path.startsWith('/v1/admin/applications'))
    return method === 'GET' ? 'applications.read' : 'applications.review';
  if (path.startsWith('/v1/admin/partners'))
    return method === 'GET' ? 'partners.read' : 'partners.manage';
  if (path.startsWith('/v1/admin/users'))
    return method === 'GET' ? 'admin_users.read' : 'admin_users.write';
  if (path.startsWith('/v1/admin/roles')) return method === 'GET' ? 'roles.read' : 'roles.manage';
  if (path.startsWith('/v1/admin/commissions'))
    return method === 'GET' ? 'commissions.read' : 'commissions.manage';
  if (path.startsWith('/v1/admin/payouts'))
    return method === 'GET' ? 'payouts.read' : 'payouts.manage';
  if (path.startsWith('/v1/admin/tickets'))
    return method === 'GET' ? 'tickets.read' : 'tickets.manage';
  if (path.startsWith('/v1/admin/ledger/adjustments')) return 'wallet.adjust';
  if (path.startsWith('/v1/admin/ledger')) return 'wallet.read';
  if (path.startsWith('/v1/admin/services')) return 'services.manage';
  if (path.startsWith('/v1/admin/forms'))
    return method === 'GET' ? 'services.read' : 'services.manage';
  if (path.startsWith('/v1/admin/plans')) return method === 'GET' ? 'plans.read' : 'plans.manage';
  if (path.startsWith('/v1/admin/audit')) return 'audit.read';
  if (path.startsWith('/v1/notifications') || path.startsWith('/v1/search')) return 'identity.me';
  if (path.startsWith('/v1/partner/network')) return 'team.read';
  if (path.startsWith('/v1/partner/invites')) return 'team.manage';
  if (path.startsWith('/v1/partner/team')) return method === 'GET' ? 'team.read' : 'team.manage';
  if (path.startsWith('/v1/partner/notices')) return 'content.read';
  if (path.startsWith('/v1/partner/learning'))
    return method === 'GET' ? 'content.read' : 'identity.me';
  if (path.startsWith('/v1/partner/invoice')) return 'identity.me';
  if (path === '/v1/billing/plan-id-entitlements') return 'invoices.read';
  if (path.startsWith('/v1/partner/leads') || path.startsWith('/v1/partner/lead-pages'))
    return method === 'GET' ? 'leads.read' : 'leads.manage';
  if (path.startsWith('/v1/partner/customers'))
    return method === 'GET' ? 'customers.read' : 'customers.manage';
  if (path.startsWith('/v1/files/kyc')) return method === 'GET' ? 'files.download' : 'files.upload';
  if (path.startsWith('/v1/orders/') && path.endsWith('/documents')) return 'orders.process';
  if (path.startsWith('/v1/orders/') && path.endsWith('/query')) return 'orders.create';
  if (path.startsWith('/v1/orders'))
    return method === 'GET'
      ? 'orders.read'
      : method === 'POST'
        ? 'orders.create'
        : 'orders.process';
  if (path.startsWith('/v1/admin/orders'))
    return method === 'GET' ? 'orders.read' : 'orders.process';
  if (path.startsWith('/v1/partner/wallet'))
    return method === 'GET' ? 'wallet.read' : 'wallet.topup_request';
  if (path.startsWith('/v1/admin/wallet/topups'))
    return method === 'GET' ? 'wallet.read' : 'wallet.topup_approve';
  if (path.startsWith('/v1/partner/payouts')) return 'payouts.read';
  if (path.startsWith('/v1/partner/commissions')) return 'commissions.read';
  if (path.startsWith('/v1/partner/tickets'))
    return method === 'GET' ? 'tickets.read' : 'tickets.manage';
  if ((path === '/v1/services' || path === '/v1/services/categories') && method === 'GET')
    return null;
  if (path.startsWith('/v1/services')) return 'services.read';
  if (path.startsWith('/v1/admin/reports')) return 'reports.read';
  if (path.startsWith('/v1/admin/content')) return 'content.manage';
  if (path.startsWith('/v1/admin/settings'))
    return method === 'GET' ? 'settings.read' : 'settings.manage';
  if (path.startsWith('/v1/admin') || path.startsWith('/v1/partner')) return 'identity.me';
  return null;
}

function partnerPath(partnerId: string, partners: typeof allDemoPartners): string[] {
  const path: string[] = [];
  let partner = partners.find((item) => item.id === partnerId);
  while (partner) {
    path.unshift(partner.id);
    partner = partner.parentId ? partners.find((item) => item.id === partner!.parentId) : undefined;
  }
  return path;
}

function actorPartnerScope(actor: DemoUser | null, partners: typeof allDemoPartners): Set<string> {
  if (!actor?.partner) return new Set();
  return new Set(
    scopedPartnerIds(
      actor.partner.id,
      partners.map((partner) => ({ id: partner.id, path: partnerPath(partner.id, partners) })),
    ),
  );
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function readBody(body: BodyInit | null | undefined): Record<string, unknown> {
  if (typeof body !== 'string') return {};
  try {
    return JSON.parse(body) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function mockApiFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  await new Promise((resolve) => setTimeout(resolve, 200 + Math.floor(Math.random() * 301)));
  const faultRate = Number(window.localStorage.getItem('franchise-crm-mock-error-rate') ?? '0.01');
  if (Number.isFinite(faultRate) && faultRate > 0 && Math.random() < faultRate)
    return json({ message: 'A temporary demo service issue occurred. Please try again.' }, 503);
  const url = new URL(
    typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    'http://demo.local',
  );
  const path = url.pathname.replace(/^\/api(?=\/)/, '');
  const method = (init.method ?? 'GET').toUpperCase();
  const body = readBody(init.body);
  const headers = new Headers(init.headers);
  const clientIp = headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'demo-local-client';

  const actor = currentDemoUser();
  if (path.startsWith('/v1/admin') && actor && actor.kind !== 'admin')
    return json({ message: 'Administrator access is required.' }, 403);
  if (
    actor?.partner?.status === 'suspended' &&
    path !== '/v1/auth/me' &&
    path !== '/v1/auth/logout'
  )
    return json(
      { message: 'This partner account is suspended. Contact operations for help.' },
      403,
    );

  const permission =
    path.startsWith('/v1/public/lead-pages/') ||
    (path.startsWith('/v1/files/kyc/applications/') && method === 'POST')
      ? null
      : requiredPermission(path, method);
  if (
    (path.startsWith('/v1/admin/commissions') || path.startsWith('/v1/admin/payouts')) &&
    actor &&
    actor.kind !== 'admin'
  )
    return json({ message: 'Administrator access is required for finance operations.' }, 403);
  if (path.startsWith('/v1/admin/tickets') && actor && actor.kind !== 'admin')
    return json({ message: 'Administrator access is required for the support queue.' }, 403);
  if (permission) {
    const denied = authorizeMockAction(currentDemoUser(), permission);
    if (denied)
      return json(
        { message: denied.message, code: denied.status === 401 ? 'UNAUTHENTICATED' : 'FORBIDDEN' },
        denied.status,
      );
  }

  if (path === '/v1/billing/plan-id-entitlements' && method === 'GET') {
    if (actor?.kind !== 'partner')
      return json({ message: 'Partner access is required for plan ID status.' }, 403);
    const timestamp = new Date().toISOString();
    return json({
      items: [
        {
          quotaSnapshot: null,
          status: 'policy_required',
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      ],
    });
  }

  if (path === '/v1/auth/csrf') return json({ csrfToken });
  if (path === '/v1/auth/login' || path === '/v1/auth/admin/login') {
    const kind = path.includes('/admin/') ? 'admin' : 'partner';
    const user = demoLoginUsers.find(
      (candidate) =>
        candidate.email.toLowerCase() === String(body.email ?? '').toLowerCase() &&
        candidate.kind === kind,
    );
    if (!user) return json({ message: 'Use one of the demo accounts listed on this screen.' }, 401);
    if (typeof body.password !== 'string' || !body.password)
      return json({ message: 'Enter your password.' }, 400);
    if (kind === 'partner') window.localStorage.setItem(sessionKey, user.id);
    else window.localStorage.setItem('franchise-crm-demo-pending-user', user.id);
    return json(
      kind === 'admin'
        ? { requiresTotp: true, status: 'totp_required' }
        : user.mustChangePassword &&
            window.localStorage.getItem(`crm-demo-password-changed:${user.id}`) !== 'yes'
          ? { requiresPasswordChange: true, status: 'password_change_required' }
          : { status: 'signed_in' },
      201,
    );
  }
  if (path === '/v1/auth/2fa/setup' && method === 'POST')
    return json(
      {
        secret: 'JBSWY3DPEHPK3PXP',
        otpauthUrl:
          'otpauth://totp/Service%20Network:admin%40servicenetwork.demo?secret=JBSWY3DPEHPK3PXP&issuer=Service%20Network',
      },
      201,
    );
  if (path === '/v1/auth/2fa/verify' && method === 'POST') {
    const pendingUser =
      window.localStorage.getItem('franchise-crm-demo-pending-user') ?? demoUsers.admin.id;
    window.localStorage.setItem(sessionKey, pendingUser);
    window.localStorage.removeItem('franchise-crm-demo-pending-user');
    return json(
      { status: 'verified', recoveryCodes: ['DEMO-4F7K-2Q9M', 'DEMO-8R3P-1V6X', 'DEMO-5C2N-7H4L'] },
      201,
    );
  }
  if (path === '/v1/auth/me') {
    const user = currentDemoUser();
    if (!user) return json({ message: 'Sign in to continue.' }, 401);
    return json({ user });
  }
  if (path === '/v1/auth/logout' && method === 'POST') {
    window.localStorage.removeItem(sessionKey);
    return json({ status: 'signed_out' }, 201);
  }
  if (path === '/v1/auth/password/forgot' && method === 'POST')
    return json({ accepted: true }, 201);
  if (path === '/v1/auth/password/reset' && method === 'POST')
    return json({ status: 'password_updated' }, 201);
  if (path === '/v1/auth/password/change' && method === 'POST') {
    const user = currentDemoUser();
    if (!user || typeof body.newPassword !== 'string' || body.newPassword.length < 12)
      return json({ message: 'Use a new password with at least 12 characters.' }, 400);
    window.localStorage.setItem(`crm-demo-password-changed:${user.id}`, 'yes');
    writeAudit('identity.password_changed', 'user', user.id);
    return json({ status: 'password_updated' }, 201);
  }
  if (path === '/v1/public/territories')
    return json([
      {
        id: '64a600000000000000000001',
        name: 'Pune Urban',
        state: 'Maharashtra',
        pinPrefixes: ['41', '42'],
        exclusive: true,
      },
    ]);
  if (path === '/v1/public/territories/availability') {
    const state = (url.searchParams.get('state') ?? '').trim().toLowerCase();
    const pin = (url.searchParams.get('pin') ?? '').trim();
    const available =
      /^[1-9][0-9]{5}$/.test(pin) &&
      state === 'maharashtra' &&
      ['41', '42'].some((prefix) => pin.startsWith(prefix));
    return json({
      available,
      territory: available ? { id: '64a600000000000000000001', name: 'Pune Urban' } : null,
    });
  }
  if (path === '/v1/public/applications/verify-email') {
    const token = url.searchParams.get('token');
    if (!token) return json({ message: 'Verification token is missing.' }, 400);
    const application = readMockData().applications.find(
      (item) => item.verificationToken === token,
    );
    if (!application)
      return json({ message: 'This verification link is invalid or expired.' }, 400);
    if (application.status === 'pending_email_verification') {
      const verifiedAt = new Date().toISOString();
      updateMockData((data) => ({
        ...data,
        applications: data.applications.map((item) =>
          item.id === application.id
            ? { ...item, status: 'submitted' as const, verifiedAt, updatedAt: verifiedAt }
            : item,
        ),
      }));
      writeAudit('application.email_verified', 'application', application.id);
    }
    return json({ verified: true });
  }
  if (path === '/v1/public/applications/status') {
    const token = url.searchParams.get('token');
    const application = readMockData().applications.find((item) => item.id === token);
    return application
      ? json({
          applicationId: application.id,
          status: application.status,
          updatedAt: application.updatedAt ?? application.receivedAt,
        })
      : json({ message: 'Application status link is invalid or expired.' }, 404);
  }
  if (path === '/v1/public/orders/status') {
    if (method !== 'POST') return json({ message: 'Order status link not found.' }, 404);
    const token = String(body.token ?? '');
    const orderId = token.startsWith('demo-order-') ? token.slice('demo-order-'.length) : '';
    const order = readMockData().orders.find((item) => item._id === orderId);
    if (!order) return json({ message: 'Order tracking link is invalid or expired.' }, 404);
    const service = demoServices.find((item) => item._id === order.serviceId);
    return json({
      orderNumber: order.orderNumber,
      status: order.status,
      serviceName: service?.name ?? 'Service request',
      updatedAt: order.updatedAt,
      events: readMockData()
        .orderEvents.filter((event) => event.orderId === order._id)
        .map((event) => ({ status: event.toStatus, date: event.createdAt, note: event.note })),
    });
  }
  if (path === '/v1/public/income-calculator') {
    if (method !== 'GET') return json({ message: 'Method not allowed.' }, 405);
    const defaults = readMockData().commissionRules.filter(
      (rule) => !rule.serviceId && !rule.planId && rule.uplineLevel === undefined,
    );
    const rates = Object.fromEntries(defaults.map((rule) => [rule.tier, rule.basisPoints]));
    return json({ rates, disclaimer: readMockData().settings.calculatorDisclaimer });
  }
  if (path === '/v1/public/applications' && method === 'POST') {
    const applicantName = String(body.applicantName ?? '').trim();
    const email = String(body.email ?? '')
      .trim()
      .toLowerCase();
    const mobile = String(body.mobile ?? '').replaceAll(' ', '');
    const businessName = String(body.businessName ?? '').trim();
    const legalType = String(body.legalType ?? '').trim();
    const city = String(body.city ?? '').trim();
    const state = String(body.state ?? '').trim();
    const pin = String(body.pin ?? '').trim();
    const requestedTier = String(body.requestedTier ?? 'retailer');
    if (
      applicantName.length < 2 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !/^\+?[0-9]{10,15}$/.test(mobile) ||
      !businessName ||
      !legalType ||
      !city ||
      !state ||
      !/^[1-9][0-9]{5}$/.test(pin) ||
      !['retailer', 'distributor', 'master_distributor'].includes(requestedTier)
    )
      return json(
        { message: 'Complete the required application fields with valid contact and PIN details.' },
        400,
      );
    const duplicate = readMockData().applications.some(
      (item) => item.email.toLowerCase() === email && item.status !== 'rejected',
    );
    if (duplicate)
      return json({ message: 'An application already exists for this email address.' }, 409);
    const applicationId = mockId();
    const verificationToken = `verify-${applicationId}`;
    const uploadToken = `upload-${applicationId}`;
    const receivedAt = new Date().toISOString();
    const applicant = {
      id: applicationId,
      applicantName,
      email,
      mobile,
      businessName,
      legalType,
      city,
      state,
      pin,
      requestedTier: requestedTier as MockApplication['requestedTier'],
      status: 'pending_email_verification' as const,
      receivedAt,
      updatedAt: receivedAt,
      verificationToken,
      uploadToken,
    };
    updateMockData((data) => ({ ...data, applications: [applicant, ...data.applications] }));
    writeAudit('application.submitted', 'application', applicationId);
    return json(
      {
        accepted: true,
        verificationRequired: true,
        applicationId,
        verificationToken,
        uploadToken,
      },
      201,
    );
  }
  if (path === '/v1/admin/applications' && method === 'GET') {
    const status = url.searchParams.get('status');
    const applications = readMockData().applications;
    const items = applications
      .filter((item) => !status || item.status === status)
      .map((item) => ({
        _id: item.id,
        ...item,
        mobile: item.mobile ?? '+91 98765 43210',
        legalType: item.legalType ?? 'Sole proprietorship',
        city: item.city ?? 'Pune',
        state: item.state ?? 'Maharashtra',
        pin: item.pin ?? '411001',
        createdAt: item.receivedAt,
      }));
    return json({ items, total: items.length, page: 1, pageSize: 20 });
  }
  if (path.endsWith('/eligible-parents')) {
    const tier = url.searchParams.get('tier');
    const requiredParentTier =
      tier === 'distributor' ? 'master_distributor' : tier === 'retailer' ? 'distributor' : '';
    return json(
      readMockData()
        .partners.filter(
          (partner) =>
            partner.status === 'active' &&
            (!requiredParentTier || partner.tier === requiredParentTier),
        )
        .map((partner) => ({
          id: partner.id,
          code: partner.code,
          businessName: partner.businessName,
          city: partner.city,
          state: partner.state,
          tier: partner.tier,
        })),
    );
  }
  if (path.startsWith('/v1/admin/applications/') && method === 'GET') {
    const id = path.split('/').at(-1);
    const item = readMockData().applications.find((application) => application.id === id);
    if (!item) return json({ message: 'Application not found.' }, 404);
    const documents = readMockData()
      .kycDocuments.filter(
        (document) => document.ownerType === 'application' && document.ownerId === item.id,
      )
      .map((document) => ({ _id: document.id, ...document }));
    return json({
      application: {
        _id: item.id,
        ...item,
        mobile: item.mobile ?? '+91 98765 43210',
        legalType: item.legalType ?? 'Sole proprietorship',
        city: item.city ?? 'Pune',
        state: item.state ?? 'Maharashtra',
        pin: item.pin ?? '411001',
        createdAt: item.receivedAt,
      },
      documents,
    });
  }
  if (path.startsWith('/v1/admin/applications/') && method === 'POST') {
    const id = path.split('/').at(-2);
    const action = path.split('/').at(-1);
    if (!id || !['approve', 'reject', 'request-info'].includes(action ?? ''))
      return json({ message: 'Choose a supported application action.' }, 404);
    const data = readMockData();
    const application = data.applications.find((item) => item.id === id);
    if (!application) return json({ message: 'Application not found.' }, 404);
    if (!['submitted', 'needs_info'].includes(application.status))
      return json({ message: 'This application is no longer awaiting review.' }, 409);
    const reason = String(body.reason ?? '').trim();
    if (action !== 'approve' && reason.length < 5)
      return json({ message: 'Add a reason of at least five characters.' }, 400);
    const requestedParentId = String(body.parentId ?? '');
    let parent: (typeof data.partners)[number] | undefined;
    if (action === 'approve' && application.requestedTier !== 'master_distributor') {
      const parentTier =
        application.requestedTier === 'retailer' ? 'distributor' : 'master_distributor';
      parent = data.partners.find(
        (candidate) =>
          candidate.id === requestedParentId &&
          candidate.status === 'active' &&
          candidate.tier === parentTier,
      );
      if (!parent)
        return json(
          { message: `Select an active ${parentTier.replaceAll('_', ' ')} parent.` },
          400,
        );
    }
    const status =
      action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'needs_info';
    const partner =
      action === 'approve'
        ? {
            id: mockId(),
            code: '',
            parentId: parent?.id ?? null,
            depth: parent ? parent.depth + 1 : 0,
            tier: application.requestedTier,
            status: 'pending_payment' as const,
            businessName: application.businessName,
            city: application.city ?? 'Pune',
            state: application.state ?? 'Maharashtra',
          }
        : undefined;
    if (partner) partner.code = `SN-MH-${partner.id.slice(-4).toUpperCase()}`;
    const updatedAt = new Date().toISOString();
    updateMockData((data) => ({
      ...data,
      applications: data.applications.map((item) =>
        item.id === id
          ? {
              ...item,
              status: status as MockApplication['status'],
              updatedAt,
              ...(action === 'approve' ? {} : { decisionReason: reason }),
              ...(parent ? { parentId: parent.id } : {}),
              ...(partner ? { partnerId: partner.id } : {}),
            }
          : item,
      ),
      ...(partner ? { partners: [partner, ...data.partners] } : {}),
    }));
    writeAudit(`application.${action}`, 'application', id, {
      reason,
      parentId: parent?.id,
      partnerId: partner?.id,
    });
    return json(
      { status: action === 'approve' ? 'pending_payment' : 'updated', partnerId: partner?.id },
      201,
    );
  }
  if (path === '/v1/admin/partners' && method === 'GET')
    return json(
      readMockData().partners.map((partner) => ({
        _id: partner.id,
        ...partner,
        path: partnerPath(partner.id, readMockData().partners),
        email: 'partner@example.demo',
        mobile: '+91 98765 43210',
        pin: '411001',
      })),
    );
  if (path.startsWith('/v1/admin/partners/') && path.endsWith('/status') && method === 'PUT') {
    const id = path.split('/')[4] ?? '';
    if (!['active', 'suspended'].includes(String(body.status)))
      return json({ message: 'Choose active or suspended status.' }, 400);
    if (!readMockData().partners.some((partner) => partner.id === id))
      return json({ message: 'Partner not found.' }, 404);
    updateMockData((data) => ({
      ...data,
      partners: data.partners.map((item) =>
        item.id === id ? { ...item, status: body.status as typeof item.status } : item,
      ),
    }));
    writeAudit(`partner.${String(body.status)}`, 'partner', id);
    return json({ status: body.status, id });
  }
  if (
    path.startsWith('/v1/admin/partners/') &&
    path.endsWith('/kyc-fields') &&
    method === 'PATCH'
  ) {
    const id = path.split('/')[4] ?? '';
    if (!readMockData().partners.some((partner) => partner.id === id))
      return json({ message: 'Partner not found.' }, 404);
    const masked: Record<string, string> = {};
    for (const [key, raw] of Object.entries(body)) {
      if (typeof raw !== 'string' || !raw.trim()) continue;
      const value = raw.trim();
      masked[key] = value.length <= 4 ? '••••' : `••••••${value.slice(-4)}`;
    }
    updateMockData((data) => ({
      ...data,
      partnerKycMasks: { ...data.partnerKycMasks, [id]: masked },
    }));
    writeAudit('partner.kyc_fields_updated', 'partner', id, { fields: Object.keys(masked) });
    return json({ updated: true, masked });
  }
  if (path.startsWith('/v1/admin/partners/') && path.endsWith('/2fa-reset') && method === 'POST') {
    const id = path.split('/')[4] ?? '';
    const partner = readMockData().partners.find((item) => item.id === id);
    if (!partner) return json({ message: 'Partner not found.' }, 404);
    writeAudit('partner.2fa_reset_requested', 'partner', id);
    return json(
      { resetIssued: true, message: 'A reset link was queued for the partner owner.' },
      201,
    );
  }
  if (path.startsWith('/v1/admin/partners/') && method === 'GET') {
    const partnerId = path.split('/').at(-1);
    const data = readMockData();
    const partner = data.partners.find((item) => item.id === partnerId);
    if (!partner) return json({ message: 'Partner not found.' }, 404);
    const documents = data.kycDocuments
      .filter((document) => document.ownerType === 'partner' && document.ownerId === partnerId)
      .map((document) => ({ _id: document.id, ...document }));
    return json({
      partner: {
        _id: partner.id,
        ...partner,
        path: partnerPath(partner.id, data.partners),
        email: 'partner@example.demo',
        mobile: '+91 98765 43210',
        pin: '411001',
      },
      documents,
      maskedKycFields: data.partnerKycMasks[partnerId ?? ''] ?? {},
      downlineCount: data.partners.filter((item) => item.parentId === partnerId).length,
    });
  }
  if (path === '/v1/admin/users' && method === 'GET') {
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    const kind = url.searchParams.get('kind');
    const matches = readMockData().adminUsers.filter(
      (user) =>
        (!kind || user.kind === kind) &&
        (!q || `${user.name} ${user.email} ${user.kind} ${user.status}`.toLowerCase().includes(q)),
    );
    const page = Math.max(1, Number(url.searchParams.get('page') ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') ?? 100)));
    const start = (page - 1) * pageSize;
    return json({
      items: matches.slice(start, start + pageSize),
      total: matches.length,
      page,
      pageSize,
    });
  }
  if (path === '/v1/admin/users' && method === 'POST') {
    const email = String(body.email ?? '')
      .trim()
      .toLowerCase();
    const name = String(body.name ?? '').trim();
    const kind = body.kind;
    const roleIds = Array.isArray(body.roleIds) ? [...new Set(body.roleIds.map(String))] : [];
    const password = typeof body.password === 'string' ? body.password : '';
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      name.length < 2 ||
      name.length > 120 ||
      !['admin', 'partner'].includes(String(kind)) ||
      password.length < 12 ||
      password.length > 128 ||
      roleIds.length !== 1 ||
      !demoRoles.some((role) => role._id === roleIds[0] && role.kind === kind)
    )
      return json(
        { message: 'Enter a name, valid email, password, account type, and matching role.' },
        400,
      );
    if (readMockData().adminUsers.some((user) => user.email === email))
      return json({ message: 'A user with that email already exists.' }, 409);
    const user: MockAdminUser = {
      _id: mockId(),
      email,
      name,
      kind: kind as 'admin' | 'partner',
      status: 'active',
      roleIds,
      createdAt: new Date().toISOString(),
    };
    updateMockData((data) => ({ ...data, adminUsers: [user, ...data.adminUsers] }));
    writeAudit('admin_user.created', 'user', user._id, { kind: user.kind, roleIds });
    return json({ user }, 201);
  }
  if (/^\/v1\/admin\/users\/[^/]+\/roles$/.test(path) && method === 'PUT') {
    const id = path.split('/').at(-2) ?? '';
    const user = readMockData().adminUsers.find((candidate) => candidate._id === id);
    if (!user) return json({ message: 'User not found.' }, 404);
    if (id === currentDemoUser()?.id)
      return json({ message: 'You cannot change your own demo role.' }, 400);
    const roleIds = Array.isArray(body.roleIds) ? [...new Set(body.roleIds.map(String))] : [];
    if (
      roleIds.length !== 1 ||
      !demoRoles.some((role) => role._id === roleIds[0] && role.kind === user.kind)
    )
      return json({ message: 'Choose exactly one role for this account type.' }, 400);
    updateMockData((data) => ({
      ...data,
      adminUsers: data.adminUsers.map((candidate) =>
        candidate._id === id ? { ...candidate, roleIds } : candidate,
      ),
    }));
    writeAudit('admin_user.roles_assigned', 'user', id, { roleIds });
    return json({ user: { ...user, roleIds } });
  }
  if (/^\/v1\/admin\/users\/[^/]+$/.test(path) && method === 'PATCH') {
    const id = path.split('/').at(-1) ?? '';
    const user = readMockData().adminUsers.find((candidate) => candidate._id === id);
    if (!user) return json({ message: 'User not found.' }, 404);
    if (!['active', 'disabled'].includes(String(body.status)))
      return json({ message: 'Choose a valid user status.' }, 400);
    if (id === currentDemoUser()?.id && body.status === 'disabled')
      return json({ message: 'You cannot disable your own demo account.' }, 400);
    updateMockData((data) => ({
      ...data,
      adminUsers: data.adminUsers.map((candidate) =>
        candidate._id === id
          ? { ...candidate, status: body.status as MockAdminUser['status'] }
          : candidate,
      ),
    }));
    writeAudit('admin_user.status_changed', 'user', id, { status: body.status });
    return json({ user: { ...user, status: body.status } });
  }
  if (path === '/v1/admin/roles' && method === 'GET')
    return json(
      demoRoles.filter((role) => role.kind === (url.searchParams.get('kind') ?? 'admin')),
    );
  if (path === '/v1/admin/audit' && method === 'GET') {
    const params = url.searchParams;
    const q = (params.get('q') ?? '').trim().toLowerCase();
    const actorId = (params.get('actorUserId') ?? '').trim().toLowerCase();
    const record = (params.get('record') ?? '').trim().toLowerCase();
    const from = params.get('from');
    const to = params.get('to');
    const fromTime = from ? Date.parse(`${from}T00:00:00.000Z`) : undefined;
    const toTime = to ? Date.parse(`${to}T00:00:00.000Z`) + 86_400_000 : undefined;
    if ((from && !Number.isFinite(fromTime)) || (to && !Number.isFinite(toTime)))
      return json({ message: 'Enter valid audit date filters.' }, 400);
    const matches = readMockData()
      .audit.filter((entry) => {
        const createdAt = Date.parse(entry.createdAt);
        const text =
          `${entry.action} ${entry.entity} ${entry.entityId ?? ''} ${entry.actorUserId ?? ''} ${JSON.stringify(entry.metadata ?? {})}`.toLowerCase();
        return (
          (!actorId ||
            String(entry.actorUserId ?? '')
              .toLowerCase()
              .includes(actorId)) &&
          (!record || `${entry.entity} ${entry.entityId ?? ''}`.toLowerCase().includes(record)) &&
          (!q || text.includes(q)) &&
          (fromTime === undefined || createdAt >= fromTime) &&
          (toTime === undefined || createdAt < toTime)
        );
      })
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    const page = Math.max(1, Number(params.get('page') ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(params.get('pageSize') ?? 100)));
    const start = (page - 1) * pageSize;
    return json({
      items: matches.slice(start, start + pageSize),
      total: matches.length,
      page,
      pageSize,
    });
  }
  if (path === '/v1/notifications' && method === 'GET') {
    const userId = currentDemoUser()?.id;
    const items = readMockData().notifications.filter((item) => item.userId === userId);
    return json({ items, total: items.length });
  }
  if (path === '/v1/notifications/read' && method === 'POST') {
    const userId = currentDemoUser()?.id;
    const id = String(body.id ?? '');
    const now = new Date().toISOString();
    updateMockData((data) => ({
      ...data,
      notifications: data.notifications.map((item) =>
        item.userId === userId && (id === 'all' || item._id === id)
          ? { ...item, readAt: now }
          : item,
      ),
    }));
    writeAudit('notification.read', 'notification', id || 'all');
    return json({ updated: true });
  }
  if (path === '/v1/search' && method === 'GET') {
    const term = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    if (term.length < 2) return json({ items: [] });
    const actor = currentDemoUser()!;
    const data = readMockData();
    const allowed = actor.partner
      ? new Set(
          scopedPartnerIds(
            actor.partner.id,
            data.partners.map((partner) => ({
              id: partner.id,
              path: partnerPath(partner.id, data.partners),
            })),
          ),
        )
      : null;
    const items = [
      ...data.partners
        .filter(
          (partner) =>
            (!allowed || allowed.has(partner.id)) &&
            `${partner.businessName} ${partner.code} ${partner.city}`.toLowerCase().includes(term),
        )
        .map((partner) => ({
          type: 'Partner',
          title: partner.businessName,
          detail: `${partner.code} · ${partner.city}`,
          href: actor.kind === 'admin' ? '/admin/partners' : '/partner/network',
        })),
      ...data.orders
        .filter(
          (order) =>
            (!allowed || allowed.has(order.partnerId)) &&
            `${order.orderNumber} ${order.customerName} ${order.status}`
              .toLowerCase()
              .includes(term),
        )
        .map((order) => ({
          type: 'Order',
          title: order.orderNumber,
          detail: `${order.customerName} · ${order.status}`,
          href: actor.kind === 'admin' ? '/admin/orders' : '/partner/orders',
        })),
      ...data.services
        .filter((service) => `${service.name} ${service.category}`.toLowerCase().includes(term))
        .map((service) => ({
          type: 'Service',
          title: service.name,
          detail: service.category,
          href: actor.kind === 'admin' ? '/admin/services' : '/partner/services',
        })),
    ].slice(0, 12);
    return json({ items });
  }
  if (path.startsWith('/v1/admin/orders/') && path.endsWith('/assign') && method === 'POST') {
    const id = path.split('/').at(-2) ?? '';
    const data = readMockData();
    const order = data.orders.find((item) => item._id === id);
    if (!order) return json({ message: 'Order not found.' }, 404);
    if (order.status !== 'submitted')
      return json({ message: 'Only new orders can be assigned.' }, 409);
    const now = new Date().toISOString();
    updateMockData((state) => ({
      ...state,
      orders: state.orders.map((item) =>
        item._id === id
          ? {
              ...item,
              assignedTo: currentDemoUser()?.id ?? null,
              status: OrderStatus.assigned,
              updatedAt: now,
            }
          : item,
      ),
      orderEvents: [
        {
          _id: BigInt(Date.now()).toString(16).padStart(24, '0'),
          orderId: id,
          fromStatus: OrderStatus.submitted,
          toStatus: OrderStatus.assigned,
          note: 'Assigned to operations',
          actorUserId: currentDemoUser()?.id ?? demoUsers.admin.id,
          createdAt: now,
        },
        ...state.orderEvents,
      ],
    }));
    writeAudit('order.assigned', 'order', id);
    return json({ status: 'assigned' });
  }
  if (path === '/v1/admin/orders' && method === 'GET') {
    const data = readMockData();
    return json({
      items: data.orders.map((order) => ({
        ...order,
        partnerName: data.partners.find((partner) => partner.id === order.partnerId)?.businessName,
        serviceName: demoServices.find((service) => service._id === order.serviceId)?.name,
      })),
      total: data.orders.length,
      page: 1,
      pageSize: data.orders.length,
    });
  }
  if (path === '/v1/admin/commissions' && method === 'GET') {
    const data = readMockData();
    const items = data.commissions.map((commission) => {
      const order = data.orders.find((item) => item._id === commission.orderId);
      return {
        ...commission,
        orderNumber: order?.orderNumber ?? '—',
        serviceName:
          demoServices.find((service) => service._id === order?.serviceId)?.name ?? 'Service',
        partnerName:
          data.partners.find((partner) => partner.id === commission.partnerId)?.businessName ??
          commission.partnerId,
      };
    });
    return json({ items, total: items.length });
  }
  if (path === '/v1/admin/commissions/rules' && method === 'GET')
    return json({ items: readMockData().commissionRules });
  if (path === '/v1/admin/commissions/rules' && method === 'PUT') {
    const rules = Array.isArray(body.items) ? body.items : [];
    if (
      rules.some(
        (rule) =>
          !rule ||
          typeof rule.tier !== 'string' ||
          (rule.serviceId !== undefined && typeof rule.serviceId !== 'string') ||
          (rule.planId !== undefined && typeof rule.planId !== 'string') ||
          (rule.uplineLevel !== undefined &&
            (!Number.isInteger(rule.uplineLevel) ||
              rule.uplineLevel < 1 ||
              rule.uplineLevel > 10)) ||
          (rule.calculationType !== undefined &&
            !['percentage', 'flat'].includes(rule.calculationType)) ||
          (rule.flatAmountPaise !== undefined &&
            (!Number.isSafeInteger(rule.flatAmountPaise) || rule.flatAmountPaise < 0)) ||
          (rule.updatedAt !== undefined && typeof rule.updatedAt !== 'string') ||
          !Number.isInteger(rule.basisPoints) ||
          rule.basisPoints < 0 ||
          rule.basisPoints > 10000,
      )
    )
      return json(
        { message: 'Commission rates must be whole basis points from 0 to 10,000.' },
        400,
      );
    const savedRules = rules.map((rule) => ({
      ...rule,
      calculationType: rule.calculationType ?? 'percentage',
      updatedAt: rule.updatedAt ?? new Date().toISOString(),
    }));
    updateMockData((data) => ({ ...data, commissionRules: savedRules }));
    writeAudit('commission.rules_updated', 'commission_rules', 'default');
    return json({ items: rules });
  }
  if (path === '/v1/admin/commissions/preview' && method === 'POST') {
    const tier = String(body.tier ?? '');
    const servicePricePaise = Number(body.servicePricePaise);
    const serviceId = String(body.serviceId ?? '');
    const planId = String(body.planId ?? '');
    const uplineLevel =
      body.uplineLevel === '' || body.uplineLevel === undefined
        ? undefined
        : Number(body.uplineLevel);
    if (
      !tier ||
      !Number.isSafeInteger(servicePricePaise) ||
      servicePricePaise <= 0 ||
      servicePricePaise > Math.floor(Number.MAX_SAFE_INTEGER / 10_000)
    )
      return json(
        { message: 'Choose a partner tier and enter a positive service price in paise.' },
        400,
      );
    const rules = readMockData().commissionRules;
    const matchingRules = rules
      .map((rule, index) => ({ rule, index }))
      .filter(
        ({ rule }) =>
          rule.tier === tier &&
          (!rule.serviceId || rule.serviceId === serviceId) &&
          (!rule.planId || rule.planId === planId) &&
          (rule.uplineLevel === undefined || rule.uplineLevel === uplineLevel),
      )
      .sort((a, b) => {
        const specificity =
          Number(Boolean(b.rule.serviceId)) +
          Number(Boolean(b.rule.planId)) +
          Number(b.rule.uplineLevel !== undefined) -
          (Number(Boolean(a.rule.serviceId)) +
            Number(Boolean(a.rule.planId)) +
            Number(a.rule.uplineLevel !== undefined));
        if (specificity) return specificity;
        const newest =
          Date.parse(String(b.rule.updatedAt ?? '')) - Date.parse(String(a.rule.updatedAt ?? ''));
        return newest || b.index - a.index;
      });
    const selectedRule =
      matchingRules[0]?.rule ??
      rules
        .filter(
          (rule) =>
            rule.tier === tier && !rule.serviceId && !rule.planId && rule.uplineLevel === undefined,
        )
        .sort(
          (a, b) => Date.parse(String(b.updatedAt ?? '')) - Date.parse(String(a.updatedAt ?? '')),
        )[0];
    if (!selectedRule)
      return json({ message: 'No commission rule is configured for this partner tier.' }, 409);
    const basisPoints = selectedRule?.basisPoints ?? 0;
    const calculationType = selectedRule?.calculationType ?? 'percentage';
    const amountPaise =
      calculationType === 'flat'
        ? Number(selectedRule?.flatAmountPaise ?? 0)
        : Math.floor((servicePricePaise * basisPoints + 5_000) / 10_000);
    if (!Number.isSafeInteger(amountPaise))
      return json({ message: 'The commission preview exceeds the supported amount.' }, 400);
    return json({ tier, basisPoints, calculationType, amountPaise });
  }
  if (path === '/v1/admin/ledger' && method === 'GET') {
    let items = readMockData().ledger;
    const search = url.searchParams.get('q')?.trim();
    const searchLower = search?.toLowerCase();
    const type = url.searchParams.get('type');
    const partnerId = url.searchParams.get('partnerId');
    if (search)
      items = items.filter(
        (item) =>
          (searchLower &&
            String(item.description ?? '')
              .toLowerCase()
              .includes(searchLower)) ||
          (/^[a-f\d]{24}$/i.test(search) &&
            [item._id, item.referenceId, item.partnerId, item.walletId].some(
              (id) => String(id ?? '').toLowerCase() === searchLower,
            )),
      );
    if (type && type !== 'all') items = items.filter((item) => item.type === type);
    if (partnerId) items = items.filter((item) => item.partnerId === partnerId);
    items.sort(
      (left, right) =>
        String(right.createdAt ?? '').localeCompare(String(left.createdAt ?? '')) ||
        String(right._id ?? '').localeCompare(String(left._id ?? '')),
    );
    const total = items.length;
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize')) || 25));
    const start = (page - 1) * pageSize;
    return json({ items: items.slice(start, start + pageSize), total, page, pageSize });
  }
  if (path === '/v1/admin/ledger/adjustments' && method === 'POST') {
    const partnerId = String(body.partnerId ?? '');
    const amountPaise = Number(body.amountPaise);
    const reason = String(body.reason ?? '').trim();
    if (!partnerId || !Number.isSafeInteger(amountPaise) || amountPaise === 0 || !reason)
      return json(
        { message: 'Choose a partner, enter a non-zero amount in paise, and add a reason.' },
        400,
      );
    const data = readMockData();
    const wallet = data.wallets.find((item) => item.partnerId === partnerId);
    if (!wallet) return json({ message: 'Wallet not found.' }, 404);
    const balanceAfterPaise = wallet.balancePaise + amountPaise;
    if (!Number.isSafeInteger(balanceAfterPaise) || balanceAfterPaise < 0)
      return json({ message: 'Adjustment would make the wallet balance negative.' }, 409);
    const now = new Date().toISOString();
    const entryId = BigInt(Date.now()).toString(16).padStart(24, '0');
    const entry = {
      _id: entryId,
      partnerId,
      walletId: wallet._id,
      type: amountPaise > 0 ? ('credit' as const) : ('debit' as const),
      amountPaise: Math.abs(amountPaise),
      balanceAfterPaise,
      referenceType: 'adjustment',
      referenceId: entryId,
      description: `Admin adjustment: ${reason}`,
      createdAt: now,
      createdBy: currentDemoUser()?.id ?? demoUsers.admin.id,
    };
    appendLedgerEntry(
      data.ledger.map((item) => ({
        id: item._id,
        direction: item.type,
        amountPaise: item.amountPaise,
        referenceId: item.referenceId,
      })),
      {
        id: entry._id,
        direction: entry.type,
        amountPaise: entry.amountPaise,
        referenceId: entry.referenceId,
      },
    );
    updateMockData((current) => ({
      ...current,
      wallets: current.wallets.map((item) =>
        item.partnerId === partnerId
          ? { ...item, balancePaise: balanceAfterPaise, updatedAt: now }
          : item,
      ),
      ledger: [entry, ...current.ledger],
    }));
    writeAudit('wallet.adjusted', 'wallet', partnerId, { reason, amountPaise });
    return json({ entry, balancePaise: balanceAfterPaise }, 201);
  }
  if (path === '/v1/admin/payouts/settings' && method === 'GET')
    return json({
      minimumPayoutPaise: readMockData().settings.minimumPayoutPaise ?? 5_000,
      tdsRateBps: readMockData().settings.tdsRateBps ?? 0,
      tdsThresholdPaise: readMockData().settings.tdsThresholdPaise ?? 0,
      approved: readMockData().settings.payoutSettingsApproved ?? false,
    });
  if (path === '/v1/admin/payouts/settings' && method === 'PUT') {
    const minimumPayoutPaise = Number(body.minimumPayoutPaise);
    const currentSettings = readMockData().settings;
    const tdsRateBps =
      body.tdsRateBps === undefined
        ? Number(currentSettings.tdsRateBps ?? 0)
        : Number(body.tdsRateBps);
    const tdsThresholdPaise =
      body.tdsThresholdPaise === undefined
        ? Number(currentSettings.tdsThresholdPaise ?? 0)
        : Number(body.tdsThresholdPaise);
    if (
      !Number.isSafeInteger(minimumPayoutPaise) ||
      minimumPayoutPaise <= 0 ||
      !Number.isSafeInteger(tdsRateBps) ||
      tdsRateBps < 0 ||
      tdsRateBps > 10_000 ||
      !Number.isSafeInteger(tdsThresholdPaise) ||
      tdsThresholdPaise < 0
    )
      return json({ message: 'Set a positive minimum payout amount in whole paise.' }, 400);
    updateMockData((data) => ({
      ...data,
      settings: {
        ...data.settings,
        minimumPayoutPaise,
        tdsRateBps,
        tdsThresholdPaise,
        payoutSettingsApproved: body.approved === true,
      },
    }));
    writeAudit('payout.settings_updated', 'payout_settings', 'global', {
      minimumPayoutPaise,
      tdsRateBps,
      tdsThresholdPaise,
      approved: body.approved === true,
    });
    return json({
      minimumPayoutPaise,
      tdsRateBps,
      tdsThresholdPaise,
      approved: body.approved === true,
    });
  }
  if (path === '/v1/admin/payouts' && method === 'GET') {
    const data = readMockData();
    const items = data.payouts.map((payout) => ({
      ...payout,
      partnerName:
        data.partners.find((partner) => partner.id === payout.partnerId)?.businessName ??
        payout.partnerId,
    }));
    return json({ items, total: items.length });
  }
  if (path === '/v1/admin/payouts/batch' && method === 'POST') {
    const sourceIds = Array.isArray(body.payoutIds) ? body.payoutIds.map(String) : [];
    const payoutIds = [...new Set(sourceIds.filter(Boolean))];
    if (!payoutIds.length || payoutIds.length !== sourceIds.length)
      return json({ message: 'Select one or more unique payout requests for this batch.' }, 400);
    const data = readMockData();
    const selected = data.payouts.filter((payout) => payoutIds.includes(payout._id));
    if (
      selected.length !== payoutIds.length ||
      selected.some((payout) => payout.status !== 'requested')
    )
      return json({ message: 'Only existing requested payouts can be batched.' }, 409);
    const batchId = mockId();
    const batchedAt = new Date().toISOString();
    const payouts = data.payouts.map((payout) =>
      payoutIds.includes(payout._id)
        ? { ...payout, status: 'batched' as const, batchId, batchedAt }
        : payout,
    );
    updateMockData((current) => ({ ...current, payouts }));
    const batch = payouts.filter((payout) => payout.batchId === batchId);
    writeAudit('payout.batch_created', 'payout_batch', batchId, { payoutIds, count: batch.length });
    return json({ batchId, payouts: batch }, 201);
  }
  const payoutExportMatch = path.match(/^\/v1\/admin\/payouts\/batches\/([^/]+)\/export$/);
  if (payoutExportMatch && method === 'GET') {
    const batchId = payoutExportMatch[1]!;
    const data = readMockData();
    const batch = data.payouts.filter((payout) => payout.batchId === batchId);
    if (!batch.length) return json({ message: 'Payout batch not found.' }, 404);
    const quote = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`;
    const lines = [
      ['partnerId', 'partnerName', 'amountPaise', 'status', 'reference'].map(quote).join(','),
      ...batch.map((payout) =>
        [
          payout.partnerId,
          data.partners.find((partner) => partner.id === payout.partnerId)?.businessName ?? '',
          payout.amountPaise,
          payout.status,
          payout.reference ?? '',
        ]
          .map(quote)
          .join(','),
      ),
    ];
    return new Response(`${lines.join('\r\n')}\r\n`, {
      status: 200,
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="payout-batch-${batchId}.csv"`,
      },
    });
  }
  if (path.startsWith('/v1/admin/payouts/') && path.endsWith('/paid') && method === 'POST') {
    const id = path.split('/').at(-2) ?? '';
    const payout = readMockData().payouts.find((item) => item._id === id);
    if (!payout || payout.status !== 'batched')
      return json({ message: 'Batched payout not found.' }, 409);
    const reference = String(body.reference ?? '').trim();
    if (reference.length < 4 || reference.length > 80)
      return json({ message: 'Enter a bank transfer reference between 4 and 80 characters.' }, 400);
    updateMockData((data) => ({
      ...data,
      payouts: data.payouts.map((item) =>
        item._id === id
          ? {
              ...item,
              status: 'paid' as const,
              processedAt: new Date().toISOString(),
              reference,
            }
          : item,
      ),
    }));
    writeAudit('payout.marked_paid', 'payout', id);
    return json({ status: 'paid' }, 201);
  }
  if (path === '/v1/admin/tickets' && method === 'GET') {
    const data = readMockData();
    const items = data.tickets.map((ticket) => ({
      ...ticket,
      partnerName:
        data.partners.find((partner) => partner.id === ticket.partnerId)?.businessName ??
        ticket.partnerId,
    }));
    return json({ items, total: items.length });
  }
  if (path.startsWith('/v1/admin/tickets/') && path.endsWith('/messages') && method === 'POST') {
    const id = path.split('/').at(-2) ?? '';
    const data = readMockData();
    const ticket = data.tickets.find((item) => item._id === id);
    if (!ticket) return json({ message: 'Ticket not found.' }, 404);
    const bodyText = String(body.message ?? '').trim();
    if (!bodyText || bodyText.length > 2000)
      return json({ message: 'Write a reply of up to 2,000 characters.' }, 400);
    const message: MockTicketMessage = {
      id: mockId(),
      authorType: 'support',
      authorName: currentDemoUser()?.name ?? 'Support team',
      body: bodyText,
      createdAt: new Date().toISOString(),
    };
    updateMockData((current) => ({
      ...current,
      tickets: current.tickets.map((item) =>
        item._id === id ? { ...item, messages: [...item.messages, message] } : item,
      ),
    }));
    writeAudit('ticket.message_added', 'ticket', id, { authorType: 'support' });
    return json({ message }, 201);
  }
  if (path.startsWith('/v1/admin/tickets/') && method === 'GET') {
    const data = readMockData();
    const id = path.split('/').at(-1) ?? '';
    const ticket = data.tickets.find((item) => item._id === id);
    if (!ticket) return json({ message: 'Ticket not found.' }, 404);
    return json({
      ticket: {
        ...ticket,
        partnerName:
          data.partners.find((partner) => partner.id === ticket.partnerId)?.businessName ??
          ticket.partnerId,
      },
      messages: ticket.messages,
    });
  }
  if (path.startsWith('/v1/admin/tickets/') && method === 'PATCH') {
    const id = path.split('/').at(-1) ?? '';
    if (!['open', 'in_progress', 'waiting', 'resolved', 'closed'].includes(String(body.status)))
      return json({ message: 'Choose a valid ticket status.' }, 400);
    if (!readMockData().tickets.some((item) => item._id === id))
      return json({ message: 'Ticket not found.' }, 404);
    updateMockData((data) => ({
      ...data,
      tickets: data.tickets.map((item) =>
        item._id === id
          ? {
              ...item,
              status: body.status as typeof item.status,
              updatedAt: new Date().toISOString(),
            }
          : item,
      ),
    }));
    writeAudit('ticket.status_changed', 'ticket', id, { status: body.status });
    return json({ status: body.status });
  }
  if (path === '/v1/admin/reports' && method === 'GET') {
    const data = readMockData();
    const statuses = new Map<string, { count: number; grossValuePaise: number }>();
    const partnerActivity = new Map<
      string,
      { orderCount: number; completedOrderCount: number; grossValuePaise: number }
    >();
    for (const order of data.orders) {
      const grossValuePaise = Number(order.totalPaise ?? order.amountPaise ?? 0);
      const status = statuses.get(order.status) ?? { count: 0, grossValuePaise: 0 };
      status.count += 1;
      status.grossValuePaise += grossValuePaise;
      statuses.set(order.status, status);

      const activity = partnerActivity.get(order.partnerId) ?? {
        orderCount: 0,
        completedOrderCount: 0,
        grossValuePaise: 0,
      };
      activity.orderCount += 1;
      if (order.status === 'completed') activity.completedOrderCount += 1;
      activity.grossValuePaise += grossValuePaise;
      partnerActivity.set(order.partnerId, activity);
    }
    const partnerRows = [...partnerActivity].map(([partnerId, activity]) => ({
      partnerId,
      businessName:
        data.partners.find((partner) => partner.id === partnerId)?.businessName ?? partnerId,
      ...activity,
    }));
    const report = {
      generatedAt: new Date().toISOString(),
      summary: {
        orderCount: data.orders.length,
        grossOrderValuePaise: data.orders.reduce(
          (sum, order) => sum + Number(order.totalPaise ?? order.amountPaise ?? 0),
          0,
        ),
        completedOrderCount: data.orders.filter((order) => order.status === 'completed').length,
        partnerCount: data.partners.length,
        activePartnerCount: data.partners.filter((partner) => partner.status === 'active').length,
      },
      ordersByStatus: [...statuses]
        .map(([status, totals]) => ({ status, ...totals }))
        .sort((left, right) => left.status.localeCompare(right.status)),
      partnerActivity: partnerRows.sort(
        (left, right) =>
          right.orderCount - left.orderCount || left.businessName.localeCompare(right.businessName),
      ),
    };
    return json(report);
  }
  if (path === '/v1/admin/content' && method === 'GET')
    return json({ items: readMockData().content });
  if (path === '/v1/admin/content' && method === 'POST') {
    const normalized = normalizeContentInput(body);
    if (!normalized)
      return json({ message: 'Enter a title and content with a supported type and status.' }, 400);
    const item: MockContentRecord = {
      ...normalized,
      id: BigInt(Date.now() + Math.floor(Math.random() * 1000))
        .toString(16)
        .padStart(24, '0'),
      createdAt: new Date().toISOString(),
    };
    updateMockData((data) => ({ ...data, content: [item, ...data.content] }));
    writeAudit('content.created', item.type, item.id);
    if (item.type === 'announcement' && item.status === 'published')
      writeAudit('content.notice_published', 'notice', item.id);
    return json({ item, notice: item }, 201);
  }
  const contentItemMatch = /^\/v1\/admin\/content\/([^/]+)$/.exec(path);
  if (contentItemMatch && method === 'PUT') {
    const id = contentItemMatch[1]!;
    const current = readMockData().content.find((item) => item.id === id);
    if (!current) return json({ message: 'Content item not found.' }, 404);
    const normalized = normalizeContentInput({ ...current, ...body, type: current.type });
    if (!normalized)
      return json({ message: 'Enter a title and content with a supported type and status.' }, 400);
    const item: MockContentRecord = { ...current, ...normalized };
    updateMockData((data) => ({
      ...data,
      content: data.content.map((record) => (record.id === id ? item : record)),
    }));
    writeAudit('content.updated', item.type, id);
    return json({ item });
  }
  if (path === '/v1/admin/settings' && method === 'GET')
    return json({ settings: readMockData().settings });
  if (path === '/v1/public/site' && method === 'GET')
    return json({ legalPages: readMockData().settings.legalPages });
  if (path === '/v1/admin/settings' && method === 'PUT') {
    const current = readMockData().settings;
    const currentLegalPages = current.legalPages ?? { terms: '', privacy: '', refunds: '' };
    const emailInput =
      body.emailTemplates && typeof body.emailTemplates === 'object'
        ? (body.emailTemplates as Record<string, unknown>)
        : {};
    const slaInput =
      body.slaDefaults && typeof body.slaDefaults === 'object'
        ? (body.slaDefaults as Record<string, unknown>)
        : {};
    const emailTemplates: typeof current.emailTemplates = {
      ...current.emailTemplates,
      applicationReceived:
        typeof emailInput.applicationReceived === 'string'
          ? emailInput.applicationReceived
          : current.emailTemplates.applicationReceived,
      applicationApproved:
        typeof emailInput.applicationApproved === 'string'
          ? emailInput.applicationApproved
          : current.emailTemplates.applicationApproved,
      orderStatusUpdate:
        typeof emailInput.orderStatusUpdate === 'string'
          ? emailInput.orderStatusUpdate
          : current.emailTemplates.orderStatusUpdate,
    };
    const slaDefaults = {
      firstResponseHours: Number(
        slaInput.firstResponseHours ?? current.slaDefaults.firstResponseHours,
      ),
      resolutionHours: Number(slaInput.resolutionHours ?? current.slaDefaults.resolutionHours),
    };
    const invoicePrefix = String(body.invoicePrefix ?? current.invoicePrefix)
      .trim()
      .toUpperCase();
    const invoiceNumberFormat = String(
      body.invoiceNumberFormat ?? current.invoiceNumberFormat,
    ).trim();
    if (typeof body.gstin !== 'string' || !/^\d{2}[A-Z0-9]{13}$/.test(body.gstin))
      return json({ message: 'Enter a valid 15-character GSTIN.' }, 400);
    if (
      !Number.isInteger(body.gstRateBps) ||
      Number(body.gstRateBps) < 0 ||
      Number(body.gstRateBps) > 2800
    )
      return json({ message: 'GST rate must be between 0 and 2,800 basis points.' }, 400);
    if (
      !/^[A-Z0-9-]{1,8}$/.test(invoicePrefix) ||
      invoiceNumberFormat.length < 1 ||
      invoiceNumberFormat.length > 40
    )
      return json({ message: 'Enter a valid invoice prefix and number format.' }, 400);
    if (
      Object.values(emailTemplates).some(
        (template) => typeof template !== 'string' || template.length < 1 || template.length > 2000,
      )
    )
      return json({ message: 'Email templates must contain between 1 and 2,000 characters.' }, 400);
    if (
      !Number.isInteger(slaDefaults.firstResponseHours) ||
      !Number.isInteger(slaDefaults.resolutionHours) ||
      slaDefaults.firstResponseHours < 1 ||
      slaDefaults.firstResponseHours > 720 ||
      slaDefaults.resolutionHours < slaDefaults.firstResponseHours ||
      slaDefaults.resolutionHours > 720
    )
      return json(
        {
          message:
            'SLA targets must be whole hours from 1 to 720, with resolution no earlier than first response.',
        },
        400,
      );
    const settings = {
      gstin: body.gstin,
      gstRateBps: Number(body.gstRateBps),
      intraState: typeof body.intraState === 'boolean' ? body.intraState : current.intraState,
      invoicePrefix,
      invoiceNumberFormat,
      emailTemplates,
      slaDefaults,
      minimumPayoutPaise: current.minimumPayoutPaise ?? 5_000,
      tdsRateBps: current.tdsRateBps ?? 0,
      tdsThresholdPaise: current.tdsThresholdPaise ?? 0,
      payoutSettingsApproved: current.payoutSettingsApproved ?? false,
      calculatorDisclaimer:
        typeof body.calculatorDisclaimer === 'string'
          ? body.calculatorDisclaimer.trim()
          : current.calculatorDisclaimer,
      legalPages:
        body.legalPages && typeof body.legalPages === 'object'
          ? {
              terms:
                typeof (body.legalPages as Record<string, unknown>).terms === 'string'
                  ? String((body.legalPages as Record<string, unknown>).terms).trim()
                  : currentLegalPages.terms,
              privacy:
                typeof (body.legalPages as Record<string, unknown>).privacy === 'string'
                  ? String((body.legalPages as Record<string, unknown>).privacy).trim()
                  : currentLegalPages.privacy,
              refunds:
                typeof (body.legalPages as Record<string, unknown>).refunds === 'string'
                  ? String((body.legalPages as Record<string, unknown>).refunds).trim()
                  : currentLegalPages.refunds,
            }
          : currentLegalPages,
    };
    updateMockData((data) => ({ ...data, settings }));
    writeAudit('settings.updated', 'settings', 'portal');
    return json({ settings });
  }
  if (path.startsWith('/v1/services/') && path.endsWith('/form') && method === 'GET') {
    const serviceId = path.split('/').at(-2) ?? '';
    const data = readMockData();
    const service = data.services.find(
      (item) => item._id === serviceId && item.active && item.basePricePaise !== null,
    );
    const form = data.serviceForms.find((item) => item.serviceId === serviceId);
    const current = form?.versions.at(-1);
    if (!service || !current) return json({ message: 'Published service form not found.' }, 404);
    return json({
      serviceId,
      serviceKey: service.key,
      serviceName: service.name,
      category: service.category,
      version: current.version,
      fields: current.fields,
      versionCount: form?.versions.length ?? 0,
    });
  }
  if (path === '/v1/services/categories' && method === 'GET') {
    const data = readMockData();
    const categories = [
      ...new Set(
        data.services.filter((service) => service.active).map((service) => service.category),
      ),
    ].sort((left, right) => left.localeCompare(right));
    const page = Math.max(1, Number(url.searchParams.get('page') ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') ?? 100)));
    return json({
      items: categories.slice((page - 1) * pageSize, page * pageSize).map((name, index) => ({
        _id: `64b0000000000000000000${String(index + 1).padStart(2, '0')}`,
        key: name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, ''),
        name,
        active: true,
        sortOrder: index,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })),
      total: categories.length,
      page,
      pageSize,
    });
  }
  if (path === '/v1/services' && method === 'GET') {
    const items = readMockData()
      .services.filter((service) => service.active)
      .map((service) => ({
        _id: service._id,
        key: service.key,
        name: service.name,
        category: service.category,
        active: service.active,
        basePricePaise: service.basePricePaise,
        gstRateBps: service.gstRateBps,
        requiredDocuments: service.requiredDocuments,
        turnaroundHours: service.turnaroundHours,
        createdAt: service.createdAt,
        updatedAt: service.updatedAt,
      }));
    return json({ items, total: items.length });
  }
  if (path === '/v1/admin/services' && method === 'GET') {
    const items = readMockData().services;
    return json({
      items,
      total: items.length,
      categories: [...new Set(items.map((service) => service.category))].sort(),
    });
  }
  if (path === '/v1/admin/services' && method === 'POST') {
    const key = String(body.key ?? '')
      .trim()
      .toLowerCase();
    const name = String(body.name ?? '').trim();
    const category = String(body.category ?? '').trim();
    const basePricePaise = Number(body.basePricePaise);
    const costPaise = Number(body.costPaise);
    const gstRateBps = Number(body.gstRateBps);
    const requiredDocuments = Array.isArray(body.requiredDocuments)
      ? body.requiredDocuments.map((value) => String(value).trim()).filter(Boolean)
      : [];
    const turnaroundHours = Number(body.turnaroundHours);
    const active = body.active === undefined ? true : body.active;
    if (
      !/^[a-z][a-z0-9_]{2,39}$/.test(key) ||
      name.length < 3 ||
      name.length > 120 ||
      category.length < 2 ||
      category.length > 80 ||
      !Number.isSafeInteger(basePricePaise) ||
      basePricePaise < 0 ||
      !Number.isSafeInteger(costPaise) ||
      costPaise < 0 ||
      costPaise > basePricePaise ||
      !Number.isInteger(gstRateBps) ||
      gstRateBps < 0 ||
      gstRateBps > 2800 ||
      !Array.isArray(body.requiredDocuments) ||
      requiredDocuments.length > 20 ||
      !Number.isSafeInteger(turnaroundHours) ||
      turnaroundHours < 1 ||
      turnaroundHours > 8760 ||
      typeof active !== 'boolean'
    )
      return json(
        {
          message:
            'Enter valid service details, integer prices, required documents, and turnaround hours.',
        },
        400,
      );
    if (readMockData().services.some((service) => service.key === key))
      return json({ message: 'A service with this key already exists.' }, 409);
    const now = new Date().toISOString();
    const service = {
      _id: mockId(),
      key,
      name,
      category,
      active,
      priceConfigured: true,
      basePricePaise,
      costPaise,
      gstRateBps,
      requiredDocuments,
      turnaroundHours,
      createdAt: now,
      updatedAt: now,
    };
    updateMockData((data) => ({
      ...data,
      services: [service, ...data.services],
      serviceForms: [...data.serviceForms, createServiceForm(service)],
    }));
    writeAudit('service.created', 'service', service._id, { category: service.category });
    return json({ service }, 201);
  }
  if (path.startsWith('/v1/admin/services/') && method === 'PATCH') {
    const id = path.split('/').at(-1) ?? '';
    const current = readMockData().services.find((item) => item._id === id);
    if (!current) return json({ message: 'Service not found.' }, 404);
    const updated = {
      ...current,
      key: body.key === undefined ? current.key : String(body.key).trim().toLowerCase(),
      name: body.name === undefined ? current.name : String(body.name).trim(),
      category: body.category === undefined ? current.category : String(body.category).trim(),
      basePricePaise:
        body.basePricePaise === undefined ? current.basePricePaise : Number(body.basePricePaise),
      costPaise: body.costPaise === undefined ? current.costPaise : Number(body.costPaise),
      gstRateBps: body.gstRateBps === undefined ? current.gstRateBps : Number(body.gstRateBps),
      requiredDocuments:
        body.requiredDocuments === undefined
          ? current.requiredDocuments
          : Array.isArray(body.requiredDocuments)
            ? body.requiredDocuments.map((value) => String(value).trim()).filter(Boolean)
            : (null as unknown as string[]),
      turnaroundHours:
        body.turnaroundHours === undefined ? current.turnaroundHours : Number(body.turnaroundHours),
      active: body.active === undefined ? current.active : (body.active as boolean),
      updatedAt: new Date().toISOString(),
    };
    if (
      !/^[a-z][a-z0-9_]{2,39}$/.test(updated.key) ||
      updated.name.length < 3 ||
      updated.name.length > 120 ||
      updated.category.length < 2 ||
      updated.category.length > 80 ||
      !Number.isSafeInteger(updated.basePricePaise) ||
      updated.basePricePaise < 0 ||
      !Number.isSafeInteger(updated.costPaise) ||
      updated.costPaise < 0 ||
      updated.costPaise > updated.basePricePaise ||
      !Number.isInteger(updated.gstRateBps) ||
      updated.gstRateBps < 0 ||
      updated.gstRateBps > 2800 ||
      !Array.isArray(updated.requiredDocuments) ||
      updated.requiredDocuments.length > 20 ||
      !Number.isSafeInteger(updated.turnaroundHours) ||
      updated.turnaroundHours < 1 ||
      updated.turnaroundHours > 8760 ||
      typeof updated.active !== 'boolean'
    )
      return json(
        {
          message:
            'Enter valid service details, integer prices, required documents, and turnaround hours.',
        },
        400,
      );
    if (
      readMockData().services.some((service) => service._id !== id && service.key === updated.key)
    )
      return json({ message: 'A service with this key already exists.' }, 409);
    updateMockData((data) => ({
      ...data,
      services: data.services.map((item) => (item._id === id ? updated : item)),
    }));
    writeAudit('service.updated', 'service', id, {
      active: updated.active,
      category: updated.category,
    });
    writeAudit('service.pricing_updated', 'service', id);
    return json({ service: updated });
  }
  if (path === '/v1/admin/forms' && method === 'GET') {
    const data = readMockData();
    const items = data.serviceForms.map((form) => {
      const service = data.services.find((item) => item._id === form.serviceId);
      const current = form.versions.at(-1);
      return {
        serviceId: form.serviceId,
        key: service?.key ?? '',
        serviceName: service?.name ?? 'Removed service',
        category: service?.category ?? '',
        version: current?.version ?? 0,
        fields: current?.fields ?? [],
        versionCount: form.versions.length,
      };
    });
    return json({ items, total: items.length });
  }
  if (path.startsWith('/v1/admin/forms/') && method === 'GET') {
    const serviceId = path.split('/').at(-1) ?? '';
    const form = readMockData().serviceForms.find((item) => item.serviceId === serviceId);
    if (!form) return json({ message: 'Service form not found.' }, 404);
    const current = form.versions.at(-1);
    return current
      ? json({ form: current, versionCount: form.versions.length })
      : json({ message: 'Service form has no versions.' }, 404);
  }
  if (path.startsWith('/v1/admin/forms/') && method === 'PUT') {
    const serviceId = path.split('/').at(-1) ?? '';
    const form = readMockData().serviceForms.find((item) => item.serviceId === serviceId);
    if (!form) return json({ message: 'Service form not found.' }, 404);
    const fields = body.fields;
    const current = form.versions.at(-1);
    if (
      body.expectedVersion !== undefined &&
      Number(body.expectedVersion) !== (current?.version ?? 0)
    )
      return json({ message: 'Service form changed; reload before saving.' }, 409);
    const validTypes = [
      'text',
      'textarea',
      'number',
      'email',
      'phone',
      'date',
      'select',
      'checkbox',
    ];
    if (!Array.isArray(fields) || fields.length < 1 || fields.length > 40)
      return json({ message: 'Add between 1 and 40 fields to the service form.' }, 400);
    const normalized = fields.map((value) => {
      const field = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
      return {
        key: String(field.key ?? '').trim(),
        label: String(field.label ?? '').trim(),
        type: String(field.type ?? '') as ServiceFormField['type'],
        required: field.required as boolean,
        options: Array.isArray(field.options)
          ? field.options.map((option) => String(option).trim()).filter(Boolean)
          : [],
      };
    });
    const keys = normalized.map((field) => field.key);
    const invalid = normalized.some(
      (field) =>
        !/^[a-z][a-z0-9_]{1,49}$/.test(field.key) ||
        field.label.length < 2 ||
        field.label.length > 100 ||
        !validTypes.includes(field.type) ||
        typeof field.required !== 'boolean' ||
        field.options.length > 20 ||
        (field.type === 'select' && field.options.length < 2) ||
        (field.type !== 'select' && field.options.length > 0),
    );
    if (invalid || new Set(keys).size !== keys.length)
      return json(
        {
          message:
            'Use unique field keys, labels, supported types, and valid options for select fields.',
        },
        400,
      );
    const version = {
      version: (current?.version ?? 0) + 1,
      fields: normalized,
      createdAt: new Date().toISOString(),
    };
    updateMockData((data) => ({
      ...data,
      serviceForms: data.serviceForms.map((item) =>
        item.serviceId === serviceId ? { ...item, versions: [...item.versions, version] } : item,
      ),
    }));
    writeAudit('service.form_saved', 'service_form', serviceId, {
      version: version.version,
      fieldCount: fields.length,
    });
    return json({ version: version.version, form: version });
  }
  if (path === '/v1/plans' && method === 'GET') {
    const items = readMockData().plans.filter((plan) => plan.active);
    return json({ items, total: items.length });
  }
  if (path === '/v1/admin/plans' && method === 'GET') {
    const items = readMockData().plans;
    return json({ items, total: items.length });
  }
  if (path === '/v1/admin/plans' && method === 'POST') {
    const name = String(body.name ?? '').trim();
    const description = String(body.description ?? '').trim();
    const tier = String(body.tier ?? '');
    const minPricePaise = Number(body.minPricePaise);
    const maxPricePaise = Number(body.maxPricePaise);
    const idQuota = Number(body.idQuota);
    const active = body.active === undefined ? true : body.active;
    if (
      name.length < 3 ||
      name.length > 80 ||
      description.length > 500 ||
      !['retailer', 'distributor', 'master_distributor'].includes(tier) ||
      !Number.isSafeInteger(minPricePaise) ||
      minPricePaise < 0 ||
      !Number.isSafeInteger(maxPricePaise) ||
      maxPricePaise < minPricePaise ||
      !Number.isSafeInteger(idQuota) ||
      idQuota < 1 ||
      typeof active !== 'boolean'
    )
      return json(
        { message: 'Enter a plan name, valid price band, partner tier, and positive ID quota.' },
        400,
      );
    if (readMockData().plans.some((plan) => plan.name.toLowerCase() === name.toLowerCase()))
      return json({ message: 'A plan with this name already exists.' }, 409);
    const now = new Date().toISOString();
    const plan: MockPlan = {
      id: mockId(),
      name,
      description,
      tier: tier as MockPlan['tier'],
      minPricePaise,
      maxPricePaise,
      idQuota,
      active,
      demoOnly: true,
      createdAt: now,
      updatedAt: now,
    };
    updateMockData((data) => ({ ...data, plans: [plan, ...data.plans] }));
    writeAudit('plan.created', 'plan', plan.id, { tier: plan.tier });
    return json({ plan }, 201);
  }
  if (path.startsWith('/v1/admin/plans/') && method === 'PATCH') {
    const id = path.split('/').at(-1) ?? '';
    const current = readMockData().plans.find((plan) => plan.id === id);
    if (!current) return json({ message: 'Plan not found.' }, 404);
    const name = body.name === undefined ? current.name : String(body.name).trim();
    const description =
      body.description === undefined ? current.description : String(body.description).trim();
    const tier = body.tier === undefined ? current.tier : String(body.tier);
    const minPricePaise =
      body.minPricePaise === undefined ? current.minPricePaise : Number(body.minPricePaise);
    const maxPricePaise =
      body.maxPricePaise === undefined ? current.maxPricePaise : Number(body.maxPricePaise);
    const idQuota = body.idQuota === undefined ? current.idQuota : Number(body.idQuota);
    const active = body.active === undefined ? current.active : body.active;
    if (
      name.length < 3 ||
      name.length > 80 ||
      description.length > 500 ||
      !['retailer', 'distributor', 'master_distributor'].includes(tier) ||
      !Number.isSafeInteger(minPricePaise) ||
      minPricePaise < 0 ||
      !Number.isSafeInteger(maxPricePaise) ||
      maxPricePaise < minPricePaise ||
      !Number.isSafeInteger(idQuota) ||
      idQuota < 1 ||
      typeof active !== 'boolean'
    )
      return json(
        { message: 'Enter a plan name, valid price band, partner tier, and positive ID quota.' },
        400,
      );
    if (
      readMockData().plans.some(
        (plan) => plan.id !== id && plan.name.toLowerCase() === name.toLowerCase(),
      )
    )
      return json({ message: 'A plan with this name already exists.' }, 409);
    const updated: MockPlan = {
      ...current,
      name,
      description,
      tier: tier as MockPlan['tier'],
      minPricePaise,
      maxPricePaise,
      idQuota,
      active,
      updatedAt: new Date().toISOString(),
    };
    updateMockData((data) => ({
      ...data,
      plans: data.plans.map((plan) => (plan.id === id ? updated : plan)),
    }));
    writeAudit('plan.updated', 'plan', id, { active: updated.active, tier: updated.tier });
    return json({ plan: updated });
  }
  if (path === '/v1/orders' && method === 'GET') {
    const actor = currentDemoUser()!;
    const paramsPartner = url.searchParams.get('partnerId');
    const data = readMockData();
    const actorPartner = actor.partner?.id;
    const allowedIds = actorPartner
      ? new Set(
          scopedPartnerIds(
            actorPartner,
            data.partners.map((partner) => ({
              id: partner.id,
              path: partnerPath(partner.id, data.partners),
            })),
          ),
        )
      : null;
    let items = data.orders.filter((order) => !allowedIds || allowedIds.has(order.partnerId));
    if (paramsPartner)
      items = items.filter(
        (item) =>
          item.partnerId === paramsPartner && (!allowedIds || allowedIds.has(paramsPartner)),
      );
    const status = url.searchParams.get('status');
    if (status) items = items.filter((item) => item.status === status);
    const page = Number(url.searchParams.get('page') ?? 1);
    const pageSize = Number(url.searchParams.get('pageSize') ?? 20);
    return json({
      items: items.slice((page - 1) * pageSize, page * pageSize),
      total: items.length,
      page,
      pageSize,
    });
  }
  if (path.startsWith('/v1/orders/') && method === 'GET') {
    const order = readMockData().orders.find((item) => item._id === path.split('/').at(-1));
    const actor = currentDemoUser();
    if (!order) return json({ message: 'Order not found.' }, 404);
    if (
      actor?.partner &&
      !scopedPartnerIds(
        actor.partner.id,
        readMockData().partners.map((partner) => ({
          id: partner.id,
          path: partnerPath(partner.id, readMockData().partners),
        })),
      ).includes(order.partnerId)
    )
      return json({ message: 'Order not found.' }, 404);
    return json({
      order,
      events: readMockData().orderEvents.filter((event) => event.orderId === order._id),
      documents: readMockData().orderDocuments.filter((document) => document.orderId === order._id),
    });
  }
  if (path === '/v1/orders' && method === 'POST') {
    const actor = currentDemoUser()!;
    const partnerId = actor.partner?.id;
    const service = demoServices.find((item) => item._id === body.serviceId);
    const amountPaise = Number(body.amountPaise ?? service?.basePricePaise);
    if (!partnerId || !service || !Number.isSafeInteger(amountPaise) || amountPaise <= 0)
      return json({ message: 'Choose a valid service and amount.' }, 400);
    const data = readMockData();
    const wallet = data.wallets.find((item) => item.partnerId === partnerId);
    if (!wallet || wallet.balancePaise < amountPaise)
      return json({ message: 'Your wallet balance is too low for this order.' }, 409);
    const now = new Date().toISOString();
    const id = BigInt(Date.now() + Math.floor(Math.random() * 1000))
      .toString(16)
      .padStart(24, '0');
    const gst = calculateLineGst(
      [{ subtotal: Money.fromPaise(amountPaise), rateBasisPoints: service.gstRateBps }],
      true,
    );
    const gstPaise = gst.cgst.paise + gst.sgst.paise + gst.igst.paise;
    const order = {
      _id: id,
      orderNumber: `SN-26-${id.slice(-6)}`,
      partnerId,
      customerId: null,
      serviceId: service._id,
      status: OrderStatus.submitted,
      amountPaise,
      gstPaise,
      totalPaise: amountPaise + gstPaise,
      ...(typeof body.formVersion === 'number' &&
      Number.isSafeInteger(body.formVersion) &&
      body.formVersion > 0
        ? { formVersion: body.formVersion }
        : {}),
      ...(body.formData && typeof body.formData === 'object' && !Array.isArray(body.formData)
        ? { formData: body.formData as Record<string, unknown> }
        : {}),
      assignedTo: null,
      customerName: String(body.customerName ?? 'Demo customer'),
      createdAt: now,
      updatedAt: now,
    };
    const entry = {
      _id: id,
      partnerId,
      walletId: wallet._id,
      type: 'debit' as const,
      amountPaise,
      balanceAfterPaise: wallet.balancePaise - amountPaise,
      referenceType: 'order',
      referenceId: id,
      description: `Order ${order.orderNumber}`,
      createdAt: now,
      createdBy: actor.id,
    };
    appendLedgerEntry(
      data.ledger.map((item) => ({
        id: item._id,
        direction: item.type,
        amountPaise: item.amountPaise,
        referenceId: item.referenceId,
      })),
      { id: entry._id, direction: entry.type, amountPaise, referenceId: id },
    );
    updateMockData((current) => ({
      ...current,
      orders: [order, ...current.orders],
      wallets: current.wallets.map((item) =>
        item.partnerId === partnerId
          ? { ...item, balancePaise: item.balancePaise - amountPaise, updatedAt: now }
          : item,
      ),
      ledger: [entry, ...current.ledger],
      orderEvents: [
        {
          _id: `${id.slice(0, 23)}1`,
          orderId: id,
          fromStatus: null,
          toStatus: OrderStatus.submitted,
          note: 'Order submitted',
          actorUserId: actor.id,
          createdAt: now,
        },
        ...current.orderEvents,
      ],
    }));
    writeAudit('order.created', 'order', id);
    return json({ order, trackingToken: `demo-order-${id}` }, 201);
  }
  if (path.startsWith('/v1/orders/') && path.endsWith('/status') && method === 'PUT') {
    const id = path.split('/').at(-2) ?? '';
    const nextStatus = String(body.status) as OrderStatusValue;
    const data = readMockData();
    const current = data.orders.find((item) => item._id === id);
    if (!current) return json({ message: 'Order not found.' }, 404);
    if (!canTransitionOrder(current.status as OrderStatusValue, nextStatus))
      return json({ message: `Order cannot move from ${current.status} to ${nextStatus}.` }, 409);
    const now = new Date().toISOString();
    updateMockData((state) => ({
      ...state,
      orders: state.orders.map((item) =>
        item._id === id ? { ...item, status: nextStatus, updatedAt: now } : item,
      ),
      orderEvents: [
        {
          _id: `${id.slice(0, 23)}${(state.orderEvents.length % 9) + 1}`,
          orderId: id,
          fromStatus: current.status,
          toStatus: nextStatus,
          note: String(body.note ?? 'Status updated by operations'),
          actorUserId: currentDemoUser()?.id ?? demoUsers.admin.id,
          createdAt: now,
        },
        ...state.orderEvents,
      ],
    }));
    writeAudit('order.status_changed', 'order', id);
    return json({ order: { ...current, status: nextStatus, updatedAt: now } }, 200);
  }
  if (path.startsWith('/v1/orders/') && path.endsWith('/documents') && method === 'POST') {
    const id = path.split('/').at(-2) ?? '';
    const file = init.body instanceof FormData ? init.body.get('file') : null;
    if (!file || typeof file === 'string')
      return json({ message: 'Choose a document to attach.' }, 400);
    if (file.size > 10 * 1024 * 1024)
      return json({ message: 'Order documents must be 10 MB or smaller.' }, 413);
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type))
      return json({ message: 'Use a PDF, JPEG, or PNG document.' }, 415);
    const attachment = {
      id: BigInt(Date.now()).toString(16).padStart(24, '0'),
      orderId: id,
      name: file.name,
      contentType: file.type,
      sizeBytes: file.size,
      visibility: 'private' as const,
      createdAt: new Date().toISOString(),
    };
    updateMockData((data) => ({ ...data, orderDocuments: [attachment, ...data.orderDocuments] }));
    writeAudit('order.document_attached', 'order', id);
    return json({ attachment }, 201);
  }
  if (path === '/v1/partner/wallet' && method === 'GET') {
    const partnerId = currentDemoUser()?.partner?.id;
    const wallet = readMockData().wallets.find((item) => item.partnerId === partnerId);
    return wallet ? json({ wallet }) : json({ message: 'Wallet not found.' }, 404);
  }
  if (path === '/v1/partner/wallet/ledger' && method === 'GET') {
    const partnerId = currentDemoUser()?.partner?.id;
    const all = readMockData().ledger.filter((entry) => entry.partnerId === partnerId);
    const page = Number(url.searchParams.get('page') ?? 1);
    const pageSize = 20;
    return json({
      items: all.slice((page - 1) * pageSize, page * pageSize),
      total: all.length,
      page,
      pageSize,
    });
  }
  if (path === '/v1/partner/wallet/topups' && method === 'GET') {
    const partnerId = currentDemoUser()?.partner?.id;
    const data = readMockData();
    const items = data.topups
      .filter((item) => item.partnerId === partnerId)
      .map((item) => ({
        ...item,
        proofName: item.proof?.name ?? '',
        proofStatus: item.proof ? `${item.proof.name} · private` : '',
        partnerName: data.partners.find((partner) => partner.id === item.partnerId)?.businessName,
      }));
    return json({ items, total: items.length, page: 1, pageSize: 100 });
  }
  if (path === '/v1/partner/wallet/topups' && method === 'POST') {
    const form = init.body instanceof FormData ? init.body : null;
    const file = form?.get('file');
    const amountPaise = Number(form?.get('amountPaise') ?? body.amountPaise);
    const reference = String(form?.get('reference') ?? body.reference ?? '').trim();
    const paymentDate = String(form?.get('paymentDate') ?? body.paymentDate ?? '').trim();
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0)
      return json({ message: 'Enter a top-up amount in paise.' }, 400);
    if (!reference || !/^\d{4}-\d{2}-\d{2}$/.test(paymentDate) || !file || typeof file === 'string')
      return json({ message: 'Add the payment date, bank reference, and proof document.' }, 400);
    const referenceKey = normalizeTopupReference(reference);
    if (!referenceKey)
      return json({ message: 'Bank reference must contain letters or numbers.' }, 400);
    if (
      readMockData().topups.some((item) => normalizeTopupReference(item.reference) === referenceKey)
    )
      return json({ message: 'This bank reference has already been submitted.' }, 409);
    if (file.size > 10 * 1024 * 1024)
      return json({ message: 'Payment proof must be 10 MB or smaller.' }, 413);
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type))
      return json({ message: 'Use a PDF, JPEG, or PNG payment proof.' }, 415);
    const actor = currentDemoUser()!;
    const topup = {
      id: BigInt(Date.now()).toString(16).padStart(24, '0'),
      partnerId: actor.partner?.id ?? '',
      amountPaise,
      status: 'pending',
      createdAt: new Date().toISOString(),
      paymentDate,
      reference,
      proof: {
        name: file.name,
        contentType: file.type,
        sizeBytes: file.size,
        objectKey: `private/demo/topups/${actor.partner?.id ?? 'unknown'}/${Date.now()}`,
        visibility: 'private' as const,
      },
    };
    updateMockData((state) => ({ ...state, topups: [topup, ...state.topups] }));
    writeAudit('wallet.topup_requested', 'wallet_topup', topup.id);
    return json({ accepted: true, topup }, 201);
  }
  if (path === '/v1/partner/payouts' && method === 'POST') {
    const actor = currentDemoUser();
    if (!actor?.partner) return json({ message: 'Partner access is required.' }, 403);
    const amountPaise = Number(body.amountPaise);
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0)
      return json({ message: 'Enter a positive payout amount in whole paise.' }, 400);
    const data = readMockData();
    const minimumPayoutPaise = Number(data.settings.minimumPayoutPaise ?? 5_000);
    if (amountPaise < minimumPayoutPaise)
      return json({ message: `The minimum payout request is ${minimumPayoutPaise} paise.` }, 400);
    const payablePaise = data.commissions
      .filter(
        (commission) =>
          commission.partnerId === actor.partner!.id && commission.status === 'payable',
      )
      .reduce((sum, commission) => sum + commission.amountPaise, 0);
    const committedPayoutPaise = data.payouts
      .filter(
        (payout) =>
          payout.partnerId === actor.partner!.id &&
          ['requested', 'batched', 'paid'].includes(payout.status),
      )
      .reduce((sum, payout) => sum + payout.amountPaise, 0);
    const availablePaise = Math.max(0, payablePaise - committedPayoutPaise);
    if (amountPaise > availablePaise)
      return json({ message: `Available commission balance is ${availablePaise} paise.` }, 409);
    const payout = {
      _id: mockId(),
      partnerId: actor.partner.id,
      amountPaise,
      status: 'requested' as const,
      requestedAt: new Date().toISOString(),
      processedAt: null,
      reference: null,
    };
    updateMockData((current) => ({ ...current, payouts: [payout, ...current.payouts] }));
    writeAudit('payout.requested', 'payout', payout._id, { amountPaise });
    return json({ payout, availablePaise: availablePaise - amountPaise }, 201);
  }
  if (path === '/v1/partner/payouts' && method === 'GET') {
    const partnerId = currentDemoUser()?.partner?.id;
    const items = readMockData().payouts.filter((item) => item.partnerId === partnerId);
    return json({ items, total: items.length, page: 1, pageSize: 20 });
  }
  if (path === '/v1/partner/commissions' && method === 'GET') {
    const partnerId = currentDemoUser()?.partner?.id;
    const data = readMockData();
    const items = data.commissions
      .filter((item) => item.partnerId === partnerId)
      .map((commission) => {
        const order = data.orders.find((item) => item._id === commission.orderId);
        return {
          ...commission,
          orderNumber: order?.orderNumber ?? '—',
          serviceName:
            demoServices.find((service) => service._id === order?.serviceId)?.name ?? 'Service',
        };
      });
    const payablePaise = items
      .filter((item) => item.status === 'payable')
      .reduce((sum, item) => sum + item.amountPaise, 0);
    const committedPayoutPaise = data.payouts
      .filter(
        (payout) =>
          payout.partnerId === partnerId &&
          ['requested', 'batched', 'paid'].includes(payout.status),
      )
      .reduce((sum, payout) => sum + payout.amountPaise, 0);
    return json({
      items,
      total: items.length,
      summary: {
        earnedPaise: items.reduce((sum, item) => sum + item.amountPaise, 0),
        payablePaise: Math.max(0, payablePaise - committedPayoutPaise),
        committedPayoutPaise,
        minimumPayoutPaise: Number(data.settings.minimumPayoutPaise ?? 5_000),
      },
    });
  }
  if (path === '/v1/partner/tickets' && method === 'GET') {
    const partnerId = currentDemoUser()?.partner?.id;
    const items = readMockData().tickets.filter((item) => item.partnerId === partnerId);
    return json({ items, total: items.length, page: 1, pageSize: 20 });
  }
  if (path.startsWith('/v1/partner/tickets/') && path.endsWith('/messages') && method === 'POST') {
    const actor = currentDemoUser();
    const id = path.split('/').at(-2) ?? '';
    const data = readMockData();
    const ticket = data.tickets.find(
      (item) => item._id === id && item.partnerId === actor?.partner?.id,
    );
    if (!ticket || !actor?.partner) return json({ message: 'Ticket not found.' }, 404);
    const bodyText = String(body.message ?? '').trim();
    if (!bodyText || bodyText.length > 2000)
      return json({ message: 'Write a reply of up to 2,000 characters.' }, 400);
    const message: MockTicketMessage = {
      id: mockId(),
      authorType: 'partner',
      authorName: actor.name,
      body: bodyText,
      createdAt: new Date().toISOString(),
    };
    updateMockData((current) => ({
      ...current,
      tickets: current.tickets.map((item) =>
        item._id === id ? { ...item, messages: [...item.messages, message] } : item,
      ),
    }));
    writeAudit('ticket.message_added', 'ticket', id, { authorType: 'partner' });
    return json({ message }, 201);
  }
  if (path.startsWith('/v1/partner/tickets/') && method === 'GET') {
    const actor = currentDemoUser();
    const id = path.split('/').at(-1) ?? '';
    const ticket = readMockData().tickets.find(
      (item) => item._id === id && item.partnerId === actor?.partner?.id,
    );
    if (!ticket) return json({ message: 'Ticket not found.' }, 404);
    return json({ ticket, messages: ticket.messages });
  }
  if (
    path.startsWith('/v1/partner/customers/') &&
    path.endsWith('/reminders') &&
    method === 'POST'
  ) {
    const data = readMockData();
    const actor = currentDemoUser();
    const allowed = actorPartnerScope(actor, data.partners);
    const customerId = path.split('/').at(-2) ?? '';
    const customer = data.customers.find(
      (item) => item._id === customerId && allowed.has(item.partnerId),
    );
    if (!customer || !actor?.partner) return json({ message: 'Customer not found.' }, 404);
    const title = String(body.title ?? '').trim();
    const dueAt = String(body.dueAt ?? '');
    const dueDate = new Date(dueAt);
    if (
      title.length < 3 ||
      title.length > 120 ||
      !Number.isFinite(dueDate.getTime()) ||
      dueDate.getTime() <= Date.now()
    )
      return json({ message: 'Add a reminder title and a future due date.' }, 400);
    const reminder = {
      id: mockId(),
      partnerId: actor.partner.id,
      customerId,
      title,
      dueAt: dueDate.toISOString(),
      status: 'open' as const,
      createdAt: new Date().toISOString(),
    };
    updateMockData((state) => ({
      ...state,
      customerReminders: [reminder, ...state.customerReminders],
    }));
    writeAudit('customer.reminder_created', 'customer_reminder', reminder.id, { customerId });
    return json({ reminder }, 201);
  }
  if (/^\/v1\/partner\/customers\/[^/]+$/.test(path) && method === 'GET') {
    const data = readMockData();
    const actor = currentDemoUser();
    const allowed = actorPartnerScope(actor, data.partners);
    const customerId = path.split('/').at(-1) ?? '';
    const customer = data.customers.find(
      (item) => item._id === customerId && allowed.has(item.partnerId),
    );
    if (!customer) return json({ message: 'Customer not found.' }, 404);
    const serviceHistory = data.orders
      .filter(
        (order) =>
          allowed.has(order.partnerId) &&
          (order.customerId === customer._id ||
            order.customerName.trim().toLowerCase() === customer.fullName.trim().toLowerCase()),
      )
      .map((order) => ({
        orderId: order._id,
        orderNumber: order.orderNumber,
        serviceName:
          data.services.find((service) => service._id === order.serviceId)?.name ?? 'Service',
        status: order.status,
        totalPaise: order.totalPaise,
        createdAt: order.createdAt,
      }));
    const reminders = data.customerReminders.filter(
      (reminder) => reminder.customerId === customerId && allowed.has(reminder.partnerId),
    );
    return json({ customer, serviceHistory, reminders });
  }
  if (path === '/v1/partner/customers' && method === 'GET') {
    const data = readMockData();
    const allowed = actorPartnerScope(currentDemoUser(), data.partners);
    const items = data.customers.filter((customer) => allowed.has(customer.partnerId));
    return json({ items, total: items.length, page: 1, pageSize: 50 });
  }
  if (path === '/v1/admin/wallet/topups' && method === 'GET') {
    const data = readMockData();
    const status = url.searchParams.get('status') ?? 'pending';
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    const pageSize = Math.min(25, Math.max(1, Number(url.searchParams.get('pageSize')) || 25));
    const filtered = data.topups.filter((topup) => status === 'all' || topup.status === status);
    const items = filtered.slice((page - 1) * pageSize, page * pageSize).map((topup) => ({
      ...topup,
      proofName: topup.proof?.name ?? '',
      partnerName: data.partners.find((partner) => partner.id === topup.partnerId)?.businessName,
    }));
    return json({ items, total: filtered.length, page, pageSize });
  }
  const topupDetailMatch = /^\/v1\/admin\/wallet\/topups\/([^/]+)$/.exec(path);
  if (topupDetailMatch && method === 'GET') {
    const data = readMockData();
    const topup = data.topups.find((item) => item.id === topupDetailMatch[1]);
    if (!topup) return json({ message: 'Top-up request not found.' }, 404);
    const events = data.audit
      .filter((event) => event.entity === 'wallet_topup' && event.entityId === topup.id)
      .map((event) => ({
        action: event.action,
        actorUserId: event.actorUserId,
        createdAt: event.createdAt,
      }));
    return json({
      topup: {
        ...topup,
        partnerName:
          data.partners.find((partner) => partner.id === topup.partnerId)?.businessName ??
          'Partner account',
        createdAt: topup.createdAt,
        proof: topup.proof
          ? { contentType: topup.proof.contentType, sizeBytes: topup.proof.sizeBytes }
          : undefined,
      },
      history: events,
    });
  }
  if (path.startsWith('/v1/admin/wallet/topups/') && method === 'POST') {
    const id = path.split('/').at(-2) ?? '';
    const approved = path.endsWith('/approve');
    const data = readMockData();
    const topup = data.topups.find((item) => item.id === id);
    if (!topup) return json({ message: 'Pending top-up request not found.' }, 409);
    if (approved && topup.status === 'approved') {
      const priorEntry = data.ledger.find((entry) => entry.referenceId === topup.id);
      const wallet = data.wallets.find((item) => item.partnerId === topup.partnerId);
      return priorEntry && wallet
        ? json({
            replay: true,
            topup: { id, status: 'approved' },
            ledgerEntry: { id: priorEntry._id, amountPaise: priorEntry.amountPaise },
            wallet: { balancePaise: wallet.balancePaise },
          })
        : json({ message: 'Approved top-up ledger state is incomplete.' }, 409);
    }
    if (topup.status !== 'pending')
      return json({ message: 'Only pending top-ups can be reviewed.' }, 409);
    const reason = String(body.reason ?? '').trim();
    if (!approved && !reason) return json({ message: 'A rejection reason is required.' }, 400);
    if (
      approved &&
      data.topups.some(
        (item) =>
          item.id !== id &&
          normalizeTopupReference(item.reference) === normalizeTopupReference(topup.reference),
      )
    )
      return json({ message: 'This bank reference has already been approved.' }, 409);
    const now = new Date().toISOString();
    const status = approved ? 'approved' : 'rejected';
    if (approved) {
      const wallet = data.wallets.find((item) => item.partnerId === topup.partnerId);
      if (!wallet) return json({ message: 'Wallet not found.' }, 404);
      const ledgerId = BigInt(Date.now()).toString(16).padStart(24, '0');
      const ledgerEntry = {
        _id: ledgerId,
        partnerId: topup.partnerId,
        walletId: wallet._id,
        type: 'credit' as const,
        amountPaise: topup.amountPaise,
        balanceAfterPaise: wallet.balancePaise + topup.amountPaise,
        referenceType: 'topup',
        referenceId: topup.id,
        description: 'Approved wallet top-up',
        createdAt: now,
        createdBy: currentDemoUser()?.id ?? demoUsers.admin.id,
      };
      appendLedgerEntry(
        data.ledger.map((item) => ({
          id: item._id,
          direction: item.type,
          amountPaise: item.amountPaise,
          referenceId: item.referenceId,
        })),
        {
          id: ledgerId,
          direction: 'credit',
          amountPaise: topup.amountPaise,
          referenceId: topup.id,
        },
      );
      updateMockData((current) => ({
        ...current,
        topups: current.topups.map((item) =>
          item.id === id ? { ...item, status, rejectionReason: reason } : item,
        ),
        wallets: current.wallets.map((item) =>
          item.partnerId === topup.partnerId
            ? { ...item, balancePaise: item.balancePaise + topup.amountPaise, updatedAt: now }
            : item,
        ),
        ledger: [ledgerEntry, ...current.ledger],
      }));
    } else
      updateMockData((current) => ({
        ...current,
        topups: current.topups.map((item) =>
          item.id === id ? { ...item, status, rejectionReason: reason } : item,
        ),
      }));
    writeAudit(`wallet.topup_${status}`, 'wallet_topup', id, approved ? {} : { reason });
    const updated = readMockData();
    const entry = approved ? updated.ledger.find((item) => item.referenceId === id) : undefined;
    const wallet = approved
      ? updated.wallets.find((item) => item.partnerId === topup.partnerId)
      : undefined;
    return json(
      {
        replay: false,
        topup: { id, status },
        ...(entry ? { ledgerEntry: { id: entry._id, amountPaise: entry.amountPaise } } : {}),
        ...(wallet ? { wallet: { balancePaise: wallet.balancePaise } } : {}),
      },
      201,
    );
  }
  if (path.startsWith('/v1/files/kyc/applications/') && method === 'POST') {
    const id = path.split('/').at(-1) ?? '';
    const form = init.body instanceof FormData ? init.body : null;
    const file = form?.get('file');
    const application = readMockData().applications.find((item) => item.id === id);
    if (!application || !form || form.get('uploadToken') !== application.uploadToken)
      return json({ message: 'This document upload link is invalid or expired.' }, 403);
    if (application.status !== 'pending_email_verification')
      return json({ message: 'Documents can be uploaded only before email verification.' }, 409);
    const docType = String(form.get('docType') ?? '');
    if (!file || typeof file === 'string') return json({ message: 'Choose a document.' }, 400);
    if (file.size > 10 * 1024 * 1024)
      return json({ message: 'Documents must be 10 MiB or smaller.' }, 413);
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type))
      return json({ message: 'Use a PDF, JPEG, or PNG document.' }, 415);
    if (
      !['pan_card', 'gst_certificate', 'identity_proof', 'address_proof', 'bank_proof'].includes(
        docType,
      )
    )
      return json({ message: 'Choose a supported KYC document type.' }, 400);
    const document: MockKycDocument = {
      id: mockId(),
      ownerType: 'application',
      ownerId: id,
      docType,
      objectKey: `private/demo/applications/${id}/${mockId()}`,
      contentType: file.type,
      sizeBytes: file.size,
      status: 'pending',
      expiresAt: null,
      createdAt: new Date().toISOString(),
    };
    updateMockData((data) => ({ ...data, kycDocuments: [document, ...data.kycDocuments] }));
    writeAudit('application.kyc_uploaded', 'application', id, { documentId: document.id });
    return json({ accepted: true, documentId: document.id }, 201);
  }
  if (path === '/v1/admin/orders' && method === 'GET')
    return json({
      items: readMockData().orders,
      total: readMockData().orders.length,
      page: 1,
      pageSize: 200,
    });
  if (path === '/v1/files/kyc/mine') {
    const ownerId = currentDemoUser()?.partner?.id;
    return json(
      readMockData().kycDocuments.filter(
        (doc) => doc.ownerType === 'partner' && doc.ownerId === ownerId,
      ),
    );
  }
  if (path === '/v1/files/kyc' && method === 'POST') {
    const form = init.body instanceof FormData ? init.body : null;
    const file = form?.get('file');
    const ownerId = String(form?.get('ownerId') ?? '');
    const docType = String(form?.get('docType') ?? '');
    const actor = currentDemoUser();
    if (!actor?.partner || ownerId !== actor.partner.id)
      return json({ message: 'You can only upload documents for your own partner profile.' }, 403);
    if (!file || typeof file === 'string') return json({ message: 'Choose a document.' }, 400);
    if (file.size > 10 * 1024 * 1024)
      return json({ message: 'Documents must be 10 MiB or smaller.' }, 413);
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type))
      return json({ message: 'Use a PDF, JPEG, or PNG document.' }, 415);
    if (
      !['pan_card', 'gst_certificate', 'identity_proof', 'address_proof', 'bank_proof'].includes(
        docType,
      )
    )
      return json({ message: 'Choose a supported KYC document type.' }, 400);
    const document: MockKycDocument = {
      id: BigInt(Date.now()).toString(16).padStart(24, '0'),
      ownerType: 'partner',
      ownerId,
      docType,
      contentType: file.type,
      sizeBytes: file.size,
      status: 'pending',
      objectKey: `private/demo/${actor.partner.id}/${Date.now()}`,
      createdAt: new Date().toISOString(),
      expiresAt: null,
    };
    updateMockData((data) => ({ ...data, kycDocuments: [document, ...data.kycDocuments] }));
    writeAudit('kyc.document_uploaded', 'kyc_document', document.id);
    return json({ accepted: true, documentId: document.id }, 201);
  }
  if (path === '/v1/partner/network') {
    const actor = currentDemoUser();
    const root = actor?.partner?.id;
    const data = readMockData();
    const allowed = root
      ? new Set(
          scopedPartnerIds(
            root,
            data.partners.map((partner) => ({
              id: partner.id,
              path: partnerPath(partner.id, data.partners),
            })),
          ),
        )
      : new Set<string>();
    const items = data.partners.filter((partner) => partner.id !== root && allowed.has(partner.id));
    const scopedPartnerIdsForPerformance = new Set([...allowed, ...(root ? [root] : [])]);
    const scopedOrders = data.orders.filter((order) =>
      scopedPartnerIdsForPerformance.has(order.partnerId),
    );
    return json({
      total: items.length,
      countsByTier: Object.fromEntries(
        ['retailer', 'distributor', 'master_distributor'].map((tier) => [
          tier,
          items.filter((item) => item.tier === tier).length,
        ]),
      ),
      performance: {
        orderCount: scopedOrders.length,
        completedCount: scopedOrders.filter((order) => order.status === 'completed').length,
        grossOrderValuePaise: scopedOrders.reduce((total, order) => total + order.totalPaise, 0),
      },
      items,
    });
  }
  if (path === '/v1/partner/profile' && method === 'GET') {
    const actor = currentDemoUser();
    if (!actor?.partner) return json({ message: 'Partner membership is not available.' }, 403);
    const profile = readMockData().partnerProfiles[actor.partner.id];
    if (!profile) return json({ message: 'Partner profile not found.' }, 404);
    return json({
      profile: {
        ...profile,
        partnerId: actor.partner.id,
        code: actor.partner.code,
        tier: actor.partner.tier,
        status: actor.partner.status,
      },
    });
  }
  if (path === '/v1/partner/profile' && method === 'PATCH') {
    const actor = currentDemoUser();
    if (!actor?.partner) return json({ message: 'Partner membership is not available.' }, 403);
    const businessName = String(body.businessName ?? '').trim();
    const ownerName = String(body.ownerName ?? '').trim();
    const email = String(body.email ?? '')
      .trim()
      .toLowerCase();
    const mobile = String(body.mobile ?? '').replaceAll(' ', '');
    const city = String(body.city ?? '').trim();
    const state = String(body.state ?? '').trim();
    const pin = String(body.pin ?? '').trim();
    const gstin = String(body.gstin ?? '')
      .trim()
      .toUpperCase();
    if (
      businessName.length < 2 ||
      businessName.length > 120 ||
      ownerName.length < 2 ||
      ownerName.length > 120 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !/^\+?[0-9]{10,15}$/.test(mobile) ||
      !city ||
      city.length > 80 ||
      !state ||
      state.length > 80 ||
      !/^\d{6}$/.test(pin) ||
      (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(gstin))
    )
      return json(
        { message: 'Enter valid business, owner, contact, location, PIN, and GST details.' },
        400,
      );
    const current = readMockData().partnerProfiles[actor.partner.id];
    if (!current) return json({ message: 'Partner profile not found.' }, 404);
    const profile = { ...current, businessName, ownerName, email, mobile, city, state, pin, gstin };
    updateMockData((data) => ({
      ...data,
      partnerProfiles: { ...data.partnerProfiles, [actor.partner!.id]: profile },
      partners: data.partners.map((partner) =>
        partner.id === actor.partner!.id ? { ...partner, businessName, city, state } : partner,
      ),
    }));
    writeAudit('partner.profile_updated', 'partner', actor.partner.id);
    return json({
      profile: {
        ...profile,
        partnerId: actor.partner.id,
        code: actor.partner.code,
        tier: actor.partner.tier,
        status: actor.partner.status,
      },
    });
  }
  if (path === '/v1/partner/profile/bank' && method === 'PATCH') {
    const actor = currentDemoUser();
    if (!actor?.partner) return json({ message: 'Partner membership is not available.' }, 403);
    const accountHolder = String(body.accountHolder ?? '').trim();
    const accountNumber = String(body.accountNumber ?? '').replaceAll(' ', '');
    const ifsc = String(body.ifsc ?? '')
      .trim()
      .toUpperCase();
    if (
      accountHolder.length < 2 ||
      accountHolder.length > 120 ||
      !/^\d{9,18}$/.test(accountNumber) ||
      !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)
    )
      return json(
        { message: 'Enter a valid account holder, 9–18 digit account number, and IFSC.' },
        400,
      );
    const current = readMockData().partnerProfiles[actor.partner.id];
    if (!current) return json({ message: 'Partner profile not found.' }, 404);
    const bank = { accountHolder, accountNumber: `•••• ${accountNumber.slice(-4)}`, ifsc };
    updateMockData((data) => ({
      ...data,
      partnerProfiles: { ...data.partnerProfiles, [actor.partner!.id]: { ...current, bank } },
    }));
    writeAudit('partner.bank_updated', 'partner', actor.partner.id);
    return json({ bank });
  }
  if (path === '/v1/partner/profile/2fa' && method === 'POST') {
    const actor = currentDemoUser();
    if (!actor?.partner) return json({ message: 'Partner membership is not available.' }, 403);
    if (typeof body.enabled !== 'boolean')
      return json({ message: 'Choose whether 2FA is enabled.' }, 400);
    const current = readMockData().partnerProfiles[actor.partner.id];
    if (!current) return json({ message: 'Partner profile not found.' }, 404);
    const profile = { ...current, twoFactorEnabled: body.enabled };
    updateMockData((data) => ({
      ...data,
      partnerProfiles: { ...data.partnerProfiles, [actor.partner!.id]: profile },
    }));
    writeAudit('partner.two_factor_updated', 'partner', actor.partner.id);
    return json({ enabled: profile.twoFactorEnabled }, 201);
  }
  if (path === '/v1/partner/learning/content' && method === 'GET')
    return json({
      items: readMockData().content.filter(
        (item) => item.status === 'published' && ['lesson', 'marketing'].includes(item.type ?? ''),
      ),
    });
  if (path === '/v1/partner/notices' && method === 'GET')
    return json({
      items: readMockData().content.filter(
        (item) => item.status === 'published' && (item.type ?? 'announcement') === 'announcement',
      ),
    });
  if (path === '/v1/partner/invoice-clients' && method === 'GET') {
    const partnerId = currentDemoUser()?.partner?.id;
    const items = readMockData().invoiceClients.filter((client) => client.partnerId === partnerId);
    return json({ items, total: items.length });
  }
  if (path === '/v1/partner/invoice-clients' && method === 'POST') {
    const actor = currentDemoUser();
    const name = String(body.name ?? '').trim();
    const businessName = String(body.businessName ?? '').trim();
    const mobile = String(body.mobile ?? '').replaceAll(' ', '');
    const state = String(body.state ?? '').trim();
    const email = String(body.email ?? '')
      .trim()
      .toLowerCase();
    if (!actor?.partner)
      return json({ message: messages.partnerGrowth.errors.partnerProfile }, 403);
    if (name.length < 2 || !businessName || !state || !/^\+?[0-9]{10,15}$/.test(mobile))
      return json({ message: messages.partnerGrowth.errors.invalidClient }, 400);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return json({ message: messages.partnerGrowth.errors.invalidEmail }, 400);
    const now = new Date().toISOString();
    const client = {
      _id: mockId(),
      partnerId: actor.partner.id,
      name,
      businessName,
      email: email || null,
      mobile,
      state,
      gstin: String(body.gstin ?? '').trim() || null,
      createdAt: now,
      updatedAt: now,
    };
    updateMockData((data) => ({ ...data, invoiceClients: [client, ...data.invoiceClients] }));
    writeAudit('invoice_client.created', 'invoice_client', client._id);
    return json({ client }, 201);
  }
  if (path === '/v1/partner/invoices' && method === 'GET') {
    const partnerId = currentDemoUser()?.partner?.id;
    const items = readMockData().toolInvoices.filter((invoice) => invoice.partnerId === partnerId);
    return json({ items, total: items.length });
  }
  if (path === '/v1/partner/invoices' && method === 'POST') {
    const actor = currentDemoUser();
    if (!actor?.partner)
      return json({ message: messages.partnerGrowth.errors.partnerProfile }, 403);
    const data = readMockData();
    const client = data.invoiceClients.find(
      (item) => item._id === String(body.clientId ?? '') && item.partnerId === actor.partner!.id,
    );
    if (!client) return json({ message: messages.partnerGrowth.errors.clientNotFound }, 404);
    const issueDate = String(body.issueDate ?? '');
    const date = new Date(`${issueDate}T12:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(issueDate) || Number.isNaN(date.getTime()))
      return json({ message: messages.partnerGrowth.errors.invalidDate }, 400);
    const linesInput = Array.isArray(body.lines) ? body.lines : [];
    if (!linesInput.length || linesInput.length > 50)
      return json({ message: messages.partnerGrowth.errors.invoiceLines }, 400);
    const lines: PartnerToolInvoiceRecord['lines'] = [];
    try {
      for (const input of linesInput) {
        if (!input || typeof input !== 'object') throw new RangeError();
        const line = input as Record<string, unknown>;
        const description = String(line.description ?? '').trim();
        const quantity = Number(line.quantity);
        const unitAmountPaise = Number(line.unitAmountPaise);
        const gstRateBps = Number(line.gstRateBps);
        if (
          !description ||
          !Number.isSafeInteger(quantity) ||
          quantity < 1 ||
          quantity > 1000 ||
          !Number.isSafeInteger(unitAmountPaise) ||
          unitAmountPaise < 0 ||
          !Number.isSafeInteger(gstRateBps) ||
          gstRateBps < 0 ||
          gstRateBps > 2800
        )
          throw new RangeError();
        Money.fromPaise(unitAmountPaise * quantity);
        lines.push({ description, quantity, unitAmountPaise, gstRateBps });
      }
    } catch {
      return json({ message: messages.partnerGrowth.errors.invalidInvoiceLines }, 400);
    }
    const seller = allDemoPartners.find((partner) => partner.id === actor.partner!.id);
    if (!seller) return json({ message: messages.partnerGrowth.errors.partnerProfile }, 404);
    const fyStart = date.getUTCMonth() >= 3 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
    const financialYear = `${fyStart}-${String(fyStart + 1).slice(-2)}`;
    const sequence =
      data.toolInvoices.filter(
        (invoice) =>
          invoice.partnerId === actor.partner!.id && invoice.number.includes(`/${financialYear}/`),
      ).length + 1;
    const breakdown = calculateLineGst(
      lines.map((line) => ({
        subtotal: Money.fromPaise(line.unitAmountPaise * line.quantity),
        rateBasisPoints: line.gstRateBps,
      })),
      seller.state.toLowerCase() === client.state.toLowerCase(),
    );
    const invoice = {
      _id: mockId(),
      partnerId: actor.partner.id,
      clientId: client._id,
      number: `${seller.code}/${financialYear}/${String(sequence).padStart(4, '0')}`,
      issueDate,
      lines,
      subtotalPaise: breakdown.subtotal.paise,
      cgstPaise: breakdown.cgst.paise,
      sgstPaise: breakdown.sgst.paise,
      igstPaise: breakdown.igst.paise,
      totalPaise: breakdown.total.paise,
      createdAt: new Date().toISOString(),
    };
    updateMockData((current) => ({ ...current, toolInvoices: [invoice, ...current.toolInvoices] }));
    writeAudit('tool_invoice.issued', 'tool_invoice', invoice._id);
    return json({ invoice }, 201);
  }
  if (path === '/v1/partner/leads' && method === 'GET') {
    const actor = currentDemoUser();
    const data = readMockData();
    const allowed = actorPartnerScope(actor, data.partners);
    const items = data.leads.filter((lead) => allowed.has(lead.partnerId));
    return json({ items, total: items.length });
  }
  if (path.startsWith('/v1/partner/leads/') && path.endsWith('/follow-ups') && method === 'POST') {
    const data = readMockData();
    const actor = currentDemoUser();
    const allowed = actorPartnerScope(actor, data.partners);
    const leadId = path.split('/').at(-2) ?? '';
    const lead = data.leads.find((item) => item._id === leadId && allowed.has(item.partnerId));
    if (!lead) return json({ message: messages.partnerGrowth.errors.leadNotFound }, 404);
    const note = String(body.note ?? '').trim();
    const dueAt = String(body.dueAt ?? '');
    const dueDate = new Date(dueAt);
    if (
      note.length < 3 ||
      note.length > 500 ||
      !Number.isFinite(dueDate.getTime()) ||
      dueDate.getTime() <= Date.now()
    )
      return json({ message: 'Add a follow-up note and a future due date.' }, 400);
    const followUp = {
      id: mockId(),
      note,
      dueAt: dueDate.toISOString(),
      createdAt: new Date().toISOString(),
    };
    updateMockData((state) => ({
      ...state,
      leads: state.leads.map((item) =>
        item._id === leadId
          ? {
              ...item,
              followUps: [...(item.followUps ?? []), followUp],
              updatedAt: new Date().toISOString(),
            }
          : item,
      ),
    }));
    writeAudit('lead.followup_scheduled', 'lead', leadId, { followUpId: followUp.id });
    return json({ followUp }, 201);
  }
  if (path.startsWith('/v1/partner/leads/') && path.endsWith('/convert') && method === 'POST') {
    const data = readMockData();
    const actor = currentDemoUser();
    const allowed = actorPartnerScope(actor, data.partners);
    const leadId = path.split('/').at(-2) ?? '';
    const lead = data.leads.find((item) => item._id === leadId && allowed.has(item.partnerId));
    if (!lead) return json({ message: messages.partnerGrowth.errors.leadNotFound }, 404);
    if (lead.convertedCustomerId) {
      const existing = data.customers.find((customer) => customer._id === lead.convertedCustomerId);
      if (existing) return json({ customer: existing, idempotent: true });
    }
    if (!['qualified', 'won'].includes(lead.stage) || !lead.consentAt)
      return json(
        { message: 'Qualify the prospect and confirm contact consent before conversion.' },
        400,
      );
    const existingCustomer = data.customers.find(
      (customer) => customer.partnerId === lead.partnerId && customer.mobile === lead.mobile,
    );
    const now = new Date().toISOString();
    const customer = existingCustomer ?? {
      _id: mockId(),
      partnerId: lead.partnerId,
      fullName: lead.name,
      mobile: lead.mobile,
      email: lead.email ?? null,
      consentAt: lead.consentAt,
      createdAt: now,
      updatedAt: now,
    };
    updateMockData((state) => ({
      ...state,
      customers: existingCustomer ? state.customers : [customer, ...state.customers],
      leads: state.leads.map((item) =>
        item._id === leadId
          ? { ...item, stage: 'won', convertedCustomerId: customer._id, updatedAt: now }
          : item,
      ),
    }));
    writeAudit('lead.converted', 'lead', leadId, { customerId: customer._id });
    return json({ customer }, 201);
  }
  if (path === '/v1/partner/leads' && method === 'POST') {
    const actor = currentDemoUser();
    const name = String(body.name ?? '').trim();
    const businessName = String(body.businessName ?? '').trim();
    const mobile = String(body.mobile ?? '').replaceAll(' ', '');
    if (!actor?.partner)
      return json({ message: messages.partnerGrowth.errors.partnerProfile }, 403);
    if (body.consent !== true)
      return json({ message: messages.partnerGrowth.errors.consentLead }, 400);
    if (name.length < 2 || !businessName || !/^\+?[0-9]{10,15}$/.test(mobile))
      return json({ message: messages.partnerGrowth.errors.invalidLead }, 400);
    const lead = {
      _id: BigInt(Date.now()).toString(16).padStart(24, '0'),
      partnerId: actor.partner.id,
      name,
      businessName,
      mobile,
      source: String(body.source ?? 'Walk-in').slice(0, 60),
      stage: 'new' as const,
      consentAt: new Date().toISOString(),
      followUps: [] as MockLeadFollowUp[],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    updateMockData((data) => ({ ...data, leads: [lead, ...data.leads] }));
    writeAudit('lead.created', 'lead', lead._id);
    return json({ lead }, 201);
  }
  if (path.startsWith('/v1/partner/leads/') && method === 'PATCH') {
    const id = path.split('/').at(-1) ?? '';
    const actor = currentDemoUser();
    const data = readMockData();
    const allowed = actor?.partner
      ? new Set(
          scopedPartnerIds(
            actor.partner.id,
            data.partners.map((partner) => ({
              id: partner.id,
              path: partnerPath(partner.id, data.partners),
            })),
          ),
        )
      : new Set<string>();
    const lead = data.leads.find((item) => item._id === id && allowed.has(item.partnerId));
    const activeStages = ['new', 'contacted', 'qualified', 'won'] as const;
    const validStages = [...activeStages, 'lost'] as const;
    if (!lead) return json({ message: messages.partnerGrowth.errors.leadNotFound }, 404);
    const stageValue = String(body.stage);
    if (!validStages.includes(stageValue as (typeof validStages)[number]))
      return json({ message: messages.partnerGrowth.errors.invalidLeadStage }, 400);
    if (lead.stage === 'won' || lead.stage === 'lost')
      return json({ message: messages.partnerGrowth.errors.terminalLead }, 409);
    const currentStage = activeStages.indexOf(lead.stage as (typeof activeStages)[number]);
    const nextStage = activeStages.indexOf(stageValue as (typeof activeStages)[number]);
    if (stageValue !== 'lost' && nextStage !== currentStage + 1)
      return json({ message: messages.partnerGrowth.errors.leadTransition }, 409);
    const stage = stageValue as PartnerLeadRecord['stage'];
    updateMockData((state) => ({
      ...state,
      leads: state.leads.map((item) =>
        item._id === id ? { ...item, stage, updatedAt: new Date().toISOString() } : item,
      ),
    }));
    writeAudit('lead.stage_changed', 'lead', id);
    return json({ stage: body.stage });
  }
  if (path === '/v1/partner/learning/progress' && method === 'GET') {
    const userId = currentDemoUser()?.id;
    const progress = readMockData().learningProgress.find((item) => item.userId === userId);
    const completed = progress?.completed ?? [];
    const quizScores = progress?.quizScores ?? [];
    const certificateAvailable =
      completed.length === 3 &&
      ['onboarding', 'documents', 'wallet-orders'].every((lessonId) =>
        quizScores.some((score) => score.lessonId === lessonId && score.passed),
      );
    return json({
      userId,
      completed,
      quizScores,
      certificateAvailable,
      certificateIssuedAt: progress?.certificateIssuedAt ?? null,
    });
  }
  if (path === '/v1/partner/learning/progress' && method === 'POST') {
    const userId = currentDemoUser()?.id;
    const lessonId = String(body.lessonId ?? '');
    if (!userId || !['onboarding', 'documents', 'wallet-orders'].includes(lessonId))
      return json({ message: messages.partnerGrowth.errors.invalidLesson }, 400);
    const current = readMockData().learningProgress.find((item) => item.userId === userId);
    const lesson = lessonId as LearningProgressRecord['completed'][number];
    const completed = [...new Set([...(current?.completed ?? []), lesson])];
    updateMockData((data) => ({
      ...data,
      learningProgress: [
        {
          userId,
          completed,
          quizScores: current?.quizScores ?? [],
          ...(current?.certificateIssuedAt
            ? { certificateIssuedAt: current.certificateIssuedAt }
            : {}),
        },
        ...data.learningProgress.filter((item) => item.userId !== userId),
      ],
    }));
    writeAudit('learning.lesson_completed', 'learning_module', lessonId);
    return json({ completed }, 201);
  }
  if (path.startsWith('/v1/partner/learning/quizzes/') && method === 'POST') {
    const userId = currentDemoUser()?.id;
    const lessonId = path.split('/').at(-1) ?? '';
    const quizAnswers: Record<string, Record<string, string>> = {
      onboarding: { consent: 'ask', followup: 'call' },
      documents: { documents: 'checklist', identity: 'verify' },
      'wallet-orders': { balance: 'ledger', status: 'tracking' },
    };
    const expected = quizAnswers[lessonId];
    if (!userId || !expected)
      return json({ message: messages.partnerGrowth.errors.invalidQuiz }, 400);
    const answers =
      body.answers && typeof body.answers === 'object'
        ? (body.answers as Record<string, unknown>)
        : {};
    const score = Math.round(
      (Object.entries(expected).filter(([key, value]) => answers[key] === value).length * 100) /
        Object.keys(expected).length,
    );
    const current = readMockData().learningProgress.find((item) => item.userId === userId);
    const result = {
      lessonId: lessonId as LearningProgressRecord['completed'][number],
      score,
      passed: score >= 80,
      completedAt: new Date().toISOString(),
    };
    updateMockData((data) => ({
      ...data,
      learningProgress: [
        {
          userId,
          completed: current?.completed ?? [],
          quizScores: [
            result,
            ...(current?.quizScores ?? []).filter((item) => item.lessonId !== lessonId),
          ],
          ...(current?.certificateIssuedAt
            ? { certificateIssuedAt: current.certificateIssuedAt }
            : {}),
        },
        ...data.learningProgress.filter((item) => item.userId !== userId),
      ],
    }));
    writeAudit('learning.quiz_submitted', 'learning_quiz', lessonId);
    return json(result);
  }
  if (path === '/v1/partner/learning/certificate' && method === 'POST') {
    const userId = currentDemoUser()?.id;
    const current = readMockData().learningProgress.find((item) => item.userId === userId);
    const passedAll =
      current?.completed.length === 3 &&
      ['onboarding', 'documents', 'wallet-orders'].every((lessonId) =>
        current.quizScores?.some((score) => score.lessonId === lessonId && score.passed),
      );
    if (!userId || !current || !passedAll)
      return json(
        { code: 'LEARNING_INCOMPLETE', message: messages.partnerGrowth.errors.learningIncomplete },
        409,
      );
    if (current.certificateIssuedAt)
      return json(
        {
          code: 'CERTIFICATE_ALREADY_ISSUED',
          message: messages.partnerGrowth.errors.certificateIssued,
        },
        409,
      );
    const certificateIssuedAt = new Date().toISOString();
    updateMockData((data) => ({
      ...data,
      learningProgress: data.learningProgress.map((item) =>
        item.userId === userId ? { ...item, certificateIssuedAt } : item,
      ),
    }));
    writeAudit('learning.certificate_issued', 'learning_certificate', userId);
    return json({ certificate: { userId, certificateIssuedAt, printable: true } }, 201);
  }
  if (path === '/v1/partner/lead-pages' && method === 'GET') {
    const partnerId = currentDemoUser()?.partner?.id;
    const items = readMockData().leadPages.filter((page) => page.partnerId === partnerId);
    return json({ items, total: items.length });
  }
  if (path === '/v1/partner/lead-pages' && method === 'POST') {
    const actor = currentDemoUser();
    const title = String(body.title ?? '').trim();
    const headline = String(body.headline ?? '').trim();
    const description = String(body.description ?? '').trim();
    if (!actor?.partner) return json({ message: 'Partner profile not found.' }, 403);
    if (!title || !headline || !description)
      return json({ message: messages.partnerGrowth.errors.invalidLeadPage }, 400);
    const baseSlug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    const id = BigInt(Date.now()).toString(16).padStart(24, '0');
    const page = {
      _id: id,
      partnerId: actor.partner.id,
      title: title.slice(0, 80),
      headline: headline.slice(0, 120),
      description: description.slice(0, 400),
      slug: `${baseSlug || 'enquiry'}-${id.slice(-5)}`,
      status: 'draft' as const,
      createdAt: new Date().toISOString(),
    };
    updateMockData((data) => ({ ...data, leadPages: [page, ...data.leadPages] }));
    writeAudit('lead_page.created', 'lead_page', id);
    return json({ page }, 201);
  }
  if (path.startsWith('/v1/partner/lead-pages/') && method === 'PATCH') {
    const id = path.split('/').at(-1) ?? '';
    const partnerId = currentDemoUser()?.partner?.id;
    const page = readMockData().leadPages.find(
      (item) => item._id === id && item.partnerId === partnerId,
    );
    if (!page) return json({ message: messages.partnerGrowth.errors.leadPageNotFound }, 404);
    if (body.status !== 'published')
      return json({ message: messages.partnerGrowth.errors.invalidLeadPageStatus }, 400);
    updateMockData((data) => ({
      ...data,
      leadPages: data.leadPages.map((item) =>
        item._id === id ? { ...item, status: 'published' } : item,
      ),
    }));
    writeAudit('lead_page.published', 'lead_page', id);
    return json({ status: 'published' });
  }
  if (path.startsWith('/v1/public/lead-pages/') && method === 'GET') {
    const slug = path.split('/').at(-1) ?? '';
    const page = readMockData().leadPages.find(
      (item) => item.slug === slug && item.status === 'published',
    );
    if (!page) return json({ message: messages.partnerGrowth.publicLead.invalidPage }, 404);
    return json({
      page: {
        title: page.title,
        headline: page.headline,
        description: page.description,
        status: page.status,
      },
    });
  }
  if (path.startsWith('/v1/public/lead-pages/') && path.endsWith('/leads') && method === 'POST') {
    const slug = path.split('/').at(-2) ?? '';
    const page = readMockData().leadPages.find(
      (item) => item.slug === slug && item.status === 'published',
    );
    if (!page) return json({ message: messages.partnerGrowth.publicLead.invalidPage }, 404);
    if (String(body.website ?? '').trim()) return json({ received: true }, 201);
    const name = String(body.name ?? '').trim();
    const businessName = String(body.businessName ?? '').trim();
    const mobile = String(body.mobile ?? '').replaceAll(' ', '');
    if (body.consent !== true)
      return json({ message: messages.partnerGrowth.errors.publicConsent }, 400);
    if (name.length < 2 || !businessName || !/^\+?[0-9]{10,15}$/.test(mobile))
      return json({ message: messages.partnerGrowth.errors.invalidLead }, 400);
    if (leadRateLimited(`ip:${clientIp}`) || leadRateLimited(`slug:${page.slug}`))
      return json(
        { code: 'RATE_LIMITED', message: messages.partnerGrowth.errors.rateLimited },
        429,
      );
    const now = new Date().toISOString();
    const lead = {
      _id: BigInt(Date.now()).toString(16).padStart(24, '0'),
      partnerId: page.partnerId,
      name,
      businessName,
      mobile,
      source: `lead_page:${page.slug}`,
      stage: 'new' as const,
      consentAt: new Date().toISOString(),
      followUps: [] as MockLeadFollowUp[],
      createdAt: now,
      updatedAt: now,
    };
    updateMockData((data) => ({ ...data, leads: [lead, ...data.leads] }));
    writeAudit('lead.public_enquiry_received', 'lead', lead._id);
    return json({ received: true }, 201);
  }
  if (path === '/v1/partner/invites' && method === 'POST') {
    const partner = currentDemoUser()?.partner;
    if (!partner) return json({ message: 'A partner account is required to invite.' }, 403);
    const expectedTier = partner.tier === 'master_distributor' ? 'distributor' : 'retailer';
    if (body.tier !== expectedTier)
      return json({ message: 'You can invite only the next tier in your network.' }, 403);
    if (
      ![body.businessName, body.ownerName, body.email, body.mobile].every(
        (value) => typeof value === 'string' && value.trim(),
      )
    )
      return json({ message: 'Complete all partner invitation details.' }, 400);
    const id = BigInt(Date.now()).toString(16).padStart(24, '0');
    const application: MockApplication = {
      id,
      applicantName: String(body.ownerName).trim(),
      email: String(body.email).trim().toLowerCase(),
      businessName: String(body.businessName).trim(),
      requestedTier: expectedTier as MockApplication['requestedTier'],
      status: 'pending_email_verification',
      receivedAt: new Date().toISOString(),
      verificationToken: `invite-${id}`,
      uploadToken: `invite-upload-${id}`,
    };
    updateMockData((data) => ({ ...data, applications: [application, ...data.applications] }));
    writeAudit('partner.invite_created', 'application', id);
    return json({ applicationId: id, verificationToken: application.verificationToken }, 201);
  }
  if (path === '/v1/partner/team' && method === 'GET') {
    const partnerId = currentDemoUser()?.partner?.id;
    return json({
      items: readMockData().partnerUsers.filter((member) => member.partnerId === partnerId),
    });
  }
  if (path === '/v1/partner/team' && method === 'POST') {
    const actor = currentDemoUser();
    const partnerId = actor?.partner?.id;
    const email = String(body.email ?? '')
      .trim()
      .toLowerCase();
    const name = String(body.name ?? '').trim();
    const requested = Array.isArray(body.staffPermissions) ? body.staffPermissions.map(String) : [];
    const allowed = new Set([
      'orders.read',
      'orders.create',
      'wallet.read',
      'wallet.topup_request',
      'customers.read',
      'customers.manage',
      'leads.read',
      'leads.manage',
      'content.read',
      'tickets.read',
      'tickets.manage',
      'services.read',
      'files.upload',
      'files.download',
    ]);
    if (
      !partnerId ||
      !email.includes('@') ||
      name.length < 2 ||
      !requested.length ||
      requested.some(
        (permission) => !allowed.has(permission) || !actor.permissions.includes(permission),
      )
    )
      return json({ message: 'Enter a valid staff name, email, and permission subset.' }, 400);
    if (
      readMockData().partnerUsers.some(
        (member) => member.partnerId === partnerId && member.email === email,
      )
    )
      return json({ message: 'This email already has a team invitation.' }, 409);
    const id = BigInt(Date.now()).toString(16).padStart(24, '0');
    const now = new Date().toISOString();
    const member: MockPartnerUser = {
      _id: id,
      partnerId,
      userId: BigInt(Date.now() + 1)
        .toString(16)
        .padStart(24, '0'),
      role: 'staff' as const,
      staffPermissions: requested,
      status: 'disabled' as const,
      name,
      email,
      createdAt: now,
      updatedAt: now,
      inviteToken: `staff-${id}`,
    };
    updateMockData((data) => ({ ...data, partnerUsers: [member, ...data.partnerUsers] }));
    writeAudit('partner.staff_invited', 'partner_user', id);
    return json({ member, invitationToken: member.inviteToken }, 201);
  }
  if (path.startsWith('/v1/partner/team/') && method === 'PATCH') {
    const id = path.split('/').at(-1) ?? '';
    const actor = currentDemoUser();
    const partnerId = actor?.partner?.id;
    const member = readMockData().partnerUsers.find(
      (item) => item._id === id && item.partnerId === partnerId,
    );
    if (!member || member.role === 'owner') return json({ message: 'Team member not found.' }, 404);
    const hasStatus = body.status !== undefined;
    const hasPermissions = body.staffPermissions !== undefined;
    if (
      (!hasStatus && !hasPermissions) ||
      (hasStatus && body.status !== 'active' && body.status !== 'disabled')
    )
      return json({ message: 'Choose an active or disabled status, or update staff access.' }, 400);
    const allowedPermissions = new Set([
      'orders.read',
      'orders.create',
      'wallet.read',
      'wallet.topup_request',
      'customers.read',
      'customers.manage',
      'leads.read',
      'leads.manage',
      'content.read',
      'tickets.read',
      'tickets.manage',
      'services.read',
      'files.upload',
      'files.download',
    ]);
    const requestedPermissions = Array.isArray(body.staffPermissions)
      ? body.staffPermissions.map(String)
      : undefined;
    if (
      hasPermissions &&
      (!requestedPermissions?.length ||
        requestedPermissions.some(
          (permission) =>
            !allowedPermissions.has(permission) || !actor?.permissions.includes(permission),
        ))
    )
      return json(
        { message: 'Choose a non-empty permission subset available to your account.' },
        400,
      );
    updateMockData((data) => ({
      ...data,
      partnerUsers: data.partnerUsers.map((item) =>
        item._id === id
          ? {
              ...item,
              ...(hasStatus ? { status: body.status as 'active' | 'disabled' } : {}),
              ...(requestedPermissions ? { staffPermissions: requestedPermissions } : {}),
              updatedAt: new Date().toISOString(),
            }
          : item,
      ),
    }));
    if (hasStatus) writeAudit(`partner.staff_${String(body.status)}`, 'partner_user', id);
    if (requestedPermissions) writeAudit('partner.staff_permissions_updated', 'partner_user', id);
    return json({
      ...(hasStatus ? { status: body.status } : {}),
      ...(requestedPermissions ? { staffPermissions: requestedPermissions } : {}),
    });
  }
  if (path === '/v1/partner/customers' && method === 'POST') {
    if (body.consent !== true)
      return json({ message: 'Record customer consent before saving.' }, 400);
    const actor = currentDemoUser();
    if (!actor?.partner) return json({ message: 'Partner profile not found.' }, 403);
    const fullName = String(body.fullName ?? '').trim();
    const mobile = String(body.mobile ?? '').replaceAll(' ', '');
    const email = String(body.email ?? '')
      .trim()
      .toLowerCase();
    if (fullName.length < 2 || !/^\+?[0-9]{10,15}$/.test(mobile))
      return json({ message: 'Enter a valid customer name and mobile number.' }, 400);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return json({ message: 'Enter a valid customer email address.' }, 400);
    const now = new Date().toISOString();
    const customer = {
      _id: BigInt(Date.now()).toString(16).padStart(24, '0'),
      partnerId: actor.partner.id,
      fullName,
      mobile,
      email: email || null,
      consentAt: now,
      createdAt: now,
      updatedAt: now,
    };
    updateMockData((data) => ({ ...data, customers: [customer, ...data.customers] }));
    writeAudit('customer.created', 'customer', customer._id);
    return json({ customer }, 201);
  }
  if (path === '/v1/partner/tickets' && method === 'POST') {
    const actor = currentDemoUser();
    if (!actor?.partner) return json({ message: 'Partner profile not found.' }, 403);
    const subject = String(body.subject ?? '').trim();
    if (subject.length < 3 || !String(body.message ?? '').trim())
      return json({ message: 'Add a subject and ticket details.' }, 400);
    const now = new Date().toISOString();
    const id = mockId();
    const ticket: MockTicket = {
      _id: id,
      partnerId: actor.partner.id,
      ticketNumber: `TKT-26-${Date.now().toString().slice(-5)}`,
      subject,
      category: String(body.category ?? 'technical'),
      status: 'open' as const,
      priority: 'normal' as const,
      createdAt: now,
      updatedAt: now,
      messages: [
        {
          id: mockId(),
          authorType: 'partner',
          authorName: actor.name,
          body: String(body.message).trim(),
          createdAt: now,
        },
      ],
    };
    updateMockData((data) => ({ ...data, tickets: [ticket, ...data.tickets] }));
    writeAudit('ticket.created', 'ticket', ticket._id);
    return json({ ticket }, 201);
  }
  if (path.startsWith('/v1/orders/') && path.endsWith('/query') && method === 'POST') {
    const id = path.split('/').at(-2) ?? '';
    const data = readMockData();
    const order = data.orders.find((item) => item._id === id);
    const actor = currentDemoUser();
    if (
      !order ||
      !actor?.partner ||
      !scopedPartnerIds(
        actor.partner.id,
        data.partners.map((partner) => ({
          id: partner.id,
          path: partnerPath(partner.id, data.partners),
        })),
      ).includes(order.partnerId)
    )
      return json({ message: 'Order not found.' }, 404);
    if (order.status !== 'query')
      return json({ message: 'This order does not have an open query.' }, 409);
    const response = String(body.response ?? '').trim();
    if (!response) return json({ message: 'Enter a response.' }, 400);
    const event = {
      _id: BigInt(Date.now()).toString(16).padStart(24, '0'),
      orderId: id,
      fromStatus: 'query',
      toStatus: 'query',
      note: `Partner response: ${response}`,
      actorUserId: actor.id,
      createdAt: new Date().toISOString(),
    };
    updateMockData((state) => ({ ...state, orderEvents: [event, ...state.orderEvents] }));
    writeAudit('order.query_answered', 'order', id);
    return json({ accepted: true }, 201);
  }
  if (path.startsWith('/v1/files/kyc/')) {
    const id = path.split('/').at(-1) ?? '';
    const document = readMockData().kycDocuments.find((item) => item.id === id);
    const actor = currentDemoUser();
    if (!document) return json({ message: 'Document not found.' }, 404);
    if (
      actor?.partner &&
      document.ownerId !== actor.partner.id &&
      !scopedPartnerIds(
        actor.partner.id,
        readMockData().partners.map((partner) => ({
          id: partner.id,
          path: partnerPath(partner.id, readMockData().partners),
        })),
      ).includes(document.ownerId)
    )
      return json({ message: 'Document not found.' }, 404);
    writeAudit('kyc.document_viewed', 'kyc_document', id);
    return new Response('%PDF-1.7\nPrivate mock KYC document\n%%EOF', {
      status: 200,
      headers: { 'content-type': 'application/pdf', 'cache-control': 'private, no-store' },
    });
  }
  return json({ message: 'This action is not available in the local demo.' }, 404);
}

export function getMockCsrfToken(): string {
  return csrfToken;
}

export function resetMockSession(): void {
  csrfToken = 'demo-csrf-token';
}

type MockData = ReturnType<typeof initialMockData>;
type MockLeadFollowUp = { id: string; note: string; dueAt: string; createdAt: string };
type MockLead = PartnerLeadRecord & {
  email?: string | null;
  consentAt?: string;
  followUps?: MockLeadFollowUp[];
  convertedCustomerId?: string;
};
type MockCustomerReminder = {
  id: string;
  partnerId: string;
  customerId: string;
  title: string;
  dueAt: string;
  status: 'open' | 'completed';
  createdAt: string;
};
type MockTicketMessage = {
  id: string;
  authorType: 'partner' | 'support';
  authorName: string;
  body: string;
  createdAt: string;
};
type MockTicket = (typeof demoTickets)[number] & { messages: MockTicketMessage[] };
type MockCommissionRule = {
  tier: string;
  basisPoints: number;
  calculationType?: 'percentage' | 'flat';
  flatAmountPaise?: number;
  serviceId?: string;
  planId?: string;
  uplineLevel?: number;
  updatedAt?: string;
};
type MockPayout = {
  _id: string;
  partnerId: string;
  amountPaise: number;
  status: string;
  requestedAt: string;
  processedAt: string | null;
  reference: string | null;
  batchId?: string;
  batchedAt?: string;
};
type ServiceFormField = {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'email' | 'phone' | 'date' | 'select' | 'checkbox';
  required: boolean;
  options?: string[];
};
type ServiceFormVersion = { version: number; fields: ServiceFormField[]; createdAt: string };
type MockServiceForm = { serviceId: string; versions: ServiceFormVersion[] };
type MockPartnerUser = {
  _id: string;
  partnerId: string;
  userId: string;
  role: 'owner' | 'staff';
  staffPermissions: string[];
  status: 'active' | 'disabled';
  name: string;
  email: string;
  createdAt: string;
  updatedAt: string;
  inviteToken?: string;
};
type MockPartnerProfile = {
  businessName: string;
  ownerName: string;
  email: string;
  mobile: string;
  city: string;
  state: string;
  pin: string;
  gstin: string;
  bank: { accountHolder: string; accountNumber: string; ifsc: string } | null;
  twoFactorEnabled: boolean;
};
type MockKycDocument = {
  id: string;
  ownerType: 'partner' | 'application';
  ownerId: string;
  docType: string;
  objectKey: string;
  contentType: string;
  sizeBytes: number;
  status: string;
  expiresAt: string | null;
  createdAt: string;
};
type MockContentRecord = {
  id: string;
  type: 'announcement' | 'lesson' | 'marketing';
  title: string;
  body: string;
  status: 'draft' | 'published' | 'archived';
  createdAt: string;
  courseId?: string;
  fileName?: string;
};
function normalizeContentInput(
  input: Record<string, unknown>,
): Omit<MockContentRecord, 'id' | 'createdAt'> | undefined {
  const type = String(input.type ?? 'announcement');
  const status = String(input.status ?? 'published');
  const title = String(input.title ?? '').trim();
  const body = String(input.body ?? '').trim();
  if (
    !['announcement', 'lesson', 'marketing'].includes(type) ||
    !['draft', 'published', 'archived'].includes(status) ||
    !title ||
    title.length > 100 ||
    !body ||
    body.length > 2000
  )
    return undefined;
  const item: Omit<MockContentRecord, 'id' | 'createdAt'> = {
    type: type as MockContentRecord['type'],
    title,
    body,
    status: status as MockContentRecord['status'],
  };
  const courseId = String(input.courseId ?? '').trim();
  const fileName = String(input.fileName ?? '').trim();
  if (type === 'lesson' && courseId) item.courseId = courseId;
  if (type === 'marketing') {
    const generated = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'resource'}.txt`;
    item.fileName = (fileName || generated).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
  }
  return item;
}
function mergeContentRecords(
  stored: MockContentRecord[] | undefined,
  seeded: MockContentRecord[],
): MockContentRecord[] {
  if (!stored) return seeded;
  const records = stored.map((item) => ({ ...item, type: item.type ?? 'announcement' }));
  const recordIds = new Set(records.map((item) => item.id));
  return [...records, ...seeded.filter((item) => !recordIds.has(item.id))];
}
function readMockData(): MockData {
  if (typeof window === 'undefined') return initialMockData();
  try {
    const raw = window.localStorage.getItem(dataKey);
    if (raw) {
      const stored = JSON.parse(raw) as Partial<MockData>;
      if (stored.orders && stored.wallets && stored.ledger && stored.topups) {
        const seeded = initialMockData();
        const services = stored.services ?? seeded.services;
        const forms = stored.serviceForms ?? services.map((service) => createServiceForm(service));
        const formServiceIds = new Set(forms.map((form) => form.serviceId));
        return {
          ...seeded,
          ...stored,
          leadPages: [
            ...(stored.leadPages ?? []),
            ...seeded.leadPages.filter(
              (page) => !stored.leadPages?.some((existing) => existing.slug === page.slug),
            ),
          ],
          settings: {
            ...seeded.settings,
            ...(stored.settings ?? {}),
            emailTemplates: {
              ...seeded.settings.emailTemplates,
              ...(stored.settings?.emailTemplates ?? {}),
            },
            slaDefaults: {
              ...seeded.settings.slaDefaults,
              ...(stored.settings?.slaDefaults ?? {}),
            },
          },
          adminUsers: stored.adminUsers ?? seeded.adminUsers,
          content: mergeContentRecords(stored.content, seeded.content),
          tickets: (stored.tickets ?? seeded.tickets).map((ticket) => ({
            ...ticket,
            messages: Array.isArray(ticket.messages) ? ticket.messages : [],
          })),
          serviceForms: [
            ...forms,
            ...services
              .filter((service) => !formServiceIds.has(service._id))
              .map((service) => createServiceForm(service)),
          ],
        };
      }
    }
  } catch {
    /* malformed local demo data is reset to a clean seed */
  }
  return initialMockData();
}
type MockTopup = {
  id: string;
  partnerId: string;
  amountPaise: number;
  status: string;
  createdAt: string;
  reference: string;
  paymentDate?: string;
  proof?: {
    name: string;
    contentType: string;
    sizeBytes: number;
    objectKey: string;
    visibility: 'private';
  };
  rejectionReason?: string;
};

type MockApplication = {
  id: string;
  applicantName: string;
  email: string;
  mobile?: string;
  businessName: string;
  legalType?: string;
  city?: string;
  state?: string;
  pin?: string;
  requestedTier: 'retailer' | 'distributor' | 'master_distributor';
  status: 'pending_email_verification' | 'submitted' | 'needs_info' | 'approved' | 'rejected';
  receivedAt: string;
  updatedAt?: string;
  verifiedAt?: string;
  verificationToken?: string;
  uploadToken?: string;
  decisionReason?: string;
  parentId?: string;
  partnerId?: string;
};

type MockPlan = {
  id: string;
  name: string;
  description: string;
  tier: 'retailer' | 'distributor' | 'master_distributor';
  minPricePaise: number;
  maxPricePaise: number;
  idQuota: number;
  active: boolean;
  demoOnly: true;
  createdAt: string;
  updatedAt: string;
};

function demoPlans(): MockPlan[] {
  const createdAt = '2026-11-26T00:00:00.000Z';
  return [
    {
      id: '64b100000000000000000001',
      name: 'Retail Partner Starter',
      description: 'A local service desk for direct customer support.',
      tier: 'retailer',
      minPricePaise: 1_500_000,
      maxPricePaise: 3_000_000,
      idQuota: 1,
      active: true,
      demoOnly: true,
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: '64b100000000000000000002',
      name: 'Distributor Network',
      description: 'A local network supporting multiple retail partners.',
      tier: 'distributor',
      minPricePaise: 5_000_000,
      maxPricePaise: 12_000_000,
      idQuota: 10,
      active: true,
      demoOnly: true,
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: '64b100000000000000000003',
      name: 'Regional Master Network',
      description: 'Regional coverage with distributor network support.',
      tier: 'master_distributor',
      minPricePaise: 15_000_000,
      maxPricePaise: 30_000_000,
      idQuota: 50,
      active: true,
      demoOnly: true,
      createdAt,
      updatedAt: createdAt,
    },
  ];
}

function demoLeadPages(): PartnerLeadPageRecord[] {
  return [
    {
      _id: '64ac00000000000000000004',
      partnerId: demoUsers.partner.partner!.id,
      title: 'Riverside service desk',
      headline: 'A trusted local service partner',
      description: 'Tell us what you need and our local team will help you find the right service.',
      slug: 'demo-lead-page',
      status: 'published',
      createdAt: '2026-11-24T10:00:00.000Z',
    },
  ];
}

function initialMockData() {
  return {
    applications: allDemoApplications as MockApplication[],
    partners: allDemoPartners,
    audit: demoAudit,
    orders: demoOrders,
    wallets: demoWallets,
    ledger: demoLedger,
    orderEvents: demoOrderEvents,
    services: demoServices,
    serviceForms: demoServices.map((service) => createServiceForm(service)),
    payouts: demoPayouts as MockPayout[],
    commissions: demoCommissions,
    tickets: demoTickets.map((ticket, index) => ({
      ...ticket,
      messages: [
        {
          id: `${ticket._id}-1`,
          authorType: 'partner' as const,
          authorName: 'Partner team',
          body: `Please help us with: ${ticket.subject.toLowerCase()}.`,
          createdAt: ticket.createdAt,
        },
        ...(index % 3 === 0
          ? []
          : [
              {
                id: `${ticket._id}-2`,
                authorType: 'support' as const,
                authorName: 'Service Network Support',
                body: 'We have received your request and are checking the details.',
                createdAt: ticket.updatedAt,
              },
            ]),
      ],
    })),
    notifications: demoNotifications,
    topups: demoTopups as MockTopup[],
    plans: demoPlans(),
    customers: demoCustomers,
    customerReminders: [] as MockCustomerReminder[],
    leads: [
      {
        _id: '64ac00000000000000000001',
        partnerId: demoUsers.partner.partner!.id,
        name: 'Priya Menon',
        businessName: 'Menon Trading',
        mobile: '+919821234567',
        source: 'Referral',
        stage: 'qualified',
        consentAt: '2026-11-19T10:00:00.000Z',
        followUps: [] as MockLeadFollowUp[],
        createdAt: '2026-11-19T10:00:00.000Z',
        updatedAt: '2026-11-22T10:00:00.000Z',
      },
      {
        _id: '64ac00000000000000000002',
        partnerId: demoUsers.partner.partner!.id,
        name: 'Karan Shah',
        businessName: 'Shah Foods',
        mobile: '+919876543210',
        source: 'Walk-in',
        stage: 'contacted',
        consentAt: '2026-11-21T10:00:00.000Z',
        followUps: [] as MockLeadFollowUp[],
        createdAt: '2026-11-21T10:00:00.000Z',
        updatedAt: '2026-11-23T10:00:00.000Z',
      },
      {
        _id: '64ac00000000000000000003',
        partnerId: demoUsers.partner.partner!.id,
        name: 'Aditi Rao',
        businessName: 'Rao Boutique',
        mobile: '+919812345678',
        source: 'Local campaign',
        stage: 'new',
        consentAt: '2026-11-24T10:00:00.000Z',
        followUps: [] as MockLeadFollowUp[],
        createdAt: '2026-11-24T10:00:00.000Z',
        updatedAt: '2026-11-24T10:00:00.000Z',
      },
    ] as MockLead[],
    leadPages: demoLeadPages(),
    invoiceClients: [
      {
        _id: '64b000000000000000000001',
        partnerId: demoUsers.partner.partner!.id,
        name: 'Anaya Deshmukh',
        businessName: 'Anaya Learning Studio',
        email: 'anaya@example.demo',
        mobile: '+919876540001',
        state: 'Maharashtra',
        gstin: null,
        createdAt: '2026-11-20T10:00:00.000Z',
        updatedAt: '2026-11-20T10:00:00.000Z',
      },
      {
        _id: '64b000000000000000000002',
        partnerId: '64a100000000000000000105',
        name: 'Kabir Menon',
        businessName: 'Menon Digital Desk',
        email: 'kabir@example.demo',
        mobile: '+919876540002',
        state: 'Kerala',
        gstin: null,
        createdAt: '2026-11-21T10:00:00.000Z',
        updatedAt: '2026-11-21T10:00:00.000Z',
      },
    ] as InvoiceClientRecord[],
    toolInvoices: [] as PartnerToolInvoiceRecord[],
    learningProgress: [] as LearningProgressRecord[],
    content: createSeedContent(),
    settings: {
      gstin: '27AABCS1234F1Z5',
      gstRateBps: 1800,
      intraState: true,
      invoicePrefix: 'SN',
      invoiceNumberFormat: '{PREFIX}/{FY}/{SEQ}',
      emailTemplates: {
        applicationReceived:
          'We received {{businessName}}’s application. Our team will review it shortly.',
        applicationApproved:
          'Your application for {{businessName}} has been approved. Follow the sign-in instructions we send separately.',
        orderStatusUpdate: 'Order {{orderNumber}} is now {{status}}.',
      },
      slaDefaults: { firstResponseHours: 24, resolutionHours: 72 },
      minimumPayoutPaise: 5_000,
      tdsRateBps: 0,
      tdsThresholdPaise: 0,
      payoutSettingsApproved: false,
      calculatorDisclaimer:
        'Estimate only. Actual commissions depend on eligible completed orders and the applicable service, plan, tier, and upline rules. This is not a guarantee of income.',
      legalPages: {
        terms: '',
        privacy: '',
        refunds: '',
      },
    },
    adminUsers: seededAdminUsers(),
    partnerKycMasks: {} as Record<string, Record<string, string>>,
    commissionRules: [
      { tier: 'master_distributor', basisPoints: 600 },
      { tier: 'distributor', basisPoints: 350 },
      { tier: 'retailer', basisPoints: 200 },
    ] as MockCommissionRule[],
    orderDocuments: [] as Array<{
      id: string;
      orderId: string;
      name: string;
      contentType: string;
      sizeBytes: number;
      visibility: 'private';
      createdAt: string;
    }>,
    partnerUsers: [
      {
        _id: '64ab00000000000000000001',
        partnerId: demoUsers.partner.partner!.id,
        userId: demoUsers.partner.id,
        role: 'owner' as const,
        staffPermissions: demoUsers.partner.permissions,
        status: 'active' as const,
        name: demoUsers.partner.name,
        email: demoUsers.partner.email,
        createdAt: '2026-11-01T10:00:00.000Z',
        updatedAt: '2026-11-20T10:00:00.000Z',
      },
    ] as MockPartnerUser[],
    partnerProfiles: Object.fromEntries(
      allDemoPartners.map((partner) => {
        const owner = demoLoginUsers.find((candidate) => candidate.partner?.id === partner.id);
        return [
          partner.id,
          {
            businessName: partner.businessName,
            ownerName: owner?.name ?? '',
            email: owner?.email ?? '',
            mobile: '',
            city: partner.city,
            state: partner.state,
            pin: '',
            gstin: '',
            bank: null,
            twoFactorEnabled: false,
          } satisfies MockPartnerProfile,
        ];
      }),
    ) as Record<string, MockPartnerProfile>,
    kycDocuments: demoDocuments.map((doc) => ({
      id: doc.id,
      ownerType: 'partner',
      ownerId: demoUsers.partner.partner!.id,
      docType: doc.docType,
      objectKey: `private/demo/${doc.id}`,
      contentType: doc.contentType,
      sizeBytes: doc.sizeBytes,
      status: doc.status,
      expiresAt: doc.expiresAt ?? null,
      createdAt: '2026-11-20T10:00:00.000Z',
    })) as MockKycDocument[],
  };
}

function createSeedContent(): MockContentRecord[] {
  const createdAt = '2026-11-20T10:00:00.000Z';
  return [
    {
      id: '64a900000000000000000001',
      type: 'announcement',
      title: 'Welcome to the partner network',
      body: 'Your local service desk is ready for new customer requests.',
      status: 'published',
      createdAt,
    },
    {
      id: '64a900000000000000000002',
      type: 'announcement',
      title: 'November settlement window',
      body: 'Submit eligible payout requests before the monthly review closes.',
      status: 'published',
      createdAt: '2026-11-18T10:00:00.000Z',
    },
    ...messages.partnerGrowth.learning.lessons.map((lesson) => ({
      id: `learning-${lesson.id}`,
      type: 'lesson' as const,
      courseId: lesson.id,
      title: lesson.title,
      body: lesson.detail,
      status: 'published' as const,
      createdAt,
    })),
    ...messages.partnerGrowth.learning.marketing.map((asset) => ({
      id: `marketing-${asset.file}`,
      type: 'marketing' as const,
      title: asset.title,
      body: asset.copy,
      fileName: asset.file,
      status: 'published' as const,
      createdAt,
    })),
  ];
}

function createServiceForm(service: DemoServiceRecord): MockServiceForm {
  const fields: ServiceFormField[] = [
    { key: 'customer_name', label: 'Customer name', type: 'text', required: true },
    { key: 'customer_mobile', label: 'Customer mobile', type: 'phone', required: true },
    { key: 'service_reference', label: 'Service reference', type: 'text', required: false },
  ];
  if (service.requiredDocuments.length) {
    fields.push({
      key: 'documents_confirmed',
      label: `Required documents ready: ${service.requiredDocuments.join(', ')}`,
      type: 'checkbox',
      required: true,
    });
  }
  return {
    serviceId: service._id,
    versions: [{ version: 1, fields, createdAt: service.createdAt }],
  };
}
function updateMockData(transform: (current: MockData) => MockData): void {
  const next = transform(readMockData());
  if (typeof window !== 'undefined') window.localStorage.setItem(dataKey, JSON.stringify(next));
}
function writeAudit(
  action: string,
  entity: string,
  entityId: string,
  metadata: Record<string, unknown> = {},
): void {
  const actor = currentDemoUser();
  const event = {
    _id: BigInt(Date.now()).toString(16).padStart(24, '0'),
    actorUserId: actor?.id ?? '64a100000000000000000001',
    action,
    entity,
    entityId,
    createdAt: new Date().toISOString(),
    metadata: { demo: true, ...metadata },
  };
  updateMockData((data) => ({ ...data, audit: [event, ...data.audit] }));
}
export function resetMockData(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(dataKey);
  window.localStorage.removeItem(sessionKey);
  window.localStorage.removeItem(leadRateKey);
  window.location.reload();
}
