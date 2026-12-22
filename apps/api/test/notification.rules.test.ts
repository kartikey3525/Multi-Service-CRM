import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseNotificationQuery,
  parsePreference,
} from '../src/modules/notifications/notification.rules';

test('notification queries are bounded and deterministic', () => {
  assert.deepEqual(parseNotificationQuery({ page: 2, pageSize: 100 }), { page: 2, pageSize: 100 });
  assert.throws(() => parseNotificationQuery({ pageSize: 101 }));
  assert.throws(() => parseNotificationQuery({ page: 0 }));
});

test('preferences accept known types and booleans only', () => {
  assert.deepEqual(parsePreference({ type: 'billing', emailEnabled: false }), {
    type: 'billing',
    emailEnabled: false,
  });
  assert.throws(() => parsePreference({ type: 'unknown', emailEnabled: true }));
  assert.throws(() => parsePreference({ type: 'system', emailEnabled: 'yes' }));
});
