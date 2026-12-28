const fs = require('node:fs');
const assert = require('node:assert/strict');
const test = require('node:test');

test('M10-12 go-live checklist is complete and does not authorize deployment', () => {
  const source = fs.readFileSync('docs/GO_LIVE_CHECKLIST.md', 'utf8');
  for (const heading of [
    'Owner approval',
    'Environment',
    'Migrations and data',
    'Health and HTTPS',
    'Security and access',
    'Backups and rollback',
    'Observability',
    'Deferred checks',
  ])
    assert.match(source, new RegExp(`^## ${heading}$`, 'm'));
  assert.match(source, /Do not deploy from this repository session/i);
});
