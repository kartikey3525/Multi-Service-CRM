import { PageHeading } from '../../../components/app-shell';
import { PublicServices } from '../../../components/public-services';
import messages from '../../../messages/en.json';

export default function ServicesPage() {
  const copy = messages.publicSite.services;
  return (
    <main className="portal public-page">
      <PageHeading
        breadcrumb={[messages.shell.home, copy.eyebrow]}
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
      />
      <PublicServices />
      <section className="public-cta">
        <div>
          <p className="eyebrow">{copy.eyebrow}</p>
          <h2>{copy.ctaTitle}</h2>
          <p>{copy.ctaText}</p>
        </div>
        <a className="button" href="/apply">
          {copy.ctaAction}
          <span aria-hidden="true">↗</span>
        </a>
      </section>
    </main>
  );
}
