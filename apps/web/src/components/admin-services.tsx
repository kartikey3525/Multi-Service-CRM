'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Money } from '@franchise-crm/shared';
import { apiGet, apiPatch, apiPost, apiPut } from '../lib/api-client';
import { isDemoMode } from '../lib/demo-mode';
import { PageHeading } from './app-shell';
import messages from '../messages/en.json';

type Service = {
  _id: string;
  key: string;
  name: string;
  category: string;
  active: boolean;
  basePricePaise: number | null;
  costPaise: number | null;
  gstRateBps: number;
  requiredDocuments: string[];
  turnaroundHours: number;
};
type Form = {
  key: string;
  name: string;
  category: string;
  basePrice: string;
  cost: string;
  gst: string;
  documents: string;
  turnaround: string;
};
const blank: Form = {
  key: '',
  name: '',
  category: '',
  basePrice: '',
  cost: '',
  gst: '1800',
  documents: '',
  turnaround: '24',
};
const asRupees = (paise: number) =>
  `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, '0')}`;

export function AdminServices() {
  const copy = messages.admin.serviceCatalog;
  const [items, setItems] = useState<Service[]>([]);
  const [form, setForm] = useState<Form>(blank);
  const [editing, setEditing] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pricingService, setPricingService] = useState<Service | null>(null);
  const [pricingBusy, setPricingBusy] = useState(false);
  const [pricingApproved, setPricingApproved] = useState(false);
  const [pricingRevision, setPricingRevision] = useState(0);
  const [pricingForm, setPricingForm] = useState({
    priceRupees: '',
    gstRateBps: '0',
    taxTreatmentCode: '',
    effectiveFrom: new Date().toISOString().slice(0, 10),
  });
  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setItems((await apiGet<{ items: Service[] }>('/v1/admin/services')).items);
    } catch {
      setError(copy.error);
    } finally {
      setLoading(false);
    }
  }, [copy.error]);
  useEffect(() => void refresh(), [refresh]);

  function edit(service: Service) {
    setEditing(service._id);
    setForm({
      key: service.key,
      name: service.name,
      category: service.category,
      basePrice: service.basePricePaise === null ? '' : asRupees(service.basePricePaise),
      cost: service.costPaise === null ? '' : asRupees(service.costPaise),
      gst: String(service.gstRateBps),
      documents: service.requiredDocuments.join(', '),
      turnaround: String(service.turnaroundHours),
    });
    setError('');
    setNotice('');
  }
  async function openPricing(service: Service) {
    setPricingService(service);
    setPricingBusy(true);
    setError('');
    try {
      const current = await apiGet<{
        pricingApproved: boolean;
        revision: number;
        pricePaise?: number;
        gstRateBps?: number;
        taxTreatmentCode?: string;
        effectiveFrom?: string;
      }>(`/v1/admin/services/${service._id}/pricing`);
      setPricingApproved(current.pricingApproved);
      setPricingRevision(current.revision);
      setPricingForm({
        priceRupees: current.pricePaise === undefined ? '' : asRupees(current.pricePaise),
        gstRateBps: String(current.gstRateBps ?? 0),
        taxTreatmentCode: current.taxTreatmentCode ?? '',
        effectiveFrom: current.effectiveFrom?.slice(0, 10) ?? new Date().toISOString().slice(0, 10),
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally {
      setPricingBusy(false);
    }
  }
  async function savePricing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pricingService) return;
    setPricingBusy(true);
    setError('');
    setNotice('');
    try {
      const pricePaise = Money.fromRupeesString(pricingForm.priceRupees).paise;
      const gstRateBps = Number(pricingForm.gstRateBps);
      if (
        pricePaise < 0 ||
        !Number.isSafeInteger(gstRateBps) ||
        gstRateBps < 0 ||
        gstRateBps > 10000
      )
        throw new Error(copy.pricingInvalid);
      const pricing = await apiPut<{ pricingApproved: boolean; revision: number }>(
        `/v1/admin/services/${pricingService._id}/pricing`,
        {
          pricePaise,
          gstRateBps,
          taxTreatmentCode: pricingForm.taxTreatmentCode,
          effectiveFrom: `${pricingForm.effectiveFrom}T00:00:00.000Z`,
        },
      );
      setPricingApproved(pricing.pricingApproved);
      setPricingRevision(pricing.revision);
      setNotice(copy.pricingSaved);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally {
      setPricingBusy(false);
    }
  }
  async function approvePricing() {
    if (!pricingService) return;
    setPricingBusy(true);
    setError('');
    try {
      const result = await apiPost<{ pricingApproved: boolean; revision: number }>(
        `/v1/admin/services/${pricingService._id}/pricing/approve`,
      );
      setPricingApproved(result.pricingApproved);
      setPricingRevision(result.revision);
      setNotice(copy.pricingApprovedNotice);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally {
      setPricingBusy(false);
    }
  }
  function cancel() {
    setEditing('');
    setForm(blank);
    setError('');
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const basePricePaise = form.basePrice ? Money.fromRupeesString(form.basePrice).paise : null;
      const costPaise = form.cost ? Money.fromRupeesString(form.cost).paise : null;
      const gstRateBps = Number(form.gst);
      const turnaroundHours = Number(form.turnaround);
      if (
        (costPaise !== null && (basePricePaise === null || costPaise > basePricePaise)) ||
        !Number.isInteger(gstRateBps) ||
        !Number.isInteger(turnaroundHours)
      )
        throw new Error(copy.invalid);
      const payload = {
        key: form.key,
        name: form.name,
        category: form.category,
        basePricePaise,
        costPaise,
        gstRateBps,
        requiredDocuments: form.documents
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean),
        turnaroundHours,
      };
      if (editing) await apiPatch(`/v1/admin/services/${editing}`, payload);
      else await apiPost('/v1/admin/services', { ...payload, active: true });
      setNotice(editing ? copy.updated : copy.created);
      cancel();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally {
      setBusy(false);
    }
  }
  async function toggle(service: Service) {
    const nextActive = !service.active;
    if (!window.confirm(nextActive ? copy.confirmActivate : copy.confirmDeactivate)) return;
    setError('');
    setNotice('');
    try {
      await apiPatch(`/v1/admin/services/${service._id}`, { active: nextActive });
      setNotice(nextActive ? copy.activated : copy.deactivated);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    }
  }
  const set = (key: keyof Form, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));
  return (
    <main className="portal admin-page">
      <PageHeading
        breadcrumb={['Admin', 'Services']}
        eyebrow="Catalogue management"
        title={copy.title}
        description={copy.description}
      />
      {notice ? (
        <p className="success-message" role="status">
          {notice}
        </p>
      ) : null}
      {error ? (
        <div className="error-message" role="alert">
          <p>{error}</p>
          <button className="button button-secondary" onClick={() => void refresh()}>
            {messages.publicSite.plans.retry}
          </button>
        </div>
      ) : null}
      <section className="workspace-panel">
        <h2>{editing ? copy.save : copy.create}</h2>
        <p className="muted">{copy.storedMetadataNote}</p>
        <form className="a6-form-grid" onSubmit={(event) => void save(event)}>
          <label>
            {copy.name}
            <input
              required
              minLength={3}
              maxLength={120}
              value={form.name}
              onChange={(event) => set('name', event.target.value)}
            />
          </label>
          <label>
            {copy.key}
            <input
              required
              pattern="[a-z][a-z0-9_]{2,39}"
              disabled={Boolean(editing)}
              value={form.key}
              onChange={(event) => set('key', event.target.value)}
            />
          </label>
          <label>
            {copy.category}
            <input
              required
              minLength={2}
              value={form.category}
              onChange={(event) => set('category', event.target.value)}
            />
          </label>
          <label>
            {copy.basePrice}
            <input
              inputMode="decimal"
              type="number"
              min="0"
              step="0.01"
              value={form.basePrice}
              onChange={(event) => set('basePrice', event.target.value)}
            />
          </label>
          <label>
            {copy.cost}
            <input
              inputMode="decimal"
              type="number"
              min="0"
              step="0.01"
              value={form.cost}
              onChange={(event) => set('cost', event.target.value)}
            />
          </label>
          <label>
            {copy.gst}
            <input
              required
              type="number"
              min="0"
              max="2800"
              step="1"
              value={form.gst}
              onChange={(event) => set('gst', event.target.value)}
            />
          </label>
          <label>
            {copy.documents}
            <input
              value={form.documents}
              onChange={(event) => set('documents', event.target.value)}
            />
          </label>
          <label>
            {copy.turnaround}
            <input
              required
              type="number"
              min="1"
              max="8760"
              step="1"
              value={form.turnaround}
              onChange={(event) => set('turnaround', event.target.value)}
            />
          </label>
          <div className="a6-form-actions">
            <button className="button" disabled={busy}>
              {busy ? copy.saving : editing ? copy.save : copy.create}
            </button>
            {editing ? (
              <button className="button button-secondary" type="button" onClick={cancel}>
                {copy.cancel}
              </button>
            ) : null}
          </div>
        </form>
      </section>
      <section className="workspace-panel">
        <h2>{copy.configured}</h2>
        {loading ? (
          <p role="status">{copy.loading}</p>
        ) : items.length ? (
          <div className="table-scroll a6-table">
            <table>
              <thead>
                <tr>
                  <th>{copy.name}</th>
                  <th>{copy.category}</th>
                  <th>{copy.legacyPriceColumn}</th>
                  <th>{copy.costColumn}</th>
                  <th>{copy.gstColumn}</th>
                  <th>{copy.documentsColumn}</th>
                  <th>{copy.turnaroundColumn}</th>
                  <th>{copy.statusColumn}</th>
                  <th>{copy.actionsColumn}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((service) => (
                  <tr key={service._id}>
                    <td>
                      {service.name}
                      <small>{service.key}</small>
                    </td>
                    <td>{service.category}</td>
                    <td>
                      {service.basePricePaise === null
                        ? copy.unpriced
                        : `₹${asRupees(service.basePricePaise)}`}
                    </td>
                    <td>
                      {service.costPaise === null
                        ? copy.unpriced
                        : `₹${asRupees(service.costPaise)}`}
                    </td>
                    <td>{service.gstRateBps} bps</td>
                    <td>{service.requiredDocuments.join(', ') || copy.none}</td>
                    <td>
                      {service.turnaroundHours} {copy.hoursShort}
                    </td>
                    <td>
                      <span className={`status-badge ${service.active ? 'success' : 'neutral'}`}>
                        {service.active ? copy.activeStatus : copy.inactiveStatus}
                      </span>
                    </td>
                    <td className="a6-actions">
                      <button className="button button-secondary" onClick={() => edit(service)}>
                        {copy.edit}
                      </button>
                      <button
                        className="button button-secondary"
                        onClick={() => void toggle(service)}
                      >
                        {service.active ? copy.deactivate : copy.activate}
                      </button>
                      {!isDemoMode() ? (
                        <button
                          className="button button-secondary"
                          onClick={() => void openPricing(service)}
                        >
                          {copy.pricingAction}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty-state">{copy.empty}</p>
        )}
      </section>
      {pricingService && !isDemoMode() ? (
        <section className="workspace-panel" aria-labelledby="service-pricing-title">
          <h2 id="service-pricing-title">
            {copy.pricingTitle}: {pricingService.name}
          </h2>
          <p className="muted">{copy.pricingDescription}</p>
          {pricingBusy ? <p role="status">{copy.pricingLoading}</p> : null}
          <p className="status-badge">
            {pricingApproved ? copy.pricingApprovedStatus : copy.pricingPendingStatus} · revision{' '}
            {pricingRevision}
          </p>
          <form className="a6-form-grid" onSubmit={(event) => void savePricing(event)}>
            <label>
              {copy.pricingAmount}
              <input
                required
                inputMode="decimal"
                type="number"
                min="0"
                step="0.01"
                value={pricingForm.priceRupees}
                onChange={(event) =>
                  setPricingForm((current) => ({ ...current, priceRupees: event.target.value }))
                }
              />
            </label>
            <label>
              {copy.pricingGst}
              <input
                required
                type="number"
                min="0"
                max="10000"
                step="1"
                value={pricingForm.gstRateBps}
                onChange={(event) =>
                  setPricingForm((current) => ({ ...current, gstRateBps: event.target.value }))
                }
              />
            </label>
            <label>
              {copy.taxTreatment}
              <input
                required
                pattern="[A-Z][A-Z0-9_-]{1,79}"
                value={pricingForm.taxTreatmentCode}
                onChange={(event) =>
                  setPricingForm((current) => ({
                    ...current,
                    taxTreatmentCode: event.target.value.toUpperCase(),
                  }))
                }
              />
            </label>
            <label>
              {copy.effectiveFrom}
              <input
                required
                type="date"
                value={pricingForm.effectiveFrom}
                onChange={(event) =>
                  setPricingForm((current) => ({ ...current, effectiveFrom: event.target.value }))
                }
              />
            </label>
            <div className="a6-form-actions">
              <button className="button" disabled={pricingBusy}>
                {copy.savePricing}
              </button>
              <button
                className="button button-secondary"
                type="button"
                disabled={pricingBusy || pricingApproved || pricingRevision === 0}
                onClick={() => void approvePricing()}
              >
                {copy.approvePricing}
              </button>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => setPricingService(null)}
              >
                {copy.cancel}
              </button>
            </div>
          </form>
        </section>
      ) : null}
    </main>
  );
}
