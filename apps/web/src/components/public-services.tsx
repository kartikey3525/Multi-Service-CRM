'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { apiGet } from '../lib/api-client';
import messages from '../messages/en.json';

type Service = {
  _id: string;
  name: string;
  category: string;
  basePricePaise: number;
  gstRateBps: number;
  priceConfigured?: boolean;
  requiredDocuments?: string[];
  turnaroundHours?: number;
};

function priceLabel(pricePaise: number): string {
  const rupees = Math.floor(pricePaise / 100).toLocaleString('en-IN');
  const paise = String(pricePaise % 100).padStart(2, '0');
  return `₹${rupees}.${paise}`;
}

export function PublicServices() {
  const copy = messages.publicSite.services;
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await apiGet<{ items: Service[] }>('/v1/services');
      setServices(result.items);
    } catch {
      setError(copy.error);
    } finally {
      setLoading(false);
    }
  }, [copy.error]);
  useEffect(() => void refresh(), [refresh]);

  if (loading) return <p role="status">{copy.loading}</p>;
  if (error)
    return (
      <div className="service-state" role="alert">
        <p>{error}</p>
        <button className="button button-secondary" onClick={() => void refresh()}>
          {copy.retry}
        </button>
      </div>
    );
  if (!services.length) return <p className="empty-state">{copy.empty}</p>;

  const groups = [...new Set(services.map((service) => service.category))];
  return (
    <div className="public-service-catalogue">
      {groups.map((category) => (
        <section
          className="catalogue-group"
          key={category}
          aria-labelledby={`services-${category}`}
        >
          <h2 id={`services-${category}`}>{category}</h2>
          <div className="service-grid">
            {services
              .filter((service) => service.category === category)
              .map((service, index) => (
                <article className="service-card" key={service._id}>
                  <span className={`service-icon service-icon-${index % 4}`} aria-hidden="true">
                    {['₹', '↗', '▤', '◎'][index % 4]}
                  </span>
                  <p className="service-overline">{category}</p>
                  <h3>{service.name}</h3>
                  <p className="service-price">
                    {copy.priceLabel}: <strong>{priceLabel(service.basePricePaise)}</strong>
                  </p>
                  <p>{copy.serviceLink}</p>
                  <ul className="service-meta">
                    <li>
                      {copy.requiredDocuments}:{' '}
                      {service.requiredDocuments?.join(', ') || copy.noneSpecified}
                    </li>
                    <li>
                      {copy.turnaround}: {service.turnaroundHours ?? 24} {copy.hours}
                    </li>
                  </ul>
                  <Link className="service-action" href="/apply">
                    {copy.ctaAction} <span aria-hidden="true">↗</span>
                  </Link>
                </article>
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}
