'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { PageHeading } from './app-shell';
import { DashboardMetrics, DashboardSection, MetricCard } from './dashboard-primitives';
import { apiGet, apiPatch, apiPost, apiUpload } from '../lib/api-client';
import { isDemoMode } from '../lib/demo-mode';
import messages from '../messages/en.json';
import { PartnerServiceOrderForm } from './partner-service-order-form';
import {
  Money,
  type OrderRecord,
  type PartnerOrderListStatus,
  type ServiceRecord,
  type WalletRecord,
} from '@franchise-crm/shared';

type Row = Record<string, unknown> & { _id?: string; id?: string };
type Rows = { items: Row[]; total: number };
const orderPageSize = 25;
type CommissionSummary = {
  earnedPaise: number;
  payablePaise: number;
  committedPayoutPaise: number;
  minimumPayoutPaise: number;
};
type User = {
  name: string;
  permissions?: string[];
  partner?: { id: string; tier: string; status: string; businessName: string };
};
const money = (value: unknown) =>
  typeof value === 'number'
    ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value / 100)
    : '—';
const label = (value: unknown) => String(value ?? '—').replaceAll('_', ' ');
const when = (value: unknown) => (value ? new Date(String(value)).toISOString().slice(0, 10) : '—');
const csvCell = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`;

const viewConfig: Record<string, { title: string; description: string; endpoint?: string }> = {
  'new-order': {
    title: messages.partner.orders.newTitle,
    description: messages.partner.orders.newDescription,
  },
  services: {
    title: 'Services',
    description: 'Choose a service and create an order for your customer.',
  },
  orders: {
    title: 'Your orders',
    description: 'Follow every request from submission through fulfilment.',
    endpoint: '/v1/partner/orders?pageSize=100',
  },
  wallet: {
    title: 'Wallet and statements',
    description: 'Review available funds, request a top-up, and track finance decisions.',
  },
  commissions: {
    title: 'Commissions',
    description: 'Track earnings across your eligible service orders.',
    endpoint: '/v1/partner/commissions',
  },
  payouts: {
    title: 'Payout history',
    description: 'Review submitted and settled partner payouts.',
    endpoint: '/v1/partner/payouts',
  },
  customers: {
    title: messages.partner.customers.title,
    description: messages.partner.customers.description,
    endpoint: '/v1/partner/customers',
  },
  tickets: {
    title: messages.partner.tickets.title,
    description: messages.partner.tickets.description,
    endpoint: '/v1/partner/tickets',
  },
  notices: {
    title: 'Partner notices',
    description: 'Updates from the head office for your network.',
  },
  team: {
    title: 'Team and network',
    description: 'Invite eligible partners and review your own downline.',
  },
};

export function PartnerWorkspace({ view }: { view: string }) {
  const config = viewConfig[view];
  const [user, setUser] = useState<User>();
  const [rows, setRows] = useState<Row[]>([]);
  const [team, setTeam] = useState<Row[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [editingTeamId, setEditingTeamId] = useState('');
  const [editingTeamPermissions, setEditingTeamPermissions] = useState<string[]>([]);
  const [networkPerformance, setNetworkPerformance] = useState<{
    orderCount: number;
    completedCount: number;
    grossOrderValuePaise: number;
  }>();
  const [services, setServices] = useState<ServiceRecord[]>([]);
  const [wallet, setWallet] = useState<WalletRecord>();
  const [demoMode, setDemoMode] = useState(false);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [orderLoading, setOrderLoading] = useState(false);
  const [orderPage, setOrderPage] = useState(1);
  const [orderTotal, setOrderTotal] = useState(0);
  const [orderStatus, setOrderStatus] = useState<PartnerOrderListStatus | ''>('');
  const orderRequest = useRef(0);
  const [ledger, setLedger] = useState<Row[]>([]);
  const [walletLedgerLoading, setWalletLedgerLoading] = useState(false);
  const [walletLedgerPage, setWalletLedgerPage] = useState(1);
  const [walletLedgerTotal, setWalletLedgerTotal] = useState(0);
  const [walletLedgerQuery, setWalletLedgerQuery] = useState('');
  const [walletLedgerSearch, setWalletLedgerSearch] = useState('');
  const [walletLedgerType, setWalletLedgerType] = useState('');
  const [topups, setTopups] = useState<Row[]>([]);
  const [payoutRows, setPayoutRows] = useState<Row[]>([]);
  const [commissionSummary, setCommissionSummary] = useState<CommissionSummary>();
  const [commissionPage, setCommissionPage] = useState(1);
  const [commissionTotal, setCommissionTotal] = useState(0);
  const [financeLoading, setFinanceLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancellationOrderId, setCancellationOrderId] = useState('');
  const [cancellationReason, setCancellationReason] = useState('');
  const [cancellationBusyId, setCancellationBusyId] = useState('');
  const [submissionBusyId, setSubmissionBusyId] = useState('');
  const [customerLoading, setCustomerLoading] = useState(false);
  const [ticketLoading, setTicketLoading] = useState(false);
  const [ticketDetailLoading, setTicketDetailLoading] = useState(false);
  const [ticketDetail, setTicketDetail] = useState<{ ticket: Row; messages: Row[] }>();
  const [ticketSearch, setTicketSearch] = useState('');
  const [ticketStatus, setTicketStatus] = useState('all');
  const [customerDetailLoading, setCustomerDetailLoading] = useState(false);
  const [customerDetailError, setCustomerDetailError] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<{
    customer: Row;
    serviceHistory: Row[];
    reminders: Row[];
    businesses?: Row[];
    notes?: Row[];
  }>();
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [search, setSearch] = useState('');
  const draftKeys = useRef(new Map<string, string>());

  const refresh = useCallback(async () => {
    const liveOrders = view === 'orders' && !isDemoMode();
    const request = liveOrders ? ++orderRequest.current : undefined;
    const isCurrent = () => request === undefined || orderRequest.current === request;
    setError('');
    if (view === 'dashboard') setDashboardLoading(true);
    if (view === 'orders') setOrderLoading(true);
    if (view === 'customers') setCustomerLoading(true);
    if (view === 'tickets') setTicketLoading(true);
    if (view === 'team') setTeamLoading(true);
    if (view === 'commissions') setFinanceLoading(true);
    if (view === 'wallet' && !isDemoMode()) setWalletLedgerLoading(true);
    try {
      const identity = await apiGet<{ user: User }>('/v1/auth/me');
      setUser(identity.user);
      if (view === 'dashboard') {
        const [orders, balance, tickets] = await Promise.all([
          apiGet<{ items: OrderRecord[]; total: number }>('/v1/partner/orders?pageSize=100'),
          apiGet<{ wallet: WalletRecord }>('/v1/partner/wallet'),
          apiGet<Rows>('/v1/partner/tickets'),
        ]);
        setRows(orders.items.slice(0, 6));
        setWallet(balance.wallet);
        setLedger([
          { metric: 'Orders', value: orders.total },
          {
            metric: 'Open tickets',
            value: tickets.items.filter(
              (item) => item.status === 'open' || item.status === 'in_progress',
            ).length,
          },
        ]);
      } else if (view === 'services' || view === 'new-order') {
        const result = await apiGet<{ items: ServiceRecord[] }>('/v1/services');
        setServices(result.items);
        const balance = await apiGet<{ wallet: WalletRecord }>('/v1/partner/wallet');
        setWallet(balance.wallet);
      } else if (liveOrders) {
        const query = new URLSearchParams({
          page: String(orderPage),
          pageSize: String(orderPageSize),
        });
        if (orderStatus) query.set('status', orderStatus);
        const result = await apiGet<{
          items: Array<{
            id: string;
            service: { name: string; key: string };
            customer: { name: string };
            status: string;
            totalPaise: number | null;
            createdAt: string;
          }>;
          total: number;
        }>(`/v1/partner/orders?${query}`);
        if (!isCurrent()) return;
        setOrderTotal(result.total);
        setRows(
          result.items.map((order) => ({
            _id: order.id,
            orderNumber: `Draft ${order.id.slice(-6)}`,
            customerName: order.customer.name,
            serviceId: order.service.name,
            status: order.status,
            totalPaise: order.totalPaise,
            updatedAt: order.createdAt,
          })),
        );
      } else if (view === 'wallet') {
        const [balance, requests] = await Promise.all([
          apiGet<{ wallet: WalletRecord }>('/v1/partner/wallet'),
          apiGet<Rows>('/v1/partner/wallet/topups'),
        ]);
        setWallet(balance.wallet);
        setTopups(requests.items);
        if (isDemoMode()) {
          const entries = await apiGet<Rows>('/v1/partner/wallet/ledger');
          setRows(entries.items);
          setLedger(entries.items);
        } else {
          const params = new URLSearchParams({
            page: String(walletLedgerPage),
            pageSize: '25',
          });
          if (walletLedgerType) params.set('type', walletLedgerType);
          if (walletLedgerQuery) params.set('q', walletLedgerQuery);
          const entries = await apiGet<Rows & { total: number }>(
            `/v1/partner/wallet/ledger?${params}`,
          );
          setRows(entries.items);
          setLedger(entries.items);
          setWalletLedgerTotal(entries.total);
        }
      } else if (view === 'team') {
        const [network, members] = await Promise.all([
          apiGet<{
            items: Row[];
            performance: {
              orderCount: number;
              completedCount: number;
              grossOrderValuePaise: number;
            };
          }>('/v1/partner/network'),
          apiGet<{ items: Row[] }>('/v1/partner/team'),
        ]);
        setRows(network.items);
        setNetworkPerformance(network.performance);
        setTeam(members.items);
      } else if (view === 'notices') {
        const result = await apiGet<{ items: Row[] }>('/v1/partner/notices');
        setRows(result.items);
      } else if (view === 'commissions') {
        const [commissionResult, payoutResult] = await Promise.all([
          apiGet<Rows & { summary: CommissionSummary }>(
            `/v1/partner/commissions?page=${commissionPage}&pageSize=25`,
          ),
          apiGet<Rows>('/v1/partner/payouts'),
        ]);
        setRows(
          commissionResult.items.map((item) => ({
            ...item,
            orderReference: item.orderReference ?? item.orderNumber,
            entryReference: item.entryReference ?? item._id,
          })),
        );
        setCommissionTotal(commissionResult.total);
        setPayoutRows(payoutResult.items);
        setCommissionSummary(commissionResult.summary);
      } else if (config?.endpoint) {
        const result = await apiGet<Rows | Row[]>(config.endpoint);
        setRows(Array.isArray(result) ? result : result.items);
      }
    } catch (cause) {
      if (
        cause instanceof Error &&
        /(?:401|sign[- ]in|session is no longer valid)/i.test(cause.message)
      ) {
        window.location.replace('/login');
        return;
      }
      if (isCurrent()) {
        if (liveOrders) setRows([]);
        setError(cause instanceof Error ? cause.message : 'Could not load this partner workspace.');
      }
    } finally {
      if (view === 'dashboard') setDashboardLoading(false);
      if (view === 'orders' && isCurrent()) setOrderLoading(false);
      if (view === 'customers') setCustomerLoading(false);
      if (view === 'tickets') setTicketLoading(false);
      if (view === 'team') setTeamLoading(false);
      if (view === 'commissions') setFinanceLoading(false);
      if (view === 'wallet') setWalletLedgerLoading(false);
    }
  }, [
    config,
    view,
    orderPage,
    orderStatus,
    commissionPage,
    walletLedgerPage,
    walletLedgerQuery,
    walletLedgerType,
  ]);

  useEffect(() => {
    setDemoMode(isDemoMode());
    void refresh();
  }, [refresh]);

  async function createOrder(
    service: ServiceRecord,
    customerName: string,
    formData: Record<string, unknown>,
    formVersion: number,
  ) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (isDemoMode()) {
        const result = await apiPost<{ order: OrderRecord; trackingToken: string }>('/v1/orders', {
          serviceId: service._id,
          customerName,
          formVersion,
          formData,
          amountPaise: service.basePricePaise,
        });
        setNotice(
          `Order ${result.order.orderNumber} placed. Customer tracking token: ${result.trackingToken}`,
        );
      } else {
        const email = formData.customer_email ?? formData.email;
        const mobile = formData.customer_mobile ?? formData.mobile;
        const keySeed = JSON.stringify({
          serviceId: service._id,
          customerName,
          formVersion,
          formData,
        });
        const idempotencyKey = draftKeys.current.get(keySeed) ?? crypto.randomUUID();
        draftKeys.current.set(keySeed, idempotencyKey);
        const result = await apiPost<{ id: string }>('/v1/partner/orders/drafts', {
          idempotencyKey,
          serviceId: service._id,
          formVersion,
          customer: {
            name: customerName,
            ...(typeof email === 'string' && email ? { email } : {}),
            ...(typeof mobile === 'string' && mobile ? { mobile } : {}),
          },
          answers: formData,
        });
        draftKeys.current.delete(keySeed);
        setNotice(messages.partner.orders.draftSaved.replace('{id}', result.id));
      }
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not place order.');
    } finally {
      setBusy(false);
    }
  }

  async function cancelDraft(event: React.FormEvent<HTMLFormElement>, orderId: string) {
    event.preventDefault();
    const reason = cancellationReason.trim();
    if (!reason) return;
    setCancellationBusyId(orderId);
    setError('');
    setNotice('');
    try {
      await apiPost(`/v1/partner/orders/drafts/${orderId}/cancel`, { reason });
      setNotice(messages.partner.orders.cancelSuccess);
      setCancellationOrderId('');
      setCancellationReason('');
      if (orderPage > 1) setOrderPage(1);
      else await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : messages.partner.orders.cancelError);
    } finally {
      setCancellationBusyId('');
    }
  }

  async function submitDraft(orderId: string) {
    setSubmissionBusyId(orderId);
    setError('');
    setNotice('');
    try {
      await apiPost(`/v1/partner/orders/drafts/${encodeURIComponent(orderId)}/submit`, {});
      setNotice('Order submitted for processing.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not submit order.');
    } finally {
      setSubmissionBusyId('');
    }
  }

  async function requestTopup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const amountPaise = Money.fromRupeesString(String(form.get('amount') ?? '')).paise;
      const upload = new FormData();
      upload.set('amountPaise', String(amountPaise));
      upload.set('paymentDate', String(form.get('paymentDate') ?? ''));
      upload.set('reference', String(form.get('reference') ?? ''));
      const code = form.get('code');
      if (typeof code === 'string' && code) upload.set('code', code);
      const proof = form.get('proof');
      if (proof instanceof File) upload.set('file', proof);
      await apiUpload('/v1/partner/wallet/topups', upload);
      setNotice(messages.partner.wallet.requestSent);
      formElement.reset();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not submit top-up request.');
    } finally {
      setBusy(false);
    }
  }

  function exportWalletLedgerCsv() {
    const keys = [
      'createdAt',
      'type',
      'description',
      'amountPaise',
      'balanceAfterPaise',
      'referenceId',
    ];
    const content = [
      keys.join(','),
      ...ledger.map((row) => keys.map((key) => csvCell(row[key])).join(',')),
    ].join('\n');
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'partner-wallet-ledger.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function createCustomer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setError('');
    setNotice('');
    try {
      await apiPost('/v1/partner/customers', {
        fullName: form.get('fullName'),
        mobile: form.get('mobile'),
        email: form.get('email'),
        consent: form.get('consent') === 'on',
      });
      setNotice(messages.partner.customers.added);
      formElement.reset();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add customer.');
    } finally {
      setBusy(false);
    }
  }

  async function openCustomer(customer: Row) {
    const id = String(customer._id ?? '');
    if (!id) return;
    setSelectedCustomerId(id);
    setSelectedCustomer(undefined);
    setCustomerDetailError('');
    setCustomerDetailLoading(true);
    try {
      setSelectedCustomer(
        await apiGet<{
          customer: Row;
          serviceHistory: Row[];
          reminders: Row[];
          businesses?: Row[];
          notes?: Row[];
        }>(`/v1/partner/customers/${id}`),
      );
    } catch (cause) {
      setCustomerDetailError(
        cause instanceof Error ? cause.message : messages.partner.customers.error,
      );
    } finally {
      setCustomerDetailLoading(false);
    }
  }

  async function scheduleCustomerReminder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCustomerId) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const dueAt = new Date(String(form.get('dueAt') ?? '')).toISOString();
      await apiPost(`/v1/partner/customers/${selectedCustomerId}/reminders`, {
        title: form.get('title'),
        dueAt,
      });
      formElement.reset();
      setNotice(messages.partner.customers.reminderScheduled);
      await openCustomer({ _id: selectedCustomerId });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : messages.partner.customers.reminderError);
    } finally {
      setBusy(false);
    }
  }

  async function requestCommissionPayout(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setError('');
    setNotice('');
    let amountPaise: number;
    try {
      amountPaise = Money.fromRupeesString(String(form.get('amount') ?? '')).paise;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enter a valid withdrawal amount.');
      return;
    }
    if (
      !window.confirm(
        messages.partner.commissions.requestConfirm.replace('{amount}', money(amountPaise)),
      )
    )
      return;
    setBusy(true);
    try {
      const code = String(form.get('code') ?? '').trim();
      const idempotencyKey = `payout-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      await apiPost(
        '/v1/partner/payouts',
        isDemoMode() ? { amountPaise } : { amountPaise, code, idempotencyKey },
      );
      setNotice(messages.partner.commissions.requestSent);
      formElement.reset();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not submit the payout request.');
    } finally {
      setBusy(false);
    }
  }

  async function createTicket(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await apiPost<{ ticket: Row }>('/v1/partner/tickets', {
        subject: form.get('subject'),
        category: form.get('category'),
        message: form.get('message'),
      });
      setNotice(
        messages.partner.tickets.created.replace('{number}', String(result.ticket.ticketNumber)),
      );
      formElement.reset();
      await refresh();
      const detail = await apiGet<{ ticket: Row; messages: Row[] }>(
        `/v1/partner/tickets/${String(result.ticket._id)}`,
      );
      setTicketDetail(detail);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create support request.');
    } finally {
      setBusy(false);
    }
  }

  async function openTicket(row: Row) {
    const id = String(row._id ?? '');
    setTicketDetailLoading(true);
    setError('');
    try {
      setTicketDetail(await apiGet<{ ticket: Row; messages: Row[] }>(`/v1/partner/tickets/${id}`));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : messages.partner.tickets.detailError);
    } finally {
      setTicketDetailLoading(false);
    }
  }

  async function replyToTicket(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const id = String(ticketDetail?.ticket._id ?? '');
    if (!id) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiPost(`/v1/partner/tickets/${id}/messages`, { message: form.get('message') });
      setNotice(messages.partner.tickets.replySent);
      formElement.reset();
      setTicketDetail(await apiGet<{ ticket: Row; messages: Row[] }>(`/v1/partner/tickets/${id}`));
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : messages.partner.tickets.replyError);
    } finally {
      setBusy(false);
    }
  }

  async function invitePartner(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setError('');
    setNotice('');
    try {
      const result = await apiPost<{ applicationId: string }>('/v1/partner/invites', {
        businessName: form.get('businessName'),
        ownerName: form.get('ownerName'),
        email: form.get('email'),
        mobile: form.get('mobile'),
        tier: form.get('tier'),
      });
      setNotice(
        `Partner invitation created. Application ${result.applicationId} is ready for email verification.`,
      );
      formElement.reset();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not invite partner.');
    }
  }

  async function inviteStaff(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setError('');
    setNotice('');
    try {
      const result = await apiPost<{ invitationToken: string }>('/v1/partner/team', {
        name: form.get('name'),
        email: form.get('email'),
        staffPermissions: form.getAll('staffPermissions'),
      });
      setNotice(
        `Staff invitation is ready. Demo invitation token: ${result.invitationToken}. Email delivery is simulated.`,
      );
      formElement.reset();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not invite team member.');
    }
  }

  async function toggleStaff(row: Row) {
    const status = row.status === 'active' ? 'disabled' : 'active';
    try {
      await apiPatch(`/v1/partner/team/${String(row._id)}`, { status });
      setNotice(
        `${String(row.email)} ${status === 'active' ? 'activated in the demo' : 'disabled'}.`,
      );
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update team member.');
    }
  }

  async function saveStaffPermissions(row: Row) {
    try {
      await apiPatch(`/v1/partner/team/${String(row._id)}`, {
        staffPermissions: editingTeamPermissions,
      });
      setNotice('Staff permissions updated.');
      setEditingTeamId('');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update staff access.');
    }
  }

  if (!config && view !== 'dashboard')
    return (
      <main className="portal">
        <div className="empty-state">
          <strong>Page not found</strong>
          <a href="/partner">Return to your dashboard</a>
        </div>
      </main>
    );
  const filteredRows = rows.filter(
    (row) => !search || JSON.stringify(row).toLowerCase().includes(search.toLowerCase()),
  );
  const invitationTier =
    user?.partner?.tier === 'master_distributor'
      ? 'distributor'
      : user?.partner?.tier === 'distributor'
        ? 'retailer'
        : undefined;
  const canManageTickets = user?.permissions?.includes('tickets.manage') ?? false;
  return (
    <main className="portal admin-page">
      {view === 'dashboard' ? (
        <>
          <PageHeading
            eyebrow="Partner workspace"
            title={`Welcome back${user?.name ? `, ${user.name.split(' ')[0]}` : ''}`}
            description={messages.partner.dashboard.description}
            breadcrumb={['Partner', 'Home']}
          />
          {error ? (
            <div className="error" role="alert">
              <span>{error}</span>{' '}
              <button className="text-button" onClick={() => void refresh()}>
                {messages.partner.dashboard.retry}
              </button>
            </div>
          ) : null}
          <DashboardMetrics
            label={messages.partner.dashboard.snapshot}
            columns={3}
            loadingLabel={messages.partner.dashboard.loading}
            loading={dashboardLoading}
          >
            <div className="partner-summary-grid">
              <MetricCard
                label={messages.partner.dashboard.availableWallet}
                value={money(wallet?.balancePaise)}
                detail={user?.partner?.businessName ?? messages.partner.dashboard.partnerAccount}
                href="/partner/wallet"
              />
              <MetricCard
                label={messages.partner.dashboard.orders}
                value={String(ledger.find((item) => item.metric === 'Orders')?.value ?? '—')}
                detail={messages.partner.dashboard.orderDetail}
                href="/partner/orders"
              />
              <MetricCard
                label={messages.partner.dashboard.openSupport}
                value={String(ledger.find((item) => item.metric === 'Open tickets')?.value ?? '—')}
                detail={messages.partner.dashboard.supportDetail}
                href="/partner/support"
              />
            </div>
          </DashboardMetrics>
          <DashboardSection
            title={messages.partner.dashboard.recentOrders}
            description={messages.partner.dashboard.recentOrdersDescription}
            href="/partner/orders"
            action={messages.partner.dashboard.allOrders}
          >
            {rows.length === 0 && !error ? (
              <div className="empty-state">
                <strong>{messages.partner.dashboard.noOrders}</strong>
                <p>{messages.partner.dashboard.noOrdersDescription}</p>
                <a className="button" href="/partner/services">
                  {messages.partner.dashboard.browseServices}
                </a>
              </div>
            ) : null}
            <GenericTable
              rows={rows}
              columns={['orderNumber', 'customerName', 'status', 'totalPaise', 'updatedAt']}
            />
          </DashboardSection>
          <div className="partner-quick-links">
            {[
              ['/partner/orders/new', 'Place an order'],
              ['/partner/wallet', 'Request a top-up'],
              ['/partner/customers', 'Add a customer'],
              ['/partner/support', messages.partner.tickets.nav],
            ].map(([href, text]) => (
              <a className="card" key={href} href={href}>
                {text} <span aria-hidden="true">→</span>
              </a>
            ))}
          </div>
        </>
      ) : (
        <>
          <PageHeading
            eyebrow="Partner workspace"
            title={config!.title}
            description={config!.description}
            breadcrumb={['Partner', config!.title]}
          />
          {notice ? <p role="status">{notice}</p> : null}
          {error ? (
            <p className="error" role="alert">
              {error}{' '}
              {(view === 'commissions' ||
                view === 'payouts' ||
                view === 'orders' ||
                view === 'tickets' ||
                view === 'team') && (
                <button className="text-button" onClick={() => void refresh()}>
                  {view === 'orders'
                    ? messages.partner.orders.retry
                    : view === 'tickets'
                      ? messages.partner.tickets.retry
                      : view === 'team'
                        ? messages.partner.network.retry
                        : 'Try again'}
                </button>
              )}
            </p>
          ) : null}
          {view === 'new-order' ? (
            <p>
              <a className="text-button" href="/partner/orders">
                {messages.partner.orders.viewAll}
              </a>
            </p>
          ) : null}
          {view === 'services' || view === 'new-order' ? (
            <section className="partner-service-grid">
              {services.map((service) => (
                <article className="card partner-service-card" key={service._id}>
                  <span className="eyebrow">{service.category}</span>
                  <h2>{service.name}</h2>
                  <p className="muted">Service request · GST {service.gstRateBps / 100}%</p>
                  <strong>{money(service.basePricePaise)}</strong>
                  <PartnerServiceOrderForm
                    service={service}
                    busy={busy}
                    disabled={demoMode && (!wallet || wallet.balancePaise < service.basePricePaise)}
                    onOrder={createOrder}
                  />
                </article>
              ))}
            </section>
          ) : null}
          {view === 'wallet' ? (
            <>
              <section className="partner-summary-grid">
                <article className="card">
                  <h2>Available to spend</h2>
                  <strong>{money(wallet?.balancePaise)}</strong>
                  <small>INR · ready for new service orders</small>
                </article>
                <article className="card">
                  <h2>Held for orders</h2>
                  <strong>{money(wallet?.heldPaise ?? 0)}</strong>
                  <small>Reserved while active orders are fulfilled</small>
                </article>
              </section>
              <section className="card">
                <h2>Request a top-up</h2>
                <p className="muted">
                  Submit a transfer reference and private proof for finance review. Your available
                  balance updates after approval.
                </p>
                <form className="form inline-form" onSubmit={requestTopup}>
                  <label className="field">
                    <span>Amount (₹)</span>
                    <input name="amount" type="number" min="1" step="0.01" required />
                  </label>
                  {!demoMode ? (
                    <label className="field">
                      <span>Fresh 2FA code</span>
                      <input
                        name="code"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        required
                      />
                    </label>
                  ) : null}
                  <label className="field">
                    <span>{messages.partner.wallet.paymentDate}</span>
                    <input name="paymentDate" type="date" required />
                  </label>
                  <label className="field">
                    <span>{messages.partner.wallet.bankReference}</span>
                    <input name="reference" maxLength={80} required />
                  </label>
                  <label className="field">
                    <span>{messages.partner.wallet.proofLabel}</span>
                    <input
                      name="proof"
                      type="file"
                      accept="application/pdf,image/jpeg,image/png"
                      required
                    />
                  </label>
                  <button className="button" disabled={busy}>
                    {busy
                      ? messages.partner.wallet.sending
                      : messages.partner.wallet.sendForApproval}
                  </button>
                </form>
              </section>
              <section className="card">
                <h2>{messages.partner.wallet.requestsTitle}</h2>
                {topups.length ? (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">Payment date</th>
                          <th scope="col">Bank reference</th>
                          <th scope="col">Amount</th>
                          <th scope="col">Proof</th>
                          <th scope="col">Status</th>
                          <th scope="col">Decision note</th>
                        </tr>
                      </thead>
                      <tbody>
                        {topups.map((topup) => (
                          <tr key={String(topup.id ?? topup._id)}>
                            <td>{when(topup.paymentDate ?? topup.createdAt)}</td>
                            <td>{String(topup.reference ?? '—')}</td>
                            <td>{money(topup.amountPaise)}</td>
                            <td>
                              <span className="status-badge private">
                                {messages.partner.wallet.privateProof}
                              </span>
                            </td>
                            <td>
                              <span className={`status-badge ${String(topup.status)}`}>
                                {label(topup.status)}
                              </span>
                            </td>
                            <td>{String(topup.rejectionReason ?? '—')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="muted">{messages.partner.wallet.requestsEmpty}</p>
                )}
              </section>
              <section className="card">
                <div className="section-heading">
                  <h2>{messages.partner.wallet.walletStatement}</h2>
                  {!demoMode ? (
                    <button
                      className="button secondary small"
                      onClick={exportWalletLedgerCsv}
                      disabled={!ledger.length}
                    >
                      Export CSV
                    </button>
                  ) : null}
                </div>
                {!demoMode ? (
                  <>
                    <form
                      className="form inline-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        setWalletLedgerPage(1);
                        setWalletLedgerQuery(walletLedgerSearch.trim());
                      }}
                    >
                      <label className="field">
                        <span>Search statement</span>
                        <input
                          value={walletLedgerSearch}
                          onChange={(event) => setWalletLedgerSearch(event.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span>Entry type</span>
                        <select
                          value={walletLedgerType}
                          onChange={(event) => {
                            setWalletLedgerPage(1);
                            setWalletLedgerType(event.target.value);
                          }}
                        >
                          <option value="">All</option>
                          <option value="credit">Credit</option>
                          <option value="debit">Debit</option>
                        </select>
                      </label>
                    </form>
                    {walletLedgerLoading ? (
                      <p role="status">Loading wallet statement…</p>
                    ) : ledger.length ? (
                      <GenericTable
                        rows={ledger}
                        columns={[
                          'createdAt',
                          'type',
                          'description',
                          'amountPaise',
                          'balanceAfterPaise',
                          'referenceId',
                        ]}
                      />
                    ) : (
                      <p className="muted" role="status">
                        No wallet entries match these filters.
                      </p>
                    )}
                    <nav className="pagination" aria-label="Wallet statement pages">
                      <button
                        className="button secondary small"
                        onClick={() => setWalletLedgerPage((page) => Math.max(1, page - 1))}
                        disabled={walletLedgerLoading || walletLedgerPage <= 1}
                      >
                        Previous
                      </button>
                      <span>
                        Page {walletLedgerPage} of {Math.max(1, Math.ceil(walletLedgerTotal / 25))}
                      </span>
                      <button
                        className="button secondary small"
                        onClick={() => setWalletLedgerPage((page) => page + 1)}
                        disabled={
                          walletLedgerLoading ||
                          walletLedgerPage >= Math.max(1, Math.ceil(walletLedgerTotal / 25))
                        }
                      >
                        Next
                      </button>
                    </nav>
                  </>
                ) : (
                  <GenericTable
                    rows={ledger}
                    columns={[
                      'createdAt',
                      'type',
                      'description',
                      'amountPaise',
                      'balanceAfterPaise',
                      'referenceId',
                    ]}
                  />
                )}
              </section>
            </>
          ) : null}
          {view === 'orders' ? (
            <section className="card">
              <div className="section-heading">
                <div>
                  <h2>Order book</h2>
                  <p>
                    {demoMode
                      ? `${filteredRows.length} of ${rows.length} orders`
                      : !orderLoading && !error
                        ? messages.partner.orders.pageCount
                            .replace('{shown}', String(filteredRows.length))
                            .replace('{total}', String(orderTotal))
                        : null}
                  </p>
                </div>
                <a className="button secondary small" href="/partner/orders/new">
                  New order
                </a>
              </div>
              {!demoMode ? (
                <label className="field search-field">
                  <span>{messages.partner.orders.statusFilter}</span>
                  <select
                    value={orderStatus}
                    disabled={orderLoading || Boolean(cancellationBusyId)}
                    onChange={(event) => {
                      const value = event.target.value;
                      setOrderStatus(
                        value === 'draft' || value === 'cancelled' || value === 'submitted'
                          ? value
                          : '',
                      );
                      setOrderPage(1);
                      setCancellationOrderId('');
                    }}
                  >
                    <option value="">{messages.partner.orders.allStatuses}</option>
                    <option value="draft">{messages.partner.orders.draftStatus}</option>
                    <option value="submitted">{messages.partner.orders.submittedStatus}</option>
                    <option value="cancelled">{messages.partner.orders.cancelledStatus}</option>
                  </select>
                </label>
              ) : null}
              <label className="field search-field">
                <span>{demoMode ? 'Search orders' : messages.partner.orders.searchPage}</span>
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Order number, customer, or status"
                />
              </label>
              {orderLoading ? <p role="status">{messages.partner.orders.loadingList}</p> : null}
              {!orderLoading && rows.length === 0 && !error ? (
                <div className="empty-state">
                  {!demoMode && (orderStatus || orderPage > 1) ? (
                    <p>
                      {orderPage > 1
                        ? messages.partner.orders.emptyPage
                        : messages.partner.orders.emptyStatus}
                    </p>
                  ) : (
                    <>
                      <strong>{messages.partner.orders.emptyTitle}</strong>
                      <p>{messages.partner.orders.emptyDescription}</p>
                    </>
                  )}
                </div>
              ) : null}
              {rows.length > 0 && (demoMode || !orderLoading) ? (
                <GenericTable
                  rows={filteredRows}
                  columns={[
                    'orderNumber',
                    'customerName',
                    'serviceId',
                    'status',
                    'totalPaise',
                    'updatedAt',
                  ]}
                  renderAction={(row) => {
                    const orderId = String(row._id ?? row.id);
                    return (
                      <div className="actions">
                        {demoMode ? (
                          <>
                            <a className="text-button" href={`/partner/orders/${orderId}`}>
                              View order {String(row.orderNumber)}
                            </a>
                            {row.status === 'query' ? (
                              <a className="text-button" href={`/partner/orders/${orderId}`}>
                                Respond to query
                              </a>
                            ) : (
                              <a className="text-button" href={`/status/demo-order-${orderId}`}>
                                Track
                              </a>
                            )}
                          </>
                        ) : (
                          <>
                            {row.status === 'draft' &&
                            user?.permissions?.includes('orders.create') ? (
                              <button
                                className="text-button"
                                type="button"
                                disabled={submissionBusyId === orderId}
                                onClick={() => void submitDraft(orderId)}
                              >
                                {submissionBusyId === orderId ? 'Submitting…' : 'Submit'}
                              </button>
                            ) : null}
                            {row.status === 'draft' &&
                            user?.permissions?.includes('orders.create') ? (
                              <button
                                className="text-button"
                                type="button"
                                onClick={() => {
                                  setCancellationOrderId(orderId);
                                  setCancellationReason('');
                                  setError('');
                                }}
                              >
                                {messages.partner.orders.cancelDraft}
                              </button>
                            ) : null}
                            {cancellationOrderId === orderId ? (
                              <form
                                className="form"
                                onSubmit={(event) => void cancelDraft(event, orderId)}
                              >
                                <label className="field">
                                  <span>{messages.partner.orders.cancelReason}</span>
                                  <textarea
                                    value={cancellationReason}
                                    onChange={(event) => setCancellationReason(event.target.value)}
                                    maxLength={300}
                                    required
                                  />
                                </label>
                                <div className="actions">
                                  <button
                                    className="button small"
                                    type="submit"
                                    disabled={cancellationBusyId === orderId}
                                  >
                                    {cancellationBusyId === orderId
                                      ? messages.partner.orders.cancelling
                                      : messages.partner.orders.confirmCancel}
                                  </button>
                                  <button
                                    className="button secondary small"
                                    type="button"
                                    disabled={cancellationBusyId === orderId}
                                    onClick={() => {
                                      setCancellationOrderId('');
                                      setCancellationReason('');
                                    }}
                                  >
                                    {messages.partner.orders.keepDraft}
                                  </button>
                                </div>
                              </form>
                            ) : null}
                          </>
                        )}
                      </div>
                    );
                  }}
                />
              ) : null}
              {!demoMode &&
              !orderLoading &&
              !error &&
              (orderPage > 1 || orderTotal > orderPageSize) ? (
                <nav className="topup-pagination" aria-label={messages.partner.orders.pages}>
                  <button
                    className="button secondary small"
                    type="button"
                    disabled={orderPage === 1 || Boolean(cancellationBusyId)}
                    onClick={() => {
                      setCancellationOrderId('');
                      setOrderPage(orderPage - 1);
                    }}
                  >
                    {messages.partner.orders.previousPage}
                  </button>
                  <span>
                    {messages.partner.orders.pageNumber.replace('{page}', String(orderPage))}
                  </span>
                  <button
                    className="button secondary small"
                    type="button"
                    disabled={
                      orderPage * orderPageSize >= orderTotal || Boolean(cancellationBusyId)
                    }
                    onClick={() => {
                      setCancellationOrderId('');
                      setOrderPage(orderPage + 1);
                    }}
                  >
                    {messages.partner.orders.nextPage}
                  </button>
                </nav>
              ) : null}
            </section>
          ) : null}
          {view === 'customers' ? (
            <>
              <section className="card">
                <h2>{messages.partner.customers.addCustomer}</h2>
                <form className="form inline-form" onSubmit={createCustomer}>
                  <label className="field">
                    <span>{messages.partner.customers.fullName}</span>
                    <input name="fullName" minLength={2} required />
                  </label>
                  <label className="field">
                    <span>{messages.partner.customers.mobile}</span>
                    <input name="mobile" type="tel" pattern="\+?[0-9 ]{10,16}" required />
                  </label>
                  <label className="field">
                    <span>{messages.partner.customers.email}</span>
                    <input name="email" type="email" />
                  </label>
                  <label className="check-field">
                    <input name="consent" type="checkbox" required />{' '}
                    {messages.partner.customers.consent}
                  </label>
                  <button className="button" disabled={busy}>
                    {busy ? messages.partner.customers.saving : messages.partner.customers.add}
                  </button>
                </form>
              </section>
              <section className="card">
                <h2>{messages.partner.customers.book}</h2>
                <label className="field search-field">
                  <span>{messages.partner.customers.search}</span>
                  <input value={search} onChange={(event) => setSearch(event.target.value)} />
                </label>
                {customerLoading ? (
                  <p role="status">{messages.partner.customers.loading}</p>
                ) : error ? (
                  <button className="button button-secondary" onClick={() => void refresh()}>
                    {messages.partner.customers.retry}
                  </button>
                ) : filteredRows.length ? (
                  <GenericTable
                    rows={filteredRows}
                    columns={['fullName', 'mobile', 'email', 'createdAt']}
                    renderAction={(customer) => (
                      <button className="text-button" onClick={() => void openCustomer(customer)}>
                        {messages.partner.customers.view.replace(
                          '{name}',
                          String(customer.fullName),
                        )}
                      </button>
                    )}
                  />
                ) : (
                  <div className="empty-state">
                    <strong>{messages.partner.customers.noCustomers}</strong>
                    <span>{messages.partner.customers.noCustomersHint}</span>
                  </div>
                )}
              </section>
              {customerDetailLoading ? (
                <p role="status">{messages.partner.customers.loading}</p>
              ) : null}
              {customerDetailError ? (
                <div className="error" role="alert">
                  <span>{customerDetailError}</span>{' '}
                  <button
                    className="text-button"
                    onClick={() => void openCustomer({ _id: selectedCustomerId })}
                  >
                    {messages.partner.customers.retry}
                  </button>
                </div>
              ) : null}
              {selectedCustomer ? (
                <section
                  className="card customer-detail-panel"
                  aria-labelledby="customer-detail-title"
                >
                  <div className="section-heading">
                    <div>
                      <h2 id="customer-detail-title">{messages.partner.customers.details}</h2>
                      <p>
                        {String(selectedCustomer.customer.fullName)} ·{' '}
                        {String(selectedCustomer.customer.mobile)}
                      </p>
                    </div>
                    <button
                      className="text-button"
                      onClick={() => {
                        setSelectedCustomer(undefined);
                        setSelectedCustomerId('');
                      }}
                    >
                      {messages.partner.customers.close}
                    </button>
                  </div>
                  <h3>{messages.partner.customers.serviceHistory}</h3>
                  {selectedCustomer.serviceHistory.length ? (
                    <div className="table-scroll customer-history">
                      <table>
                        <thead>
                          <tr>
                            <th>{messages.partner.customers.order}</th>
                            <th>{messages.partner.customers.service}</th>
                            <th>{messages.partner.customers.status}</th>
                            <th>{messages.partner.customers.date}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedCustomer.serviceHistory.map((item) => (
                            <tr key={String(item.orderId)}>
                              <td>{String(item.orderNumber)}</td>
                              <td>{String(item.serviceName)}</td>
                              <td>
                                <span className={`status-badge ${String(item.status)}`}>
                                  {label(item.status)}
                                </span>
                              </td>
                              <td>{when(item.createdAt)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="empty-state">{messages.partner.customers.noHistory}</p>
                  )}
                  <h3>{messages.partner.customers.businesses}</h3>
                  {selectedCustomer.businesses?.length ? (
                    <ul className="customer-reminders">
                      {selectedCustomer.businesses.map((business) => (
                        <li key={String(business._id)}>
                          <strong>{String(business.legalName)}</strong>
                          <span>{String(business.gstin)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="empty-state">{messages.partner.customers.noBusinesses}</p>
                  )}
                  <h3>{messages.partner.customers.notes}</h3>
                  {selectedCustomer.notes?.length ? (
                    <ul className="customer-reminders">
                      {selectedCustomer.notes.map((note) => (
                        <li key={String(note._id)}>
                          <span>{String(note.body)}</span>
                          <small>{when(note.createdAt)}</small>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="empty-state">{messages.partner.customers.noNotes}</p>
                  )}
                  <h3>{messages.partner.customers.reminders}</h3>
                  {selectedCustomer.reminders.length ? (
                    <ul className="customer-reminders">
                      {selectedCustomer.reminders.map((item) => (
                        <li key={String(item.id)}>
                          <strong>{String(item.title)}</strong>
                          <span>
                            {when(item.dueAt)} · {label(item.status)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted">{messages.partner.customers.noReminders}</p>
                  )}
                  <form
                    className="form inline-form customer-reminder-form"
                    onSubmit={(event) => void scheduleCustomerReminder(event)}
                  >
                    <label className="field">
                      <span>{messages.partner.customers.reminderTitle}</span>
                      <input name="title" minLength={3} maxLength={120} required />
                    </label>
                    <label className="field">
                      <span>{messages.partner.customers.dueDate}</span>
                      <input name="dueAt" type="datetime-local" required />
                    </label>
                    <button className="button" disabled={busy}>
                      {messages.partner.customers.scheduleReminder}
                    </button>
                  </form>
                </section>
              ) : null}
            </>
          ) : null}
          {view === 'tickets' ? (
            <>
              <section className="card">
                <div className="section-heading">
                  <div>
                    <h2>{messages.partner.tickets.newTitle}</h2>
                    <p className="muted">{messages.partner.tickets.newDescription}</p>
                  </div>
                </div>
                {canManageTickets ? (
                  <form className="form" onSubmit={createTicket}>
                    <label className="field">
                      <span>{messages.partner.tickets.subject}</span>
                      <input name="subject" minLength={3} maxLength={160} required />
                    </label>
                    <label className="field">
                      <span>{messages.partner.tickets.category}</span>
                      <select name="category">
                        <option value="payments">
                          {messages.partner.tickets.categories.payments}
                        </option>
                        <option value="service">
                          {messages.partner.tickets.categories.service}
                        </option>
                        <option value="technical">
                          {messages.partner.tickets.categories.technical}
                        </option>
                        <option value="account">
                          {messages.partner.tickets.categories.account}
                        </option>
                      </select>
                    </label>
                    <label className="field">
                      <span>{messages.partner.tickets.details}</span>
                      <textarea name="message" minLength={1} maxLength={2000} required />
                    </label>
                    <button className="button" disabled={busy}>
                      {busy ? messages.partner.tickets.sending : messages.partner.tickets.create}
                    </button>
                  </form>
                ) : (
                  <p className="muted">{messages.partner.tickets.readOnly}</p>
                )}
              </section>
              <section className="card">
                <div className="section-heading">
                  <div>
                    <h2>{messages.partner.tickets.listTitle}</h2>
                    <p className="muted">{messages.partner.tickets.listDescription}</p>
                  </div>
                </div>
                <div className="form inline-form">
                  <label className="field">
                    <span>{messages.partner.tickets.search}</span>
                    <input
                      value={ticketSearch}
                      onChange={(event) => setTicketSearch(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>{messages.partner.tickets.status}</span>
                    <select
                      value={ticketStatus}
                      onChange={(event) => setTicketStatus(event.target.value)}
                    >
                      <option value="all">{messages.partner.tickets.allStatuses}</option>
                      <option value="open">{messages.partner.tickets.statuses.open}</option>
                      <option value="in_progress">
                        {messages.partner.tickets.statuses.inProgress}
                      </option>
                      <option value="waiting">{messages.partner.tickets.statuses.waiting}</option>
                      <option value="resolved">{messages.partner.tickets.statuses.resolved}</option>
                      <option value="closed">{messages.partner.tickets.statuses.closed}</option>
                    </select>
                  </label>
                </div>
                {ticketLoading ? <p role="status">{messages.partner.tickets.loading}</p> : null}
                {!ticketLoading && !error && rows.length === 0 ? (
                  <div className="empty-state">
                    <strong>{messages.partner.tickets.emptyTitle}</strong>
                    <p>{messages.partner.tickets.emptyDescription}</p>
                  </div>
                ) : null}
                {!ticketLoading && rows.length > 0 ? (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>{messages.partner.tickets.ticket}</th>
                          <th>{messages.partner.tickets.subject}</th>
                          <th>{messages.partner.tickets.category}</th>
                          <th>{messages.partner.tickets.priority}</th>
                          <th>{messages.partner.tickets.status}</th>
                          <th>{messages.partner.tickets.updated}</th>
                          <th>{messages.partner.tickets.actions}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows
                          .filter((row) => ticketStatus === 'all' || row.status === ticketStatus)
                          .filter((row) =>
                            `${row.ticketNumber ?? ''} ${row.subject ?? ''} ${row.category ?? ''}`
                              .toLowerCase()
                              .includes(ticketSearch.trim().toLowerCase()),
                          )
                          .map((row) => (
                            <tr key={String(row._id)}>
                              <td>{String(row.ticketNumber)}</td>
                              <td>{String(row.subject)}</td>
                              <td>{label(row.category)}</td>
                              <td>
                                <span className={`status-badge ${String(row.priority)}`}>
                                  {label(row.priority)}
                                </span>
                              </td>
                              <td>
                                <span className={`status-badge ${String(row.status)}`}>
                                  {label(row.status)}
                                </span>
                              </td>
                              <td>{when(row.updatedAt)}</td>
                              <td>
                                <button
                                  className="text-button"
                                  onClick={() => void openTicket(row)}
                                >
                                  {messages.partner.tickets.open}
                                </button>
                              </td>
                            </tr>
                          ))}
                        {!rows.some(
                          (row) =>
                            (ticketStatus === 'all' || row.status === ticketStatus) &&
                            `${row.ticketNumber ?? ''} ${row.subject ?? ''} ${row.category ?? ''}`
                              .toLowerCase()
                              .includes(ticketSearch.trim().toLowerCase()),
                        ) ? (
                          <tr>
                            <td colSpan={7}>{messages.partner.tickets.noResults}</td>
                          </tr>
                        ) : null}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </section>
              {ticketDetailLoading ? (
                <p role="status">{messages.partner.tickets.detailLoading}</p>
              ) : null}
              {ticketDetail ? (
                <section className="card" aria-labelledby="partner-ticket-detail-title">
                  <div className="section-heading">
                    <div>
                      <p className="eyebrow">{String(ticketDetail.ticket.ticketNumber)}</p>
                      <h2 id="partner-ticket-detail-title">
                        {String(ticketDetail.ticket.subject)}
                      </h2>
                    </div>
                    <button className="text-button" onClick={() => setTicketDetail(undefined)}>
                      {messages.partner.tickets.close}
                    </button>
                  </div>
                  <p className="muted">
                    {label(ticketDetail.ticket.category)} · {label(ticketDetail.ticket.status)} ·{' '}
                    {label(ticketDetail.ticket.priority)}
                  </p>
                  <h3>{messages.partner.tickets.conversation}</h3>
                  {ticketDetail.messages.length ? (
                    <ol className="ticket-message-list">
                      {ticketDetail.messages.map((item) => (
                        <li className="card" key={String(item.id)}>
                          <div className="section-heading">
                            <strong>{String(item.authorName)}</strong>
                            <time dateTime={String(item.createdAt)}>{when(item.createdAt)}</time>
                          </div>
                          <p>{String(item.body)}</p>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="muted">{messages.partner.tickets.noMessages}</p>
                  )}
                  {canManageTickets ? (
                    <form className="form" onSubmit={replyToTicket}>
                      <label className="field">
                        <span>{messages.partner.tickets.replyLabel}</span>
                        <textarea name="message" minLength={1} maxLength={2000} required />
                      </label>
                      <button className="button" disabled={busy}>
                        {busy ? messages.partner.tickets.sending : messages.partner.tickets.reply}
                      </button>
                    </form>
                  ) : (
                    <p className="muted">{messages.partner.tickets.readOnly}</p>
                  )}
                </section>
              ) : null}
            </>
          ) : null}
          {view === 'team' ? (
            <>
              <section className="card">
                <h2>Invite a lower-tier partner</h2>
                <p className="muted">
                  Invitations are limited to the next tier in your hierarchy. The applicant
                  completes their own public application.
                </p>
                <form className="form inline-form" onSubmit={invitePartner}>
                  <label className="field">
                    <span>Business name</span>
                    <input name="businessName" required />
                  </label>
                  <label className="field">
                    <span>Owner name</span>
                    <input name="ownerName" required />
                  </label>
                  <label className="field">
                    <span>Email</span>
                    <input name="email" type="email" required />
                  </label>
                  <label className="field">
                    <span>Mobile</span>
                    <input name="mobile" type="tel" required />
                  </label>
                  <label className="field">
                    <span>Partner tier</span>
                    <select name="tier" value={invitationTier ?? ''} disabled={!invitationTier}>
                      {invitationTier ? (
                        <option value={invitationTier}>
                          {invitationTier === 'distributor' ? 'Distributor' : 'Retailer'}
                        </option>
                      ) : (
                        <option value="">{messages.partner.invites.loadingTier}</option>
                      )}
                    </select>
                  </label>
                  <button className="button" disabled={!invitationTier}>
                    Send invitation
                  </button>
                </form>
              </section>
              <section className="card">
                <h2>Invite staff</h2>
                <p className="muted">
                  Choose a limited permission set. Invitation delivery is simulated in this browser
                  demo.
                </p>
                <form className="form inline-form" onSubmit={inviteStaff}>
                  <label className="field">
                    <span>Team member name</span>
                    <input name="name" minLength={2} required />
                  </label>
                  <label className="field">
                    <span>Email</span>
                    <input name="email" type="email" required />
                  </label>
                  <fieldset className="permission-checks">
                    <legend>Staff access</legend>
                    {[
                      ['orders.read', 'View orders'],
                      ['orders.create', 'Create orders'],
                      ['wallet.read', 'View wallet'],
                      ['customers.read', 'View customers'],
                      ['tickets.read', 'View support'],
                    ].map(([permission, title]) => (
                      <label key={permission}>
                        <input type="checkbox" name="staffPermissions" value={permission} />
                        {title}
                      </label>
                    ))}
                  </fieldset>
                  <button className="button">Create staff invitation</button>
                </form>
                {teamLoading ? <p role="status">{messages.partner.team.loading}</p> : null}
                <GenericTable
                  rows={team}
                  columns={['name', 'email', 'role', 'status', 'createdAt']}
                  renderAction={(row) =>
                    row.role === 'owner' ? (
                      'Owner'
                    ) : (
                      <div className="action-row">
                        <button className="text-button" onClick={() => void toggleStaff(row)}>
                          {row.status === 'active' ? 'Disable' : 'Activate demo user'}
                        </button>
                        <button
                          className="text-button"
                          onClick={() => {
                            setEditingTeamId(String(row._id));
                            setEditingTeamPermissions(
                              Array.isArray(row.staffPermissions)
                                ? row.staffPermissions.map(String)
                                : [],
                            );
                          }}
                        >
                          {messages.partner.team.editAccess}
                        </button>
                        {editingTeamId === String(row._id) ? (
                          <div
                            className="permission-checks"
                            aria-label={messages.partner.team.permissions}
                          >
                            {(
                              [
                                ['orders.read', messages.partner.team.viewOrders],
                                ['orders.create', messages.partner.team.createOrders],
                                ['wallet.read', messages.partner.team.viewWallet],
                                ['customers.read', messages.partner.team.viewCustomers],
                                ['leads.read', messages.partner.team.viewLeads],
                                ['tickets.read', messages.partner.team.viewSupport],
                              ] as Array<[string, string]>
                            ).map(([permission, title]) => (
                              <label key={permission}>
                                <input
                                  type="checkbox"
                                  checked={editingTeamPermissions.includes(permission)}
                                  onChange={(event) =>
                                    setEditingTeamPermissions((current) =>
                                      event.target.checked
                                        ? [...current, permission]
                                        : current.filter((value) => value !== permission),
                                    )
                                  }
                                />
                                {title}
                              </label>
                            ))}
                            <button
                              className="text-button"
                              disabled={!editingTeamPermissions.length}
                              onClick={() => void saveStaffPermissions(row)}
                            >
                              {messages.partner.team.saveAccess}
                            </button>
                          </div>
                        ) : null}
                      </div>
                    )
                  }
                />
                {!teamLoading && !team.length ? (
                  <p className="empty-state">{messages.partner.team.empty}</p>
                ) : null}
              </section>
              <section className="card">
                <h2>Your network</h2>
                {networkPerformance ? (
                  <p>
                    {networkPerformance.orderCount} orders · {networkPerformance.completedCount}{' '}
                    completed · {money(networkPerformance.grossOrderValuePaise)} gross recorded
                    value
                  </p>
                ) : null}
                <a className="text-button" href="/partner/network">
                  Open network performance →
                </a>
                <GenericTable
                  rows={rows}
                  columns={['businessName', 'code', 'tier', 'city', 'status']}
                />
              </section>
            </>
          ) : null}
          {view === 'notices' ? (
            <section className="partner-notice-list">
              {rows.map((row) => (
                <article className="card" key={String(row.id ?? row._id)}>
                  <span className="eyebrow">Head office notice · {when(row.createdAt)}</span>
                  <h2>{String(row.title)}</h2>
                  <p>{String(row.body)}</p>
                </article>
              ))}
              {!rows.length ? (
                <div className="empty-state">
                  <strong>No new notices</strong>
                  <span>Head office updates will appear here.</span>
                </div>
              ) : null}
            </section>
          ) : null}
          {view === 'commissions' ? (
            <>
              {financeLoading ? <p role="status">{messages.partner.commissions.loading}</p> : null}
              {commissionSummary ? (
                <section className="partner-summary-grid" aria-label="Commission summary">
                  <article className="card">
                    <span>{messages.partner.commissions.earned}</span>
                    <strong>{money(commissionSummary.earnedPaise)}</strong>
                    <small>{messages.partner.commissions.earnedHint}</small>
                  </article>
                  <article className="card">
                    <span>{messages.partner.commissions.available}</span>
                    <strong>{money(commissionSummary.payablePaise)}</strong>
                    <small>{messages.partner.commissions.availableHint}</small>
                  </article>
                </section>
              ) : null}
              <section className="card">
                <div className="section-heading">
                  <div>
                    <h2>{messages.partner.commissions.statementTitle}</h2>
                    <p>
                      {messages.partner.commissions.records.replace('{count}', String(rows.length))}
                    </p>
                  </div>
                </div>
                <GenericTable
                  rows={rows}
                  columns={[
                    'orderReference',
                    'entryReference',
                    'amountPaise',
                    'status',
                    'createdAt',
                  ]}
                />
                {commissionTotal > 25 ? (
                  <div className="section-actions" aria-label="Commission pagination">
                    <button
                      className="text-button"
                      disabled={commissionPage <= 1}
                      onClick={() => setCommissionPage((page) => page - 1)}
                    >
                      Previous
                    </button>
                    <span>Page {commissionPage}</span>
                    <button
                      className="text-button"
                      disabled={commissionPage * 25 >= commissionTotal}
                      onClick={() => setCommissionPage((page) => page + 1)}
                    >
                      Next
                    </button>
                  </div>
                ) : null}
                {!rows.length && !financeLoading && !error ? (
                  <div className="empty-state">
                    <strong>{messages.partner.commissions.empty}</strong>
                    <span>{messages.partner.commissions.emptyHint}</span>
                  </div>
                ) : null}
              </section>
              <section className="card">
                <h2>{messages.partner.commissions.requestTitle}</h2>
                <p className="muted">
                  {messages.partner.commissions.minimum.replace(
                    '{amount}',
                    money(commissionSummary?.minimumPayoutPaise),
                  )}
                </p>
                <form className="form inline-form" onSubmit={requestCommissionPayout}>
                  <label className="field">
                    <span>{messages.partner.commissions.amount}</span>
                    <input
                      name="amount"
                      type="number"
                      min={
                        commissionSummary
                          ? (commissionSummary.minimumPayoutPaise / 100).toFixed(2)
                          : '0.01'
                      }
                      max={
                        commissionSummary
                          ? (commissionSummary.payablePaise / 100).toFixed(2)
                          : undefined
                      }
                      step="0.01"
                      required
                      disabled={financeLoading || !commissionSummary?.payablePaise}
                    />
                  </label>
                  <button
                    className="button"
                    disabled={busy || financeLoading || !commissionSummary?.payablePaise}
                  >
                    {busy
                      ? messages.partner.commissions.submitting
                      : messages.partner.commissions.request}
                  </button>
                </form>
                {!financeLoading && commissionSummary?.payablePaise === 0 ? (
                  <p className="empty-state">{messages.partner.commissions.emptyBalance}</p>
                ) : null}
              </section>
              <section className="card">
                <div className="section-heading">
                  <h2>{messages.partner.commissions.history}</h2>
                  <a className="text-button" href="/partner/payouts">
                    {messages.partner.commissions.historyLink}
                  </a>
                </div>
                <GenericTable
                  rows={payoutRows}
                  columns={['amountPaise', 'status', 'requestedAt', 'processedAt', 'reference']}
                />
                {!payoutRows.length && !financeLoading ? (
                  <div className="empty-state">
                    <strong>{messages.partner.commissions.historyEmpty}</strong>
                    <span>{messages.partner.commissions.historyHint}</span>
                  </div>
                ) : null}
              </section>
            </>
          ) : null}
          {view === 'payouts' ? (
            <section className="card">
              <div className="section-heading">
                <div>
                  <h2>{config!.title}</h2>
                  <p>{rows.length} records</p>
                </div>
              </div>
              <GenericTable rows={rows} />
              {!rows.length ? (
                <div className="empty-state">
                  <strong>{messages.partner.commissions.historyEmpty}</strong>
                  <span>{messages.partner.commissions.payoutsEmptyHint}</span>
                  <a className="text-button" href="/partner/commissions">
                    View commissions →
                  </a>
                </div>
              ) : null}
            </section>
          ) : null}
        </>
      )}
    </main>
  );
}

function GenericTable({
  rows,
  columns,
  renderAction,
}: {
  rows: Row[];
  columns?: string[];
  renderAction?: (row: Row) => React.ReactNode;
}) {
  const keys =
    columns ??
    Object.keys(rows[0] ?? {})
      .filter((key) => !['partnerId', 'path', 'metadata'].includes(key))
      .slice(0, 7);
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {keys.map((key) => (
              <th key={key}>{label(key)}</th>
            ))}
            {renderAction ? <th>Action</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={String(row._id ?? row.id ?? index)}>
              {keys.map((key) => (
                <td key={key}>
                  {key.toLowerCase().includes('paise') ||
                  key.toLowerCase().includes('amount') ||
                  key.toLowerCase().includes('balance') ? (
                    money(row[key])
                  ) : /date|at$/i.test(key) ? (
                    when(row[key])
                  ) : key.toLowerCase().includes('status') ||
                    key.toLowerCase().includes('priority') ? (
                    <span className={`status-badge ${String(row[key])}`}>{label(row[key])}</span>
                  ) : (
                    label(row[key])
                  )}
                </td>
              ))}
              {renderAction ? <td>{renderAction(row)}</td> : null}
            </tr>
          ))}
          {!rows.length ? (
            <tr>
              <td colSpan={keys.length + (renderAction ? 1 : 0)}>
                <div className="empty-state">
                  <strong>No records yet</strong>
                  <span>Your activity will appear here as it happens.</span>
                </div>
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
