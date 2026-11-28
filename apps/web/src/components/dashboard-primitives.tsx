import type { ReactNode } from 'react';

export function DashboardMetrics({
  label,
  columns,
  loadingLabel,
  loading = false,
  children,
}: {
  label: string;
  columns: 3 | 5;
  loadingLabel: string;
  loading?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="dashboard-metrics" aria-label={label} aria-busy={loading}>
      {loading ? (
        <>
          <span className="sr-only" role="status">
            {loadingLabel}
          </span>
          <div className="dashboard-skeleton-grid" aria-hidden="true">
            {Array.from({ length: columns }, (_, item) => (
              <div className="dashboard-skeleton-card" key={item} />
            ))}
          </div>
        </>
      ) : (
        children
      )}
    </section>
  );
}

export function MetricCard({
  label,
  value,
  detail,
  href,
}: {
  label: string;
  value: ReactNode;
  detail: ReactNode;
  href?: string;
}) {
  const content = (
    <>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </>
  );
  return href ? (
    <a className="card dashboard-metric-card" href={href}>
      {content}
      <span className="dashboard-metric-arrow" aria-hidden="true">
        →
      </span>
    </a>
  ) : (
    <article className="card dashboard-metric-card">{content}</article>
  );
}

export function DashboardSection({
  title,
  description,
  href,
  action,
  children,
}: {
  title: string;
  description?: string;
  href: string;
  action: string;
  children: ReactNode;
}) {
  return (
    <section className="card dashboard-section">
      <div className="section-heading">
        <div>
          <h2>{title}</h2>
          {description ? <p>{description}</p> : null}
        </div>
        <a className="text-button" href={href}>
          {action} <span aria-hidden="true">→</span>
        </a>
      </div>
      {children}
    </section>
  );
}
