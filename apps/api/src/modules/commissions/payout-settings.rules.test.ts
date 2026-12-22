import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { defaultPayoutSettings, parsePayoutSettings } from './payout-settings.rules';

test('payout settings have documented fail-closed defaults', () => {
  assert.deepEqual(defaultPayoutSettings, {
    minimumPayoutPaise: 5000,
    tdsRateBps: 0,
    tdsThresholdPaise: 0,
    approved: false,
  });
});

test('payout settings reject fractional, negative, unsafe and out-of-range values', () => {
  for (const input of [
    { minimumPayoutPaise: 1.5, tdsRateBps: 0, tdsThresholdPaise: 0 },
    { minimumPayoutPaise: -1, tdsRateBps: 0, tdsThresholdPaise: 0 },
    { minimumPayoutPaise: 5000, tdsRateBps: 10001, tdsThresholdPaise: 0 },
    { minimumPayoutPaise: 5000, tdsRateBps: 0, tdsThresholdPaise: Number.MAX_SAFE_INTEGER + 1 },
  ]) {
    assert.throws(() => parsePayoutSettings(input), BadRequestException);
  }
});

test('payout settings parse bounded integer values without float math', () => {
  assert.deepEqual(
    parsePayoutSettings({
      minimumPayoutPaise: 5000,
      tdsRateBps: 250,
      tdsThresholdPaise: 100_000,
      approved: true,
    }),
    { minimumPayoutPaise: 5000, tdsRateBps: 250, tdsThresholdPaise: 100_000, approved: true },
  );
});
