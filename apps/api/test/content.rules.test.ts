import test from 'node:test';
import assert from 'node:assert/strict';
import { parseContentInput } from '../src/modules/content/content.rules';
test('content lesson input validates bounded fields and fail-closed status', () => {
  assert.deepEqual(
    parseContentInput({ title: 'Guide', body: 'Synthetic lesson', status: 'draft' }),
    { title: 'Guide', body: 'Synthetic lesson', type: 'lesson', audience: 'all', status: 'draft' },
  );
  assert.throws(() => parseContentInput({ title: '', body: 'x' }));
  assert.throws(() =>
    parseContentInput({ title: 'x', body: 'x', status: 'published', type: 'video' }),
  );
});
