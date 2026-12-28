'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiGet } from '../lib/api-client';
import messages from '../messages/en.json';

type LegalPageKind = 'terms' | 'privacy' | 'refunds';
const titles: Record<LegalPageKind, string> = {
  terms: messages.publicSite.legal.termsTitle,
  privacy: messages.publicSite.legal.privacyTitle,
  refunds: messages.publicSite.legal.refundsTitle,
};

export function PublicLegalPage({ kind }: { kind: LegalPageKind }) {
  const [content, setContent] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    void apiGet<{ legalPages: Record<LegalPageKind, string> }>('/v1/public/site')
      .then((response) => setContent(response.legalPages[kind] ?? ''))
      .catch((cause: unknown) =>
        setError(cause instanceof Error ? cause.message : 'Unable to load this page.'),
      );
  }, [kind]);
  return (
    <main className="portal public-status-page">
      <section className="card">
        <p className="eyebrow">{messages.shell.publicSite}</p>
        <h1>{titles[kind]}</h1>
        {error ? (
          <p className="empty-state" role="alert">
            {error}
          </p>
        ) : null}
        <p className={content ? undefined : 'empty-state'} role="note">
          {content || messages.publicSite.legal.pending}
        </p>
        <p>{messages.publicSite.legal.contact}</p>
        <Link className="text-button" href="/">
          {messages.publicSite.legal.back}
        </Link>
      </section>
    </main>
  );
}
