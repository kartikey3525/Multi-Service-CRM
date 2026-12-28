const fs = require('node:fs');
const assert = require('node:assert/strict');
const test = require('node:test');

test('M10-10 runbook and guides contain the required operational sections', () => {
  const runbook = fs.readFileSync('docs/RUNBOOK.md', 'utf8');
  const admin = fs.readFileSync('docs/ADMIN_GUIDE.md', 'utf8');
  const partner = fs.readFileSync('docs/PARTNER_GUIDE.md', 'utf8');
  for (const heading of [
    'Start and verify',
    'Migrations',
    'Rollback',
    'Secret rotation',
    'Admin bootstrap',
    'Support triage',
  ])
    assert.match(runbook, new RegExp(`^## ${heading}$`, 'm'));
  assert.match(admin, /^# Admin guide$/m);
  assert.match(partner, /^# Partner guide$/m);
});
