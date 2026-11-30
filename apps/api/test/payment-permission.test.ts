import assert from 'node:assert/strict';
import test from 'node:test';
import { ForbiddenException } from '@nestjs/common';
import { PaymentService } from '../src/modules/billing/payment.service';

test('payment recording rejects partners and admins without payments.record before database access', async () => {
  const service = new PaymentService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  const request = {} as never;
  const invoiceId = '6a33b6b6b6b6b6b6b6b6b6b6';
  for (const actor of [
    {
      userId: '6a33b6b6b6b6b6b6b6b6b6b1',
      kind: 'partner' as const,
      roleKeys: ['retailer'],
      permissions: new Set(['invoices.read', 'payments.read']),
      partnerPath: ['6a33b6b6b6b6b6b6b6b6b6b2'],
    },
    {
      userId: '6a33b6b6b6b6b6b6b6b6b6b3',
      kind: 'admin' as const,
      roleKeys: ['kyc_reviewer'],
      permissions: new Set(['invoices.read']),
    },
  ]) {
    await assert.rejects(
      service.recordPlanInvoicePayment(actor, request, invoiceId, {}),
      ForbiddenException,
    );
  }
});
