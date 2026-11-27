'use client';

import { useCallback, useEffect, useState } from 'react';
import messages from '../messages/en.json';
import { apiGet } from '../lib/api-client';

type AuditEntry = {
  _id: string;
  action: string;
  entity: string;
  entityId?: string;
  actorUserId?: string;
  createdAt: string;
  before?: unknown;
  after?: unknown;
};
type AuditResponse = { items: AuditEntry[]; total: number };
type AuditFilters = { actorUserId: string; record: string; from: string; to: string; q: string };
const emptyFilters: AuditFilters = { actorUserId: '', record: '', from: '', to: '', q: '' };

export function AdminAudit() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<AuditFilters>(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState<AuditFilters>(emptyFilters);
  const refresh = useCallback(async (next: AuditFilters) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: '1', pageSize: '100' });
      for (const [key, value] of Object.entries(next))
        if (value.trim()) params.set(key, value.trim());
      const result = await apiGet<AuditResponse>(`/v1/admin/audit?${params}`);
      setEntries(result.items);
      setAppliedFilters(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : messages.auth.error);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh(emptyFilters);
  }, [refresh]);
  function submitFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void refresh(filters);
  }
  function clearFilters() {
    setFilters(emptyFilters);
    void refresh(emptyFilters);
  }
  return (
    <main className="portal admin-page">
      <section className="card">
        <h1>{messages.admin.auditManagement.title}</h1>
        <p className="muted">{messages.admin.auditManagement.description}</p>
        <form className="form inline-form audit-filters" onSubmit={submitFilters}>
          <label className="field">
            <span>{messages.admin.auditManagement.actor}</span>
            <input
              value={filters.actorUserId}
              onChange={(event) => setFilters({ ...filters, actorUserId: event.target.value })}
            />
          </label>
          <label className="field">
            <span>{messages.admin.auditManagement.record}</span>
            <input
              value={filters.record}
              onChange={(event) => setFilters({ ...filters, record: event.target.value })}
            />
          </label>
          <label className="field">
            <span>{messages.admin.auditManagement.from}</span>
            <input
              type="date"
              value={filters.from}
              onChange={(event) => setFilters({ ...filters, from: event.target.value })}
            />
          </label>
          <label className="field">
            <span>{messages.admin.auditManagement.to}</span>
            <input
              type="date"
              value={filters.to}
              onChange={(event) => setFilters({ ...filters, to: event.target.value })}
            />
          </label>
          <label className="field">
            <span>{messages.admin.auditManagement.search}</span>
            <input
              value={filters.q}
              onChange={(event) => setFilters({ ...filters, q: event.target.value })}
            />
          </label>
          <div className="audit-filter-actions">
            <button className="button" disabled={loading}>
              {messages.admin.auditManagement.apply}
            </button>
            <button
              className="button secondary"
              type="button"
              onClick={clearFilters}
              disabled={loading}
            >
              {messages.admin.auditManagement.clear}
            </button>
          </div>
        </form>
        {error ? (
          <p className="error" role="alert">
            {error}
            <button className="text-button" onClick={() => void refresh(appliedFilters)}>
              {messages.admin.auditManagement.retry}
            </button>
          </p>
        ) : null}
        {loading ? <p role="status">{messages.admin.auditManagement.loading}</p> : null}
        {!loading && entries.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{messages.admin.date}</th>
                  <th>{messages.admin.action}</th>
                  <th>{messages.admin.entity}</th>
                  <th>{messages.admin.id}</th>
                  <th>{messages.admin.actor}</th>
                  <th>{messages.admin.change}</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry._id}>
                    <td>{new Date(entry.createdAt).toLocaleString()}</td>
                    <td>{entry.action}</td>
                    <td>{entry.entity}</td>
                    <td>{entry.entityId ?? '—'}</td>
                    <td>{entry.actorUserId ?? messages.admin.system}</td>
                    <td>
                      <details>
                        <summary>{messages.admin.view}</summary>
                        <pre>
                          {JSON.stringify({ before: entry.before, after: entry.after }, null, 2)}
                        </pre>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {!loading && !error && !entries.length ? (
          <div className="empty-state">
            <strong>{messages.admin.auditManagement.empty}</strong>
          </div>
        ) : null}
      </section>
    </main>
  );
}
