'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiGet, apiPost, apiPut } from '../lib/api-client';
import { PageHeading } from './app-shell';
import messages from '../messages/en.json';
import { isDemoMode } from '../lib/demo-mode';

type FieldType =
  'text' | 'textarea' | 'number' | 'email' | 'phone' | 'date' | 'select' | 'checkbox';
type Field = { key: string; label: string; type: FieldType; required: boolean; options?: string[] };
type Service = {
  serviceId: string;
  key: string;
  serviceName: string;
  category: string;
  version: number;
  fields: Field[];
  versionCount: number;
};
const fieldTypes: FieldType[] = [
  'text',
  'textarea',
  'number',
  'email',
  'phone',
  'date',
  'select',
  'checkbox',
];
const blankField = (): Field => ({ key: '', label: '', type: 'text', required: false });

export function AdminServiceForms() {
  const copy = messages.admin.formBuilder;
  const [services, setServices] = useState<Service[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [fields, setFields] = useState<Field[]>([]);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pricingApproved, setPricingApproved] = useState(false);
  const [approvedFormVersion, setApprovedFormVersion] = useState<number | null>(null);
  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await apiGet<{ items: Service[] }>('/v1/admin/forms');
      setServices(result.items);
      if (!selectedId && result.items[0]) setSelectedId(result.items[0].key);
    } catch {
      setError(copy.error);
    } finally {
      setLoading(false);
    }
  }, [copy.error, selectedId]);
  useEffect(() => void refresh(), [refresh]);
  useEffect(() => {
    if (!selectedId) return;
    const serviceId = services.find((service) => service.key === selectedId)?.serviceId;
    if (!serviceId) return;
    setLoading(true);
    setError('');
    setNotice('');
    const formRequest = apiGet<{
      form: { version: number; fields: Field[] };
      versionCount: number;
    }>(`/v1/admin/forms/${serviceId}`);
    const pricingRequest = isDemoMode()
      ? Promise.resolve(null)
      : apiGet<{ pricingApproved: boolean; approvedFormVersion: number | null }>(
          `/v1/admin/services/${serviceId}/pricing`,
        );
    Promise.all([formRequest, pricingRequest])
      .then(([{ form }, pricing]) => {
        setFields(form.fields);
        setVersion(form.version);
        setPricingApproved(pricing?.pricingApproved ?? false);
        setApprovedFormVersion(pricing?.approvedFormVersion ?? null);
      })
      .catch(() => setError(copy.error))
      .finally(() => setLoading(false));
  }, [copy.error, selectedId, services]);
  function update(index: number, patch: Partial<Field>) {
    setFields((current) =>
      current.map((field, i) => (i === index ? { ...field, ...patch } : field)),
    );
  }
  async function save() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (!selected) throw new Error(copy.error);
      const result = await apiPut<{ version: number }>(`/v1/admin/forms/${selected.serviceId}`, {
        expectedVersion: version,
        fields,
      });
      setVersion(result.version);
      setNotice(copy.saved.replace('{version}', String(result.version)));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally {
      setBusy(false);
    }
  }
  async function approveCurrentVersion() {
    if (!selected || !version) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await apiPost<{ approvedFormVersion: number }>(
        `/v1/admin/services/${selected.serviceId}/forms/${version}/approve`,
      );
      setApprovedFormVersion(result.approvedFormVersion);
      setNotice(copy.versionApproved.replace('{version}', String(result.approvedFormVersion)));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally {
      setBusy(false);
    }
  }
  const selected = services.find((service) => service.key === selectedId);
  return (
    <main className="portal admin-page">
      <PageHeading
        breadcrumb={['Admin', 'Services', 'Forms']}
        eyebrow="Service configuration"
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
        {loading && !services.length ? (
          <p role="status">{copy.loading}</p>
        ) : !services.length ? (
          <p className="empty-state">{copy.empty}</p>
        ) : (
          <>
            <label className="a6-service-select">
              {copy.service}
              <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
                {services.map((service) => (
                  <option key={service.serviceId} value={service.key}>
                    {service.serviceName} · {service.category}
                  </option>
                ))}
              </select>
            </label>
            {selected ? (
              <p className="form-version">
                {selected.serviceName} · version {version}
              </p>
            ) : null}
            {!isDemoMode() ? (
              <section className="card" aria-label={copy.approvalDescription}>
                <p>{copy.approvalDescription}</p>
                <p role="status">
                  {pricingApproved && approvedFormVersion === version && version > 0
                    ? copy.versionApproved.replace('{version}', String(version))
                    : copy.versionPending}
                </p>
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={busy || !pricingApproved || !version || approvedFormVersion === version}
                  onClick={() => void approveCurrentVersion()}
                >
                  {copy.approveVersion}
                </button>
              </section>
            ) : null}
            <div className="a6-fields">
              {fields.map((field, index) => (
                <fieldset className="a6-field-card" key={`${selectedId}-${index}`}>
                  <legend>{copy.fieldNumber.replace('{number}', String(index + 1))}</legend>
                  <label>
                    {copy.key}
                    <input
                      required
                      value={field.key}
                      onChange={(event) => update(index, { key: event.target.value })}
                    />
                  </label>
                  <label>
                    {copy.label}
                    <input
                      required
                      value={field.label}
                      onChange={(event) => update(index, { label: event.target.value })}
                    />
                  </label>
                  <label>
                    {copy.type}
                    <select
                      value={field.type}
                      onChange={(event) =>
                        update(index, {
                          type: event.target.value as FieldType,
                          options: event.target.value === 'select' ? (field.options ?? []) : [],
                        })
                      }
                    >
                      {fieldTypes.map((type) => (
                        <option key={type} value={type}>
                          {copy.types[type]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="a6-checkbox">
                    <input
                      type="checkbox"
                      checked={field.required}
                      onChange={(event) => update(index, { required: event.target.checked })}
                    />
                    {copy.required}
                  </label>
                  {field.type === 'select' ? (
                    <label>
                      {copy.options}
                      <input
                        value={(field.options ?? []).join(', ')}
                        onChange={(event) =>
                          update(index, {
                            options: event.target.value
                              .split(',')
                              .map((value) => value.trim())
                              .filter(Boolean),
                          })
                        }
                      />
                    </label>
                  ) : null}
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => setFields((current) => current.filter((_, i) => i !== index))}
                  >
                    {copy.removeField}
                  </button>
                </fieldset>
              ))}
            </div>
            <div className="a6-form-actions">
              <button
                className="button button-secondary"
                type="button"
                onClick={() => setFields((current) => [...current, blankField()])}
              >
                {copy.addField}
              </button>
              <button
                className="button"
                type="button"
                disabled={busy || !fields.length}
                onClick={() => void save()}
              >
                {busy ? copy.saving : copy.save}
              </button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
