'use client';

import { useCallback, useEffect, useState } from 'react';
import { Money } from '@franchise-crm/shared';
import { apiGet, apiPost } from '../lib/api-client';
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
      <OrderDetailPanel orderId={orderId} role="partner" backHref="/partner/orders" />
    </main>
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
