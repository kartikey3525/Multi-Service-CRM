import { notFound } from 'next/navigation';

export default async function PublicStatusTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  // Legacy bearer-in-path links are retired. Do not resolve, log, or reflect
  // the token; the supported flow is the fragment-based /status page.
  void params;
  notFound();
}
