const fs = require('node:fs');
const assert = require('node:assert/strict');
const test = require('node:test');

test('C1 security controls remain present in source and checklist', () => {
  const files = fs.readFileSync('apps/api/src/modules/files/files.service.ts', 'utf8');
  const headers = fs.readFileSync('apps/api/src/common/security-headers.middleware.ts', 'utf8');
  const checklist = fs.readFileSync('docs/OWASP_CHECKLIST.md', 'utf8');
  assert.match(files, /10 \* 1024 \* 1024/);
  assert.match(files, /hasExpectedSignature/);
  assert.match(headers, /X-Content-Type-Options/);
  assert.match(headers, /X-Frame-Options/);
  assert.match(checklist, /^## Uploads$/m);
  assert.match(checklist, /^## External penetration test$/m);
});
