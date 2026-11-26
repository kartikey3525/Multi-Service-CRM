import { PageHeading } from '../../../components/app-shell';
import { PublicPlans } from '../../../components/public-plans';
import messages from '../../../messages/en.json';

export default function PlansPage() {
  const copy = messages.publicSite.plans;
  return (
    <main className="portal public-page plans-page">
      <PageHeading
        breadcrumb={[messages.shell.home, copy.eyebrow]}
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
      />
      <PublicPlans />
    </main>
  );
}
