'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Money } from '@franchise-crm/shared';
import { apiGet } from '../lib/api-client';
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
};

function formatMoney(paise: number): string {
  const value = BigInt(Money.fromPaise(paise).paise);
  const rupees = value / 100n;
  const remainder = String(value % 100n).padStart(2, '0');
  return `₹${new Intl.NumberFormat('en-IN').format(Number(rupees))}.${remainder}`;
}

export function PublicPlans() {
  const copy = messages.publicSite.plans;
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await apiGet<{ items: Plan[] }>('/v1/plans');
      setPlans(result.items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally {
      setLoading(false);
    }
  }, [copy.error]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <>
      {loading ? <p role="status">{copy.loading}</p> : null}
      {error ? (
        <div className="inline-alert" role="alert">
          <p>{error}</p>
          <button className="button secondary small" type="button" onClick={() => void refresh()}>
            {copy.retry}
          </button>
        </div>
      ) : null}
      {!loading && !error && plans.length === 0 ? <p>{copy.empty}</p> : null}
      <div className="plan-grid">
        {plans.map((plan, index) => {
          const featured = plan.tier === 'distributor';
          return (
            <article className={`plan-card${featured ? ' plan-card-featured' : ''}`} key={plan.id}>
              <span className="plan-number">{String(index + 1).padStart(2, '0')}</span>
              {featured ? <span className="plan-tag">Network builder</span> : null}
              <h2>{plan.name}</h2>
              <p>{plan.description}</p>
              <div className="plan-divider" />
              <p className="plan-detail">
                <span className="check-mark" aria-hidden="true">
                  ✓
                </span>
                <span>
                  {copy.sampleBand}: {formatMoney(plan.minPricePaise)}–
                  {formatMoney(plan.maxPricePaise)}
                </span>
              </p>
              <p className="plan-detail">
                <span className="check-mark" aria-hidden="true">
                  ✓
                </span>
                <span>
                  {copy.idQuota}: {plan.idQuota}
                </span>
              </p>
              <p className="plan-id-policy-note">{copy.idQuotaPolicyPending}</p>
              <Link
                className={featured ? 'button' : 'button secondary'}
                href={`/apply?tier=${plan.tier}`}
              >
                {copy.applyAction}
                <span aria-hidden="true">↗</span>
              </Link>
            </article>
          );
        })}
      </div>
      <p className="plan-note">
        <span aria-hidden="true">ⓘ</span>
        {copy.note}
      </p>
    </>
  );
}
