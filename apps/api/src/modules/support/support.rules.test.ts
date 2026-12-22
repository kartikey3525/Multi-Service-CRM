import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { parseTicketInput } from './support.rules';

test('ticket input trims and validates category, description and optional order link', () => {
  const result = parseTicketInput({ category: 'billing', description: '  Need help  ' });
  assert.deepEqual(result, { category: 'billing', description: 'Need help' });
});

test('ticket input rejects invalid category, empty description and foreign-shaped order link', () => {
  assert.throws(
    () => parseTicketInput({ category: 'unknown', description: 'x' }),
    BadRequestException,
  );
  assert.throws(
    () => parseTicketInput({ category: 'order', description: ' ' }),
    BadRequestException,
  );
  assert.throws(
    () => parseTicketInput({ category: 'order', description: 'x', orderId: 'bad' }),
    BadRequestException,
  );
});
