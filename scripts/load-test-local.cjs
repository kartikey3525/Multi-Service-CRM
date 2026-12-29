const paths = ['/', '/api/health', '/api/health/metrics', '/api/v1/public/territories'];
const concurrency = Number(process.env.LOAD_CONCURRENCY ?? 20);
const rounds = Number(process.env.LOAD_ROUNDS ?? 5);
const baseUrl = process.env.LOAD_BASE_URL ?? 'http://proxy';

if (!Number.isSafeInteger(concurrency) || concurrency < 1)
  throw new Error('Invalid LOAD_CONCURRENCY.');
if (!Number.isSafeInteger(rounds) || rounds < 1) throw new Error('Invalid LOAD_ROUNDS.');

async function one(path) {
  const started = process.hrtime.bigint();
  try {
    const response = await fetch(new URL(path, baseUrl));
    await response.arrayBuffer();
    return {
      ms: Number(process.hrtime.bigint() - started) / 1e6,
      ok: response.status < 500,
      status: response.status,
    };
  } catch (error) {
    return {
      ms: Number(process.hrtime.bigint() - started) / 1e6,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function main() {
  const jobs = Array.from({ length: concurrency }, () =>
    Promise.all(
      Array.from({ length: rounds }, async (_, index) => one(paths[index % paths.length])),
    ),
  );
  const results = (await Promise.all(jobs)).flat();
  const times = results.map((result) => result.ms).sort((a, b) => a - b);
  const p95 = times[Math.min(times.length - 1, Math.ceil(times.length * 0.95) - 1)] ?? 0;
  const errors = results.filter((result) => !result.ok).length;
  const statusCounts = Object.fromEntries(
    [...new Set(results.map((result) => result.status ?? 'network_error'))].map((status) => [
      status,
      results.filter((result) => (result.status ?? 'network_error') === status).length,
    ]),
  );
  const report = {
    concurrency,
    rounds,
    requests: results.length,
    p95Ms: Math.round(p95 * 100) / 100,
    errorRate: results.length ? errors / results.length : 0,
    statusCounts,
  };
  console.log(JSON.stringify(report));
  if (errors) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
