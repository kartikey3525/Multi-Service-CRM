'use client';

import { useEffect, useState } from 'react';
import { apiGet } from '../lib/api-client';
import {
  validateServiceFormSubmission,
  type ServiceFormField,
  type ServiceRecord,
} from '@franchise-crm/shared';

type PublishedForm = {
  serviceId: string;
  serviceKey: string;
  serviceName: string;
  category: string;
  version: number;
  fields: ServiceFormField[];
  versionCount: number;
};

export function PartnerServiceOrderForm({
  service,
  busy,
  disabled,
  onOrder,
}: {
  service: ServiceRecord;
  busy: boolean;
  disabled: boolean;
  onOrder: (
    service: ServiceRecord,
    customerName: string,
    formData: Record<string, unknown>,
    formVersion: number,
  ) => Promise<void>;
}) {
  const [form, setForm] = useState<PublishedForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    apiGet<PublishedForm>(`/v1/services/${service._id}/form`)
      .then((result) => {
        if (current) setForm(result);
      })
      .catch((cause: unknown) => {
        if (current)
          setError(cause instanceof Error ? cause.message : 'Could not load this service form.');
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [service._id]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    const values = new FormData(event.currentTarget);
    const data: Record<string, unknown> = {};
    for (const field of form.fields) {
      const value = values.get(field.key);
      data[field.key] =
        field.type === 'checkbox'
          ? values.has(field.key)
          : field.type === 'number' && value !== null && value !== ''
            ? Number(value)
            : String(value ?? '').trim();
    }
    const validation = validateServiceFormSubmission(form.fields, data);
    if (!validation.success) {
      setError(validation.errors.map((entry) => entry.message).join(' '));
      return;
    }
    const customerName = String(data.customer_name ?? '').trim();
    if (!customerName) {
      setError(
        'The published form must include a customer name field before orders can be placed.',
      );
      return;
    }
    await onOrder(service, customerName, data, form.version);
  }

  return (
    <form className="form" onSubmit={(event) => void submit(event)}>
      {loading ? (
        <p className="muted" role="status">
          Loading service form…
        </p>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {form?.fields.map((field) => (
        <label className="field" key={field.key}>
          <span>
            {field.label}
            {field.required ? ' *' : ''}
          </span>
          {field.type === 'textarea' ? (
            <textarea name={field.key} required={field.required} maxLength={2000} />
          ) : field.type === 'select' ? (
            <select name={field.key} required={field.required} defaultValue="">
              <option value="" disabled>
                Select an option
              </option>
              {field.options?.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          ) : field.type === 'checkbox' ? (
            <input name={field.key} type="checkbox" required={field.required} />
          ) : (
            <input
              name={field.key}
              type={
                field.type === 'phone'
                  ? 'tel'
                  : field.type === 'number'
                    ? 'number'
                    : field.type === 'date'
                      ? 'date'
                      : field.type === 'email'
                        ? 'email'
                        : 'text'
              }
              required={field.required}
              maxLength={field.type === 'number' ? undefined : 500}
              step={field.type === 'number' ? 'any' : undefined}
            />
          )}
        </label>
      ))}
      <button className="button" disabled={busy || disabled || loading || !form || Boolean(error)}>
        {busy ? 'Placing…' : 'Place order'}
      </button>
      {disabled ? <small className="muted">Top up your wallet to order this service.</small> : null}
    </form>
  );
}
