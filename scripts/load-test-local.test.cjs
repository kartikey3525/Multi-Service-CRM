const assert = require('node:assert/strict');
const test = require('node:test');

test('load target preserves the approved concurrency and p95 requirements', () => {
  assert.equal(Number(process.env.C2_TARGET_CONCURRENCY ?? 20), 20);
  assert.equal(Number(process.env.C2_TARGET_P95_MS ?? 2000), 2000);
});
