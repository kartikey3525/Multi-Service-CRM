import test from 'node:test';
import assert from 'node:assert/strict';
import { RequestMetrics } from '../src/common/request-metrics';

test('M10-09 request metrics count status classes without payload data', () => {
  const metrics = new RequestMetrics();
  metrics.record(200);
  metrics.record(302);
  metrics.record(404);
  metrics.record(503);
  assert.deepEqual(metrics.read(), {
    requests: 4,
    status2xx: 1,
    status3xx: 1,
    status4xx: 1,
    status5xx: 1,
  });
  metrics.reset();
  assert.equal(metrics.read().requests, 0);
});
