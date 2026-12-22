import { BadRequestException } from '@nestjs/common';

export type PayoutSettingsInput = {
  minimumPayoutPaise: number;
  tdsRateBps: number;
  tdsThresholdPaise: number;
  approved: boolean;
};

export function parsePayoutSettings(input: unknown): PayoutSettingsInput {
  if (!input || typeof input !== 'object')
    throw new BadRequestException('Payout settings are invalid.');
  const value = input as Record<string, unknown>;
  const minimumPayoutPaise = value.minimumPayoutPaise;
  const tdsRateBps = value.tdsRateBps;
  const tdsThresholdPaise = value.tdsThresholdPaise;
  if (
    typeof minimumPayoutPaise !== 'number' ||
    typeof tdsRateBps !== 'number' ||
    typeof tdsThresholdPaise !== 'number' ||
    !Number.isSafeInteger(minimumPayoutPaise) ||
    minimumPayoutPaise < 1 ||
    !Number.isSafeInteger(tdsRateBps) ||
    tdsRateBps < 0 ||
    tdsRateBps > 10_000 ||
    !Number.isSafeInteger(tdsThresholdPaise) ||
    tdsThresholdPaise < 0
  )
    throw new BadRequestException(
      'Payout settings must use bounded integer paise and basis points.',
    );
  return {
    minimumPayoutPaise,
    tdsRateBps,
    tdsThresholdPaise,
    approved: value.approved === true,
  };
}

export const defaultPayoutSettings = {
  minimumPayoutPaise: 5_000,
  tdsRateBps: 0,
  tdsThresholdPaise: 0,
  approved: false,
} as const;
