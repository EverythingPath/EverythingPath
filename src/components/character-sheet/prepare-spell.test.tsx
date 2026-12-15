import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { PrepareSpell } from './prepare-spell';
import { spellPreparations, type Resource } from './play-resources';

test('preparation uses an empty ordinary slot and preserves other tracking at the observed revision', async () => {
  const save = vi.fn().mockRejectedValue(new Error('revision mismatch'));
  const resources: Resource[] = ['spent', 'occupied', 'unused'].map((key) => ({
    key,
    name: key,
    kind: 'prepared',
    slot: { castingId: 'wizard', level: 1 },
  }));
  resources.unshift(
    { key: 'special', name: 'School', kind: 'prepared' },
    {
      key: 'other',
      name: 'Other class',
      kind: 'prepared',
      slot: { castingId: 'cleric', level: 1 },
    },
  );
  const data = {
    paperHitDice: 6,
    rows: [
      { key: 'spent', value: 1 },
      { key: 'occupied', label: 'Shield', value: 0 },
      { key: 'stock:wand', value: 9 },
    ],
  };
  render(
    <PrepareSpell
      name="Grease"
      level={1}
      preparations={spellPreparations(
        { resources, saved: { revision: 7, data } },
        'wizard',
        save,
      )}
    />,
  );
  const prepare = screen.getByRole('button', {
    name: 'Prepare Grease in unused',
  });
  fireEvent.click(prepare);
  expect(save).toHaveBeenCalledWith(7, {
    ...data,
    rows: [...data.rows, { key: 'unused', label: 'Grease', value: 0 }],
  });
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Check Daily tracking',
  );
  expect(prepare).toBeEnabled();
  expect(screen.queryByText(/Prepared ×/)).toBeNull();
});
