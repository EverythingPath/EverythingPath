import { fireEvent, render, screen } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { expect, test } from 'vitest';
import type { DailyMaximum } from '../../lib/character-sheet';
import type { PlayState } from '../../lib/sheet-play';
import { buildSheet } from './character-sheet-test-fixture';
import { playForm, playResources } from './play-resources';
import { RuleValueChips } from './rule-value-chips';
import { TrackingRow } from './tracking-row';

const paladin = {
  key: 'pf1/tHObxrPeyhimmz9V',
  name: 'Channel Positive Energy',
};
const cleric = { key: 'classFeat_channelEnergy', name: 'Channel Energy' };

function channelMaximum(sum: number | null, index: number): DailyMaximum {
  const entryId = 'cleric-' + index;
  return {
    entryId,
    ruleValueIndex: 1,
    key: cleric.key,
    value: sum === null ? null : Math.max(0, sum),
    ...(sum !== null && sum < 0 && { floor: { sum } }),
    unit: 'uses',
    sources: [{ entryId, name: cleric.name }],
  };
}

function Channels({
  limit,
  mixed = false,
  channelBases = [],
  school = false,
}: {
  limit: number;
  mixed?: boolean;
  channelBases?: (number | null)[];
  school?: boolean;
}) {
  const snapshot = buildSheet({});
  const amount = mixed ? 2 : limit;
  const targets = [{ ...paladin, limit }, ...(mixed ? [cleric] : [])];
  if (school)
    targets.push({ key: 'pf1/jI66IOBVloeSyeGz', name: 'Power over Undead' });
  const maximum: DailyMaximum = {
    entryId: 'feat',
    ruleValueIndex: 0,
    key: 'extraChannel',
    value: amount,
    unit: 'uses',
    sources: [{ entryId: 'feat', name: 'Extra Channel' }],
    pool: { key: 'extraChannel', amount, targets },
  };
  const dailyMaxima = [maximum, ...channelBases.map(channelMaximum)];
  const { resources } = playResources({
    ...snapshot,
    calculated: { ...snapshot.calculated, dailyMaxima },
  });
  const form = useForm<PlayState>({ defaultValues: playForm(resources) });
  return (
    <>
      <RuleValueChips dailyMaxima={[maximum]} />
      {resources.map((resource, i) => (
        <TrackingRow
          key={resource.key}
          resource={resource}
          i={i}
          form={form}
          collections={[]}
          rested={false}
          change={(index, value) => form.setValue(`rows.${index}.value`, value)}
          remove={() => undefined}
        />
      ))}
    </>
  );
}

test('a reduced Paladin limit keeps the saved spend visible after an edit', () => {
  const view = render(<Channels limit={1} />);
  expect(
    screen.getByText(/Extra Paladin channels · 1 of 1 left/),
  ).toBeVisible();
  fireEvent.click(
    screen.getByRole('button', { name: /Increase Extra Channel/ }),
  );
  view.rerender(<Channels limit={0} />);
  expect(screen.getByRole('spinbutton')).toHaveValue(1);
  expect(
    screen.getByText(/Extra Paladin channels · 0 of 0 left/),
  ).toBeVisible();
  expect(screen.getByText(/no complete extra channel/i)).toBeVisible();
  expect(screen.queryByText(/-1 of/)).toBeNull();
  view.rerender(<Channels limit={1} />);
  expect(
    screen.getByText(/Extra Paladin channels · 0 of 1 left/),
  ).toBeVisible();
});

test('the Paladin ceiling and the shared allowance are separate', () => {
  render(<Channels limit={1} mixed />);
  expect(screen.getByText(/Shared · at most 1 for Paladin/)).toBeVisible();
  expect(screen.getByText(/Check a split with your GM/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /Increase .*Positive/ }));
  expect(
    screen.getByText(/Extra Paladin channels · 0 of 1 left/),
  ).toBeVisible();
  expect(screen.getByText(/1 of 2 left across all abilities/)).toBeVisible();
});

test('a shared grant can leave neither class a usable channel', () => {
  render(<Channels limit={0} mixed channelBases={[-2]} />);
  expect(screen.getByText('Shared grant · 2/day')).toBeVisible();
  expect(screen.getByText(/Extra Cleric channels · 0 of 0 left/)).toBeVisible();
  expect(
    screen.getByText(/Extra Paladin channels · 0 of 0 left/),
  ).toBeVisible();
  expect(screen.queryByText(/2 of 2 left/)).toBeNull();
});

test('each full allocation is a ceiling while a split needs GM guidance', () => {
  const view = render(<Channels limit={1} mixed channelBases={[-1]} />);
  expect(
    screen.getByText(/Extra Cleric channels · up to 1 of 1 left/),
  ).toBeVisible();
  expect(
    screen.getByText(/Extra Paladin channels · up to 1 of 1 left/),
  ).toBeVisible();
  expect(screen.getAllByText(/Check a split with your GM/)).toHaveLength(2);
  fireEvent.click(
    screen.getByRole('button', {
      name: /Increase Extra Channel · Channel Energy/,
    }),
  );
  expect(screen.getByText(/Extra Cleric channels · 0 of 1 left/)).toBeVisible();
  expect(
    screen.getByText(/Extra Paladin channels · up to 1 of 1 left/),
  ).toBeVisible();
  view.rerender(<Channels limit={0} mixed channelBases={[-2]} />);
  expect(
    screen.getByText(/Extra Cleric channels · 0 of 0 left · spent above/),
  ).toBeVisible();
});

test.each([
  [-2, 0],
  [-1, 1],
] as const)(
  'identical Channel Energy grants keep the Cleric ceiling for a base of %i',
  (sum, limit) => {
    render(<Channels limit={limit} mixed channelBases={[sum, sum]} />);
    expect(screen.getByText('Shared grant · 2/day')).toBeVisible();
    expect(screen.getByText(/With a base of/)).toHaveTextContent(
      `With a base of ${sum}, applying all 2 extra uses before the minimum of zero gives ${limit} Cleric ${limit === 1 ? 'channel' : 'channels'}. Check a split with your GM.`,
    );
    expect(screen.getByText(/Extra Cleric channels/)).toHaveTextContent(
      `${limit} of ${limit} left · shared grant of 2`,
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: /Increase Extra Channel · Channel Energy/,
      }),
    );
    expect(
      screen.getByRole('spinbutton', {
        name: 'Extra Channel · Channel Energy spent',
      }),
    ).toHaveValue(1);
    expect(screen.getByText(/Extra Cleric channels/)).toHaveTextContent(
      `0 of ${limit} left`,
    );
  },
);

test.each([-2, 0, null])(
  'a second Channel Energy sum of %s cannot confirm a base of -1 in either order',
  (sum) => {
    for (const bases of [
      [-1, sum],
      [sum, -1],
    ]) {
      const view = render(<Channels limit={1} mixed channelBases={bases} />);
      expect(
        screen.getByText(/2 of 2 left across all abilities/),
      ).toBeVisible();
      expect(
        screen.queryByText(/Extra Cleric channels|With a base of/),
      ).toBeNull();
      expect(
        screen.getByText(/Extra Paladin channels · up to 1 of 1 left/),
      ).toBeVisible();
      view.unmount();
    }
  },
);

test('a negative Lay on Hands base can absorb part of the full bonus', () => {
  render(<Channels limit={1} mixed />);
  expect(screen.getByText(/full grant of restricted uses/)).toHaveTextContent(
    /Leave ordinary Lay on Hands unchanged/,
  );
  expect(screen.getByText(/full grant of restricted uses/)).toHaveTextContent(
    /plus the shortfall from the negative base/,
  );
  expect(screen.queryByText(/Recording one extra channel here/)).toBeNull();
});

test('the school can still use the full grant when neither class can', () => {
  render(<Channels limit={0} mixed channelBases={[-2]} school />);
  expect(screen.getByText(/Extra Cleric channels · 0 of 0 left/)).toBeVisible();
  expect(screen.getByText(/2 of 2 left across all abilities/)).toBeVisible();
  fireEvent.click(
    screen.getByRole('button', { name: /Increase .*Power over Undead/ }),
  );
  expect(screen.getByText(/1 of 2 left across all abilities/)).toBeVisible();
  expect(screen.getByText(/Extra Cleric channels · 0 of 0 left/)).toBeVisible();
});
