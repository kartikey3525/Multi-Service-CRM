import Link from 'next/link';
import messages from '../messages/en.json';

type LegalPageKind = 'terms' | 'privacy' | 'refunds';
const titles: Record<LegalPageKind, string> = {
  terms: messages.publicSite.legal.termsTitle,
  privacy: messages.publicSite.legal.privacyTitle,
  refunds: messages.publicSite.legal.refundsTitle,
};

export function PublicLegalPage({ kind }: { kind: LegalPageKind }) {
  return (
    <main className="portal public-status-page">
      <section className="card">
        <p className="eyebrow">{messages.shell.publicSite}</p>
        <h1>{titles[kind]}</h1>
        <p className="empty-state" role="note">
          {messages.publicSite.legal.pending}
        </p>
        <p>{messages.publicSite.legal.contact}</p>
        <Link className="text-button" href="/">
          {messages.publicSite.legal.back}
        </Link>
      </section>
    </main>
  );
}
