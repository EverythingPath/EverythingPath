import type { DailyMaximum } from '../../lib/character-sheet';
import type { PlayState } from '../../lib/sheet-play';
import { expect, test } from 'vitest';
import { defaultAbilityScores } from '../../lib/character-sheet';
import { buildSheet } from './character-sheet-test-fixture';
import {
  compareLevels,
  currentClasses,
  previewLevel,
} from './level-comparison';
import {
  playForm,
  playResources,
  saveValues,
  sharedRemaining,
} from './play-resources';

test('a rest clears spent slots even after losing a bonus slot, keeping preparations and stock', () => {
  const wizard = (intelligence: number) =>
    playResources(
      buildSheet({
        scores: { ...defaultAbilityScores, intelligence },
        levels: [{ id: 'one', hp: 6, classId: 'wizard' }],
      }),
    );
  const bonus = wizard(18);
  const reduced = wizard(11);
  const lost = bonus.resources.find(
    (slot) =>
      slot.kind === 'prepared' &&
      !reduced.resources.some((r) => r.key === slot.key),
  );
  if (!lost) throw new Error('Expected a bonus spell slot');
  const previous = {
    rows: [
      { key: lost.key, label: 'Shield', value: 1 },
      { key: 'stock:wand', value: 3 },
      { key: 'effect:1', label: 'Bleed', value: 2 },
    ],
  };
  const form = playForm(reduced.resources, previous);
  const restored = saveValues(form, previous, true);
  expect(restored.rows).toEqual(
    expect.arrayContaining([
      { key: lost.key, label: 'Shield', value: 0 },
      previous.rows[1],
      previous.rows[2],
    ]),
  );
  expect(wizard(10000000).truncated).toBe(true);
});

const rage = { key: 'classFeat_rage', name: 'Rage' };
const blood = { key: 'classFeat_bloodrage', name: 'Bloodrage' };
function tracker(targets = [rage, blood], saved?: PlayState, amount = 6) {
  const snapshot = buildSheet({});
  const shared = targets.length > 1;
  const pool = { key: 'extraRage' as const, amount, targets };
  const dailyMaxima: DailyMaximum[] = targets.map(({ name, key }) => ({
    key,
    unit: 'rounds',
    value: shared ? 12 : 12 + amount,
    entryId: key,
    ruleValueIndex: 0,
    sources: [{ name, entryId: key }],
    ...(!shared && { pool }),
  }));
  if (shared)
    dailyMaxima.push({
      key: pool.key,
      unit: 'rounds',
      value: amount,
      entryId: 'feat',
      ruleValueIndex: 0,
      sources: [{ name: 'Extra Rage', entryId: 'feat' }],
      pool,
    });
  const { resources } = playResources({
    ...snapshot,
    entries: snapshot.entries.map((row) =>
      row.kind === 'base' && saved
        ? { ...row, play: { revision: 1, data: saved } }
        : row,
    ),
    calculated: { ...snapshot.calculated, dailyMaxima },
  });
  return resources;
}

test('spend one pool across two abilities, edit, reread and restore even with a hidden ability', () => {
  const resources = tracker();
  const extra = resources.filter((r) => r.shared);
  expect(extra).toHaveLength(2);
  expect(resources.filter((r) => !r.shared).map((r) => r.limit)).toEqual([
    12, 12,
  ]);
  const data = playForm(resources);
  for (const [index, resource] of extra.entries()) {
    const row = data.rows.find((r) => r.key === resource.key)!;
    row.value = index === 0 ? 4 : 2;
  }
  const saved = saveValues(data);
  const single = tracker([rage], saved);
  const remaining = single.find((r) => r.shared)!;
  const reread = playForm(single, saved);
  expect(sharedRemaining(remaining, reread.rows)).toBe(0);
  expect(sharedRemaining(remaining, reread.rows, true)).toBe(2);
  const edited = saveValues(
    { ...reread, rows: reread.rows.map((r) => ({ ...r, value: 0 })) },
    saved,
    true,
  );
  expect(edited.rows).toEqual([]);
  const tomorrow = playForm(resources, edited);
  for (const row of tomorrow.rows)
    if (extra.some((r) => r.key === row.key)) row.value = 3;
  expect(sharedRemaining(extra[0]!, saveValues(tomorrow).rows)).toBe(0);
  expect(
    sharedRemaining(
      tracker([rage, blood], undefined, 12).find((r) => r.shared)!,
      tomorrow.rows,
    ),
  ).toBe(6);
});

test.each([
  { formula: '3 + floor(@classLevel.wizard / 2)', expected: [] },
  {
    formula: '3 + @classLevel.wizard',
    expected: [{ label: 'Arcane Reservoir · points', before: 7, after: [8] }],
  },
])(
  'the reservoir figure ($formula) cannot tell how many points remain after recovery',
  ({ formula, expected }) => {
    const sheet = buildSheet({
      levels: Array.from({ length: 4 }, (_, i) => ({
        id: 'lvl' + i,
        hp: 5,
        classId: 'wizard',
      })),
      adjustments: [
        {
          id: 'reservoir',
          name: 'Arcane Reservoir',
          modifiers: [],
          ruleValues: [
            {
              kind: 'dailyMaximum',
              key: 'classFeat_arcaneReservoir',
              unit: 'points',
              amount: { formula },
            },
            { kind: 'dailyMaximum', key: 'house', unit: 'points', amount: 4 },
          ],
        },
      ],
    });
    const { resources } = playResources(sheet);
    const key = 'daily:0:reservoir';
    const reservoir = resources.find((r) => r.key === key);
    expect(reservoir?.instruction).toContain('regain');
    expect(reservoir?.limit).toBeUndefined();
    expect(reservoir?.shared).toBeUndefined();
    expect(resources.find((r) => r.key === 'daily:1:reservoir')?.limit).toBe(4);
    const spent = { rows: [{ key, value: 8 }] };
    expect(saveValues(playForm(resources, spent), spent).rows).toContainEqual(
      spent.rows[0],
    );
    const next = previewLevel(sheet, currentClasses(sheet)[0]!);
    const { changes } = compareLevels(sheet, [next]);
    const comparison = changes.filter((change) =>
      change.label?.startsWith('Arcane Reservoir'),
    );
    expect(comparison).toMatchObject(expected);
  },
);
