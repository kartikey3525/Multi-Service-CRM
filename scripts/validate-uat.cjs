const fs = require('node:fs');
const assert = require('node:assert/strict');
const test = require('node:test');

test('M10-11 UAT script has twenty scenarios and a gated seed checklist', () => {
  const source = fs.readFileSync('docs/UAT_M10-11.md', 'utf8');
  const scenarios = source.match(/^\d+\. /gm) ?? [];
  assert.equal(scenarios.length, 20);
  assert.match(source, /^## Production seed checklist$/m);
  assert.match(source, /Owner-approved plans, prices, GST settings, services, legal wording/i);
  assert.match(source, /NOT RUN/i);
});
