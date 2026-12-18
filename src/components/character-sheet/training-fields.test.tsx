import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import type { DailyMaximum } from '../../lib/character-sheet';
import { TrainingFields } from './training-fields';
import { RuleValueChips } from './rule-value-chips';
import { buildSheet } from './character-sheet-test-fixture';
import { playResources, playForm, saveValues } from './play-resources';

vi.mock(
  '../ui/select',
  () => import('../weekly-draft-workspace/native-select-test-double'),
);

function Choices({
  groups = false,
  initial = '',
}: {
  groups?: boolean;
  initial?: string;
}) {
  const [value, change] = useState(initial);
  return (
    <>
      <TrainingFields
        editor={
          groups
            ? { kind: 'groups', levels: [5, 9, 13], taken: [] }
            : {
                kind: 'tactics',
                groups: ['5: Axes', '9: Close'],
                feats: [
                  'Stunning Fist',
                  'Punishing Kick',
                  'Greater Shield Specialization',
                ],
              }
        }
        value={value}
        change={change}
        disabled={false}
      />
      <output>{value}</output>
    </>
  );
}
function choose(name: string, value: string) {
  fireEvent.change(screen.getByRole('combobox', { name }), {
    target: { value },
  });
}
test('records groups by acquisition level without inferring the level of a legacy choice', () => {
  render(<Choices groups initial="Close" />);
  expect(screen.getByText(/needs confirmation/)).toBeVisible();
  expect(screen.queryByRole('combobox', { name: 'Fighter 17' })).toBeNull();
  choose('Fighter 9', 'Close');
  choose('Fighter 5', 'Axes');
  expect(screen.getByRole('status')).toHaveTextContent('5: Axes; 9: Close');
  choose('Fighter 5', 'none');
  expect(screen.getByRole('status')).toHaveTextContent(/^9: Close$/);
});
test('selects and changes a single recipient and association, keeping the condition visible', () => {
  const view = render(<Choices />);
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
  expect(
    screen.getByText(/learned before taking Abundant Tactics/),
  ).toBeVisible();
  expect(screen.getByText(/only while wielding/)).toBeVisible();
  choose('Combat feat', 'Punishing Kick');
  choose('Associated group', '9: Close');
  expect(screen.getByRole('status')).toHaveTextContent(
    '9: Close · Punishing Kick',
  );
  view.unmount();
  render(<Choices initial="9: Close · Punishing Kick" />);
  choose('Combat feat', 'Stunning Fist');
  expect(screen.getByRole('status')).toHaveTextContent(
    '9: Close · Stunning Fist',
  );
  choose('Associated group', '5: Axes');
  expect(screen.getByRole('status')).toHaveTextContent(
    '5: Axes · Stunning Fist',
  );
});
test('a stale association stays visible until explicitly replaced', () => {
  render(<Choices initial="5: Close · Greater Shield Specialization" />);
  expect(
    screen.getByRole('option', { name: '5: Close (unavailable)' }),
  ).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent(
    '5: Close · Greater Shield Specialization',
  );
  choose('Associated group', '9: Close');
  expect(screen.getByRole('status')).toHaveTextContent(
    '9: Close · Greater Shield Specialization',
  );
  choose('Combat feat', 'none');
  expect(screen.getByRole('status')).toHaveTextContent('9: Close · —');
});
test.each([4, null])(
  'conditional spending is separate from base %s and survives an edit until rest',
  (value) => {
    const snapshot = buildSheet();
    const maximum: DailyMaximum = {
      entryId: 'fist',
      key: 'classFeat_stunningFist',
      unit: 'uses',
      ruleValueIndex: 0,
      value,
      sources: [{ entryId: 'fist', name: 'Stunning Fist' }],
      training: {
        sourceId: 'tactics',
        feat: 'Stunning Fist',
        group: 'Close',
        amount: 2,
      },
    };
    const dailyMaxima = [maximum];
    const { resources } = playResources({
      ...snapshot,
      calculated: { ...snapshot.calculated, dailyMaxima },
    });
    expect(resources.map((row) => row.limit)).toEqual(
      value === null ? [2] : [2, 4],
    );
    const form = playForm(resources);
    form.rows[0]!.value = 2;
    const saved = saveValues(form);
    const hidden = saveValues(playForm([]), saved);
    expect(playForm(resources, hidden).rows[0]?.value).toBe(2);
    expect(saveValues(playForm([]), hidden, true).rows).toEqual([]);
    render(<RuleValueChips dailyMaxima={dailyMaxima} />);
    expect(
      screen.getByText(/only while wielding a weapon from the Close group/),
    ).toHaveTextContent(
      value === null ? 'Base uses are not tracked' : '4 base, 6 total',
    );
    expect(screen.queryByText('6/day')).toBeNull();
  },
);
