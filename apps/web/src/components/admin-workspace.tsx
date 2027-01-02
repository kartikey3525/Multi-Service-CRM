'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { PageHeading } from './app-shell';
import { apiDownload, apiGet, apiPatch, apiPost, apiPut } from '../lib/api-client';
import { Money } from '@franchise-crm/shared';
import { AdminDraftOrderDetail, OrderDetailPanel } from './order-detail';
import { DashboardMetrics, MetricCard } from './dashboard-primitives';
import messages from '../messages/en.json';
import { isDemoMode } from '../lib/demo-mode';

type Row = Record<string, unknown> & { _id?: string; id?: string };
type PageData = { items: Row[]; total?: number };
type AdminReportData = {
  generatedAt: string;
  summary: {
    orderCount: number;
    grossOrderValuePaise: number;
    completedOrderCount: number;
    partnerCount: number;
    activePartnerCount: number;
  };
  ordersByStatus: Array<{ status: string; count: number; grossValuePaise: number }>;
  partnerActivity: Array<{
    partnerId: string;
    businessName: string;
    orderCount: number;
    completedOrderCount: number;
    grossValuePaise: number;
  }>;
};
type CommissionRuleRow = {
  tier: string;
  basisPoints: number;
  calculationType?: 'percentage' | 'flat';
  flatAmountPaise?: number;
  serviceId?: string;
  planId?: string;
  uplineLevel?: number;
  updatedAt?: string;
};

const views: Record<string, { title: string; description: string; endpoint: string }> = {
  orders: {
    title: 'Order operations',
    description: 'Review service requests and move each case through its approved workflow.',
    endpoint: '/v1/admin/orders',
  },
  services: {
    title: 'Service catalogue',
    description: 'Review the live catalogue, customer pricing, and GST rates.',
    endpoint: '/v1/services',
  },
  commissions: {
    title: 'Commission rules',
    description: 'Review accrued and payable partner commissions.',
    endpoint: '/v1/admin/commissions',
  },
  topups: {
    title: messages.admin.wallet.requestsTitle,
    description: 'Approve or decline pending partner funding requests.',
    endpoint: '/v1/admin/wallet/topups',
  },
  ledger: {
    title: 'Immutable ledger',
    description: 'Search the append-only record of wallet credits and debits.',
    endpoint: '/v1/admin/ledger',
  },
  payouts: {
    title: 'Payout runs',
    description: 'Review partner payout requests and settlement references.',
    endpoint: '/v1/admin/payouts',
  },
  tickets: {
    title: messages.admin.tickets.title,
    description: messages.admin.tickets.description,
    endpoint: '/v1/admin/tickets',
  },
  reports: {
    title: messages.admin.reports.title,
    description: messages.admin.reports.description,
    endpoint: '/v1/admin/reports',
  },
  content: {
    title: messages.admin.content.title,
    description: messages.admin.content.description,
    endpoint: '/v1/admin/content',
  },
  roles: {
    title: 'Staff roles',
    description: 'Review role permissions used by the demo accounts.',
    endpoint: '/v1/admin/roles?kind=admin',
  },
  settings: {
    title: 'Portal settings',
    description: 'Review GST and invoice defaults for the demo environment.',
    endpoint: '/v1/admin/settings',
  },
};

const money = (paise: unknown) =>
  typeof paise === 'number'
    ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100)
    : '—';
const label = (value: unknown) => String(value ?? '—').replaceAll('_', ' ');
const orderPartnerLabel = (row: Row) => {
  const partner =
    row.partner && typeof row.partner === 'object'
      ? (row.partner as Record<string, unknown>)
      : null;
  const name = partner?.businessName ?? row.partnerName ?? row.partnerId;
  return partner?.code ? `${String(name)} · ${String(partner.code)}` : String(name ?? '—');
};
const date = (value: unknown) =>
  value ? new Date(String(value)).toLocaleDateString('en-IN') : '—';
const csvCell = (value: unknown) => {
  const text = String(value ?? '');
  const safe = /^\s*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};

export function AdminWorkspace({ view }: { view: string }) {
  const config = views[view];
  const [rows, setRows] = useState<Row[]>([]);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [orderLoading, setOrderLoading] = useState(false);
  const [orderPage, setOrderPage] = useState(1);
  const [orderTotal, setOrderTotal] = useState(0);
  const [orderBreakdown, setOrderBreakdown] = useState<Array<{ status: string; count: number }>>(
    [],
  );
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [permissions, setPermissions] = useState<string[]>([]);
  const [authReady, setAuthReady] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [financeLoading, setFinanceLoading] = useState(false);
  const [topupLoading, setTopupLoading] = useState(false);
  const [topupStatus, setTopupStatus] = useState('all');
  const [topupPage, setTopupPage] = useState(1);
  const [topupTotal, setTopupTotal] = useState(0);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [reconciliationLoading, setReconciliationLoading] = useState(false);
  const [reconciliationError, setReconciliationError] = useState('');
  const [reconciliationAlerts, setReconciliationAlerts] = useState<Row[]>([]);
  const [reconciliationSummary, setReconciliationSummary] = useState<Row>();
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerTotal, setLedgerTotal] = useState(0);
  const [ledgerQuery, setLedgerQuery] = useState('');
  const topupRequestSequence = useRef(0);
  const ledgerRequestSequence = useRef(0);
  const reconciliationRequestSequence = useRef(0);
  const adjustmentRequestSequence = useRef(0);
  const [ticketLoading, setTicketLoading] = useState(false);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [reportData, setReportData] = useState<AdminReportData>();
  const [reportView, setReportView] = useState<'orders' | 'partners'>('orders');
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [contentType, setContentType] = useState<'announcement' | 'lesson' | 'marketing'>(
    'announcement',
  );
  const [contentStatus, setContentStatus] = useState<'draft' | 'published' | 'archived'>(
    'published',
  );
  const [contentFileName, setContentFileName] = useState('');
  const [editingContentId, setEditingContentId] = useState('');
  const [contentLoading, setContentLoading] = useState(false);
  const [contentSaving, setContentSaving] = useState(false);
  const [settings, setSettings] = useState({
    gstin: '27AABCS1234F1Z5',
    gstRateBps: 1800,
    intraState: true,
    invoicePrefix: 'SN',
    invoiceNumberFormat: '{PREFIX}/{FY}/{SEQ}',
    calculatorDisclaimer:
      'Estimate only. Actual commissions depend on eligible completed orders and the applicable service, plan, tier, and upline rules. This is not a guarantee of income.',
    legalPages: { terms: '', privacy: '', refunds: '' },
    emailTemplates: {
      applicationReceived:
        'We received {{businessName}}’s application. Our team will review it shortly.',
      applicationApproved:
        'Your application for {{businessName}} has been approved. Follow the sign-in instructions we send separately.',
      orderStatusUpdate: 'Order {{orderNumber}} is now {{status}}.',
    },
    slaDefaults: { firstResponseHours: 24, resolutionHours: 72 },
  });
  const [payoutSettings, setPayoutSettings] = useState({
    minimumPayoutPaise: 5000,
    tdsRateBps: 0,
    tdsThresholdPaise: 0,
    approved: false,
  });
  const [commissionRules, setCommissionRules] = useState<CommissionRuleRow[]>([]);
  const [previewTier, setPreviewTier] = useState('master_distributor');
  const [previewPrice, setPreviewPrice] = useState('10000');
  const [previewServiceId, setPreviewServiceId] = useState('');
  const [previewPlanId, setPreviewPlanId] = useState('');
  const [previewUplineLevel, setPreviewUplineLevel] = useState('');
  const [financeServices, setFinanceServices] = useState<Row[]>([]);
  const [financePlans, setFinancePlans] = useState<Row[]>([]);
  const [newRule, setNewRule] = useState({
    tier: 'retailer',
    serviceId: '',
    planId: '',
    uplineLevel: '',
    calculationType: 'percentage' as 'percentage' | 'flat',
    rate: '2.00',
  });
  const [commissionPreview, setCommissionPreview] = useState<{
    tier: string;
    basisPoints: number;
    calculationType: 'percentage' | 'flat';
    amountPaise: number;
  }>();
  const [activePayoutBatchId, setActivePayoutBatchId] = useState('');
  const [minimumPayoutAmount, setMinimumPayoutAmount] = useState('50.00');
  const [ledgerPartners, setLedgerPartners] = useState<Row[]>([]);
  const [adjustmentTargets, setAdjustmentTargets] = useState<Row[]>([]);
  const [adjustments, setAdjustments] = useState<Row[]>([]);
  const [adjustmentLoading, setAdjustmentLoading] = useState(false);
  const [adjustmentError, setAdjustmentError] = useState('');
  const [adjustmentTotal, setAdjustmentTotal] = useState(0);
  const [adjustmentPage, setAdjustmentPage] = useState(1);
  const [adjustmentStatus, setAdjustmentStatus] = useState('pending');
  const [adjustmentDecision, setAdjustmentDecision] = useState<Row>();
  const [adjustmentDecisionAction, setAdjustmentDecisionAction] = useState<'approve' | 'reject'>(
    'approve',
  );
  const [adjustmentDecisionReason, setAdjustmentDecisionReason] = useState('');
  const [currentUserId, setCurrentUserId] = useState('');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerType, setLedgerType] = useState('');
  const [demoMode, setDemoMode] = useState(false);
  const [topupDecision, setTopupDecision] = useState<{ row: Row; action: 'approve' | 'reject' }>();
  const [topupReason, setTopupReason] = useState('');

  const refresh = useCallback(async () => {
    if (!config && view !== 'home') return;
    if (!authReady) return;
    const topupRequest = view === 'topups' ? ++topupRequestSequence.current : 0;
    const ledgerRequest = view === 'ledger' ? ++ledgerRequestSequence.current : 0;
    const adjustmentRequest = view === 'ledger' ? ++adjustmentRequestSequence.current : 0;
    setError('');
    if (view === 'topups') {
      setTopupLoading(true);
      setRows([]);
      setTopupTotal(0);
    }
    if (view === 'ledger') setLedgerLoading(true);
    if (view === 'home') setDashboardLoading(true);
    if (view === 'orders') setOrderLoading(true);
    if (view === 'commissions' || view === 'payouts') setFinanceLoading(true);
    if (view === 'tickets') setTicketLoading(true);
    if (view === 'reports') setReportsLoading(true);
    if (view === 'settings') setSettingsLoading(true);
    if (view === 'content') setContentLoading(true);
    try {
      if (view === 'home') {
        const [partners, applications, orders, topups, tickets] = await Promise.all([
          apiGet<Row[]>('/v1/admin/partners'),
          apiGet<PageData>('/v1/admin/applications'),
          apiGet<PageData>('/v1/admin/orders'),
          apiGet<PageData>('/v1/admin/wallet/topups?status=all'),
          apiGet<PageData>('/v1/admin/tickets'),
        ]);
        const counts = new Map<string, number>();
        for (const order of orders.items)
          counts.set(String(order.status), (counts.get(String(order.status)) ?? 0) + 1);
        setOrderBreakdown([...counts].map(([status, count]) => ({ status, count })));
        setSummary({
          partners: partners.length,
          applications: applications.items.filter((item) =>
            ['submitted', 'needs_info'].includes(String(item.status)),
          ).length,
          orders: orders.total ?? orders.items.length,
          pendingTopups: topups.items.filter((row) => row.status === 'pending').length,
          openTickets: tickets.items.filter(
            (row) => row.status === 'open' || row.status === 'in_progress',
          ).length,
        });
        setRows(orders.items.slice(0, 8));
      } else if (view === 'orders') {
        const result = await apiGet<PageData & { page?: number; pageSize?: number }>(
          `${config!.endpoint}?page=${orderPage}&pageSize=25`,
        );
        setRows(result.items);
        setOrderTotal(result.total ?? result.items.length);
        if (result.page && result.page !== orderPage) setOrderPage(result.page);
      } else if (view === 'reports') {
        const result = await apiGet<AdminReportData>(config!.endpoint);
        setReportData(result);
        setRows(result.ordersByStatus as unknown as Row[]);
      } else if (view === 'content') {
        const result = await apiGet<{ items: Row[] }>(config!.endpoint);
        setRows(result.items);
      } else if (view === 'settings') {
        const result = await apiGet<{ settings: typeof settings }>(config!.endpoint);
        setSettings(result.settings);
        try {
          const payout = await apiGet<typeof payoutSettings>('/v1/admin/payouts/settings');
          setPayoutSettings(payout);
        } catch {
          // Existing demo-only settings may not expose the payout API.
        }
      } else if (view === 'commissions') {
        const [commissions, rules, services, plans] = await Promise.all([
          apiGet<PageData>(config!.endpoint),
          apiGet<{ items: CommissionRuleRow[] }>('/v1/admin/commissions/rules'),
          apiGet<{ items: Row[] }>('/v1/services'),
          apiGet<{ items: Row[] }>('/v1/admin/plans'),
        ]);
        setRows(commissions.items);
        setCommissionRules(rules.items);
        setFinanceServices(services.items);
        setFinancePlans(plans.items);
      } else if (view === 'payouts') {
        const [payouts, settings] = await Promise.all([
          apiGet<PageData>(config!.endpoint),
          apiGet<{ minimumPayoutPaise: number }>('/v1/admin/payouts/settings'),
        ]);
        setRows(payouts.items);
        setMinimumPayoutAmount((settings.minimumPayoutPaise / 100).toFixed(2));
      } else if (view === 'ledger') {
        const params = new URLSearchParams({ page: String(ledgerPage), pageSize: '25' });
        if (ledgerType) params.set('type', ledgerType);
        if (ledgerQuery) params.set('q', ledgerQuery);
        const result = await apiGet<PageData & { page?: number; pageSize?: number }>(
          `${config!.endpoint}?${params.toString()}`,
        );
        const partners = isDemoMode() ? await apiGet<Row[]>('/v1/admin/partners') : [];
        if (ledgerRequest !== ledgerRequestSequence.current) return;
        setRows(result.items);
        setLedgerTotal(result.total ?? result.items.length);
        if (result.page && result.page !== ledgerPage) setLedgerPage(result.page);
        setLedgerPartners(partners);
        if (permissions.includes('wallet.adjust') && !isDemoMode()) {
          setAdjustmentLoading(true);
          setAdjustmentError('');
          try {
            const [targets, queue] = await Promise.all([
              apiGet<{ items: Row[] }>('/v1/admin/wallet/adjustments/targets'),
              apiGet<PageData & { page?: number }>(
                `/v1/admin/wallet/adjustments?status=${adjustmentStatus}&page=${adjustmentPage}&pageSize=25`,
              ),
            ]);
            if (adjustmentRequest === adjustmentRequestSequence.current) {
              setAdjustmentTargets(targets.items);
              setAdjustments(queue.items);
              setAdjustmentTotal(queue.total ?? queue.items.length);
              if (queue.page && queue.page !== adjustmentPage) setAdjustmentPage(queue.page);
            }
          } catch (cause) {
            if (adjustmentRequest === adjustmentRequestSequence.current) {
              setAdjustments([]);
              setAdjustmentError(
                cause instanceof Error ? cause.message : messages.admin.wallet.adjustmentLoadError,
              );
            }
          } finally {
            if (adjustmentRequest === adjustmentRequestSequence.current)
              setAdjustmentLoading(false);
          }
        }
        if (permissions.includes('wallet.read') && !isDemoMode()) {
          const requestId = ++reconciliationRequestSequence.current;
          setReconciliationLoading(true);
          setReconciliationError('');
          try {
            const result = await apiGet<{ items: Row[] }>(
              '/v1/admin/wallet/reconciliation/alerts?page=1&pageSize=25',
            );
            if (requestId === reconciliationRequestSequence.current)
              setReconciliationAlerts(result.items);
          } catch (cause) {
            if (requestId === reconciliationRequestSequence.current) {
              setReconciliationAlerts([]);
              setReconciliationError(
                cause instanceof Error
                  ? cause.message
                  : messages.admin.wallet.reconciliationLoadError,
              );
            }
          } finally {
            if (requestId === reconciliationRequestSequence.current)
              setReconciliationLoading(false);
          }
        }
      } else if (view === 'topups') {
        const result = await apiGet<PageData & { page?: number; pageSize?: number }>(
          `${config!.endpoint}?status=${topupStatus}&page=${topupPage}&pageSize=25`,
        );
        if (topupRequest === topupRequestSequence.current) {
          setRows(result.items);
          setTopupTotal(result.total ?? result.items.length);
          if (result.page && result.page !== topupPage) setTopupPage(result.page);
        }
      } else {
        const result = await apiGet<PageData | Row[]>(config!.endpoint);
        setRows(Array.isArray(result) ? result : result.items);
      }
    } catch (cause) {
      if (view === 'ledger' && ledgerRequest === ledgerRequestSequence.current) setRows([]);
      if (
        (view !== 'topups' || topupRequest === topupRequestSequence.current) &&
        (view !== 'ledger' || ledgerRequest === ledgerRequestSequence.current)
      )
        setError(cause instanceof Error ? cause.message : 'Could not load this workspace.');
    } finally {
      if (view === 'topups' && topupRequest === topupRequestSequence.current)
        setTopupLoading(false);
      if (view === 'ledger' && ledgerRequest === ledgerRequestSequence.current)
        setLedgerLoading(false);
      if (view === 'ledger' && adjustmentRequest === adjustmentRequestSequence.current)
        setAdjustmentLoading(false);
      if (view === 'commissions' || view === 'payouts') setFinanceLoading(false);
      if (view === 'home') setDashboardLoading(false);
      if (view === 'orders') setOrderLoading(false);
      if (view === 'tickets') setTicketLoading(false);
      if (view === 'reports') setReportsLoading(false);
      if (view === 'settings') setSettingsLoading(false);
      if (view === 'content') setContentLoading(false);
    }
  }, [
    adjustmentPage,
    adjustmentStatus,
    authReady,
    config,
    ledgerPage,
    ledgerQuery,
    ledgerType,
    orderPage,
    permissions,
    topupPage,
    topupStatus,
    view,
  ]);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    let active = true;
    apiGet<{ user: { id?: string; permissions: string[] } }>('/v1/auth/me')
      .then(({ user }) => {
        if (!active) return;
        setPermissions(user.permissions ?? []);
        setCurrentUserId(user.id ?? '');
      })
      .catch(() => {
        window.location.replace('/admin/login');
        if (active) setPermissions([]);
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => setDemoMode(isDemoMode()), []);

  function decideTopup(row: Row, action: 'approve' | 'reject') {
    setTopupReason('');
    setTopupDecision({ row, action });
  }

  async function confirmTopupDecision() {
    if (!topupDecision) return;
    const { row, action } = topupDecision;
    const reason = topupReason.trim();
    if (action === 'reject' && !reason) return;
    const id = String(row.id ?? row._id ?? '');
    setBusyId(id);
    setError('');
    setNotice('');
    try {
      await apiPost(
        `/v1/admin/wallet/topups/${id}/${action}`,
        action === 'reject' ? { reason } : {},
      );
      setNotice(
        `Top-up ${action === 'approve' ? 'approved' : 'declined'}; the action was recorded in the audit log.`,
      );
      await refresh();
      setTopupDecision(undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update top-up.');
    } finally {
      setBusyId('');
    }
  }

  async function advanceOrder(row: Row) {
    const transitions: Record<string, string> = {
      submitted: 'assigned',
      assigned: 'in_process',
      in_process: 'completed',
    };
    const next = transitions[String(row.status)];
    if (!next) return;
    const id = String(row._id ?? '');
    setBusyId(id);
    setError('');
    setNotice('');
    try {
      if (next === 'in_process') await apiPost(`/v1/admin/orders/${id}/start`, {});
      else if (next === 'completed') await apiPost(`/v1/admin/orders/${id}/complete`, {});
      else throw new Error('Assign the order before starting work.');
      setNotice(`Order ${String(row.orderNumber)} moved to ${label(next)}.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not advance order.');
    } finally {
      setBusyId('');
    }
  }

  async function assignOrder(row: Row) {
    const id = String(row._id ?? '');
    setBusyId(id);
    setError('');
    setNotice('');
    try {
      if (!currentUserId) throw new Error('Your admin identity is not ready.');
      await apiPost(`/v1/admin/orders/${id}/assign`, {
        processorId: currentUserId,
        reason: 'Assigned from the operations queue.',
      });
      setNotice(`Order ${String(row.orderNumber)} was assigned to you.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not assign order.');
    } finally {
      setBusyId('');
    }
  }

  async function attachOrderFile(orderId: string, file?: File) {
    if (!file) return;
    const body = {
      fileKey: `orders/${orderId}/${encodeURIComponent(file.name)}`,
      contentType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
    };
    setBusyId(orderId);
    setError('');
    setNotice('');
    try {
      await apiPost(`/v1/admin/orders/${orderId}/documents`, body);
      setNotice(`${file.name} attached to the order as a private document.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not attach document.');
    } finally {
      setBusyId('');
    }
  }

  async function saveService(row: Row, form: FormData) {
    let basePricePaise: number;
    try {
      basePricePaise = Money.fromRupeesString(String(form.get('price') ?? '')).paise;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enter a valid price.');
      return;
    }
    const gstRateBps = Number(form.get('gstRateBps'));
    try {
      await apiPatch(`/v1/admin/services/${String(row._id)}`, {
        basePricePaise,
        gstRateBps,
      });
      setNotice(`${String(row.name)} pricing saved and audited.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update service pricing.');
    }
  }

  async function saveCommissionRules(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiPut('/v1/admin/commissions/rules', { items: commissionRules });
      setNotice('Commission rates saved and audited.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save commission rates.');
    }
  }

  async function previewCommission(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setCommissionPreview(undefined);
    let servicePricePaise: number;
    try {
      servicePricePaise = Money.fromRupeesString(previewPrice).paise;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enter a valid service price.');
      return;
    }
    try {
      const result = await apiPost<{
        tier: string;
        basisPoints: number;
        calculationType: 'percentage' | 'flat';
        amountPaise: number;
      }>('/v1/admin/commissions/preview', {
        tier: previewTier,
        servicePricePaise,
        serviceId: previewServiceId,
        planId: previewPlanId,
        uplineLevel: previewUplineLevel,
      });
      setCommissionPreview(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not preview commission.');
    }
  }

  function addCommissionRule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let basisPoints = 0;
    let flatAmountPaise = 0;
    if (newRule.calculationType === 'percentage') {
      basisPoints = Math.round(Number(newRule.rate) * 100);
      if (!Number.isInteger(basisPoints) || basisPoints < 0 || basisPoints > 10_000) {
        setError(messages.admin.commissions.rateInvalid);
        return;
      }
    } else {
      try {
        flatAmountPaise = Money.fromRupeesString(newRule.rate).paise;
      } catch {
        setError(messages.admin.commissions.flatAmountInvalid);
        return;
      }
      if (flatAmountPaise <= 0) {
        setError(messages.admin.commissions.flatAmountInvalid);
        return;
      }
    }
    setCommissionRules([
      ...commissionRules,
      {
        tier: newRule.tier,
        basisPoints,
        calculationType: newRule.calculationType,
        ...(newRule.calculationType === 'flat' ? { flatAmountPaise } : {}),
        ...(newRule.serviceId ? { serviceId: newRule.serviceId } : {}),
        ...(newRule.planId ? { planId: newRule.planId } : {}),
        ...(newRule.uplineLevel ? { uplineLevel: Number(newRule.uplineLevel) } : {}),
        updatedAt: new Date().toISOString(),
      },
    ]);
    setNotice(messages.admin.commissions.ruleAdded);
  }

  async function updateTicket(row: Row, status: string) {
    const id = String(row._id ?? '');
    setBusyId(id);
    setError('');
    setNotice('');
    try {
      await apiPatch(`/v1/admin/tickets/${id}`, { status });
      setNotice(messages.admin.tickets.statusSaved.replace('{number}', String(row.ticketNumber)));
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update ticket.');
    } finally {
      setBusyId('');
    }
  }

  async function markPayoutPaid(row: Row) {
    const amount = money(row.amountPaise);
    const reference = window.prompt(
      messages.admin.payouts.bankReferencePrompt.replace('{amount}', amount),
    );
    if (!reference?.trim()) return;
    if (
      !window.confirm(
        messages.admin.payouts.markPaidConfirm
          .replace('{amount}', amount)
          .replace('{reference}', reference.trim()),
      )
    )
      return;
    setError('');
    setNotice('');
    setBusyId(String(row._id ?? ''));
    try {
      await apiPost(`/v1/admin/payouts/${String(row._id)}/paid`, { reference: reference.trim() });
      setNotice(`Payout ${String(row._id)} marked paid.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update payout.');
    } finally {
      setBusyId('');
    }
  }

  async function buildPayoutBatch() {
    const payoutIds = rows
      .filter((row) => row.status === 'requested')
      .map((row) => String(row._id ?? ''))
      .filter(Boolean);
    if (!payoutIds.length) return;
    if (
      !window.confirm(
        messages.admin.payouts.buildConfirm.replace('{count}', String(payoutIds.length)),
      )
    )
      return;
    setError('');
    setNotice('');
    setBusyId('payout-batch');
    try {
      const result = await apiPost<{ batchId: string; payouts: Row[] }>('/v1/admin/payouts/batch', {
        payoutIds,
      });
      setActivePayoutBatchId(result.batchId);
      setNotice(
        messages.admin.payouts.batchCreated.replace('{count}', String(result.payouts.length)),
      );
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not build the payout batch.');
    } finally {
      setBusyId('');
    }
  }

  async function saveMinimumPayout(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    let minimumPayoutPaise: number;
    try {
      minimumPayoutPaise = Money.fromRupeesString(minimumPayoutAmount).paise;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enter a valid minimum payout.');
      return;
    }
    try {
      await apiPut('/v1/admin/payouts/settings', { minimumPayoutPaise });
      setNotice(messages.admin.payouts.minimumSaved);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the minimum payout.');
    }
  }

  async function exportPayoutBatch() {
    if (!activePayoutBatchId) return;
    try {
      const blob = await apiDownload(`/v1/admin/payouts/batches/${activePayoutBatchId}/export`);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `payout-batch-${activePayoutBatchId}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
      setNotice(messages.admin.payouts.csvExported);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not export the bank-transfer file.');
    }
  }

  async function publishNotice(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setContentSaving(true);
    try {
      const payload = {
        type: contentType,
        title: noticeTitle,
        body: noticeBody,
        status: contentStatus,
        ...(contentType === 'marketing' && contentFileName ? { fileName: contentFileName } : {}),
      };
      if (editingContentId) await apiPut(`/v1/admin/content/${editingContentId}`, payload);
      else await apiPost('/v1/admin/content', payload);
      setNotice(editingContentId ? messages.admin.content.saved : messages.admin.content.created);
      setNoticeTitle('');
      setNoticeBody('');
      setContentFileName('');
      setContentType('announcement');
      setContentStatus('published');
      setEditingContentId('');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : messages.admin.content.saveError);
    } finally {
      setContentSaving(false);
    }
  }

  function editContent(row: Row) {
    setEditingContentId(String(row.id ?? ''));
    setContentType(String(row.type ?? 'announcement') as typeof contentType);
    setNoticeTitle(String(row.title ?? ''));
    setNoticeBody(String(row.body ?? ''));
    setContentFileName(String(row.fileName ?? ''));
    setContentStatus(String(row.status ?? 'draft') as typeof contentStatus);
    setError('');
    setNotice('');
  }

  function resetContentEditor() {
    setEditingContentId('');
    setContentType('announcement');
    setNoticeTitle('');
    setNoticeBody('');
    setContentFileName('');
    setContentStatus('published');
    setError('');
    setNotice('');
  }

  async function setContentPublication(row: Row, status: 'draft' | 'published' | 'archived') {
    setBusyId(String(row.id ?? ''));
    setError('');
    setNotice('');
    try {
      await apiPut(`/v1/admin/content/${String(row.id)}`, { ...row, status });
      setNotice(messages.admin.content.statusSaved);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : messages.admin.content.saveError);
    } finally {
      setBusyId('');
    }
  }

  async function saveSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setSettingsSaving(true);
    try {
      try {
        await apiPut('/v1/admin/settings', settings);
      } catch {
        // The bounded M8-08 API owns payout settings; legacy demo settings may be unavailable.
      }
      await apiPut('/v1/admin/payouts/settings', payoutSettings);
      setNotice(messages.admin.settingsManagement.saved);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save settings.');
    } finally {
      setSettingsSaving(false);
    }
  }

  function exportCsv() {
    const rows =
      reportView === 'orders'
        ? (reportData?.ordersByStatus ?? [])
        : (reportData?.partnerActivity ?? []);
    const columns =
      reportView === 'orders'
        ? [
            ['status', messages.admin.reports.csvHeaders.status],
            ['count', messages.admin.reports.csvHeaders.orders],
            ['grossValuePaise', messages.admin.reports.csvHeaders.grossValue],
          ]
        : [
            ['businessName', messages.admin.reports.csvHeaders.partner],
            ['orderCount', messages.admin.reports.csvHeaders.orders],
            ['completedOrderCount', messages.admin.reports.csvHeaders.completed],
            ['grossValuePaise', messages.admin.reports.csvHeaders.grossValue],
          ];
    const content = [
      columns.map(([, heading]) => heading).join(','),
      ...rows.map((row) => columns.map(([key]) => csvCell(row[key as keyof typeof row])).join(',')),
    ].join('\n');
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'franchise-demo-report.csv';
    anchor.click();
    URL.revokeObjectURL(url);
    setNotice(messages.admin.reports.csvExported);
  }

  function exportLedgerCsv() {
    const data = rows;
    const keys = [
      'createdAt',
      'partnerId',
      'type',
      'description',
      'amountPaise',
      'balanceAfterPaise',
      'referenceId',
    ];
    const content = [
      keys.join(','),
      ...data.map((row) => keys.map((key) => csvCell(row[key])).join(',')),
    ].join('\n');
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'wallet-ledger.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function adjustWallet(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setError('');
    setNotice('');
    let amountPaise: number;
    try {
      amountPaise = Money.fromRupeesString(String(form.get('amount') ?? '')).paise;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enter a valid adjustment amount.');
      return;
    }
    const partnerId = String(form.get('partnerId') ?? '');
    const reason = String(form.get('reason') ?? '').trim();
    const partner = ledgerPartners.find((item) => String(item.id ?? item._id) === partnerId);
    if (
      !window.confirm(
        `Apply ${money(amountPaise)} to ${String(partner?.businessName ?? 'this wallet')}? This change is audited.`,
      )
    )
      return;
    setBusyId('ledger-adjustment');
    try {
      await apiPost('/v1/admin/ledger/adjustments', { partnerId, amountPaise, reason });
      setNotice(messages.admin.wallet.adjustmentSaved);
      formElement.reset();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not adjust wallet.');
    } finally {
      setBusyId('');
    }
  }

  async function requestWalletAdjustment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setAdjustmentError('');
    setError('');
    setNotice('');
    let amountPaise: number;
    try {
      amountPaise = Money.fromRupeesString(String(form.get('amount') ?? '')).paise;
    } catch (cause) {
      setAdjustmentError(
        cause instanceof Error ? cause.message : messages.admin.wallet.adjustmentInvalidAmount,
      );
      return;
    }
    const partnerId = String(form.get('partnerId') ?? '');
    const direction = String(form.get('direction') ?? '');
    const reasonCode = String(form.get('reasonCode') ?? '');
    const note = String(form.get('note') ?? '').trim();
    if (!partnerId || !['credit', 'debit'].includes(direction) || !note) {
      setAdjustmentError(messages.admin.wallet.adjustmentRequiredFields);
      return;
    }
    if (!(
      (reasonCode === 'manual_credit' && direction === 'credit') ||
      (reasonCode === 'manual_debit' && direction === 'debit') ||
      reasonCode === 'correction'
    )) {
      setAdjustmentError(messages.admin.wallet.adjustmentReasonMismatch);
      return;
    }
    setBusyId('wallet-adjustment-create');
    try {
      await apiPost('/v1/admin/wallet/adjustments', {
        partnerId,
        direction,
        reasonCode,
        amountPaise,
        note,
      });
      setNotice(messages.admin.wallet.adjustmentSubmitted);
      formElement.reset();
      setAdjustmentStatus('pending');
      setAdjustmentPage(1);
      await refresh();
    } catch (cause) {
      setAdjustmentError(
        cause instanceof Error ? cause.message : messages.admin.wallet.adjustmentSaveError,
      );
    } finally {
      setBusyId('');
    }
  }

  async function runWalletReconciliation(afterWalletId?: string) {
    reconciliationRequestSequence.current += 1;
    setBusyId('wallet-reconciliation');
    setReconciliationLoading(true);
    setReconciliationError('');
    setReconciliationSummary(undefined);
    setReconciliationAlerts([]);
    try {
      const summary = await apiPost<Row>(
        '/v1/admin/wallet/reconciliation/run',
        afterWalletId ? { afterWalletId } : {},
      );
      setReconciliationSummary(summary);
      const result = await apiGet<{ items: Row[] }>(
        '/v1/admin/wallet/reconciliation/alerts?page=1&pageSize=25',
      );
      setReconciliationAlerts(result.items);
    } catch (cause) {
      setReconciliationError(
        cause instanceof Error ? cause.message : messages.admin.wallet.reconciliationRunError,
      );
    } finally {
      setBusyId('');
      setReconciliationLoading(false);
    }
  }

  function decideWalletAdjustment(row: Row, action: 'approve' | 'reject') {
    setAdjustmentDecision(row);
    setAdjustmentDecisionAction(action);
    setAdjustmentDecisionReason('');
    setAdjustmentError('');
  }

  async function confirmWalletAdjustment() {
    if (!adjustmentDecision) return;
    const id = String(adjustmentDecision.id ?? adjustmentDecision._id ?? '');
    if (!id) return;
    setBusyId(id);
    setAdjustmentError('');
    setError('');
    setNotice('');
    try {
      if (adjustmentDecisionAction === 'approve') {
        await apiPost(`/v1/admin/wallet/adjustments/${id}/approve`, {});
        setNotice(messages.admin.wallet.adjustmentApproved);
      } else {
        const reason = adjustmentDecisionReason.trim();
        if (!reason) {
          setAdjustmentError(messages.admin.wallet.adjustmentRejectReasonRequired);
          return;
        }
        await apiPost(`/v1/admin/wallet/adjustments/${id}/reject`, { reason });
        setNotice(messages.admin.wallet.adjustmentRejected);
      }
      setAdjustmentDecision(undefined);
      await refresh();
    } catch (cause) {
      setAdjustmentError(
        cause instanceof Error ? cause.message : messages.admin.wallet.adjustmentApproveError,
      );
    } finally {
      setBusyId('');
    }
  }

  if (view === 'home')
    return (
      <main className="portal admin-page">
        <PageHeading
          eyebrow="Operations overview"
          title={messages.admin.dashboard.title}
          description={messages.admin.dashboard.description}
          breadcrumb={['Admin', 'Overview']}
        />
        {error ? (
          <div className="error dashboard-error" role="alert">
            <span>{error}</span>{' '}
            <button className="text-button" onClick={() => void refresh()}>
              {messages.admin.dashboard.retry}
            </button>
          </div>
        ) : null}
        <DashboardMetrics
          label={messages.admin.dashboard.snapshot}
          columns={5}
          loadingLabel={messages.admin.dashboard.loading}
          loading={dashboardLoading}
        >
          <div className="admin-kpi-grid">
            <MetricCard
              label={messages.admin.dashboard.networkPartners}
              value={summary.partners ?? '—'}
              detail={messages.admin.dashboard.networkPartnersDetail}
              href="/admin/partners"
            />
            <MetricCard
              label={messages.admin.dashboard.applications}
              value={summary.applications ?? '—'}
              detail={messages.admin.dashboard.applicationsDetail}
              href="/admin/applications"
            />
            <MetricCard
              label={messages.admin.dashboard.orders}
              value={summary.orders ?? '—'}
              detail={messages.admin.dashboard.ordersDetail}
              href="/admin/orders"
            />
            <MetricCard
              label={messages.admin.dashboard.topups}
              value={summary.pendingTopups ?? '—'}
              detail={messages.admin.dashboard.topupsDetail}
              href="/admin/wallet-requests"
            />
            <MetricCard
              label={messages.admin.dashboard.tickets}
              value={summary.openTickets ?? '—'}
              detail={messages.admin.dashboard.ticketsDetail}
              href="/admin/tickets"
            />
          </div>
        </DashboardMetrics>
        <section className="card admin-breakdown" aria-label="Order status chart">
          <div className="section-heading">
            <div>
              <h2>Orders by status</h2>
              <p>Current demo queue · {summary.orders ?? 0} total orders</p>
            </div>
          </div>
          <ul>
            {orderBreakdown.map((item) => (
              <li key={item.status}>
                <span>{label(item.status)}</span>
                <span className="admin-bar-track">
                  <span
                    style={{
                      width: `${Math.round((item.count / Math.max(summary.orders ?? 1, 1)) * 100)}%`,
                    }}
                  />
                </span>
                <strong>{item.count}</strong>
              </li>
            ))}
          </ul>
          {orderBreakdown.length === 0 && !error ? (
            <p className="empty-state">No orders in the demo queue yet.</p>
          ) : null}
        </section>
        <section className="card admin-chart-card">
          <div className="section-heading">
            <div>
              <h2>Order activity</h2>
              <p>Latest operational cases across the network</p>
            </div>
            <a className="text-button" href="/admin/orders">
              Open order queue →
            </a>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Service</th>
                  <th>Partner</th>
                  <th>Status</th>
                  <th>Amount</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={String(row._id)}>
                    <td>{String(row.orderNumber ?? row._id)}</td>
                    <td>{String(row.serviceName ?? row.serviceId)}</td>
                    <td>{orderPartnerLabel(row)}</td>
                    <td>
                      <span className={`status-badge ${String(row.status)}`}>
                        {label(row.status)}
                      </span>
                    </td>
                    <td>{money(row.totalPaise)}</td>
                    <td>{date(row.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    );

  if (!config)
    return (
      <main className="portal admin-page">
        <div className="empty-state">
          <strong>Admin screen not found</strong>
          <a href="/admin">Return to overview</a>
        </div>
      </main>
    );

  return (
    <main className="portal admin-page">
      <PageHeading
        eyebrow="Control centre"
        title={config.title}
        description={config.description}
        breadcrumb={['Admin', config.title]}
      />
      {notice ? <p role="status">{notice}</p> : null}
      {error ? (
        <p className="error" role="alert">
          {error}
          {(view === 'commissions' ||
            view === 'payouts' ||
            view === 'tickets' ||
            view === 'reports' ||
            view === 'settings' ||
            view === 'content' ||
            view === 'orders' ||
            view === 'ledger') && (
            <button className="text-button" onClick={() => void refresh()}>
              {view === 'ledger'
                ? messages.admin.wallet.retryLedger
                : view === 'tickets'
                  ? messages.admin.tickets.retry
                  : view === 'reports'
                    ? messages.admin.reports.retry
                    : view === 'settings'
                      ? messages.admin.settingsManagement.retry
                      : view === 'orders'
                        ? messages.admin.orderQueue.retry
                        : view === 'content'
                          ? messages.admin.content.retry
                          : view === 'commissions'
                            ? messages.admin.commissions.retry
                            : messages.admin.payouts.retry}
            </button>
          )}
        </p>
      ) : null}
      {view === 'content' ? (
        <>
          <section className="card">
            <div className="section-heading">
              <div>
                <h2>{messages.admin.content.title}</h2>
                <p className="muted">{messages.admin.content.archiveNote}</p>
              </div>
              {contentLoading ? <p role="status">{messages.admin.content.loading}</p> : null}
            </div>
            {!contentLoading && rows.length === 0 ? (
              <div className="empty-state">{messages.admin.content.empty}</div>
            ) : null}
            {!contentLoading && rows.length > 0 ? (
              <div className="partner-growth-grid">
                {rows.map((row) => {
                  const id = String(row.id ?? '');
                  const type = String(row.type ?? 'announcement');
                  const status = String(row.status ?? 'draft');
                  return (
                    <article className="card growth-card" key={id}>
                      <div className="section-heading">
                        <span className="eyebrow">
                          {messages.admin.content[type as keyof typeof messages.admin.content] ??
                            type}
                        </span>
                        <span
                          className={`status-badge ${status === 'published' ? 'active' : 'pending'}`}
                        >
                          {messages.admin.content[status as 'draft' | 'published' | 'archived']}
                        </span>
                      </div>
                      <h3>{String(row.title ?? '')}</h3>
                      <p>{String(row.body ?? '')}</p>
                      {row.fileName ? <small>{String(row.fileName)}</small> : null}
                      {permissions.includes('content.manage') ? (
                        <div className="section-actions">
                          <button className="text-button" onClick={() => editContent(row)}>
                            {messages.admin.content.edit}
                          </button>
                          <button
                            className="text-button"
                            disabled={busyId === id}
                            onClick={() =>
                              void setContentPublication(
                                row,
                                status === 'published' || status === 'archived'
                                  ? 'draft'
                                  : 'published',
                              )
                            }
                          >
                            {status === 'published'
                              ? messages.admin.content.unpublish
                              : status === 'archived'
                                ? messages.admin.content.restore
                                : messages.admin.content.publish}
                          </button>
                          {status !== 'archived' ? (
                            <button
                              className="text-button"
                              disabled={busyId === id}
                              onClick={() => void setContentPublication(row, 'archived')}
                            >
                              {messages.admin.content.archive}
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            ) : null}
            {!permissions.includes('content.manage') ? (
              <p className="muted">{messages.admin.content.readOnly}</p>
            ) : null}
          </section>
          {permissions.includes('content.manage') ? (
            <form className="form card" onSubmit={publishNotice}>
              <div className="section-heading">
                <h2>{messages.admin.content.editorTitle}</h2>
                {editingContentId ? (
                  <button className="text-button" type="button" onClick={resetContentEditor}>
                    {messages.admin.content.cancelEdit}
                  </button>
                ) : null}
              </div>
              <label className="field">
                <span>{messages.admin.content.type}</span>
                <select
                  value={contentType}
                  disabled={Boolean(editingContentId)}
                  onChange={(event) => setContentType(event.target.value as typeof contentType)}
                >
                  <option value="announcement">{messages.admin.content.announcement}</option>
                  <option value="lesson">{messages.admin.content.lesson}</option>
                  <option value="marketing">{messages.admin.content.marketing}</option>
                </select>
              </label>
              <label className="field">
                <span>{messages.admin.content.titleField}</span>
                <input
                  value={noticeTitle}
                  onChange={(event) => setNoticeTitle(event.target.value)}
                  maxLength={100}
                  required
                />
              </label>
              <label className="field">
                <span>{messages.admin.content.body}</span>
                <textarea
                  value={noticeBody}
                  onChange={(event) => setNoticeBody(event.target.value)}
                  maxLength={2000}
                  rows={5}
                  required
                />
              </label>
              {contentType === 'marketing' ? (
                <label className="field">
                  <span>{messages.admin.content.fileName}</span>
                  <input
                    value={contentFileName}
                    onChange={(event) => setContentFileName(event.target.value)}
                    maxLength={100}
                    placeholder={messages.admin.content.fileNamePlaceholder}
                  />
                </label>
              ) : null}
              <label className="field">
                <span>{messages.admin.content.status}</span>
                <select
                  value={contentStatus}
                  onChange={(event) => setContentStatus(event.target.value as typeof contentStatus)}
                >
                  <option value="draft">{messages.admin.content.draft}</option>
                  <option value="published">{messages.admin.content.published}</option>
                  <option value="archived">{messages.admin.content.archived}</option>
                </select>
              </label>
              <button className="button" disabled={contentSaving}>
                {contentSaving
                  ? messages.admin.content.saving
                  : editingContentId
                    ? messages.admin.content.save
                    : messages.admin.content.create}
              </button>
            </form>
          ) : null}
        </>
      ) : null}
      {view === 'settings' ? (
        <>
          {settingsLoading ? (
            <p role="status">{messages.admin.settingsManagement.loading}</p>
          ) : null}
          <form className="form" onSubmit={saveSettings}>
            <section className="card">
              <h2>{messages.admin.settingsManagement.payoutTitle}</h2>
              <p className="muted">{messages.admin.settingsManagement.payoutAccountantNote}</p>
              <label className="field">
                <span>{messages.admin.settingsManagement.minimumPayoutPaise}</span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={payoutSettings.minimumPayoutPaise}
                  onChange={(event) =>
                    setPayoutSettings({
                      ...payoutSettings,
                      minimumPayoutPaise: Number(event.target.value),
                    })
                  }
                  readOnly={!permissions.includes('settings.manage')}
                  required
                />
              </label>
              <label className="field">
                <span>{messages.admin.settingsManagement.tdsRateBps}</span>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  step={1}
                  value={payoutSettings.tdsRateBps}
                  onChange={(event) =>
                    setPayoutSettings({ ...payoutSettings, tdsRateBps: Number(event.target.value) })
                  }
                  readOnly={!permissions.includes('settings.manage')}
                  required
                />
              </label>
              <label className="field">
                <span>{messages.admin.settingsManagement.tdsThresholdPaise}</span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={payoutSettings.tdsThresholdPaise}
                  onChange={(event) =>
                    setPayoutSettings({
                      ...payoutSettings,
                      tdsThresholdPaise: Number(event.target.value),
                    })
                  }
                  readOnly={!permissions.includes('settings.manage')}
                  required
                />
              </label>
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={payoutSettings.approved}
                  disabled={!permissions.includes('settings.manage')}
                  onChange={(event) =>
                    setPayoutSettings({ ...payoutSettings, approved: event.target.checked })
                  }
                />{' '}
                {messages.admin.settingsManagement.payoutApproved}
              </label>
            </section>
            <section className="card">
              <h2>{messages.admin.settingsManagement.taxTitle}</h2>
              <label className="field">
                <span>{messages.admin.settingsManagement.gstin}</span>
                <input
                  value={settings.gstin}
                  onChange={(event) =>
                    setSettings({ ...settings, gstin: event.target.value.toUpperCase() })
                  }
                  readOnly={!permissions.includes('settings.manage')}
                  maxLength={15}
                  required
                />
              </label>
              <label className="field">
                <span>{messages.admin.settingsManagement.gstRate}</span>
                <input
                  type="number"
                  min={0}
                  max={2800}
                  value={settings.gstRateBps}
                  onChange={(event) =>
                    setSettings({ ...settings, gstRateBps: Number(event.target.value) })
                  }
                  readOnly={!permissions.includes('settings.manage')}
                  required
                />
              </label>
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={settings.intraState}
                  disabled={!permissions.includes('settings.manage')}
                  onChange={(event) =>
                    setSettings({ ...settings, intraState: event.target.checked })
                  }
                />{' '}
                {messages.admin.settingsManagement.intraState}
              </label>
            </section>
            <section className="card">
              <h2>{messages.admin.settingsManagement.invoiceTitle}</h2>
              <label className="field">
                <span>{messages.admin.settingsManagement.invoicePrefix}</span>
                <input
                  value={settings.invoicePrefix}
                  onChange={(event) =>
                    setSettings({ ...settings, invoicePrefix: event.target.value.toUpperCase() })
                  }
                  readOnly={!permissions.includes('settings.manage')}
                  maxLength={8}
                  required
                />
              </label>
              <label className="field">
                <span>{messages.admin.settingsManagement.invoiceNumberFormat}</span>
                <input
                  value={settings.invoiceNumberFormat}
                  onChange={(event) =>
                    setSettings({ ...settings, invoiceNumberFormat: event.target.value })
                  }
                  readOnly={!permissions.includes('settings.manage')}
                  maxLength={40}
                  required
                />
              </label>
            </section>
            <section className="card">
              <h2>{messages.admin.settingsManagement.emailTitle}</h2>
              {(
                [
                  ['applicationReceived', messages.admin.settingsManagement.applicationReceived],
                  ['applicationApproved', messages.admin.settingsManagement.applicationApproved],
                  ['orderStatusUpdate', messages.admin.settingsManagement.orderStatusUpdate],
                ] as const
              ).map(([key, title]) => (
                <label className="field" key={key}>
                  <span>{title}</span>
                  <textarea
                    value={settings.emailTemplates[key]}
                    onChange={(event) =>
                      setSettings({
                        ...settings,
                        emailTemplates: {
                          ...settings.emailTemplates,
                          [key]: event.target.value,
                        },
                      })
                    }
                    readOnly={!permissions.includes('settings.manage')}
                    maxLength={2000}
                    required
                  />
                </label>
              ))}
            </section>
            <section className="card">
              <h2>Public legal pages</h2>
              <p className="muted">Leave blank until the owner supplies approved legal wording.</p>
              {(['terms', 'privacy', 'refunds'] as const).map((key) => (
                <label className="field" key={key}>
                  <span>{key.charAt(0).toUpperCase() + key.slice(1)}</span>
                  <textarea
                    value={settings.legalPages?.[key] ?? ''}
                    onChange={(event) =>
                      setSettings({
                        ...settings,
                        legalPages: { ...(settings.legalPages ?? {}), [key]: event.target.value },
                      })
                    }
                    readOnly={!permissions.includes('settings.manage')}
                    maxLength={10000}
                  />
                </label>
              ))}
            </section>
            <section className="card">
              <h2>{messages.admin.settingsManagement.slaTitle}</h2>
              <label className="field">
                <span>{messages.admin.settingsManagement.firstResponseHours}</span>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={settings.slaDefaults.firstResponseHours}
                  onChange={(event) =>
                    setSettings({
                      ...settings,
                      slaDefaults: {
                        ...settings.slaDefaults,
                        firstResponseHours: Number(event.target.value),
                      },
                    })
                  }
                  readOnly={!permissions.includes('settings.manage')}
                  required
                />
              </label>
              <label className="field">
                <span>{messages.admin.settingsManagement.resolutionHours}</span>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={settings.slaDefaults.resolutionHours}
                  onChange={(event) =>
                    setSettings({
                      ...settings,
                      slaDefaults: {
                        ...settings.slaDefaults,
                        resolutionHours: Number(event.target.value),
                      },
                    })
                  }
                  readOnly={!permissions.includes('settings.manage')}
                  required
                />
              </label>
              <label className="field">
                <span>{messages.admin.settingsManagement.calculatorDisclaimer}</span>
                <textarea
                  value={settings.calculatorDisclaimer}
                  onChange={(event) =>
                    setSettings({ ...settings, calculatorDisclaimer: event.target.value })
                  }
                  readOnly={!permissions.includes('settings.manage')}
                  maxLength={500}
                  required
                />
              </label>
            </section>
            {permissions.includes('settings.manage') ? (
              <button className="button" disabled={settingsSaving || settingsLoading}>
                {settingsSaving
                  ? messages.admin.settingsManagement.saving
                  : messages.admin.settingsManagement.save}
              </button>
            ) : (
              <p className="muted">{messages.admin.settingsManagement.readOnly}</p>
            )}
          </form>
        </>
      ) : null}
      {view === 'reports' ? (
        <>
          {reportsLoading ? <p role="status">{messages.admin.reports.loading}</p> : null}
          <section className="report-summary-grid" aria-label={messages.admin.reports.summaryLabel}>
            {[
              [messages.admin.reports.totalOrders, String(reportData?.summary.orderCount ?? '—')],
              [
                messages.admin.reports.grossOrderValue,
                money(reportData?.summary.grossOrderValuePaise),
              ],
              [
                messages.admin.reports.completedOrders,
                String(reportData?.summary.completedOrderCount ?? '—'),
              ],
              [messages.admin.reports.partners, String(reportData?.summary.partnerCount ?? '—')],
              [
                messages.admin.reports.activePartners,
                String(reportData?.summary.activePartnerCount ?? '—'),
              ],
            ].map(([title, value]) => (
              <article className="card report-summary-card" key={title}>
                <span>{title}</span>
                <strong>{value}</strong>
              </article>
            ))}
          </section>
          <section className="card" aria-labelledby="reports-detail-title">
            <div className="section-heading">
              <div>
                <h2 id="reports-detail-title">
                  {reportView === 'orders'
                    ? messages.admin.reports.ordersTitle
                    : messages.admin.reports.partnerTitle}
                </h2>
                <p className="muted">
                  {reportView === 'orders'
                    ? messages.admin.reports.ordersDescription
                    : messages.admin.reports.partnerDescription}
                </p>
              </div>
              <button
                className="button secondary small"
                onClick={exportCsv}
                disabled={
                  reportsLoading ||
                  !(reportView === 'orders'
                    ? reportData?.ordersByStatus.length
                    : reportData?.partnerActivity.length)
                }
              >
                {reportView === 'orders'
                  ? messages.admin.reports.exportOrders
                  : messages.admin.reports.exportPartners}
              </button>
            </div>
            {reportData ? (
              <p className="muted report-generated">
                {messages.admin.reports.generated.replace('{date}', date(reportData.generatedAt))}
              </p>
            ) : null}
            <div
              className="report-tabs"
              role="group"
              aria-label={messages.admin.reports.chooseReport}
            >
              <button
                className={reportView === 'orders' ? 'button small' : 'button secondary small'}
                aria-pressed={reportView === 'orders'}
                onClick={() => setReportView('orders')}
              >
                {messages.admin.reports.orderStatus}
              </button>
              <button
                className={reportView === 'partners' ? 'button small' : 'button secondary small'}
                aria-pressed={reportView === 'partners'}
                onClick={() => setReportView('partners')}
              >
                {messages.admin.reports.partnerActivity}
              </button>
            </div>
            <p className="muted report-scope-note">{messages.admin.reports.scopeNote}</p>
            {!reportsLoading &&
            reportData &&
            reportView === 'orders' &&
            !reportData.ordersByStatus.length ? (
              <div className="empty-state">
                <strong>{messages.admin.reports.noOrders}</strong>
              </div>
            ) : null}
            {!reportsLoading &&
            reportData &&
            reportView === 'partners' &&
            !reportData.partnerActivity.length ? (
              <div className="empty-state">
                <strong>{messages.admin.reports.noPartners}</strong>
              </div>
            ) : null}
            {reportData &&
            (reportView === 'orders'
              ? reportData.ordersByStatus.length > 0
              : reportData.partnerActivity.length > 0) ? (
              <div className="table-scroll">
                {reportView === 'orders' ? (
                  <table>
                    <thead>
                      <tr>
                        <th>{messages.admin.reports.status}</th>
                        <th>{messages.admin.reports.orders}</th>
                        <th>{messages.admin.reports.grossValue}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportData.ordersByStatus.map((row) => (
                        <tr key={row.status}>
                          <td>
                            <span className="status-badge">{label(row.status)}</span>
                          </td>
                          <td>{row.count}</td>
                          <td>{money(row.grossValuePaise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>{messages.admin.reports.partner}</th>
                        <th>{messages.admin.reports.orders}</th>
                        <th>{messages.admin.reports.completed}</th>
                        <th>{messages.admin.reports.grossValue}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportData.partnerActivity.map((row) => (
                        <tr key={row.partnerId}>
                          <td>{row.businessName}</td>
                          <td>{row.orderCount}</td>
                          <td>{row.completedOrderCount}</td>
                          <td>{money(row.grossValuePaise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            ) : null}
          </section>
        </>
      ) : null}
      {view === 'commissions' ? (
        <>
          {financeLoading ? <p role="status">{messages.admin.commissions.loading}</p> : null}
          <section className="card">
            <h2>{messages.admin.commissions.rulesTitle}</h2>
            <p className="muted">{messages.admin.commissions.rulesDescription}</p>
            {permissions.includes('commissions.manage') ? (
              <>
                <form className="form" onSubmit={saveCommissionRules}>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>{messages.admin.commissions.tier}</th>
                          <th>{messages.admin.commissions.service}</th>
                          <th>{messages.admin.commissions.plan}</th>
                          <th>{messages.admin.commissions.uplineLevel}</th>
                          <th>{messages.admin.commissions.calculation}</th>
                          <th>{messages.admin.commissions.commissionValue}</th>
                          <th>{messages.admin.commissions.basisPoints}</th>
                          <th>{messages.admin.commissions.priority}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {commissionRules.map((rule, index) => (
                          <tr
                            key={`${rule.tier}-${rule.serviceId ?? 'all'}-${rule.planId ?? 'all'}-${index}`}
                          >
                            <td>{label(rule.tier)}</td>
                            <td>
                              {String(
                                financeServices.find((service) => service._id === rule.serviceId)
                                  ?.name ?? messages.admin.commissions.anyService,
                              )}
                            </td>
                            <td>
                              {String(
                                financePlans.find(
                                  (plan) => String(plan.id ?? plan._id) === rule.planId,
                                )?.name ?? messages.admin.commissions.anyPlan,
                              )}
                            </td>
                            <td>{rule.uplineLevel ?? '—'}</td>
                            <td>
                              {rule.calculationType === 'flat'
                                ? messages.admin.commissions.flat
                                : messages.admin.commissions.percentage}
                            </td>
                            <td>
                              <label
                                className="sr-only"
                                htmlFor={`commission-${rule.tier}-${index}`}
                              >
                                {messages.admin.commissions.commissionValue} · {label(rule.tier)}
                              </label>
                              <input
                                id={`commission-${rule.tier}-${index}`}
                                type="number"
                                min={0}
                                max={rule.calculationType === 'flat' ? undefined : 100}
                                step="0.01"
                                value={
                                  rule.calculationType === 'flat'
                                    ? Number(rule.flatAmountPaise ?? 0) / 100
                                    : rule.basisPoints / 100
                                }
                                onChange={(event) =>
                                  setCommissionRules(
                                    commissionRules.map((item, position) =>
                                      position === index
                                        ? item.calculationType === 'flat'
                                          ? {
                                              ...item,
                                              flatAmountPaise: Math.round(
                                                Number(event.target.value) * 100,
                                              ),
                                              updatedAt: new Date().toISOString(),
                                            }
                                          : {
                                              ...item,
                                              basisPoints: Math.round(
                                                Number(event.target.value) * 100,
                                              ),
                                              updatedAt: new Date().toISOString(),
                                            }
                                        : item,
                                    ),
                                  )
                                }
                              />
                            </td>
                            <td>
                              {rule.calculationType === 'flat'
                                ? '—'
                                : `${rule.basisPoints.toLocaleString('en-IN')} bps`}
                            </td>
                            <td>
                              {[
                                rule.serviceId && rule.planId
                                  ? messages.admin.commissions.scopeLabels.servicePlan
                                  : rule.serviceId
                                    ? messages.admin.commissions.scopeLabels.service
                                    : rule.planId
                                      ? messages.admin.commissions.scopeLabels.plan
                                      : '',
                                rule.uplineLevel
                                  ? messages.admin.commissions.scopeLabels.upline.replace(
                                      '{level}',
                                      String(rule.uplineLevel),
                                    )
                                  : '',
                              ]
                                .filter(Boolean)
                                .join(' · ') || messages.admin.commissions.scopeLabels.tier}
                            </td>
                          </tr>
                        ))}
                        {!commissionRules.length ? (
                          <tr>
                            <td colSpan={8}>{messages.admin.commissions.empty}</td>
                          </tr>
                        ) : null}
                      </tbody>
                    </table>
                  </div>
                  <button className="button">{messages.admin.commissions.saveRules}</button>
                </form>
                <form className="form inline-form card-subsection" onSubmit={addCommissionRule}>
                  <h3>{messages.admin.commissions.addTitle}</h3>
                  <label className="field">
                    <span>{messages.admin.commissions.tier}</span>
                    <select
                      value={newRule.tier}
                      onChange={(event) => setNewRule({ ...newRule, tier: event.target.value })}
                    >
                      {['retailer', 'distributor', 'master_distributor'].map((tier) => (
                        <option key={tier} value={tier}>
                          {label(tier)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>{messages.admin.commissions.service}</span>
                    <select
                      value={newRule.serviceId}
                      onChange={(event) =>
                        setNewRule({ ...newRule, serviceId: event.target.value })
                      }
                    >
                      <option value="">{messages.admin.commissions.anyService}</option>
                      {financeServices.map((service) => (
                        <option key={String(service._id)} value={String(service._id)}>
                          {String(service.name)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>{messages.admin.commissions.plan}</span>
                    <select
                      value={newRule.planId}
                      onChange={(event) => setNewRule({ ...newRule, planId: event.target.value })}
                    >
                      <option value="">{messages.admin.commissions.anyPlan}</option>
                      {financePlans.map((plan) => (
                        <option
                          key={String(plan.id ?? plan._id)}
                          value={String(plan.id ?? plan._id)}
                        >
                          {String(plan.name)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>{messages.admin.commissions.uplineLevel}</span>
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={newRule.uplineLevel}
                      onChange={(event) =>
                        setNewRule({ ...newRule, uplineLevel: event.target.value })
                      }
                    />
                  </label>
                  <label className="field">
                    <span>{messages.admin.commissions.calculation}</span>
                    <select
                      value={newRule.calculationType}
                      onChange={(event) =>
                        setNewRule({
                          ...newRule,
                          calculationType: event.target.value as 'percentage' | 'flat',
                        })
                      }
                    >
                      <option value="percentage">{messages.admin.commissions.percentage}</option>
                      <option value="flat">{messages.admin.commissions.flat}</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>{messages.admin.commissions.commissionValue}</span>
                    <input
                      type="number"
                      min="0"
                      max={newRule.calculationType === 'percentage' ? '100' : undefined}
                      step="0.01"
                      value={newRule.rate}
                      onChange={(event) => setNewRule({ ...newRule, rate: event.target.value })}
                      required
                    />
                  </label>
                  <button className="button secondary">{messages.admin.commissions.addRule}</button>
                </form>
              </>
            ) : (
              <p className="muted">{messages.admin.commissions.readOnly}</p>
            )}
          </section>
          <section className="card">
            <h2>{messages.admin.commissions.previewTitle}</h2>
            <p className="muted">{messages.admin.commissions.previewDescription}</p>
            <form className="form inline-form" onSubmit={previewCommission}>
              <label className="field">
                <span>{messages.admin.commissions.tier}</span>
                <select
                  value={previewTier}
                  onChange={(event) => setPreviewTier(event.target.value)}
                >
                  {['retailer', 'distributor', 'master_distributor'].map((tier) => (
                    <option key={tier} value={tier}>
                      {label(tier)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{messages.admin.commissions.servicePrice}</span>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={previewPrice}
                  onChange={(event) => setPreviewPrice(event.target.value)}
                  required
                />
              </label>
              <label className="field">
                <span>{messages.admin.commissions.service}</span>
                <select
                  value={previewServiceId}
                  onChange={(event) => setPreviewServiceId(event.target.value)}
                >
                  <option value="">{messages.admin.commissions.anyService}</option>
                  {financeServices.map((service) => (
                    <option key={String(service._id)} value={String(service._id)}>
                      {String(service.name)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{messages.admin.commissions.plan}</span>
                <select
                  value={previewPlanId}
                  onChange={(event) => setPreviewPlanId(event.target.value)}
                >
                  <option value="">{messages.admin.commissions.anyPlan}</option>
                  {financePlans.map((plan) => (
                    <option key={String(plan.id ?? plan._id)} value={String(plan.id ?? plan._id)}>
                      {String(plan.name)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{messages.admin.commissions.uplineLevel}</span>
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={previewUplineLevel}
                  onChange={(event) => setPreviewUplineLevel(event.target.value)}
                />
              </label>
              <button className="button">{messages.admin.commissions.calculate}</button>
            </form>
            {commissionPreview ? (
              <p role="status">
                {messages.admin.commissions.estimated}: {money(commissionPreview.amountPaise)} ·{' '}
                {label(commissionPreview.tier)} · {commissionPreview.basisPoints} bps
              </p>
            ) : null}
          </section>
          <section className="card">
            <h2>{messages.admin.commissions.statementTitle}</h2>
            <Table
              rows={rows}
              columns={[
                'orderNumber',
                'serviceName',
                'partnerName',
                'amountPaise',
                'status',
                'createdAt',
              ]}
            />
          </section>
        </>
      ) : null}
      {view === 'ledger' ? (
        <section className="card">
          <div className="section-heading">
            <div>
              <h2>{messages.admin.wallet.ledgerTitle}</h2>
              <p>
                {messages.admin.wallet.showingLedgerEntries
                  .replace('{count}', String(rows.length))
                  .replace('{total}', String(ledgerTotal))}{' '}
                · {messages.admin.wallet.ledgerDescription}
              </p>
            </div>
            <button
              className="button secondary small"
              onClick={exportLedgerCsv}
              disabled={!rows.length}
            >
              {messages.admin.wallet.exportLedgerPage}
            </button>
          </div>
          <form
            className="form inline-form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              setLedgerPage(1);
              setLedgerQuery(ledgerSearch.trim());
            }}
          >
            <label className="field">
              <span>{messages.admin.wallet.searchLedger}</span>
              <input
                value={ledgerSearch}
                onChange={(event) => setLedgerSearch(event.target.value)}
                placeholder={messages.admin.wallet.searchPlaceholder}
              />
            </label>
            <label className="field">
              <span>{messages.admin.wallet.entryType}</span>
              <select
                value={ledgerType}
                onChange={(event) => {
                  setLedgerPage(1);
                  setLedgerType(event.target.value);
                }}
              >
                <option value="">{messages.admin.wallet.allTypes}</option>
                <option value="credit">{messages.admin.wallet.credit}</option>
                <option value="debit">{messages.admin.wallet.debit}</option>
              </select>
            </label>
            <button className="button secondary" type="submit">
              {messages.admin.wallet.searchAction}
            </button>
          </form>
          {ledgerLoading ? (
            <p className="muted" role="status">
              {messages.admin.wallet.loadingLedger}
            </p>
          ) : rows.length ? (
            <Table
              rows={rows}
              columns={[
                'createdAt',
                'partnerId',
                'type',
                'description',
                'amountPaise',
                'balanceAfterPaise',
                'referenceId',
              ]}
            />
          ) : (
            <div className="empty-state">
              <strong>{messages.admin.wallet.noLedgerEntries}</strong>
              <p>{messages.admin.wallet.noLedgerEntriesHint}</p>
            </div>
          )}
          <nav className="pagination" aria-label={messages.admin.wallet.ledgerPages}>
            <button
              className="button secondary small"
              onClick={() => setLedgerPage((page) => Math.max(1, page - 1))}
              disabled={ledgerLoading || ledgerPage <= 1}
            >
              {messages.admin.wallet.previousPage}
            </button>
            <span>
              {messages.admin.wallet.pageOf
                .replace('{page}', String(ledgerPage))
                .replace('{pages}', String(Math.max(1, Math.ceil(ledgerTotal / 25))))}
            </span>
            <button
              className="button secondary small"
              onClick={() => setLedgerPage((page) => page + 1)}
              disabled={ledgerLoading || ledgerPage >= Math.max(1, Math.ceil(ledgerTotal / 25))}
            >
              {messages.admin.wallet.nextPage}
            </button>
          </nav>
          {permissions.includes('wallet.adjust') && demoMode ? (
            <form className="form card-subsection" onSubmit={(event) => void adjustWallet(event)}>
              <h2>{messages.admin.wallet.adjustmentTitle}</h2>
              <p className="muted">{messages.admin.wallet.adjustmentNote}</p>
              <label className="field">
                <span>{messages.admin.wallet.partnerWallet}</span>
                <select name="partnerId" required defaultValue="">
                  <option value="" disabled>
                    {messages.admin.wallet.selectPartner}
                  </option>
                  {ledgerPartners.map((partner) => (
                    <option
                      key={String(partner.id ?? partner._id)}
                      value={String(partner.id ?? partner._id)}
                    >
                      {String(partner.businessName ?? partner.id ?? partner._id)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{messages.admin.wallet.adjustmentAmount}</span>
                <input name="amount" type="number" step="0.01" required />
              </label>
              <label className="field">
                <span>{messages.admin.wallet.reason}</span>
                <textarea name="reason" maxLength={500} required />
              </label>
              <button className="button" disabled={busyId === 'ledger-adjustment'}>
                {busyId === 'ledger-adjustment'
                  ? messages.admin.wallet.saving
                  : messages.admin.wallet.recordAdjustment}
              </button>
            </form>
          ) : permissions.includes('wallet.adjust') ? (
            <section
              className="wallet-adjustments card-subsection"
              aria-labelledby="wallet-adjustments-title"
            >
              <div className="section-heading">
                <div>
                  <h2 id="wallet-adjustments-title">{messages.admin.wallet.adjustmentsTitle}</h2>
                  <p className="muted">{messages.admin.wallet.adjustmentsDescription}</p>
                </div>
              </div>
              {adjustmentError ? (
                <div className="error" role="alert">
                  <span>{adjustmentError}</span>{' '}
                  <button
                    className="text-button"
                    onClick={() => void refresh()}
                    disabled={adjustmentLoading}
                  >
                    {messages.admin.wallet.retryAdjustments}
                  </button>
                </div>
              ) : null}
              <form
                className="form adjustment-request-form"
                noValidate
                onSubmit={(event) => void requestWalletAdjustment(event)}
              >
                <label className="field">
                  <span>{messages.admin.wallet.partnerWallet}</span>
                  <select name="partnerId" required defaultValue="">
                    <option value="" disabled>
                      {messages.admin.wallet.selectPartner}
                    </option>
                    {adjustmentTargets.map((target) => (
                      <option key={String(target.partnerId)} value={String(target.partnerId)}>
                        {String(target.partnerCode)} · {String(target.partnerName)} —{' '}
                        {money(target.balancePaise)}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="adjustment-fields-grid">
                  <label className="field">
                    <span>{messages.admin.wallet.adjustmentDirection}</span>
                    <select name="direction" defaultValue="credit">
                      <option value="credit">{messages.admin.wallet.credit}</option>
                      <option value="debit">{messages.admin.wallet.debit}</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>{messages.admin.wallet.adjustmentReasonCode}</span>
                    <select name="reasonCode" defaultValue="manual_credit">
                      <option value="manual_credit">{messages.admin.wallet.manualCredit}</option>
                      <option value="manual_debit">{messages.admin.wallet.manualDebit}</option>
                      <option value="correction">{messages.admin.wallet.correction}</option>
                    </select>
                  </label>
                </div>
                <label className="field">
                  <span>{messages.admin.wallet.adjustmentAmount}</span>
                  <input name="amount" type="number" min="0.01" step="0.01" required />
                  <small className="muted">{messages.admin.wallet.integerPaiseHint}</small>
                </label>
                <label className="field">
                  <span>{messages.admin.wallet.financeNote}</span>
                  <textarea name="note" maxLength={500} required />
                </label>
                <button
                  className="button"
                  disabled={
                    busyId === 'wallet-adjustment-create' ||
                    adjustmentLoading ||
                    adjustmentTargets.length === 0
                  }
                >
                  {busyId === 'wallet-adjustment-create'
                    ? messages.admin.wallet.saving
                    : messages.admin.wallet.submitForApproval}
                </button>
              </form>
              <div className="section-heading adjustment-queue-heading">
                <div>
                  <h3>{messages.admin.wallet.adjustmentQueueTitle}</h3>
                  <p className="muted">
                    {messages.admin.wallet.adjustmentQueueCount.replace(
                      '{count}',
                      String(adjustmentTotal),
                    )}
                  </p>
                </div>
                <label className="field compact-field">
                  <span>{messages.admin.wallet.adjustmentStatus}</span>
                  <select
                    value={adjustmentStatus}
                    onChange={(event) => {
                      setAdjustmentPage(1);
                      setAdjustmentStatus(event.target.value);
                    }}
                  >
                    <option value="pending">{messages.admin.wallet.pending}</option>
                    <option value="approved">{messages.admin.wallet.approved}</option>
                    <option value="rejected">{messages.admin.wallet.declined}</option>
                    <option value="all">{messages.admin.wallet.allStatuses}</option>
                  </select>
                </label>
              </div>
              {adjustmentLoading ? (
                <p role="status">{messages.admin.wallet.loadingAdjustments}</p>
              ) : adjustments.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>{messages.admin.wallet.adjustmentCreated}</th>
                        <th>{messages.admin.wallet.partnerWallet}</th>
                        <th>{messages.admin.wallet.adjustmentType}</th>
                        <th>{messages.admin.wallet.adjustmentAmount}</th>
                        <th>{messages.admin.wallet.financeNote}</th>
                        <th>{messages.admin.wallet.adjustmentStatus}</th>
                        <th>{messages.admin.wallet.adjustmentAction}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adjustments.map((adjustment) => {
                        const partner = adjustmentTargets.find(
                          (target) => String(target.partnerId) === String(adjustment.partnerId),
                        );
                        const isRequester =
                          String(adjustment.requestedByUserId ?? '') === currentUserId;
                        return (
                          <tr key={String(adjustment.id ?? adjustment._id)}>
                            <td>{date(adjustment.createdAt)}</td>
                            <td>{String(partner?.partnerName ?? adjustment.partnerId)}</td>
                            <td>
                              {label(adjustment.direction)} · {label(adjustment.reasonCode)}
                            </td>
                            <td>{money(adjustment.amountPaise)}</td>
                            <td className="adjustment-note-cell">
                              {String(adjustment.decisionNote ?? adjustment.note)}
                            </td>
                            <td>
                              <span className={`status-badge ${String(adjustment.status)}`}>
                                {label(adjustment.status)}
                              </span>
                            </td>
                            <td>
                              {adjustment.status === 'pending' && !isRequester ? (
                                <div className="actions topup-actions">
                                  <button
                                    className="button secondary small"
                                    onClick={() => decideWalletAdjustment(adjustment, 'approve')}
                                    disabled={Boolean(busyId)}
                                  >
                                    {messages.admin.wallet.approveAdjustment}
                                  </button>
                                  <button
                                    className="button secondary small"
                                    onClick={() => decideWalletAdjustment(adjustment, 'reject')}
                                    disabled={Boolean(busyId)}
                                  >
                                    {messages.admin.wallet.rejectAdjustment}
                                  </button>
                                </div>
                              ) : adjustment.status === 'pending' ? (
                                <span className="muted">
                                  {messages.admin.wallet.makerCannotApprove}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="empty-state">
                  <strong>{messages.admin.wallet.noAdjustmentRequests}</strong>
                  <p>{messages.admin.wallet.noAdjustmentRequestsHint}</p>
                </div>
              )}
              <nav className="pagination" aria-label={messages.admin.wallet.adjustmentPages}>
                <button
                  className="button secondary small"
                  onClick={() => setAdjustmentPage((page) => Math.max(1, page - 1))}
                  disabled={adjustmentLoading || adjustmentPage <= 1}
                >
                  {messages.admin.wallet.previousPage}
                </button>
                <span>
                  {messages.admin.wallet.pageOf
                    .replace('{page}', String(adjustmentPage))
                    .replace('{pages}', String(Math.max(1, Math.ceil(adjustmentTotal / 25))))}
                </span>
                <button
                  className="button secondary small"
                  onClick={() => setAdjustmentPage((page) => page + 1)}
                  disabled={
                    adjustmentLoading ||
                    adjustmentPage >= Math.max(1, Math.ceil(adjustmentTotal / 25))
                  }
                >
                  {messages.admin.wallet.nextPage}
                </button>
              </nav>
            </section>
          ) : null}
          {!demoMode && permissions.includes('wallet.read') ? (
            <section
              className="card-subsection wallet-reconciliation"
              aria-labelledby="reconciliation-title"
            >
              <div className="section-heading">
                <div>
                  <h2 id="reconciliation-title">{messages.admin.wallet.reconciliationTitle}</h2>
                  <p className="muted">{messages.admin.wallet.reconciliationDescription}</p>
                </div>
                <button
                  className="button secondary"
                  onClick={() => void runWalletReconciliation()}
                  disabled={reconciliationLoading || busyId === 'wallet-reconciliation'}
                >
                  {busyId === 'wallet-reconciliation'
                    ? messages.admin.wallet.reconciliationRunning
                    : messages.admin.wallet.runReconciliation}
                </button>
              </div>
              {reconciliationError ? (
                <div className="error" role="alert">
                  <span>{reconciliationError}</span>{' '}
                  <button
                    className="text-button"
                    onClick={() => void runWalletReconciliation()}
                    disabled={reconciliationLoading}
                  >
                    {messages.admin.wallet.retryReconciliation}
                  </button>
                </div>
              ) : null}
              {reconciliationSummary ? (
                <div className="reconciliation-summary" role="status" aria-live="polite">
                  <strong>
                    {messages.admin.wallet.reconciliationComplete
                      .replace('{alerts}', String(reconciliationSummary.alertCount ?? 0))
                      .replace('{wallets}', String(reconciliationSummary.scannedWallets ?? 0))}
                  </strong>
                  {Array.isArray(reconciliationSummary.unverifiableOrderReferences) &&
                  reconciliationSummary.unverifiableOrderReferences.length ? (
                    <p>
                      {messages.admin.wallet.unverifiableOrders.replace(
                        '{count}',
                        String(reconciliationSummary.unverifiableOrderReferences.length),
                      )}
                    </p>
                  ) : null}
                  {Array.isArray(reconciliationSummary.incompleteWalletIds) &&
                  reconciliationSummary.incompleteWalletIds.length ? (
                    <p>
                      {messages.admin.wallet.incompleteWallets.replace(
                        '{count}',
                        String(reconciliationSummary.incompleteWalletIds.length),
                      )}
                    </p>
                  ) : null}
                  {reconciliationSummary.entryLimitReached ? (
                    <p>{messages.admin.wallet.entryLimitManualFollowup}</p>
                  ) : null}
                  {reconciliationSummary.alertLimitReached ? (
                    <p>{messages.admin.wallet.alertLimitManualFollowup}</p>
                  ) : null}
                  {reconciliationSummary.continuation ? (
                    <div>
                      <p>
                        {messages.admin.wallet.continuationAvailable.replace(
                          '{cursor}',
                          String(reconciliationSummary.continuation),
                        )}
                      </p>
                      <button
                        className="button secondary small"
                        onClick={() =>
                          void runWalletReconciliation(String(reconciliationSummary.continuation))
                        }
                        disabled={reconciliationLoading}
                      >
                        {messages.admin.wallet.continueReconciliation}
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
              <h3>{messages.admin.wallet.reconciliationBalances}</h3>
              {reconciliationLoading && !reconciliationSummary ? (
                <p role="status">{messages.admin.wallet.reconciliationLoading}</p>
              ) : Array.isArray(reconciliationSummary?.walletResults) &&
                reconciliationSummary.walletResults.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>{messages.admin.wallet.partnerWallet}</th>
                        <th>{messages.admin.wallet.reconciliationStored}</th>
                        <th>{messages.admin.wallet.reconciliationDerived}</th>
                        <th>{messages.admin.wallet.reconciliationHeld}</th>
                        <th>{messages.admin.wallet.reconciliationStatus}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(reconciliationSummary.walletResults as Row[]).map((result) => (
                        <tr key={String(result.walletId)}>
                          <td>{String(result.partnerId)}</td>
                          <td>{money(result.storedBalancePaise)}</td>
                          <td>
                            {result.derivedBalancePaise == null
                              ? messages.admin.wallet.reconciliationIncomplete
                              : money(result.derivedBalancePaise)}
                          </td>
                          <td>{money(result.heldPaise)}</td>
                          <td>
                            <span
                              className={`status-badge ${result.complete ? (result.matches ? 'approved' : 'rejected') : 'pending'}`}
                            >
                              {result.complete
                                ? result.matches
                                  ? messages.admin.wallet.reconciliationMatches
                                  : messages.admin.wallet.reconciliationMismatch
                                : messages.admin.wallet.reconciliationIncomplete}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : reconciliationSummary ? (
                <div className="empty-state">
                  <strong>{messages.admin.wallet.noWalletsToReconcile}</strong>
                  <p>{messages.admin.wallet.noWalletsToReconcileHint}</p>
                </div>
              ) : (
                <p className="muted">{messages.admin.wallet.reconciliationNotRun}</p>
              )}
              <h3>{messages.admin.wallet.reconciliationAlerts}</h3>
              {reconciliationLoading && !reconciliationAlerts.length ? (
                <p role="status">{messages.admin.wallet.reconciliationLoading}</p>
              ) : reconciliationAlerts.length ? (
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>{messages.admin.wallet.reconciliationKind}</th>
                        <th>{messages.admin.wallet.partnerWallet}</th>
                        <th>{messages.admin.wallet.reconciliationDetails}</th>
                        <th>{messages.admin.wallet.reconciliationLastSeen}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reconciliationAlerts.map((alert) => {
                        const details = (alert.details ?? {}) as Row;
                        const recordProblem =
                          details.problem === 'status_not_approved'
                            ? messages.admin.wallet.reconciliationRecordNotApproved
                            : details.problem === 'wallet_mismatch'
                              ? messages.admin.wallet.reconciliationRecordWalletMismatch
                              : messages.admin.wallet.reconciliationRecordMissing;
                        const description =
                          alert.kind === 'balance_mismatch'
                            ? `${money(details.storedBalancePaise)} stored · ${money(details.derivedBalancePaise)} from ledger`
                            : alert.kind === 'orphan_hold'
                              ? `${money(details.heldPaise)} held without a hold record`
                              : alert.kind === 'missing_business_record'
                                ? `${String(details.referenceType ?? '')} ${String(details.referenceId ?? '')} · ${recordProblem}`
                                : `${String(details.referenceType ?? '')} ${String(details.referenceId ?? '')}${details.entryCount ? ` · ${String(details.entryCount)} entries` : ''}`;
                        return (
                          <tr key={String(alert.id)}>
                            <td>{label(alert.kind)}</td>
                            <td>{String(alert.partnerId)}</td>
                            <td>{description}</td>
                            <td>{date(alert.lastSeenAt)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : !reconciliationLoading ? (
                <div className="empty-state">
                  <strong>{messages.admin.wallet.noReconciliationAlerts}</strong>
                  <p>{messages.admin.wallet.noReconciliationAlertsHint}</p>
                </div>
              ) : null}
            </section>
          ) : null}
        </section>
      ) : null}
      {view !== 'content' &&
      view !== 'settings' &&
      view !== 'reports' &&
      view !== 'commissions' &&
      view !== 'ledger' ? (
        <section className="card">
          <div className="section-heading">
            <div>
              <h2>{config.title}</h2>
              <p>
                {view === 'topups'
                  ? messages.admin.wallet.totalQueueRequests.replace('{count}', String(topupTotal))
                  : `${rows.length} records in this view`}
              </p>
            </div>
          </div>
          {view === 'payouts' ? (
            <div className="card-subsection">
              <h2>{messages.admin.payouts.batchTitle}</h2>
              <p className="muted">{messages.admin.payouts.batchDescription}</p>
              {permissions.includes('payouts.manage') ? (
                <form className="form inline-form" onSubmit={saveMinimumPayout}>
                  <h3>{messages.admin.payouts.minimumTitle}</h3>
                  <label className="field">
                    <span>{messages.admin.payouts.minimumAmount}</span>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={minimumPayoutAmount}
                      onChange={(event) => setMinimumPayoutAmount(event.target.value)}
                      required
                    />
                  </label>
                  <button className="button secondary">{messages.admin.payouts.saveMinimum}</button>
                </form>
              ) : null}
              <button
                className="button"
                onClick={() => void buildPayoutBatch()}
                disabled={
                  busyId === 'payout-batch' || !rows.some((row) => row.status === 'requested')
                }
              >
                {busyId === 'payout-batch'
                  ? messages.admin.payouts.building
                  : messages.admin.payouts.buildBatch}
              </button>
              {activePayoutBatchId ? (
                <button className="button secondary" onClick={() => void exportPayoutBatch()}>
                  {messages.admin.payouts.exportBatch}
                </button>
              ) : null}
              {!rows.some((row) => row.status === 'requested') ? (
                <p className="empty-state">{messages.admin.payouts.noRequests}</p>
              ) : null}
            </div>
          ) : null}
          {view === 'payouts' && financeLoading ? (
            <p role="status">{messages.admin.payouts.loading}</p>
          ) : null}
          {view === 'tickets' ? (
            <AdminTicketQueue
              rows={rows}
              loading={ticketLoading}
              hasError={Boolean(error)}
              busyId={busyId}
              permissions={permissions}
              onRefresh={() => void refresh()}
              onStatusUpdate={(row, status) => void updateTicket(row, status)}
            />
          ) : (
            <WorkspaceTable
              view={view}
              rows={rows}
              busyId={busyId}
              topupLoading={topupLoading}
              topupStatus={topupStatus}
              topupPage={topupPage}
              topupTotal={topupTotal}
              orderLoading={orderLoading}
              orderPage={orderPage}
              orderTotal={orderTotal}
              onOrderPageChange={setOrderPage}
              onTopupStatusChange={(status) => {
                setTopupPage(1);
                setTopupStatus(status);
              }}
              onTopupPageChange={setTopupPage}
              onTopup={(row, action) => void decideTopup(row, action)}
              onAdvance={(row) => void advanceOrder(row)}
              onAssign={(row) => void assignOrder(row)}
              onAttach={(id, file) => void attachOrderFile(id, file)}
              onServiceSave={(row, form) => void saveService(row, form)}
              onTicketUpdate={(row, status) => void updateTicket(row, status)}
              onPayoutPaid={(row) => void markPayoutPaid(row)}
              permissions={permissions}
            />
          )}
        </section>
      ) : null}
      {topupDecision ? (
        <div className="dialog-backdrop" role="presentation">
          <section
            className="confirmation-dialog topup-decision-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="topup-decision-title"
          >
            <p className="eyebrow">{messages.admin.wallet.reviewEyebrow}</p>
            <h2 id="topup-decision-title">
              {topupDecision.action === 'approve'
                ? messages.admin.wallet.confirmApprovalTitle
                : messages.admin.wallet.declineTitle}
            </h2>
            <p>
              {topupDecision.action === 'approve'
                ? `Approve ${money(topupDecision.row.amountPaise)} for ${String(topupDecision.row.partnerName ?? 'this partner')}? ${messages.admin.wallet.approvalImpact}`
                : `Decline ${money(topupDecision.row.amountPaise)} for ${String(topupDecision.row.partnerName ?? 'this partner')}?`}
            </p>
            {topupDecision.action === 'reject' ? (
              <label className="field">
                <span>{messages.admin.wallet.decisionReason}</span>
                <input
                  value={topupReason}
                  maxLength={500}
                  onChange={(event) => setTopupReason(event.target.value)}
                />
              </label>
            ) : null}
            <div className="actions">
              <button
                className="button secondary"
                onClick={() => setTopupDecision(undefined)}
                disabled={Boolean(busyId)}
              >
                {messages.admin.wallet.cancel}
              </button>
              <button
                className="button"
                onClick={() => void confirmTopupDecision()}
                disabled={
                  Boolean(busyId) || (topupDecision.action === 'reject' && !topupReason.trim())
                }
              >
                {busyId
                  ? messages.admin.wallet.savingDecision
                  : topupDecision.action === 'approve'
                    ? messages.admin.wallet.confirmApproval
                    : messages.admin.wallet.confirmDecline}
              </button>
            </div>
          </section>
        </div>
      ) : null}
      {adjustmentDecision ? (
        <div className="dialog-backdrop" role="presentation">
          <section
            className="confirmation-dialog topup-decision-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="wallet-adjustment-approval-title"
          >
            <p className="eyebrow">{messages.admin.wallet.adjustmentReviewEyebrow}</p>
            <h2 id="wallet-adjustment-approval-title">
              {adjustmentDecisionAction === 'approve'
                ? messages.admin.wallet.confirmAdjustmentTitle
                : messages.admin.wallet.rejectAdjustmentTitle}
            </h2>
            <p>
              {adjustmentDecisionAction === 'approve'
                ? messages.admin.wallet.confirmAdjustmentBody
                    .replace('{amount}', money(adjustmentDecision.amountPaise))
                    .replace('{direction}', label(adjustmentDecision.direction))
                    .replace(
                      '{partner}',
                      String(adjustmentDecision.partnerName ?? adjustmentDecision.partnerId),
                    )
                : messages.admin.wallet.confirmAdjustmentRejection}
            </p>
            {adjustmentDecisionAction === 'approve' ? (
              <p className="muted">{messages.admin.wallet.adjustmentApprovalImpact}</p>
            ) : (
              <label className="field">
                <span>{messages.admin.wallet.adjustmentRejectionReason}</span>
                <textarea
                  value={adjustmentDecisionReason}
                  maxLength={500}
                  onChange={(event) => setAdjustmentDecisionReason(event.target.value)}
                  required
                />
              </label>
            )}
            <div className="actions">
              <button
                className="button secondary"
                onClick={() => setAdjustmentDecision(undefined)}
                disabled={Boolean(busyId)}
              >
                {messages.admin.wallet.cancel}
              </button>
              <button
                className="button"
                onClick={() => void confirmWalletAdjustment()}
                disabled={
                  Boolean(busyId) ||
                  (adjustmentDecisionAction === 'reject' && !adjustmentDecisionReason.trim())
                }
              >
                {busyId
                  ? messages.admin.wallet.savingDecision
                  : adjustmentDecisionAction === 'approve'
                    ? messages.admin.wallet.approveAdjustment
                    : messages.admin.wallet.rejectAdjustment}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}

function AdminTicketQueue({
  rows,
  loading,
  hasError,
  busyId,
  permissions,
  onRefresh,
  onStatusUpdate,
}: {
  rows: Row[];
  loading: boolean;
  hasError: boolean;
  busyId: string;
  permissions: string[];
  onRefresh: () => void;
  onStatusUpdate: (row: Row, status: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState<{ ticket: Row; messages: Row[] }>();
  const [detailLoading, setDetailLoading] = useState(false);
  const [replyBusy, setReplyBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const canManage = permissions.includes('tickets.manage');
  const filteredRows = rows
    .filter((row) => statusFilter === 'all' || row.status === statusFilter)
    .filter((row) =>
      `${row.ticketNumber ?? ''} ${row.subject ?? ''} ${row.partnerName ?? ''} ${row.category ?? ''}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
    );

  async function openTicket(row: Row) {
    setDetailLoading(true);
    setError('');
    setNotice('');
    try {
      setSelected(
        await apiGet<{ ticket: Row; messages: Row[] }>(
          `/v1/admin/tickets/${String(row._id ?? '')}`,
        ),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : messages.admin.tickets.detailError);
    } finally {
      setDetailLoading(false);
    }
  }

  async function replyToTicket(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const id = String(selected?.ticket._id ?? '');
    if (!id) return;
    setReplyBusy(true);
    setError('');
    setNotice('');
    try {
      await apiPost(`/v1/admin/tickets/${id}/messages`, { message: form.get('message') });
      setNotice(messages.admin.tickets.replySent);
      formElement.reset();
      setSelected(await apiGet<{ ticket: Row; messages: Row[] }>(`/v1/admin/tickets/${id}`));
      onRefresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : messages.admin.tickets.replyError);
    } finally {
      setReplyBusy(false);
    }
  }

  return (
    <section className="card" aria-labelledby="admin-ticket-queue-title">
      <div className="section-heading">
        <div>
          <h2 id="admin-ticket-queue-title">{messages.admin.tickets.title}</h2>
          <p className="muted">{messages.admin.tickets.description}</p>
        </div>
        <button className="text-button" onClick={onRefresh} disabled={loading}>
          {messages.admin.tickets.refresh}
        </button>
      </div>
      <div className="partner-summary-grid ticket-summary-grid">
        {(['open', 'in_progress', 'waiting'] as const).map((status) => (
          <article className="card" key={status}>
            <span>{messages.admin.tickets.statuses[status]}</span>
            <strong>{rows.filter((row) => row.status === status).length}</strong>
          </article>
        ))}
      </div>
      <div className="form inline-form">
        <label className="field">
          <span>{messages.admin.tickets.search}</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <label className="field">
          <span>{messages.admin.tickets.status}</span>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">{messages.admin.tickets.allStatuses}</option>
            <option value="open">{messages.admin.tickets.statuses.open}</option>
            <option value="in_progress">{messages.admin.tickets.statuses.inProgress}</option>
            <option value="waiting">{messages.admin.tickets.statuses.waiting}</option>
            <option value="resolved">{messages.admin.tickets.statuses.resolved}</option>
            <option value="closed">{messages.admin.tickets.statuses.closed}</option>
          </select>
        </label>
      </div>
      {notice ? <p role="status">{notice}</p> : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {loading ? <p role="status">{messages.admin.tickets.loading}</p> : null}
      {!loading && !hasError && rows.length === 0 ? (
        <div className="empty-state">
          <strong>{messages.admin.tickets.emptyTitle}</strong>
          <p>{messages.admin.tickets.emptyDescription}</p>
        </div>
      ) : null}
      {!loading && rows.length > 0 ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{messages.admin.tickets.ticket}</th>
                <th>{messages.admin.tickets.partner}</th>
                <th>{messages.admin.tickets.subject}</th>
                <th>{messages.admin.tickets.priority}</th>
                <th>{messages.admin.tickets.updated}</th>
                <th>{messages.admin.tickets.status}</th>
                <th>{messages.admin.tickets.action}</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row) => (
                <tr key={String(row._id)}>
                  <td>{String(row.ticketNumber)}</td>
                  <td>{String(row.partnerName ?? row.partnerId)}</td>
                  <td>{String(row.subject)}</td>
                  <td>
                    <span className={`status-badge ${String(row.priority)}`}>
                      {label(row.priority)}
                    </span>
                  </td>
                  <td>{date(row.updatedAt)}</td>
                  <td>
                    {canManage ? (
                      <label className="field compact-field">
                        <span className="sr-only">
                          {messages.admin.tickets.setStatus.replace(
                            '{number}',
                            String(row.ticketNumber),
                          )}
                        </span>
                        <select
                          aria-label={messages.admin.tickets.setStatus.replace(
                            '{number}',
                            String(row.ticketNumber),
                          )}
                          value={String(row.status)}
                          disabled={busyId === String(row._id)}
                          onChange={(event) => onStatusUpdate(row, event.target.value)}
                        >
                          <option value="open">{messages.admin.tickets.statuses.open}</option>
                          <option value="in_progress">
                            {messages.admin.tickets.statuses.inProgress}
                          </option>
                          <option value="waiting">{messages.admin.tickets.statuses.waiting}</option>
                          <option value="resolved">
                            {messages.admin.tickets.statuses.resolved}
                          </option>
                          <option value="closed">{messages.admin.tickets.statuses.closed}</option>
                        </select>
                      </label>
                    ) : (
                      <span className={`status-badge ${String(row.status)}`}>
                        {label(row.status)}
                      </span>
                    )}
                  </td>
                  <td>
                    <button className="text-button" onClick={() => void openTicket(row)}>
                      {messages.admin.tickets.open}
                    </button>
                  </td>
                </tr>
              ))}
              {!filteredRows.length ? (
                <tr>
                  <td colSpan={7}>{messages.admin.tickets.noResults}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      ) : null}
      {detailLoading ? <p role="status">{messages.admin.tickets.detailLoading}</p> : null}
      {selected ? (
        <section className="ticket-detail" aria-labelledby="admin-ticket-detail-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow">
                {String(selected.ticket.ticketNumber)} · {String(selected.ticket.partnerName)}
              </p>
              <h3 id="admin-ticket-detail-title">{String(selected.ticket.subject)}</h3>
            </div>
            <button className="text-button" onClick={() => setSelected(undefined)}>
              {messages.admin.tickets.close}
            </button>
          </div>
          <p className="muted">
            {label(selected.ticket.category)} · {label(selected.ticket.status)} ·{' '}
            {label(selected.ticket.priority)}
          </p>
          <h4>{messages.admin.tickets.conversation}</h4>
          {selected.messages.length ? (
            <ol className="ticket-message-list">
              {selected.messages.map((item) => (
                <li className="card" key={String(item.id)}>
                  <div className="section-heading">
                    <strong>{String(item.authorName)}</strong>
                    <time dateTime={String(item.createdAt)}>{date(item.createdAt)}</time>
                  </div>
                  <p>{String(item.body)}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">{messages.admin.tickets.emptyConversation}</p>
          )}
          {canManage ? (
            <form className="form" onSubmit={replyToTicket}>
              <label className="field">
                <span>{messages.admin.tickets.replyLabel}</span>
                <textarea name="message" minLength={1} maxLength={2000} required />
              </label>
              <button className="button" disabled={replyBusy}>
                {replyBusy ? messages.admin.tickets.sending : messages.admin.tickets.sendReply}
              </button>
            </form>
          ) : (
            <p className="muted">{messages.admin.tickets.readOnly}</p>
          )}
        </section>
      ) : null}
    </section>
  );
}

function Table({ rows, columns }: { rows: Row[]; columns?: string[] }) {
  const keys =
    columns ??
    Object.keys(rows[0] ?? {})
      .filter((key) => !['path', 'permissions', 'metadata'].includes(key))
      .slice(0, 7);
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {keys.map((key) => (
              <th key={key}>{label(key)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={String(row._id ?? row.id ?? index)}>
              {keys.map((key) => (
                <td key={key}>
                  {key.toLowerCase().includes('paise') ||
                  key.toLowerCase().includes('amount') ||
                  key.toLowerCase().includes('balance')
                    ? money(row[key])
                    : key.toLowerCase().includes('date') || key.toLowerCase().includes('at')
                      ? date(row[key])
                      : label(row[key])}
                </td>
              ))}
            </tr>
          ))}
          {!rows.length ? (
            <tr>
              <td colSpan={keys.length || 1}>No records match this view.</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

function WorkspaceTable({
  view,
  rows,
  busyId,
  topupLoading,
  topupStatus,
  topupPage,
  topupTotal,
  orderLoading,
  orderPage,
  orderTotal,
  onOrderPageChange,
  onTopupStatusChange,
  onTopupPageChange,
  onTopup,
  onAdvance,
  onAssign,
  onAttach,
  onServiceSave,
  onTicketUpdate,
  onPayoutPaid,
  permissions,
}: {
  view: string;
  rows: Row[];
  busyId: string;
  topupLoading: boolean;
  topupStatus: string;
  topupPage: number;
  topupTotal: number;
  orderLoading: boolean;
  orderPage: number;
  orderTotal: number;
  onOrderPageChange: (page: number) => void;
  onTopupStatusChange: (status: string) => void;
  onTopupPageChange: (page: number) => void;
  onTopup: (row: Row, action: 'approve' | 'reject') => void;
  onAdvance: (row: Row) => void;
  onAssign: (row: Row) => void;
  onAttach: (id: string, file?: File) => void;
  onServiceSave: (row: Row, form: FormData) => void;
  onTicketUpdate: (row: Row, status: string) => void;
  onPayoutPaid: (row: Row) => void;
  permissions: string[];
}) {
  const [demoMode, setDemoMode] = useState(true);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [selectedTopup, setSelectedTopup] = useState<{ topup: Row; history: Row[] }>();
  const [topupDetailLoading, setTopupDetailLoading] = useState(false);
  const [topupDetailError, setTopupDetailError] = useState('');
  const [proofDownloading, setProofDownloading] = useState(false);
  const [proofDownloadError, setProofDownloadError] = useState('');

  useEffect(() => setDemoMode(isDemoMode()), []);

  async function openTopup(row: Row) {
    const id = String(row.id ?? row._id ?? '');
    setTopupDetailLoading(true);
    setTopupDetailError('');
    try {
      const detail = await apiGet<{ topup: Row; history: Row[] }>(`/v1/admin/wallet/topups/${id}`);
      setSelectedTopup(detail);
    } catch (cause) {
      setTopupDetailError(
        cause instanceof Error ? cause.message : 'Could not load top-up details.',
      );
    } finally {
      setTopupDetailLoading(false);
    }
  }

  async function downloadTopupProof(row: Row) {
    const id = String(row.id ?? row._id ?? '');
    setProofDownloading(true);
    setProofDownloadError('');
    try {
      const blob = await apiDownload(`/v1/admin/wallet/topups/${id}/proof`);
      const extensions: Record<string, string> = {
        'application/pdf': 'pdf',
        'image/jpeg': 'jpg',
        'image/png': 'png',
      };
      const extension = extensions[blob.type];
      if (!extension) throw new Error(messages.admin.wallet.unsupportedProofType);

      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `wallet-topup-proof.${extension}`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (cause) {
      setProofDownloadError(
        cause instanceof Error ? cause.message : messages.admin.wallet.proofDownloadFailed,
      );
    } finally {
      setProofDownloading(false);
    }
  }
  if (view === 'services')
    return (
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Service</th>
              <th>Category</th>
              <th>Base price (₹)</th>
              <th>GST (bps)</th>
              <th>Status</th>
              <th>Save</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={String(row._id)}>
                <td>{String(row.name)}</td>
                <td>{String(row.category)}</td>
                <td colSpan={4}>
                  <form
                    className="service-edit-row"
                    onSubmit={(event) => {
                      event.preventDefault();
                      onServiceSave(row, new FormData(event.currentTarget));
                    }}
                  >
                    <label className="sr-only" htmlFor={`price-${String(row._id)}`}>
                      Price for {String(row.name)}
                    </label>
                    <input
                      id={`price-${String(row._id)}`}
                      name="price"
                      type="number"
                      min={0}
                      step="0.01"
                      defaultValue={Number(row.basePricePaise) / 100}
                      readOnly={!permissions.includes('services.manage')}
                      required
                    />
                    <label className="sr-only" htmlFor={`gst-${String(row._id)}`}>
                      GST rate in basis points for {String(row.name)}
                    </label>
                    <input
                      id={`gst-${String(row._id)}`}
                      name="gstRateBps"
                      type="number"
                      min={0}
                      max={2800}
                      step={100}
                      defaultValue={Number(row.gstRateBps)}
                      readOnly={!permissions.includes('services.manage')}
                      required
                    />
                    <span className={`status-badge ${row.active ? 'active' : 'disabled'}`}>
                      {row.active ? 'Active' : 'Inactive'}
                    </span>
                    {permissions.includes('services.manage') ? (
                      <button className="button small">Save</button>
                    ) : (
                      <span className="muted">Read only</span>
                    )}
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  if (view === 'payouts')
    return (
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Partner</th>
              <th>Amount</th>
              <th>Requested</th>
              <th>Reference</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={String(row._id)}>
                <td>{String(row.partnerName ?? row.partnerId)}</td>
                <td>{money(row.amountPaise)}</td>
                <td>{date(row.requestedAt)}</td>
                <td>{String(row.reference ?? '—')}</td>
                <td>
                  <span className={`status-badge ${String(row.status)}`}>{label(row.status)}</span>
                </td>
                <td>
                  {row.status === 'batched' && permissions.includes('payouts.manage') ? (
                    <button
                      className="button secondary small"
                      onClick={() => onPayoutPaid(row)}
                      disabled={busyId === String(row._id)}
                    >
                      {messages.admin.payouts.markPaid}
                    </button>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
            {!rows.length ? (
              <tr>
                <td colSpan={6}>{messages.admin.payouts.empty}</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    );
  if (view === 'tickets')
    return (
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Ticket</th>
              <th>Subject</th>
              <th>Priority</th>
              <th>Partner</th>
              <th>Created</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={String(row._id)}>
                <td>{String(row.ticketNumber)}</td>
                <td>{String(row.subject)}</td>
                <td>
                  <span className={`status-badge ${String(row.priority)}`}>
                    {label(row.priority)}
                  </span>
                </td>
                <td>{String(row.partnerId)}</td>
                <td>{date(row.createdAt)}</td>
                <td>
                  {permissions.includes('tickets.manage') ? (
                    <>
                      <label className="sr-only" htmlFor={`ticket-${String(row._id)}`}>
                        Status for ticket {String(row.ticketNumber)}
                      </label>
                      <select
                        id={`ticket-${String(row._id)}`}
                        value={String(row.status)}
                        disabled={!permissions.includes('tickets.manage')}
                        onChange={(event) => onTicketUpdate(row, event.target.value)}
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In progress</option>
                        <option value="waiting">Waiting</option>
                        <option value="resolved">Resolved</option>
                      </select>
                    </>
                  ) : (
                    <span className={`status-badge ${String(row.status)}`}>
                      {label(row.status)}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  if (view === 'topups')
    return (
      <div className="topup-review-layout">
        <section
          className="partner-summary-grid"
          aria-label="Top-up queue summary"
          aria-busy={topupLoading}
        >
          <article className="card">
            <h2>{messages.admin.wallet.pendingOnPage}</h2>
            <strong>
              {topupLoading ? (
                <span className="topup-summary-skeleton" aria-hidden="true" />
              ) : (
                rows.filter((row) => row.status === 'pending').length
              )}
            </strong>
            <small>Review payment details and private proof before deciding.</small>
          </article>
          <article className="card">
            <h2>{messages.admin.wallet.approvedOnPage}</h2>
            <strong>
              {topupLoading ? (
                <span className="topup-summary-skeleton" aria-hidden="true" />
              ) : (
                rows.filter((row) => row.status === 'approved').length
              )}
            </strong>
            <small>Completed requests in this queue.</small>
          </article>
          <article className="card">
            <h2>{messages.admin.wallet.declinedOnPage}</h2>
            <strong>
              {topupLoading ? (
                <span className="topup-summary-skeleton" aria-hidden="true" />
              ) : (
                rows.filter((row) => row.status === 'rejected').length
              )}
            </strong>
            <small>Declined requests keep their decision note.</small>
          </article>
          {topupLoading ? (
            <span className="sr-only" role="status">
              {messages.admin.wallet.loadingTopupSummary}
            </span>
          ) : null}
        </section>
        <section className="card">
          <header className="section-heading">
            <div>
              <p className="eyebrow">{messages.admin.wallet.reviewEyebrow}</p>
              <h2>{messages.admin.wallet.reviewQueueTitle}</h2>
            </div>
            <p className="muted">{messages.admin.wallet.reviewDescription}</p>
          </header>
          <label className="field topup-filter">
            <span>{messages.admin.wallet.filterTopups}</span>
            <select
              value={topupStatus}
              disabled={topupLoading}
              onChange={(event) => onTopupStatusChange(event.target.value)}
            >
              <option value="all">{messages.admin.wallet.allRequests}</option>
              <option value="pending">{messages.admin.wallet.pending}</option>
              <option value="approved">{messages.admin.wallet.approved}</option>
              <option value="rejected">{messages.admin.wallet.declined}</option>
            </select>
          </label>
          <div className="table-scroll">
            <table aria-busy={topupLoading}>
              <thead>
                <tr>
                  <th scope="col">{messages.admin.wallet.partner}</th>
                  <th scope="col">{messages.admin.wallet.reference}</th>
                  <th scope="col">{messages.admin.wallet.requested}</th>
                  <th scope="col">{messages.admin.wallet.paymentDate}</th>
                  <th scope="col">{messages.admin.wallet.proof}</th>
                  <th scope="col">{messages.admin.wallet.status}</th>
                  <th scope="col">{messages.admin.wallet.decisionNote}</th>
                  <th scope="col">{messages.admin.wallet.actions}</th>
                </tr>
              </thead>
              <tbody>
                {topupLoading
                  ? Array.from({ length: 4 }, (_, rowIndex) => (
                      <tr className="table-skeleton-row" key={`topup-loading-${rowIndex}`}>
                        {Array.from({ length: 8 }, (_, columnIndex) => (
                          <td key={`topup-loading-${rowIndex}-${columnIndex}`}>
                            <span className="table-skeleton-cell" aria-hidden="true" />
                          </td>
                        ))}
                      </tr>
                    ))
                  : null}
                {!topupLoading
                  ? rows.map((row) => (
                      <tr key={String(row.id)}>
                        <td>{String(row.partnerName ?? row.partnerId)}</td>
                        <td>{String(row.reference ?? '—')}</td>
                        <td>{money(row.amountPaise)}</td>
                        <td>{date(row.paymentDate ?? row.createdAt)}</td>
                        <td>
                          {row.proofName || row.proof ? (
                            <span>
                              {String(
                                row.proofName ??
                                  (row.proof as { contentType?: string }).contentType ??
                                  messages.admin.wallet.proof,
                              )}{' '}
                              · {messages.admin.wallet.privateProof}
                            </span>
                          ) : (
                            messages.admin.wallet.noProof
                          )}
                        </td>
                        <td>
                          <span className={`status-badge ${String(row.status)}`}>
                            {label(row.status)}
                          </span>
                        </td>
                        <td>{String(row.rejectionReason ?? '—')}</td>
                        <td>
                          <div className="actions topup-actions">
                            <button
                              className="button secondary small"
                              onClick={() => void openTopup(row)}
                            >
                              {messages.admin.wallet.reviewDetails}
                            </button>
                            {row.status === 'pending' &&
                            permissions.includes('wallet.topup_approve') ? (
                              <>
                                <button
                                  className="button small"
                                  disabled={
                                    busyId === row.id ||
                                    !permissions.includes('wallet.topup_approve')
                                  }
                                  onClick={() => onTopup(row, 'approve')}
                                >
                                  Approve
                                </button>
                                <button
                                  className="button secondary small"
                                  disabled={
                                    busyId === row.id ||
                                    !permissions.includes('wallet.topup_approve')
                                  }
                                  onClick={() => onTopup(row, 'reject')}
                                >
                                  Decline
                                </button>
                              </>
                            ) : row.status === 'pending' ? (
                              <span className="muted">Pending review</span>
                            ) : (
                              <span className="muted">Decision recorded</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  : null}
                {!topupLoading && !rows.length ? (
                  <tr>
                    <td colSpan={8}>
                      <div className="empty-state">
                        <strong>
                          {topupStatus === 'all'
                            ? messages.admin.wallet.requestEmptyTitle
                            : messages.admin.wallet.filteredEmptyTitle}
                        </strong>
                        <span>
                          {topupStatus === 'all'
                            ? messages.admin.wallet.requestEmptyBody
                            : messages.admin.wallet.filterEmptyHint}
                        </span>
                      </div>
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          {topupLoading ? <p role="status">{messages.admin.wallet.loadingQueue}</p> : null}
          <nav className="topup-pagination" aria-label={messages.admin.wallet.queuePages}>
            <button
              className="button secondary small"
              disabled={topupLoading || topupPage <= 1}
              onClick={() => onTopupPageChange(Math.max(1, topupPage - 1))}
            >
              {messages.admin.wallet.previousPage}
            </button>
            <span>
              {messages.admin.wallet.pageOf
                .replace('{page}', String(topupPage))
                .replace('{pages}', String(Math.max(topupPage, 1, Math.ceil(topupTotal / 25))))}
            </span>
            <button
              className="button secondary small"
              disabled={topupLoading || topupPage >= Math.max(1, Math.ceil(topupTotal / 25))}
              onClick={() => onTopupPageChange(topupPage + 1)}
            >
              {messages.admin.wallet.nextPage}
            </button>
          </nav>
          {topupDetailLoading ? <p role="status">{messages.admin.wallet.loadingDetails}</p> : null}
          {topupDetailError ? (
            <p className="error" role="alert">
              {topupDetailError}
            </p>
          ) : null}
        </section>
        {selectedTopup ? (
          <aside
            className="card topup-detail-panel"
            role="complementary"
            aria-label={messages.admin.wallet.topupDetails}
          >
            <div className="section-heading">
              <div>
                <p className="eyebrow">{label(selectedTopup.topup.status)}</p>
                <h2>{String(selectedTopup.topup.reference ?? 'Top-up request')}</h2>
              </div>
              <button className="text-button" onClick={() => setSelectedTopup(undefined)}>
                {messages.admin.wallet.closeDetails}
              </button>
            </div>
            <dl className="topup-detail-list">
              <div>
                <dt>Partner</dt>
                <dd>{String(selectedTopup.topup.partnerName ?? 'Partner account')}</dd>
              </div>
              <div>
                <dt>Amount</dt>
                <dd>{money(selectedTopup.topup.amountPaise)}</dd>
              </div>
              <div>
                <dt>Payment date</dt>
                <dd>{date(selectedTopup.topup.paymentDate)}</dd>
              </div>
              <div>
                <dt>Request submitted</dt>
                <dd>{date(selectedTopup.topup.createdAt)}</dd>
              </div>
              <div>
                <dt>Proof</dt>
                <dd>
                  {(selectedTopup.topup.proof as { contentType?: string } | undefined)?.contentType
                    ? `${String((selectedTopup.topup.proof as { contentType: string }).contentType)} · ${messages.admin.wallet.privateProof}`
                    : messages.admin.wallet.noProof}
                </dd>
              </div>
              {selectedTopup.topup.rejectionReason ? (
                <div>
                  <dt>Decision note</dt>
                  <dd>{String(selectedTopup.topup.rejectionReason)}</dd>
                </div>
              ) : null}
            </dl>
            <h3>{messages.admin.wallet.reviewHistory}</h3>
            {selectedTopup.history.length ? (
              <ol className="topup-history">
                {selectedTopup.history.map((entry, index) => (
                  <li key={`${String(entry.action)}-${index}`}>
                    <strong>{label(entry.action)}</strong>
                    <span>{date(entry.createdAt)}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted">
                {messages.admin.wallet.requestSubmitted} · {date(selectedTopup.topup.createdAt)}
              </p>
            )}
            {!demoMode &&
            (selectedTopup.topup.proof as { contentType?: string; sizeBytes?: number } | undefined)
              ?.contentType ? (
              <div className="topup-proof-download">
                <button
                  className="button secondary"
                  disabled={proofDownloading}
                  aria-busy={proofDownloading}
                  onClick={() => void downloadTopupProof(selectedTopup.topup)}
                >
                  {messages.admin.wallet.downloadPrivateProof}
                </button>
                {proofDownloading ? (
                  <p role="status">{messages.admin.wallet.downloadingProof}</p>
                ) : null}
                {proofDownloadError ? (
                  <p className="error" role="alert">
                    {proofDownloadError}
                  </p>
                ) : null}
              </div>
            ) : null}
            {selectedTopup.topup.status === 'pending' &&
            permissions.includes('wallet.topup_approve') ? (
              <div className="actions topup-detail-actions">
                <button className="button" onClick={() => onTopup(selectedTopup.topup, 'approve')}>
                  {messages.admin.wallet.approveTopup}
                </button>
                <button
                  className="button secondary"
                  onClick={() => onTopup(selectedTopup.topup, 'reject')}
                >
                  {messages.admin.wallet.declineTopup}
                </button>
              </div>
            ) : null}
          </aside>
        ) : null}
      </div>
    );
  if (view === 'orders')
    return (
      <>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th>Service</th>
                <th>Partner</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Operations</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={String(row._id)}>
                  <td>
                    <button
                      className="text-button"
                      aria-label={`View details for order ${String(row.orderNumber)}`}
                      onClick={() => setSelectedOrderId(String(row._id))}
                    >
                      {String(row.orderNumber)}
                    </button>
                  </td>
                  <td>{String(row.customerName)}</td>
                  <td>{String(row.serviceName ?? row.serviceId)}</td>
                  <td>{orderPartnerLabel(row)}</td>
                  <td>{money(row.totalPaise)}</td>
                  <td>
                    <span className={`status-badge ${String(row.status)}`}>
                      {label(row.status)}
                    </span>
                  </td>
                  <td>
                    <div className="actions">
                      {row.status === 'submitted' && permissions.includes('orders.process') ? (
                        <button
                          className="text-button"
                          disabled={busyId === row._id}
                          onClick={() => onAssign(row)}
                        >
                          Assign to me
                        </button>
                      ) : null}
                      {['assigned', 'in_process'].includes(String(row.status)) &&
                      permissions.includes('orders.process') ? (
                        <button
                          className="text-button"
                          disabled={busyId === row._id}
                          onClick={() => onAdvance(row)}
                        >
                          Advance →
                        </button>
                      ) : null}
                      {permissions.includes('orders.process') ? (
                        <label className="file-action">
                          Attach doc
                          <input
                            type="file"
                            accept="application/pdf,image/jpeg,image/png"
                            disabled={busyId === row._id}
                            onChange={(event) => onAttach(String(row._id), event.target.files?.[0])}
                          />
                        </label>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
              {!rows.length ? (
                <tr>
                  <td colSpan={7}>
                    <div className="empty-state">
                      {orderLoading ? (
                        <strong>{messages.admin.orderQueue.loading}</strong>
                      ) : (
                        <>
                          <strong>No orders in the queue</strong>
                          <span>New partner requests will appear here.</span>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        {selectedOrderId ? (
          <section id="order-detail" className="admin-order-detail">
            {demoMode ? (
              <OrderDetailPanel orderId={selectedOrderId} role="admin" backHref="/admin/orders" />
            ) : (
              <AdminDraftOrderDetail orderId={selectedOrderId} backHref="/admin/orders" />
            )}
          </section>
        ) : null}
        {orderLoading ? <p role="status">{messages.admin.orderQueue.loading}</p> : null}
        {!demoMode ? (
          <nav className="topup-pagination" aria-label={messages.admin.orderQueue.pages}>
            <button
              className="button secondary small"
              disabled={orderLoading || orderPage <= 1}
              onClick={() => onOrderPageChange(Math.max(1, orderPage - 1))}
            >
              {messages.admin.orderQueue.previous}
            </button>
            <span>
              {messages.admin.orderQueue.pageOf
                .replace('{page}', String(orderPage))
                .replace('{pages}', String(Math.max(1, Math.ceil(orderTotal / 25))))}
            </span>
            <button
              className="button secondary small"
              disabled={orderLoading || orderPage >= Math.max(1, Math.ceil(orderTotal / 25))}
              onClick={() => onOrderPageChange(orderPage + 1)}
            >
              {messages.admin.orderQueue.next}
            </button>
          </nav>
        ) : null}
      </>
    );
  return <Table rows={rows} />;
}
