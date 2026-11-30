'use client';

import { useEffect, useState } from 'react';
import type { PartnerPlanIdEntitlementsResponse } from '@franchise-crm/shared';
import { apiGet, apiPatch, apiPost, apiUpload } from '../lib/api-client';
import messages from '../messages/en.json';

type Profile = {
  partnerId: string;
  businessName: string;
  ownerName: string;
  email: string;
  mobile: string;
  city: string;
  state: string;
  pin: string;
  gstin: string;
  code: string;
  tier: string;
  status: string;
  twoFactorEnabled: boolean;
  bank: { accountHolder: string; accountNumber: string; ifsc: string } | null;
};
type KycDocument = {
  id: string;
  docType: string;
  contentType: string;
  sizeBytes: number;
  status: string;
};
const copy = messages.partner.profile;

export function PartnerProfile() {
  const [profile, setProfile] = useState<Profile>();
  const [documents, setDocuments] = useState<KycDocument[]>([]);
  const [planIdEntitlements, setPlanIdEntitlements] = useState<
    PartnerPlanIdEntitlementsResponse['items']
  >([]);
  const [planIdStatusLoading, setPlanIdStatusLoading] = useState(true);
  const [planIdStatusError, setPlanIdStatusError] = useState('');
  const [docType, setDocType] = useState('pan_card');
  const [file, setFile] = useState<File>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    setLoading(true);
    setPlanIdStatusLoading(true);
    setError('');
    try {
      const [result, docs, entitlements] = await Promise.allSettled([
        apiGet<{ profile: Profile }>('/v1/partner/profile'),
        apiGet<KycDocument[]>('/v1/files/kyc/mine'),
        apiGet<PartnerPlanIdEntitlementsResponse>('/v1/billing/plan-id-entitlements'),
      ]);
      if (result.status === 'rejected') throw result.reason;
      if (docs.status === 'rejected') throw docs.reason;
      setProfile(result.value.profile);
      setDocuments(docs.value);
      if (entitlements.status === 'fulfilled') {
        setPlanIdEntitlements(entitlements.value.items);
        setPlanIdStatusError('');
      } else {
        setPlanIdEntitlements([]);
        setPlanIdStatusError(
          entitlements.reason instanceof Error ? entitlements.reason.message : copy.planIdError,
        );
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally {
      setLoading(false);
      setPlanIdStatusLoading(false);
    }
  }

  async function refreshPlanIdStatus() {
    setPlanIdStatusLoading(true);
    setPlanIdStatusError('');
    try {
      const result = await apiGet<PartnerPlanIdEntitlementsResponse>(
        '/v1/billing/plan-id-entitlements',
      );
      setPlanIdEntitlements(result.items);
    } catch (cause) {
      setPlanIdStatusError(cause instanceof Error ? cause.message : copy.planIdError);
    } finally {
      setPlanIdStatusLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function saveBusiness(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await apiPatch<{ profile: Profile }>(
        '/v1/partner/profile',
        Object.fromEntries(form),
      );
      setProfile(result.profile);
      setNotice(copy.businessSaved);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally {
      setBusy(false);
    }
  }

  async function saveBank(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiPatch('/v1/partner/profile/bank', Object.fromEntries(form));
      formElement.reset();
      await refresh();
      setNotice(copy.bankSaved);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally {
      setBusy(false);
    }
  }

  async function toggleTwoFactor() {
    if (!profile) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiPost('/v1/partner/profile/2fa', { enabled: !profile.twoFactorEnabled });
      await refresh();
      setNotice(messages.partner.profile.twoFactorSaved);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const newPassword = String(form.get('newPassword') ?? '');
    if (newPassword !== form.get('confirmPassword')) {
      setError(messages.partner.profile.passwordMismatch);
      setNotice('');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiPost('/v1/auth/password/change', { newPassword });
      formElement.reset();
      setNotice(messages.partner.profile.passwordSaved);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : messages.partner.profile.passwordError);
    } finally {
      setBusy(false);
    }
  }

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || !file) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const form = new FormData();
      form.set('ownerType', 'partner');
      form.set('ownerId', profile.partnerId);
      form.set('docType', docType);
      form.set('file', file);
      await apiUpload('/v1/files/kyc', form);
      setFile(undefined);
      await refresh();
      setNotice(copy.uploadSaved);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'KYC upload failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="portal admin-page">
      <h1>{copy.title}</h1>
      {notice ? <p role="status">{notice}</p> : null}
      {error ? (
        <p className="error" role="alert">
          {error}{' '}
          <button className="text-button" type="button" onClick={() => void refresh()}>
            {copy.retry}
          </button>
        </p>
      ) : null}
      {loading ? <p role="status">{copy.loading}</p> : null}
      {!loading && !profile && !error ? <p>{messages.partner.profile.notMember}</p> : null}
      {profile ? (
        <>
          <section className="card">
            <h2>{copy.businessTitle}</h2>
            <dl className="detail-grid">
              <dt>{messages.partner.profile.partnerCode}</dt>
              <dd>{profile.code}</dd>
              <dt>{messages.partner.profile.tier}</dt>
              <dd>{profile.tier.replaceAll('_', ' ')}</dd>
              <dt>{messages.partner.profile.status}</dt>
              <dd>{profile.status.replaceAll('_', ' ')}</dd>
            </dl>
            <form className="form inline-form" onSubmit={saveBusiness}>
              <label className="field">
                <span>{copy.businessName}</span>
                <input
                  name="businessName"
                  defaultValue={profile.businessName}
                  minLength={2}
                  maxLength={120}
                  required
                />
              </label>
              <label className="field">
                <span>{copy.ownerName}</span>
                <input
                  name="ownerName"
                  defaultValue={profile.ownerName}
                  minLength={2}
                  maxLength={120}
                  required
                />
              </label>
              <label className="field">
                <span>{copy.email}</span>
                <input name="email" type="email" defaultValue={profile.email} required />
              </label>
              <label className="field">
                <span>{copy.mobile}</span>
                <input name="mobile" type="tel" defaultValue={profile.mobile} required />
              </label>
              <label className="field">
                <span>{copy.city}</span>
                <input name="city" defaultValue={profile.city} required />
              </label>
              <label className="field">
                <span>{copy.state}</span>
                <input name="state" defaultValue={profile.state} required />
              </label>
              <label className="field">
                <span>{copy.pin}</span>
                <input
                  name="pin"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  defaultValue={profile.pin}
                  required
                />
              </label>
              <label className="field">
                <span>{copy.gstin}</span>
                <input name="gstin" defaultValue={profile.gstin} maxLength={15} />
              </label>
              <button className="button" disabled={busy}>
                {busy ? copy.saving : copy.saveBusiness}
              </button>
            </form>
          </section>
          <section
            className="card plan-id-status-card"
            aria-labelledby="plan-id-status-title"
            aria-busy={planIdStatusLoading}
          >
            <div className="section-heading-row">
              <div>
                <h2 id="plan-id-status-title">{copy.planIdsTitle}</h2>
                <p className="muted">{copy.planIdsDescription}</p>
              </div>
              {planIdStatusError ? (
                <button
                  className="text-button"
                  type="button"
                  onClick={() => void refreshPlanIdStatus()}
                  disabled={planIdStatusLoading}
                >
                  {copy.planIdRetry}
                </button>
              ) : null}
            </div>
            {planIdStatusError ? (
              <p className="error" role="alert">
                {copy.planIdError}
              </p>
            ) : null}
            {planIdStatusLoading ? (
              <div className="plan-id-loading" role="status">
                <span>{copy.planIdLoading}</span>
                <div className="plan-id-loading-lines" aria-hidden="true">
                  <span className="table-skeleton-cell" />
                  <span className="table-skeleton-cell" />
                </div>
              </div>
            ) : null}
            {!planIdStatusLoading && !planIdStatusError && planIdEntitlements.length === 0 ? (
              <div className="empty-state">
                <strong>{copy.planIdEmptyTitle}</strong>
                <p>{copy.planIdEmpty}</p>
              </div>
            ) : null}
            {!planIdStatusLoading && !planIdStatusError && planIdEntitlements.length ? (
              <ul className="plan-id-status-list">
                {planIdEntitlements.map((entitlement, index) => (
                  <li key={`${entitlement.createdAt}-${index}`}>
                    <span className={`status-badge ${entitlement.status}`}>
                      {entitlement.status === 'awaiting_payment'
                        ? copy.planIdAwaitingPayment
                        : copy.planIdPolicyRequired}
                    </span>
                    <p>
                      {entitlement.quotaSnapshot === null
                        ? copy.planIdQuotaUnset
                        : copy.planIdQuotaSnapshot.replace(
                            '{count}',
                            String(entitlement.quotaSnapshot),
                          )}
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
          <section className="card">
            <h2>{copy.bankTitle}</h2>
            {profile.bank ? (
              <p>
                {profile.bank.accountHolder} · {profile.bank.accountNumber} · {profile.bank.ifsc}
              </p>
            ) : (
              <p>{copy.bankEmpty}</p>
            )}
            <form className="form inline-form" onSubmit={saveBank}>
              <label className="field">
                <span>{copy.accountHolder}</span>
                <input name="accountHolder" minLength={2} required />
              </label>
              <label className="field">
                <span>{copy.accountNumber}</span>
                <input
                  name="accountNumber"
                  inputMode="numeric"
                  minLength={9}
                  maxLength={18}
                  required
                />
              </label>
              <label className="field">
                <span>{copy.ifsc}</span>
                <input name="ifsc" minLength={11} maxLength={11} required />
              </label>
              <button className="button secondary" disabled={busy}>
                {copy.saveBank}
              </button>
            </form>
          </section>
          <section className="card">
            <h2>{copy.twoFactorTitle}</h2>
            <p>{profile.twoFactorEnabled ? copy.twoFactorEnabled : copy.twoFactorDisabled}</p>
            <p className="muted">{messages.partner.profile.twoFactorNote}</p>
            <button
              className="button secondary"
              type="button"
              disabled={busy}
              onClick={() => void toggleTwoFactor()}
            >
              {profile.twoFactorEnabled ? copy.disableTwoFactor : copy.enableTwoFactor}
            </button>
          </section>
          <section className="card">
            <h2>{copy.passwordTitle}</h2>
            <p className="muted">{messages.partner.profile.passwordNote}</p>
            <form className="form" onSubmit={changePassword}>
              <label className="field">
                <span>{copy.newPassword}</span>
                <input name="newPassword" type="password" minLength={12} required />
              </label>
              <label className="field">
                <span>{copy.confirmPassword}</span>
                <input name="confirmPassword" type="password" minLength={12} required />
              </label>
              <button className="button secondary" disabled={busy}>
                {copy.passwordTitle}
              </button>
            </form>
          </section>
          <section className="card">
            <h2>{copy.uploadTitle}</h2>
            <p>{copy.uploadDescription}</p>
            <form className="form" onSubmit={upload}>
              <label className="field">
                <span>{messages.partner.profile.documentType}</span>
                <select value={docType} onChange={(event) => setDocType(event.target.value)}>
                  <option value="pan_card">{messages.partner.profile.documentTypes.pan}</option>
                  <option value="gst_certificate">
                    {messages.partner.profile.documentTypes.gst}
                  </option>
                  <option value="identity_proof">
                    {messages.partner.profile.documentTypes.identity}
                  </option>
                  <option value="address_proof">
                    {messages.partner.profile.documentTypes.address}
                  </option>
                  <option value="bank_proof">{messages.partner.profile.documentTypes.bank}</option>
                </select>
              </label>
              <label className="field">
                <span>{messages.partner.profile.file}</span>
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png"
                  onChange={(event) => setFile(event.target.files?.[0])}
                  required
                />
              </label>
              <button className="button" disabled={!file || busy}>
                {busy ? copy.uploading : copy.upload}
              </button>
            </form>
          </section>
          <section className="card">
            <h2>{copy.documentsTitle}</h2>
            {documents.length ? (
              <ul>
                {documents.map((doc) => (
                  <li key={doc.id}>
                    {doc.docType.replaceAll('_', ' ')} · {doc.contentType} ·{' '}
                    {Math.ceil(doc.sizeBytes / 1024)} KB · {doc.status} ·{' '}
                    <a href={`/api/v1/files/kyc/${doc.id}`} target="_blank" rel="noreferrer">
                      {copy.viewAudited}
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{copy.documentsEmpty}</p>
            )}
          </section>
        </>
      ) : null}
    </main>
  );
}
