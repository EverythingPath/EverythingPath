// @vitest-environment node
import { expect, it } from 'vitest';
import { calculateCharacterSheetProjections } from '../../src/lib/character-sheet';
import { racialHdSheet } from '../fixtures/racial-hd-329/sheet';

// Three fixed racial HD, base scores 10, HP/ranks explicitly recorded by the
// player. These values follow the pinned type features, not Class Level rows.
it.each([
  ['aberration', 2, 1, 1, 3, 12],
  ['animal', 2, 3, 3, 1, 6],
  ['construct', 3, 1, 1, 1, 6],
  ['dragon', 3, 3, 3, 3, 18],
  ['fey', 1, 1, 3, 3, 18],
  ['humanoid', 2, 1, 3, 1, 6],
  ['magicalBeast', 3, 3, 3, 1, 6],
  ['monstrousHumanoid', 3, 1, 3, 3, 12],
  ['ooze', 2, 1, 1, 1, 6],
  ['outsider', 3, 1, 3, 3, 18],
  ['plant', 2, 3, 1, 1, 6],
  ['undead', 2, 1, 1, 3, 12],
  ['vermin', 2, 3, 1, 1, 6],
] as const)(
  'resolves the source-bound %s seed in both public projections',
  (type, bab, fort, ref, will, ranks) => {
    const input = racialHdSheet(type);
    expect(input.entries.some((row) => row.kind === 'classLevel')).toBe(false);
    const result = calculateCharacterSheetProjections(input);
    for (const projection of [result.current, result.permanent]) {
      expect(projection).toMatchObject({
        level: 0,
        racialHitDice: 3,
        hitDice: 3,
        hp: 7,
        budgets: { generalFeats: 2, skillRankCap: 3, racialSkillRanks: ranks },
        derivedStatistics: {
          bab: { total: bab },
          fortitude: { total: fort },
          reflex: { total: ref },
          will: { total: will },
        },
      });
    }
  },
);
