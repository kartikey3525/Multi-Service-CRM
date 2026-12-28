import test from 'node:test';
import assert from 'node:assert/strict';
import { securityHeadersMiddleware } from '../src/common/security-headers.middleware';

test('M10-06 security middleware sets explicit browser response protections', () => {
  const headers = new Map<string, string>();
  let called = false;
  securityHeadersMiddleware(
    {} as never,
    {
      setHeader(name: string, value: string) {
        headers.set(name, value);
      },
    } as never,
    () => {
      called = true;
    },
  );
  assert.equal(called, true);
  assert.equal(headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(headers.get('X-Frame-Options'), 'DENY');
  assert.equal(headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
  assert.equal(headers.get('Permissions-Policy'), 'camera=(), microphone=(), geolocation=()');
});
