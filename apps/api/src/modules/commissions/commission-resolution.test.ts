import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveCommissionRule,
  calculateResolvedCommissionPaise,
  type ResolutionRule,
} from './commission-resolution';

const base = {
  active: true,
  validFrom: new Date('2026-01-01'),
  createdAt: new Date('2026-01-01T00:00:00Z'),
};
const cases: Array<[string, Partial<ResolutionRule>[], string | undefined]> = [
  ['global', [{ id: 'g' }], 'g'],
  ['partner beats global', [{ id: 'g' }, { id: 'p', partnerId: 'p1' }], 'p'],
  [
    'service beats partner',
    [
      { id: 'p', partnerId: 'p1' },
      { id: 's', serviceId: 's1' },
    ],
    's',
  ],
  ['tier matches', [{ id: 't', tier: 'retailer' }], 't'],
  [
    'plan beats service',
    [
      { id: 's', serviceId: 's1' },
      { id: 'pl', serviceId: 's1', planId: 'pl1' },
    ],
    'pl',
  ],
  [
    'service and partner beats service and tier',
    [
      { id: 'st', serviceId: 's1', tier: 'retailer' },
      { id: 'sp', serviceId: 's1', partnerId: 'p1' },
    ],
    'sp',
  ],
  [
    'service plan partner is most specific',
    [
      { id: 'sp', serviceId: 's1', planId: 'pl1' },
      { id: 'spp', serviceId: 's1', planId: 'pl1', partnerId: 'p1' },
    ],
    'spp',
  ],
  [
    'priority breaks same specificity',
    [
      { id: 'low', serviceId: 's1', priority: 1 },
      { id: 'high', serviceId: 's1', priority: 2 },
    ],
    'high',
  ],
  [
    'newest created breaks ties',
    [
      { id: 'old', serviceId: 's1', createdAt: new Date('2026-01-01') },
      { id: 'new', serviceId: 's1', createdAt: new Date('2026-02-01') },
    ],
    'new',
  ],
  ['inactive ignored', [{ id: 'x', active: false }], undefined],
  ['before validFrom ignored', [{ id: 'x', validFrom: new Date('2027-01-01') }], undefined],
  ['at validTo is excluded', [{ id: 'x', validTo: new Date('2026-02-01') }], undefined],
  ['validTo is exclusive', [{ id: 'x', validTo: new Date('2026-03-01') }], 'x'],
  ['wrong partner ignored', [{ id: 'x', partnerId: 'p2' }], undefined],
  ['wrong service ignored', [{ id: 'x', serviceId: 's2' }], undefined],
  ['wrong plan ignored', [{ id: 'x', serviceId: 's1', planId: 'pl2' }], undefined],
  ['wrong tier ignored', [{ id: 'x', tier: 'distributor' }], undefined],
  [
    'same final timestamp uses stable id',
    [
      { id: 'z', serviceId: 's1' },
      { id: 'a', serviceId: 's1' },
    ],
    'a',
  ],
  [
    'service plan tier matches',
    [{ id: 'x', serviceId: 's1', planId: 'pl1', tier: 'retailer' }],
    'x',
  ],
  [
    'service plan tier wrong tier ignored',
    [{ id: 'x', serviceId: 's1', planId: 'pl1', tier: 'distributor' }],
    undefined,
  ],
  ['partner and tier matches', [{ id: 'x', partnerId: 'p1', tier: 'retailer' }], 'x'],
  [
    'future inactive combination ignored',
    [{ id: 'x', active: false, validFrom: new Date('2020-01-01') }],
    undefined,
  ],
];

for (const [name, partial, expected] of cases) {
  test(`resolution: ${name}`, () => {
    const rules = partial.map((rule, index) => ({ ...base, ...rule, id: rule.id ?? `r${index}` }));
    assert.equal(
      resolveCommissionRule(rules, {
        serviceId: 's1',
        planId: 'pl1',
        partnerId: 'p1',
        tier: 'retailer',
        at: new Date('2026-02-15'),
      })?.id,
      expected,
    );
  });
}

test('percentage resolution uses integer half-up math and flat amount is unchanged', () => {
  assert.equal(calculateResolvedCommissionPaise(101, 50, 'percentage'), 1);
  assert.equal(calculateResolvedCommissionPaise(100, 50, 'percentage'), 1);
  assert.equal(calculateResolvedCommissionPaise(1234, undefined, 'flat', 500), 500);
  assert.throws(
    () => calculateResolvedCommissionPaise(Number.MAX_SAFE_INTEGER, 10001, 'percentage'),
    /OVERFLOW|safe/,
  );
});
