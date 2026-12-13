import { expect, test } from 'vitest';
import { defaultAbilityScores } from '../../lib/character-sheet';
import { buildSheet } from './character-sheet-test-fixture';
import { playForm, playResources, saveValues } from './play-resources';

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
