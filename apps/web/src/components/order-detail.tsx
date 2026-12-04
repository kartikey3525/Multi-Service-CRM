'use client';

import { useCallback, useEffect, useState } from 'react';
import { Money } from '@franchise-crm/shared';
import type {
  PartnerOrderDetailResponse,
  PartnerOrderStatusLinkRevocation,
} from '@franchise-crm/shared';
import { apiGet, apiPost } from '../lib/api-client';
import { isDemoMode } from '../lib/demo-mode';
import messages from '../messages/en.json';
import { PageHeading } from './app-shell';

type Order = {
  _id: string;
  orderNumber: string;
  customerName: string;
  serviceName?: string;
  serviceId: string;
  partnerId: string;
  status: string;
  amountPaise: number;
  gstPaise: number;
  totalPaise: number;
  createdAt: string;
  updatedAt: string;
};
type OrderEvent = {
  _id: string;
  fromStatus: string | null;
  toStatus: string;
  note: string;
  createdAt: string;
};
type OrderDocument = {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  visibility: 'private';
  createdAt: string;
};
type Detail = { order: Order; events: OrderEvent[]; documents: OrderDocument[] };
type DetailRole = 'partner' | 'admin';

const money = (paise: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(
    Money.fromPaise(paise).paise / 100,
  );
const date = (value: string) => new Date(value).toLocaleString('en-IN');
const statusLabel = (value: string) => value.replaceAll('_', ' ');

export function PartnerOrderDetail({ orderId }: { orderId: string }) {
  return (
    <main className="portal">
      <PageHeading
        eyebrow={messages.partner.orders.detailEyebrow}
        title={messages.partner.orders.detailTitle}
        description={messages.partner.orders.detailDescription}
        breadcrumb={[messages.shell.partnerWorkspace, messages.partner.orders.label]}
      />
      {isDemoMode() ? (
        <OrderDetailPanel orderId={orderId} role="partner" backHref="/partner/orders" />
      ) : (
        <PartnerDraftOrderDetail orderId={orderId} />
      )}
    </main>
  );
}

export function AdminDraftOrderDetail({
  orderId,
  backHref,
}: {
  orderId: string;
  backHref: string;
}) {
  const [detail, setDetail] = useState<PartnerOrderDetailResponse>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    setDetail(undefined);
    try {
      setDetail(
        await apiGet<PartnerOrderDetailResponse>(`/v1/admin/orders/${encodeURIComponent(orderId)}`),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : messages.partner.orders.detailLoadError);
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <section className="card order-detail-panel" aria-label="Order details">
      {loading ? <p role="status">{messages.partner.orders.loading}</p> : null}
      {error ? (
        <div className="empty-state">
          <p className="error" role="alert">
            {error}
          </p>
          <button className="button secondary" type="button" onClick={() => void refresh()}>
            {messages.partner.orders.detailRetry}
          </button>
          <a className="text-button" href={backHref}>
            {messages.partner.orders.backToList}
          </a>
        </div>
      ) : null}
      {!loading && !error && detail ? (
        <>
          <div className="section-heading">
            <div>
              <p className="eyebrow">{detail.order.id}</p>
              <h2>{detail.order.customer.name}</h2>
            </div>
            <span className={`status-badge ${detail.order.status}`}>
              {statusLabel(detail.order.status)}
            </span>
          </div>
          <dl className="order-detail-summary">
            <div>
              <dt>{messages.partner.orders.service}</dt>
              <dd>{detail.order.serviceSnapshot.name}</dd>
            </div>
            <div>
              <dt>{messages.partner.orders.created}</dt>
              <dd>{date(detail.order.createdAt)}</dd>
            </div>
            {detail.order.customer.email ? (
              <div>
                <dt>{messages.partner.orders.email}</dt>
                <dd>{detail.order.customer.email}</dd>
              </div>
            ) : null}
            {detail.order.customer.mobile ? (
              <div>
                <dt>{messages.partner.orders.mobile}</dt>
                <dd>{detail.order.customer.mobile}</dd>
              </div>
            ) : null}
          </dl>
          <p className="muted">{messages.partner.orders.priceUnavailable}</p>
          <section className="order-detail-section">
            <h3>{messages.partner.orders.formAnswers}</h3>
            {Object.keys(detail.order.formSnapshot.answers).length ? (
              <dl className="order-detail-summary">
                {Object.entries(detail.order.formSnapshot.answers).map(([key, value]) => {
                  const field = detail.order.formSnapshot.fields.find(
                    (candidate) =>
                      candidate &&
                      typeof candidate === 'object' &&
                      'key' in candidate &&
                      candidate.key === key,
                  );
                  const label =
                    field && typeof field === 'object' && 'label' in field
                      ? String(field.label)
                      : key;
                  return (
                    <div key={key}>
                      <dt>{label}</dt>
                      <dd>{String(value)}</dd>
                    </div>
                  );
                })}
              </dl>
            ) : (
              <p className="muted">{messages.partner.orders.noFormAnswers}</p>
            )}
          </section>
          <section className="order-detail-section">
            <h3>{messages.partner.orders.timeline}</h3>
            {detail.events.length ? (
              <ol className="order-timeline">
                {detail.events.map((event, index) => (
                  <li key={`${event.event}-${event.createdAt}-${index}`}>
                    <span className={`status-badge ${event.event}`}>
                      {statusLabel(event.event)}
                    </span>
                    <time dateTime={event.createdAt}>{date(event.createdAt)}</time>
                    {event.reason ? <p>{event.reason}</p> : null}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted">{messages.partner.orders.noTimeline}</p>
            )}
          </section>
          <a className="text-button" href={backHref}>
            {messages.partner.orders.backToList}
          </a>
        </>
      ) : null}
    </section>
  );
}

function PartnerDraftOrderDetail({ orderId }: { orderId: string }) {
  const [detail, setDetail] = useState<PartnerOrderDetailResponse>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [issuingStatusLink, setIssuingStatusLink] = useState(false);
  const [revokingStatusLink, setRevokingStatusLink] = useState(false);
  const [statusLinkRevoked, setStatusLinkRevoked] = useState(false);
  const [statusLink, setStatusLink] = useState<{ href: string; expiresAt: string }>();
  const [statusLinkError, setStatusLinkError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    setDetail(undefined);
    try {
      setDetail(
        await apiGet<PartnerOrderDetailResponse>(
          `/v1/partner/orders/${encodeURIComponent(orderId)}`,
        ),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : messages.partner.orders.detailLoadError);
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function issueStatusLink() {
    setIssuingStatusLink(true);
    setStatusLinkRevoked(false);
    setStatusLinkError('');
    setStatusLink(undefined);
    try {
      const issued = await apiPost<{ token: string; expiresAt: string }>(
        `/v1/partner/orders/${encodeURIComponent(orderId)}/status-link`,
        {},
      );
      setStatusLink({
        href: `${window.location.origin}/status#${encodeURIComponent(issued.token)}`,
        expiresAt: issued.expiresAt,
      });
    } catch (cause) {
      setStatusLinkError(
        cause instanceof Error ? cause.message : messages.partner.orders.statusLinkError,
      );
    } finally {
      setIssuingStatusLink(false);
    }
  }

  async function revokeStatusLink() {
    setRevokingStatusLink(true);
    setStatusLinkRevoked(false);
    setStatusLinkError('');
    try {
      await apiPost<PartnerOrderStatusLinkRevocation>(
        `/v1/partner/orders/${encodeURIComponent(orderId)}/status-link/revoke`,
        {},
      );
      setStatusLink(undefined);
      setStatusLinkRevoked(true);
    } catch (cause) {
      setStatusLinkError(
        cause instanceof Error ? cause.message : messages.partner.orders.revokeStatusLinkError,
      );
    } finally {
      setRevokingStatusLink(false);
    }
  }

  return (
    <section className="card order-detail-panel" aria-label={messages.partner.orders.detailTitle}>
      {loading ? <p role="status">{messages.partner.orders.loading}</p> : null}
      {error ? (
        <div className="empty-state">
          <p className="error" role="alert">
            {error}
          </p>
          <button className="button secondary" type="button" onClick={() => void refresh()}>
            {messages.partner.orders.detailRetry}
          </button>
          <a className="text-button" href="/partner/orders">
            {messages.partner.orders.backToList}
          </a>
        </div>
      ) : null}
      {!loading && !error && detail ? (
        <>
          <div className="section-heading">
            <div>
              <p className="eyebrow">{detail.order.serviceSnapshot.key}</p>
              <h2>{detail.order.customer.name}</h2>
            </div>
            <span className={`status-badge ${detail.order.status}`}>
              {statusLabel(detail.order.status)}
            </span>
          </div>

          <section className="order-detail-section" aria-label={messages.partner.orders.snapshot}>
            <h3>{messages.partner.orders.snapshot}</h3>
            <dl className="order-detail-summary">
              <div>
                <dt>{messages.partner.orders.service}</dt>
                <dd>{detail.order.serviceSnapshot.name}</dd>
              </div>
              <div>
                <dt>{messages.partner.orders.created}</dt>
                <dd>{date(detail.order.createdAt)}</dd>
              </div>
              {detail.order.customer.email ? (
                <div>
                  <dt>{messages.partner.orders.email}</dt>
                  <dd>{detail.order.customer.email}</dd>
                </div>
              ) : null}
              {detail.order.customer.mobile ? (
                <div>
                  <dt>{messages.partner.orders.mobile}</dt>
                  <dd>{detail.order.customer.mobile}</dd>
                </div>
              ) : null}
            </dl>
            <p className="muted">{messages.partner.orders.priceUnavailable}</p>
          </section>

          <section
            className="order-detail-section"
            aria-label={messages.partner.orders.formAnswers}
          >
            <h3>{messages.partner.orders.formAnswers}</h3>
            {Object.keys(detail.order.formSnapshot.answers).length ? (
              <dl className="order-detail-summary">
                {Object.entries(detail.order.formSnapshot.answers).map(([key, value]) => {
                  const field = detail.order.formSnapshot.fields.find(
                    (candidate) =>
                      candidate &&
                      typeof candidate === 'object' &&
                      'key' in candidate &&
                      candidate.key === key,
                  );
                  const label =
                    field && typeof field === 'object' && 'label' in field
                      ? String(field.label)
                      : key;
                  return (
                    <div key={key}>
                      <dt>{label}</dt>
                      <dd>{String(value)}</dd>
                    </div>
                  );
                })}
              </dl>
            ) : (
              <p className="muted">{messages.partner.orders.noFormAnswers}</p>
            )}
          </section>

          <section className="order-detail-section" aria-label={messages.partner.orders.timeline}>
            <h3>{messages.partner.orders.timeline}</h3>
            {detail.events.length ? (
              <ol className="order-timeline">
                {detail.events.map((event, index) => (
                  <li key={`${event.event}-${event.createdAt}-${index}`}>
                    <span className={`status-badge ${event.event}`}>
                      {event.event === 'draft_created'
                        ? messages.partner.orders.draftCreatedEvent
                        : event.event === 'draft_submitted'
                          ? messages.partner.orders.draftSubmittedEvent
                          : event.event === 'order_assigned'
                            ? messages.partner.orders.orderAssignedEvent
                            : event.event === 'order_started'
                              ? messages.partner.orders.orderStartedEvent
                              : messages.partner.orders.draftCancelledEvent}
                    </span>
                    <time dateTime={event.createdAt}>{date(event.createdAt)}</time>
                    {event.reason ? <p>{event.reason}</p> : null}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted">{messages.partner.orders.noTimeline}</p>
            )}
          </section>
          <section
            className="order-detail-section"
            aria-label={messages.partner.orders.statusLinkTitle}
          >
            <h3>{messages.partner.orders.statusLinkTitle}</h3>
            <p className="muted">{messages.partner.orders.statusLinkDescription}</p>
            <button
              className="button secondary"
              type="button"
              disabled={issuingStatusLink || revokingStatusLink}
              onClick={() => void issueStatusLink()}
            >
              {issuingStatusLink
                ? messages.partner.orders.issuingStatusLink
                : messages.partner.orders.issueStatusLink}
            </button>
            <button
              className="button secondary"
              type="button"
              disabled={issuingStatusLink || revokingStatusLink}
              onClick={() => void revokeStatusLink()}
            >
              {revokingStatusLink
                ? messages.partner.orders.revokingStatusLink
                : messages.partner.orders.revokeStatusLink}
            </button>
            {statusLinkRevoked ? (
              <p role="status">{messages.partner.orders.statusLinkRevoked}</p>
            ) : null}
            {statusLinkError ? (
              <p className="error" role="alert">
                {statusLinkError}
              </p>
            ) : null}
            {statusLink ? (
              <p role="status">
                {messages.partner.orders.statusLinkIssued}{' '}
                <a href={statusLink.href} target="_blank" rel="noreferrer">
                  {messages.partner.orders.openStatusLink}
                </a>{' '}
                {messages.partner.orders.statusLinkExpires} {date(statusLink.expiresAt)}
              </p>
            ) : null}
          </section>
          <a className="text-button" href="/partner/orders">
            {messages.partner.orders.backToList}
          </a>
        </>
      ) : null}
    </section>
  );
}

export function OrderDetailPanel({
  orderId,
  role,
  backHref,
}: {
  orderId: string;
  role: DetailRole;
  backHref: string;
}) {
  const [detail, setDetail] = useState<Detail>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await apiGet<Detail>(`/v1/orders/${encodeURIComponent(orderId)}`);
      setDetail(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : messages.partner.orders.detailLoadError);
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function respondToQuery(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiPost(`/v1/orders/${encodeURIComponent(orderId)}/query`, {
        response: form.get('response'),
      });
      formElement.reset();
      await refresh();
      setNotice(messages.partner.orders.querySent);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : messages.partner.orders.queryError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card order-detail-panel" aria-label={messages.partner.orders.detailTitle}>
      {notice ? <p role="status">{notice}</p> : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {loading ? <p role="status">{messages.partner.orders.loading}</p> : null}
      {!loading && !detail ? (
        <div className="empty-state">
          <strong>{messages.partner.orders.unavailableTitle}</strong>
          <p>{messages.partner.orders.unavailableDescription}</p>
          <a className="button secondary" href={backHref}>
            {messages.partner.orders.backToList}
          </a>
        </div>
      ) : null}
      {detail ? (
        <>
          {role === 'admin' ? <h2>{messages.partner.orders.detailTitle}</h2> : null}
          <div className="section-heading">
            <div>
              <p className="eyebrow">{detail.order.orderNumber}</p>
              <h2>{detail.order.customerName}</h2>
            </div>
            <span className={`status-badge ${detail.order.status}`}>
              {statusLabel(detail.order.status)}
            </span>
          </div>
          <dl className="order-detail-summary">
            <div>
              <dt>{messages.partner.orders.service}</dt>
              <dd>{detail.order.serviceName ?? detail.order.serviceId}</dd>
            </div>
            {role === 'admin' ? (
              <div>
                <dt>{messages.partner.orders.partner}</dt>
                <dd>{detail.order.partnerId}</dd>
              </div>
            ) : null}
            <div>
              <dt>{messages.partner.orders.amount}</dt>
              <dd>{money(detail.order.amountPaise)}</dd>
            </div>
            <div>
              <dt>{messages.partner.orders.gst}</dt>
              <dd>{money(detail.order.gstPaise)}</dd>
            </div>
            <div>
              <dt>{messages.partner.orders.total}</dt>
              <dd>{money(detail.order.totalPaise)}</dd>
            </div>
            <div>
              <dt>{messages.partner.orders.created}</dt>
              <dd>{date(detail.order.createdAt)}</dd>
            </div>
          </dl>

          <section className="order-detail-section" aria-label={messages.partner.orders.timeline}>
            <h3>{messages.partner.orders.timeline}</h3>
            {detail.events.length ? (
              <ol className="order-timeline">
                {detail.events.map((event) => (
                  <li key={event._id}>
                    <span className={`status-badge ${event.toStatus}`}>
                      {statusLabel(event.toStatus)}
                    </span>
                    <time dateTime={event.createdAt}>{date(event.createdAt)}</time>
                    <p>{event.note}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted">{messages.partner.orders.noTimeline}</p>
            )}
          </section>

          <section className="order-detail-section" aria-label={messages.partner.orders.documents}>
            <h3>{messages.partner.orders.documents}</h3>
            {detail.documents.length ? (
              <ul className="order-document-list">
                {detail.documents.map((document) => (
                  <li key={document.id}>
                    <strong>{document.name}</strong>
                    <span>{document.contentType}</span>
                    <span>{Math.ceil(document.sizeBytes / 1024)} KB</span>
                    <span className="status-badge">{messages.partner.orders.privateDocument}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">{messages.partner.orders.noDocuments}</p>
            )}
            <p className="muted">{messages.partner.orders.privateDocumentsNote}</p>
          </section>

          {role === 'partner' && detail.order.status === 'query' ? (
            <section className="order-detail-section">
              <h3>{messages.partner.orders.queryTitle}</h3>
              <form className="form" onSubmit={respondToQuery}>
                <label className="field">
                  <span>{messages.partner.orders.queryLabel}</span>
                  <textarea name="response" maxLength={2000} required />
                </label>
                <button className="button" disabled={busy}>
                  {busy ? messages.partner.orders.sending : messages.partner.orders.sendResponse}
                </button>
              </form>
            </section>
          ) : null}
          <a className="text-button" href={backHref}>
            {messages.partner.orders.backToList}
          </a>
        </>
      ) : null}
    </section>
  );
}
