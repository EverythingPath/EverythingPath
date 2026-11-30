// @vitest-environment node
import { expect, it } from 'vitest';
import type { PreviewEntry } from '../../scripts/catalog/map';
import {
  describeIncrementParent,
  expectIncrementParentFacts,
  LEVELS,
  scheduleValues,
  WAVE_D_REVIEWED_ON,
} from './class-abilities-596';

// #640, MVP launch subset (#615 wave D): Lore Master, admitted with its two
// increments. pbl-drafted-applies: its drafted per-day record now applies, so
// the import gives it a per-day maximum by its rows; the recorded entry,
// which its per-entry assessment binds, is as before (the gate reads the
// notice register, not that assessment).
const withPerDay = (recorded: PreviewEntry): PreviewEntry => ({
  ...recorded,
  ruleValues: [
    {
      kind: 'dailyMaximum',
      key: 'classFeat_loreMaster',
      unit: 'uses',
      amount: { rows: {} },
    },
  ],
});
const lore = describeIncrementParent({
  batch: 640,
  key: 'pf1/msQWK7TW7mufzf8l',
  name: 'Lore Master',
  books: ['PZO1110'],
  classes: ['pf1/6GjOjO6r3R06fLwE'],
  prdExact: true,
  reviewedOn: WAVE_D_REVIEWED_ON,
  reextracted: withPerDay,
});

it('adds no Lore Master Note, requires PZO1131 for its action, and adds a daily use at 11th and 17th', () => {
  expectIncrementParentFacts({ ...lore, notes: 'none' });
  expect(lore.candidate.requiredNotices).toEqual(['PZO1110', 'PZO1131']);
  expect(scheduleValues(lore.candidate)).toEqual(
    LEVELS.map((level) => (level < 5 ? 0 : Math.floor((level + 1) / 6))),
  );
});
