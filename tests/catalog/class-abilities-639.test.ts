// @vitest-environment node
import { expect, it } from 'vitest';
import type { PreviewEntry } from '../../scripts/catalog/map';
import {
  describeIncrementParent,
  expectIncrementParentFacts,
  LEVELS,
  scheduleValues,
} from './class-abilities-596';

// #639, MVP launch subset (#631 wave A): Channel Energy, admitted with its
// nine cleric-channel-energy-N increments. Its actions' Unchained action
// costs require Pathfinder Unchained besides the Core Rulebook.
// pbl-drafted-applies: its drafted per-day record now applies beside its
// checked dice, so the import gives it a per-day maximum too; the recorded
// entry, which its per-entry assessment binds, is as before (the gate reads
// the notice register, not that assessment).
const withPerDay = (recorded: PreviewEntry): PreviewEntry => ({
  ...recorded,
  ruleValues: [
    ...(recorded.ruleValues ?? []),
    {
      kind: 'dailyMaximum',
      key: 'classFeat_channelEnergy',
      unit: 'uses',
      amount: { formula: '3 + @ability.cha.mod' },
    },
  ],
});
const { candidate, entry } = describeIncrementParent({
  batch: 639,
  key: 'pf1/kXXz1lO4i7CibHJ9',
  name: 'Channel Energy',
  books: ['PZO1110'],
  classes: ['pf1/SjFqQceVeVBzBwgn'],
  prdExact: false,
  reextracted: withPerDay,
});

it('adds no Note, since other closures reach the body, requires PZO1131 and rolls ceil(level / 2) d6', () => {
  expectIncrementParentFacts({ batch: 639, candidate, entry, notes: 'none' });
  expect(candidate.requiredNotices).toEqual(['PZO1110', 'PZO1131']);
  expect(JSON.stringify(candidate.sourceFields.actions)).toContain(
    '"unchained":{"cost":2,"type":"action"}',
  );
  expect(scheduleValues(candidate)).toEqual(
    LEVELS.map((level) => Math.ceil(level / 2)),
  );
});
