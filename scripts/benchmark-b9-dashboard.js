/* Gate D only: seed and measure isolated report/dashboard data.
 * This script is intentionally fixture-scoped. Run it only against the disposable
 * gated Mongo database; it never deletes records outside the gate-d-benchmark key.
 */
const mongoose = require('mongoose');

const count = Number(process.env.BENCHMARK_COUNT ?? 50000);
const partnerId = new mongoose.Types.ObjectId(
  process.env.BENCHMARK_PARTNER_ID ?? '671000000000000000000002',
);
const serviceId = new mongoose.Types.ObjectId('671000000000000000000004');
const createdBy = new mongoose.Types.ObjectId('671000000000000000000001');
const prefix = 'gate-d-benchmark:';

if (!Number.isSafeInteger(count) || count < 1 || count > 50000) {
  throw new Error('BENCHMARK_COUNT must be a safe integer between 1 and 50000.');
}

function fixture(index) {
  const status = ['draft', 'submitted', 'assigned', 'in_process', 'query', 'completed'][index % 6];
  const totalPaise = 1000 + (index % 17) * 100;
  const now = new Date(Date.now() - (index % 30) * 86_400_000);
  return {
    partnerId,
    idempotencyKey: `${prefix}${index}`,
    requestHash: `${String(index).padStart(64, '0')}`,
    serviceId,
    serviceSnapshot: { key: 'gate-d-benchmark', name: 'Gate D benchmark', category: 'benchmark' },
    customer: { name: `Benchmark customer ${index}` },
    formSnapshot: { version: 1, fields: [], answers: {} },
    pricingRevision: 1,
    totalPaise,
    status,
    createdBy,
    createdAt: now,
    updatedAt: now,
  };
}

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  const orders = mongoose.connection.db.collection('orders');
  await orders.deleteMany({ idempotencyKey: { $regex: `^${prefix}` } });
  for (let start = 0; start < count; start += 1000) {
    const batch = Array.from({ length: Math.min(1000, count - start) }, (_, offset) =>
      fixture(start + offset),
    );
    await orders.insertMany(batch, { ordered: true });
  }

  const started = process.hrtime.bigint();
  const [summaryRows, statusRows, partnerRows] = await Promise.all([
    orders
      .aggregate([
        { $match: { partnerId } },
        {
          $group: {
            _id: null,
            orderCount: { $sum: 1 },
            grossOrderValuePaise: { $sum: { $ifNull: ['$totalPaise', 0] } },
            completedOrderCount: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          },
        },
      ])
      .toArray(),
    orders
      .aggregate([
        { $match: { partnerId } },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            grossValuePaise: { $sum: { $ifNull: ['$totalPaise', 0] } },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
    orders
      .aggregate([
        { $match: { partnerId } },
        {
          $group: {
            _id: '$partnerId',
            orderCount: { $sum: 1 },
            completedOrderCount: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
            grossValuePaise: { $sum: { $ifNull: ['$totalPaise', 0] } },
          },
        },
      ])
      .toArray(),
  ]);
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  const direct = await orders
    .aggregate([
      { $match: { partnerId } },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          totalPaise: { $sum: { $ifNull: ['$totalPaise', 0] } },
        },
      },
    ])
    .toArray();
  const summary = summaryRows[0] ?? {
    orderCount: 0,
    grossOrderValuePaise: 0,
    completedOrderCount: 0,
  };
  const reconciled =
    Number(summary.orderCount) === Number(direct[0]?.count ?? 0) &&
    Number(summary.grossOrderValuePaise) === Number(direct[0]?.totalPaise ?? 0) &&
    statusRows.reduce((total, row) => total + Number(row.count), 0) === count &&
    partnerRows.reduce((total, row) => total + Number(row.orderCount), 0) === count;
  console.log(
    JSON.stringify({
      count,
      elapsedMs: Math.round(elapsedMs * 100) / 100,
      statusRows: statusRows.length,
      reconciled,
    }),
  );
  await mongoose.disconnect();
  if (!reconciled) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.name);
  process.exitCode = 1;
});
