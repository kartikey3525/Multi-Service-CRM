import assert from 'node:assert/strict';
import test from 'node:test';
import { BadRequestException } from '@nestjs/common';
import { parseOrderDocumentInput } from '../src/modules/orders/orders.service';

test('private order document input accepts bounded metadata and never creates a URL', () => {
  assert.deepEqual(
    parseOrderDocumentInput({
      fileKey: 'orders/a.pdf',
      contentType: 'application/pdf',
      sizeBytes: 12,
    }),
    {
      fileKey: 'orders/a.pdf',
      contentType: 'application/pdf',
      sizeBytes: 12,
    },
  );
});

test('private order document input rejects paths, invalid types and oversized files', () => {
  assert.throws(
    () =>
      parseOrderDocumentInput({
        fileKey: '/public/a.pdf',
        contentType: 'application/pdf',
        sizeBytes: 12,
      }),
    BadRequestException,
  );
  assert.throws(
    () => parseOrderDocumentInput({ fileKey: 'orders/a.pdf', contentType: 'text', sizeBytes: 12 }),
    BadRequestException,
  );
  assert.throws(
    () =>
      parseOrderDocumentInput({
        fileKey: 'orders/a.pdf',
        contentType: 'application/pdf',
        sizeBytes: 25 * 1024 * 1024 + 1,
      }),
    BadRequestException,
  );
});
