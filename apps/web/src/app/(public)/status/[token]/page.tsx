import { Suspense } from 'react';
import { PublicOrderStatus } from '../../../../components/public-status';
import messages from '../../../../messages/en.json';

export const metadata = { referrer: 'no-referrer' as const };

export default async function PublicStatusTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return (
    <Suspense
      fallback={
        <main className="portal public-status-page">
          <section className="card">
            <h1>{messages.auth.orderStatusTitle}</h1>
            <p role="status">{messages.auth.loading}</p>
          </section>
        </main>
      }
    >
      <PublicOrderStatus initialToken={token} />
    </Suspense>
  );
}
