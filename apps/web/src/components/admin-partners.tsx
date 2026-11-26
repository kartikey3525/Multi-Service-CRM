'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiDownload, apiGet, apiPatch, apiPost, apiPut } from '../lib/api-client';
import messages from '../messages/en.json';

type Partner = {
  _id: string;
  code: string;
  path: string[];
  tier: string;
  status: string;
  businessName: string;
  email: string;
  city: string;
  state: string;
  parentId?: string;
  planName?: string;
};
type KycDocument = {
  _id: string;
  docType: string;
  contentType: string;
  sizeBytes: number;
  status: string;
};
type Detail = { partner: Partner; documents: KycDocument[]; downlineCount: number };

export function AdminPartners() {
  const [items, setItems] = useState<Partner[]>([]);
  const [detail, setDetail] = useState<Detail>();
  const [fields, setFields] = useState({
    pan: '',
    gstin: '',
    address: '',
    bankAccount: '',
    bankIfsc: '',
  });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [permissions, setPermissions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [documentPreview, setDocumentPreview] = useState<{ name: string; url: string }>();

  useEffect(
    () => () => {
      if (documentPreview) URL.revokeObjectURL(documentPreview.url);
    },
    [documentPreview],
  );

  const refresh = useCallback(async () => {
    try {
      setItems(await apiGet<Partner[]>('/v1/admin/partners'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load partners.');
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    apiGet<{ user: { permissions: string[] } }>('/v1/auth/me')
      .then(({ user }) => setPermissions(user.permissions ?? []))
      .catch(() => setPermissions([]));
  }, []);

  async function open(partner: Partner) {
    setDocumentPreview(undefined);
    try {
      setDetail(await apiGet<Detail>(`/v1/admin/partners/${partner._id}`));
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load partner.');
    }
  }
  async function viewDocument(document: KycDocument) {
    setError('');
    try {
      const blob = await apiDownload(`/v1/files/kyc/${document._id}`);
      setDocumentPreview({ name: document.docType, url: URL.createObjectURL(blob) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not open this KYC document.');
    }
  }
  async function changeStatus() {
    if (!detail) return;
    const suspending = detail.partner.status === 'active';
    if (
      !window.confirm(
        suspending
          ? messages.admin.partners.suspendConfirm
          : messages.admin.partners.reactivateConfirm,
      )
    )
      return;
    setBusy(true);
    try {
      const status = suspending ? 'suspended' : 'active';
      await apiPut(`/v1/admin/partners/${detail.partner._id}/status`, { status });
      setNotice(`Partner ${status === 'active' ? 'reactivated' : 'suspended'}.`);
      await refresh();
      await open({ ...detail.partner, status });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update partner status.');
    } finally {
      setBusy(false);
    }
  }

  async function resetTwoFactor() {
    if (!detail) return;
    if (!window.confirm(messages.admin.partners.resetTwoFactorConfirm)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiPost(`/v1/admin/partners/${detail.partner._id}/2fa-reset`, {});
      setNotice(messages.admin.partners.resetTwoFactorDone);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not queue the partner reset link.');
    } finally {
      setBusy(false);
    }
  }
  async function saveKyc(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    const data = Object.fromEntries(Object.entries(fields).filter(([, value]) => value.trim()));
    try {
      const result = await apiPatch<{ masked: Record<string, string> }>(
        `/v1/admin/partners/${detail.partner._id}/kyc-fields`,
        data,
      );
      setFields({ pan: '', gstin: '', address: '', bankAccount: '', bankIfsc: '' });
      setNotice(
        `${messages.admin.partners.kycSaved} ${Object.entries(result.masked)
          .map(([key, value]) => `${key} ${value}`)
          .join(' · ')}`,
      );
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save encrypted fields.');
    }
  }

  const visibleItems = items.filter((partner) => {
    const query = searchTerm.trim().toLowerCase();
    const matchesSearch = [
      partner.businessName,
      partner.code,
      partner.email,
      partner.city,
      partner.state,
    ]
      .join(' ')
      .toLowerCase()
      .includes(query);
    return matchesSearch && (!statusFilter || partner.status === statusFilter);
  });
  const canManage = permissions.includes('partners.manage');

  return (
    <main className="portal admin-page">
      <section className="card">
        <h1>{messages.admin.partners.title}</h1>
        <p>{messages.admin.partners.description}</p>
        {notice ? <p role="status">{notice}</p> : null}
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="form inline-form">
          <label className="field">
            <span>{messages.admin.partners.search}</span>
            <input
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder={messages.admin.partners.searchPlaceholder}
            />
          </label>
          <label className="field">
            <span>{messages.admin.partners.statusFilter}</span>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="">{messages.admin.partners.allStatuses}</option>
              <option value="active">{messages.admin.partners.active}</option>
              <option value="suspended">{messages.admin.partners.suspended}</option>
              <option value="pending_payment">{messages.admin.partners.pendingPayment}</option>
            </select>
          </label>
          <button className="button secondary small" type="button" onClick={() => void refresh()}>
            {messages.admin.partners.retry}
          </button>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Business</th>
                <th>Tier</th>
                <th>Location</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visibleItems.map((partner) => (
                <tr key={partner._id}>
                  <td>{partner.code}</td>
                  <td
                    style={{ paddingLeft: `${Math.max(0, partner.path.length - 1) * 20 + 12}px` }}
                  >
                    {partner.businessName}
                  </td>
                  <td>{partner.tier.replaceAll('_', ' ')}</td>
                  <td>
                    {partner.city}, {partner.state}
                  </td>
                  <td>{partner.status.replaceAll('_', ' ')}</td>
                  <td>
                    <button className="text-button" onClick={() => void open(partner)}>
                      Open
                    </button>
                  </td>
                </tr>
              ))}
              {!visibleItems.length ? (
                <tr>
                  <td colSpan={6}>{messages.admin.partners.noResults}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
      {detail ? (
        <section className="card">
          <h2>
            {detail.partner.businessName} · {detail.partner.code}
          </h2>
          <p>
            {detail.partner.tier.replaceAll('_', ' ')} ·{' '}
            {detail.partner.status.replaceAll('_', ' ')} · {detail.downlineCount} direct downline
            partners
          </p>
          <h3>{messages.admin.partners.networkPosition}</h3>
          <ol className="partner-hierarchy" aria-label={messages.admin.partners.networkPosition}>
            {detail.partner.path.map((id) => {
              const ancestor = items.find((item) => item._id === id);
              return <li key={id}>{ancestor?.businessName ?? id}</li>;
            })}
          </ol>
          <p>
            <strong>{messages.admin.partners.parent}:</strong>{' '}
            {items.find((item) => item._id === detail.partner.parentId)?.businessName ??
              'Top-level partner'}
          </p>
          <p>
            <strong>{messages.admin.partners.directDownline}:</strong> {detail.downlineCount}
          </p>
          <p>
            <strong>Plan:</strong> {detail.partner.planName ?? 'No plan assigned in demo data.'}{' '}
            <span className="muted">{messages.admin.partners.planNote}</span>
          </p>
          {canManage ? (
            <div className="actions">
              <button
                className="button secondary"
                disabled={busy || !['active', 'suspended'].includes(detail.partner.status)}
                onClick={() => void changeStatus()}
              >
                {detail.partner.status === 'active'
                  ? 'Suspend partner and revoke sessions'
                  : 'Reactivate partner'}
              </button>
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => void resetTwoFactor()}
              >
                {messages.admin.partners.resetTwoFactor}
              </button>
            </div>
          ) : (
            <p className="muted">Your role has read-only access to partner management.</p>
          )}
          <h3>KYC documents</h3>
          {detail.documents.length ? (
            <ul>
              {detail.documents.map((doc) => (
                <li key={doc._id}>
                  {doc.docType} · {doc.contentType} · {Math.ceil(doc.sizeBytes / 1024)} KB ·{' '}
                  {doc.status} ·{' '}
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => void viewDocument(doc)}
                  >
                    View document (audited)
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>No KYC files.</p>
          )}
          {documentPreview ? (
            <section className="card-subsection" aria-label={`${documentPreview.name} preview`}>
              <div className="section-heading">
                <h3>{documentPreview.name} · private preview</h3>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setDocumentPreview(undefined)}
                >
                  Close preview
                </button>
              </div>
              <iframe
                title={`${documentPreview.name} document preview`}
                src={documentPreview.url}
                style={{ width: '100%', minHeight: '420px', border: 0 }}
              />
            </section>
          ) : null}
          {canManage ? (
            <form className="form" onSubmit={saveKyc}>
              <h3>{messages.admin.partners.kycFieldsTitle}</h3>
              <p>{messages.admin.partners.kycFieldsDescription}</p>
              <label className="field">
                <span>PAN</span>
                <input
                  value={fields.pan}
                  onChange={(e) => setFields({ ...fields, pan: e.target.value.toUpperCase() })}
                  placeholder="ABCDE1234F"
                />
              </label>
              <label className="field">
                <span>GSTIN</span>
                <input
                  value={fields.gstin}
                  onChange={(e) => setFields({ ...fields, gstin: e.target.value.toUpperCase() })}
                  placeholder="15 characters"
                />
              </label>
              <label className="field">
                <span>Address</span>
                <textarea
                  value={fields.address}
                  onChange={(e) => setFields({ ...fields, address: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Bank account</span>
                <input
                  value={fields.bankAccount}
                  onChange={(e) => setFields({ ...fields, bankAccount: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Bank IFSC</span>
                <input
                  value={fields.bankIfsc}
                  onChange={(e) => setFields({ ...fields, bankIfsc: e.target.value.toUpperCase() })}
                  placeholder="HDFC0001234"
                />
              </label>
              <button
                className="button"
                disabled={!Object.values(fields).some((value) => value.trim())}
              >
                {messages.admin.partners.saveKycFields}
              </button>
            </form>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}
