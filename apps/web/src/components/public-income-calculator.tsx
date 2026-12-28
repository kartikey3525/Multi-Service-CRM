'use client';

import { useCallback, useEffect, useState } from 'react';
import { Money } from '@franchise-crm/shared';
import { apiGet } from '../lib/api-client';
import messages from '../messages/en.json';

type Tier = 'retailer' | 'distributor' | 'master_distributor';
type CalculatorRates = Record<Tier, number>;
type CalculatorResponse = { rates: CalculatorRates; disclaimer?: string };
type Estimate = {
  orderCount: number;
  averageOrderValuePaise: number;
  totalPaise: number;
  rateBps: number;
};
const copy = messages.publicSite.incomeCalculator;
const currency = (paise: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);
const percent = (basisPoints: number) =>
  `${Math.floor(basisPoints / 100)}.${String(basisPoints % 100).padStart(2, '0')}%`;

export function PublicIncomeCalculator() {
  const [rates, setRates] = useState<CalculatorRates>();
  const [disclaimer, setDisclaimer] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [estimate, setEstimate] = useState<Estimate>();

  const loadRates = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await apiGet<CalculatorResponse>('/v1/public/income-calculator');
      if (
        !response.rates ||
        !['retailer', 'distributor', 'master_distributor'].every((tier) =>
          Number.isSafeInteger(response.rates[tier as Tier]),
        )
      )
        throw new Error(copy.error);
      setRates(response.rates);
      setDisclaimer(response.disclaimer?.trim() || copy.estimateOnly);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRates();
  }, [loadRates]);

  function calculate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEstimate(undefined);
    setError('');
    const form = new FormData(event.currentTarget);
    const tier = String(form.get('tier')) as Tier;
    const orderCount = Number(String(form.get('orders') ?? ''));
    try {
      const averageOrderValuePaise = Money.fromRupeesString(
        String(form.get('averageOrderValue') ?? ''),
      ).paise;
      if (
        !rates ||
        !Object.hasOwn(rates, tier) ||
        !Number.isSafeInteger(orderCount) ||
        orderCount < 0 ||
        orderCount > 100_000 ||
        averageOrderValuePaise < 0
      )
        throw new RangeError(copy.invalid);
      const perOrderPaise = Money.fromPaise(averageOrderValuePaise).percent(rates[tier]).paise;
      const totalPaise = perOrderPaise * orderCount;
      Money.fromPaise(totalPaise);
      setEstimate({ orderCount, averageOrderValuePaise, totalPaise, rateBps: rates[tier] });
    } catch {
      setError(copy.invalid);
    }
  }

  return (
    <main className="portal public-status-page">
      <section className="card">
        <p className="eyebrow">{messages.shell.partnerWorkspace}</p>
        <h1>{copy.title}</h1>
        <p className="muted">{copy.description}</p>
        {loading ? <p role="status">{copy.loading}</p> : null}
        {error ? (
          <p role="alert" className="error">
            {error}{' '}
            <button className="text-button" type="button" onClick={() => void loadRates()}>
              {copy.retry}
            </button>
          </p>
        ) : null}
        {rates ? (
          <>
            <form className="form" onSubmit={calculate}>
              <label className="field">
                <span>{copy.tier}</span>
                <select name="tier" defaultValue="retailer">
                  <option value="retailer">{copy.tiers.retailer}</option>
                  <option value="distributor">{copy.tiers.distributor}</option>
                  <option value="master_distributor">{copy.tiers.master_distributor}</option>
                </select>
              </label>
              <label className="field">
                <span>{copy.completedOrders}</span>
                <input
                  name="orders"
                  type="number"
                  min="0"
                  max="100000"
                  step="1"
                  defaultValue="10"
                  required
                />
              </label>
              <label className="field">
                <span>{copy.averageOrderValue}</span>
                <input
                  name="averageOrderValue"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue="10000.00"
                  required
                />
              </label>
              <button className="button" type="submit">
                {copy.calculate}
              </button>
            </form>
            {estimate ? (
              <section className="status-result" aria-label={copy.resultTitle} aria-live="polite">
                <h2>{copy.resultTitle}</h2>
                <p>{copy.monthly}</p>
                <strong className="calculator-result">{currency(estimate.totalPaise)}</strong>
                <p>
                  {copy.calculation
                    .replace('{orders}', String(estimate.orderCount))
                    .replace('{amount}', currency(estimate.averageOrderValuePaise))}
                </p>
                <p>
                  {copy.rate}: {percent(estimate.rateBps)}
                </p>
                <p className="muted">{disclaimer || copy.estimateOnly}</p>
              </section>
            ) : (
              <p className="empty-state">{copy.empty}</p>
            )}
          </>
        ) : null}
      </section>
    </main>
  );
}
