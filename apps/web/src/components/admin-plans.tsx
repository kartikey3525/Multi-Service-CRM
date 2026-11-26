'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Money } from '@franchise-crm/shared';
import { apiGet, apiPatch, apiPost } from '../lib/api-client';
import { PageHeading } from './app-shell';
import messages from '../messages/en.json';

type Tier = 'retailer' | 'distributor' | 'master_distributor';
type Plan = {
  id: string;
  name: string;
  description: string;
  tier: Tier;
  minPricePaise: number;
  maxPricePaise: number;
  idQuota: number;
  active: boolean;
  demoOnly: boolean;
};
type PlanForm = {
  name: string;
  description: string;
  tier: Tier;
  minPrice: string;
  maxPrice: string;
  idQuota: string;
  active: boolean;
};

const blankForm: PlanForm = {
  name: '',
  description: '',
  tier: 'retailer',
  minPrice: '',
  maxPrice: '',
  idQuota: '1',
  active: true,
};

function formatMoney(paise: number): string {
  const value = BigInt(Money.fromPaise(paise).paise);
  const rupees = value / 100n;
  return `₹${new Intl.NumberFormat('en-IN').format(Number(rupees))}.${String(value % 100n).padStart(2, '0')}`;
}

function toForm(plan: Plan): PlanForm {
  const formatInput = (paise: number) => {
    const value = BigInt(Money.fromPaise(paise).paise);
    return `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;
  };
  return {
    name: plan.name,
    description: plan.description,
    tier: plan.tier,
    minPrice: formatInput(plan.minPricePaise),
    maxPrice: formatInput(plan.maxPricePaise),
    idQuota: String(plan.idQuota),
    active: plan.active,
  };
}

export function AdminPlans() {
  const copy = messages.admin.plans;
  const [plans, setPlans] = useState<Plan[]>([]);
  const [form, setForm] = useState<PlanForm>(blankForm);
  const [editingId, setEditingId] = useState('');
  const [permissions, setPermissions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await apiGet<{ items: Plan[] }>('/v1/admin/plans');
      setPlans(result.items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally {
      setLoading(false);
    }
  }, [copy.error]);

  useEffect(() => {
    void refresh();
    apiGet<{ user: { permissions: string[] } }>('/v1/auth/me')
      .then(({ user }) => setPermissions(user.permissions ?? []))
      .catch(() => setPermissions([]));
  }, [refresh]);

  function update<K extends keyof PlanForm>(key: K, value: PlanForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function edit(plan: Plan) {
    setEditingId(plan.id);
    setForm(toForm(plan));
    setError('');
    setNotice('');
  }

  function cancelEdit() {
    setEditingId('');
    setForm(blankForm);
    setError('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const minPricePaise = Money.fromRupeesString(form.minPrice).paise;
      const maxPricePaise = Money.fromRupeesString(form.maxPrice).paise;
      const idQuota = Number(form.idQuota);
      if (!Number.isSafeInteger(idQuota) || idQuota < 1 || maxPricePaise < minPricePaise)
        throw new Error(copy.invalid);
      const payload = {
        name: form.name,
        description: form.description,
        tier: form.tier,
        minPricePaise,
        maxPricePaise,
        idQuota,
        active: form.active,
      };
      if (editingId) {
        await apiPatch(`/v1/admin/plans/${editingId}`, payload);
        setNotice(copy.updated);
      } else {
        await apiPost('/v1/admin/plans', payload);
        setNotice(copy.created);
      }
      setEditingId('');
      setForm(blankForm);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(plan: Plan) {
    const nextActive = !plan.active;
    if (!window.confirm(nextActive ? copy.activateConfirm : copy.deactivateConfirm)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiPatch(`/v1/admin/plans/${plan.id}`, { active: nextActive });
      setNotice(nextActive ? copy.activated : copy.deactivated);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally {
      setBusy(false);
    }
  }

  const canManage = permissions.includes('plans.manage');
  const tierLabel = (tier: Tier) =>
    tier === 'retailer'
      ? copy.tierRetailer
      : tier === 'distributor'
        ? copy.tierDistributor
        : copy.tierMaster;

  return (
    <main className="portal admin-page">
      <PageHeading
        breadcrumb={[messages.shell.operations, copy.title]}
        title={copy.title}
        description={copy.description}
      />
      {notice ? <p role="status">{notice}</p> : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {!canManage ? (
        <section className="card">
          <p>Plan management is read only for this role.</p>
        </section>
      ) : (
        <section className="card" aria-labelledby="plan-form-heading">
          <h2 id="plan-form-heading">{editingId ? copy.save : copy.create}</h2>
          <form className="form plan-edit-form" onSubmit={save}>
            <label className="field">
              <span>{copy.name}</span>
              <input
                value={form.name}
                onChange={(event) => update('name', event.target.value)}
                required
                maxLength={80}
              />
            </label>
            <label className="field">
              <span>{copy.descriptionField}</span>
              <textarea
                value={form.description}
                onChange={(event) => update('description', event.target.value)}
                maxLength={500}
              />
            </label>
            <label className="field">
              <span>{copy.tier}</span>
              <select
                value={form.tier}
                onChange={(event) => update('tier', event.target.value as Tier)}
              >
                <option value="retailer">{copy.tierRetailer}</option>
                <option value="distributor">{copy.tierDistributor}</option>
                <option value="master_distributor">{copy.tierMaster}</option>
              </select>
            </label>
            <label className="field">
              <span>{copy.minPrice}</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.minPrice}
                onChange={(event) => update('minPrice', event.target.value)}
                required
              />
            </label>
            <label className="field">
              <span>{copy.maxPrice}</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.maxPrice}
                onChange={(event) => update('maxPrice', event.target.value)}
                required
              />
            </label>
            <label className="field">
              <span>{copy.idQuota}</span>
              <input
                type="number"
                min="1"
                step="1"
                value={form.idQuota}
                onChange={(event) => update('idQuota', event.target.value)}
                required
              />
            </label>
            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(event) => update('active', event.target.checked)}
              />
              <span>{copy.active}</span>
            </label>
            <div className="actions">
              <button className="button" disabled={busy || !canManage}>
                {busy ? messages.auth.loading : editingId ? copy.save : copy.create}
              </button>
              {editingId ? (
                <button className="button secondary" type="button" onClick={cancelEdit}>
                  {copy.cancel}
                </button>
              ) : null}
            </div>
          </form>
        </section>
      )}
      <section className="card">
        <div className="section-heading">
          <h2>{copy.title}</h2>
          <button
            className="button secondary small"
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
          >
            {loading ? messages.auth.loading : messages.applications.retry}
          </button>
        </div>
        {loading && plans.length === 0 ? <p role="status">{messages.auth.loading}</p> : null}
        {!loading && !error && plans.length === 0 ? <p>{copy.none}</p> : null}
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Plan</th>
                <th>{copy.tier}</th>
                <th>Sample price band</th>
                <th>{copy.idQuota}</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((plan) => (
                <tr key={plan.id}>
                  <td>
                    <strong>{plan.name}</strong>
                    <br />
                    <span className="muted">{plan.description}</span>
                  </td>
                  <td>{tierLabel(plan.tier)}</td>
                  <td>
                    {formatMoney(plan.minPricePaise)}–{formatMoney(plan.maxPricePaise)}
                  </td>
                  <td>{plan.idQuota}</td>
                  <td>
                    <span className={`status-badge ${plan.active ? 'active' : 'disabled'}`}>
                      {plan.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    {canManage ? (
                      <div className="actions">
                        <button
                          className="text-button"
                          type="button"
                          disabled={busy}
                          onClick={() => edit(plan)}
                        >
                          {copy.edit}
                        </button>
                        <button
                          className="text-button"
                          type="button"
                          disabled={busy}
                          onClick={() => void toggle(plan)}
                        >
                          {plan.active ? copy.deactivate : copy.activate}
                        </button>
                      </div>
                    ) : (
                      <span className="muted">Read only</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
