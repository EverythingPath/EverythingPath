import { fireEvent, render, screen } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { expect, test } from 'vitest';
import {
  baseScores,
  classLevelSheet,
} from '../../lib/character-sheet-rule-value-fixture';
import {
  calculateCharacterSheet,
  type DailyMaximum,
} from '../../lib/character-sheet';
import type { PlayState } from '../../lib/sheet-play';
import { buildSheet } from './character-sheet-test-fixture';
import {
  playForm,
  playResources,
  saveValues,
  unassignedExtras,
  type Resource,
} from './play-resources';
import { tracking } from './daily-tracking';
import { TrackingSummary } from './tracking-summary';
import { TrackingRow } from './tracking-row';

function counters(
  maximum: DailyMaximum,
  saved?: PlayState,
  ...other: DailyMaximum[]
) {
  const snapshot = buildSheet({});
  return playResources({
    ...snapshot,
    entries: snapshot.entries.map((entry) =>
      entry.kind === 'base' && saved
        ? { ...entry, play: { revision: 1, data: saved } }
        : entry,
    ),
    calculated: { ...snapshot.calculated, dailyMaxima: [maximum, ...other] },
  }).resources;
}

function Rows({
  resources,
  saved,
  rested = false,
}: {
  resources: Resource[];
  saved: PlayState;
  rested?: boolean;
}) {
  const form = useForm({ defaultValues: playForm(resources, saved) });
  return (
    <>
      {resources.map((resource, i) => (
        <TrackingRow
          key={resource.key}
          i={i}
          resource={resource}
          form={form}
          collections={[]}
          rested={rested}
          change={(index, value) => form.setValue(`rows.${index}.value`, value)}
          remove={() => undefined}
        />
      ))}
    </>
  );
}

const channel = {
  key: 'classFeat_channelEnergy',
  ruleValueIndex: 1,
  entryId: 'grant',
  unit: 'uses',
  sources: [{ entryId: 'grant', name: 'Channel Energy' }],
} as const;
function channels(value: number, saved?: PlayState) {
  return counters(
    {
      ...channel,
      sources: [...channel.sources],
      value,
      pool: {
        key: 'extraChannel',
        amount: 2,
        targets: [{ key: channel.key, name: 'Channel Energy' }],
      },
    },
    saved,
  );
}

test.each(
  (
    [
      [6, 4, 0, 2],
      [6, 5, 0, 1],
      [6, 6, 0, 0],
      [6, 7, 0, -1],
      [6, 4, 1, 1],
      [6, 5, 1, 0],
      [11, 10, 0, 1],
      [11, 9, 1, 1],
      [11, 10, 1, 0],
      [11, 11, 0, 0],
      [11, 12, 0, -1],
      [1, 1, 0, 0],
    ] as const
  ).map(([value, base, extra, left]) => ({ value, base, extra, left })),
)(
  'one balance from $value with $base base and $extra extra spent',
  ({ value, base, extra, left }) => {
    const old = counters({ ...channel, sources: [...channel.sources], value });
    const form = playForm(old);
    form.rows[0]!.value = base;
    const prior = saveValues(form);
    expect(prior.rows).toEqual([{ key: 'daily:1:grant', value: base }]);
    const resources = channels(value, prior);
    const upgraded = playForm(resources, prior);
    expect(saveValues(upgraded, prior)).toEqual(prior);
    upgraded.rows[1]!.value = extra;
    const saved = saveValues(upgraded, prior);
    const { container } = render(
      <Rows resources={channels(value, saved)} saved={saved} />,
    );
    const inputs = screen.getAllByRole('spinbutton');
    expect(inputs[0]).toHaveValue(base);
    expect(inputs[1]).toHaveValue(extra);
    expect(container).toHaveTextContent(
      left < 0 ? '1 over the daily allowance' : `${left} of ${value} left`,
    );
    expect(container).toHaveTextContent(
      `Recorded spending · ${base} base · ${extra} extra`,
    );
    expect(
      container.textContent?.match(/ left| over the daily allowance/g),
    ).toHaveLength(1);
  },
);

test.each([
  [8, '1 of 9 left'],
  [9, '0 of 9 left'],
  [10, '1 over the daily allowance'],
  [11, '2 over the daily allowance'],
] as const)(
  'losing Extra Channel with %i spent keeps the recorded count',
  (spent, balance) => {
    const form = playForm(channels(11));
    form.rows[0]!.value = spent;
    const saved = saveValues(form);
    const plain = counters(
      { ...channel, sources: [...channel.sources], value: 9 },
      saved,
    );
    expect(saveValues(playForm(plain, saved), saved)).toEqual(saved);
    const { container } = render(<Rows resources={plain} saved={saved} />);
    expect(screen.getByRole('spinbutton')).toHaveValue(spent);
    expect(container).toHaveTextContent(balance);
    expect(container).not.toHaveTextContent(/-\d+ of/);
  },
);

test('adding a second channel leaves all eleven spends on the original host', () => {
  const saved = { rows: [{ key: 'daily:1:grant', value: 11 }] };
  const mixed = counters(
    { ...channel, sources: [...channel.sources], value: 9 },
    saved,
    {
      key: 'extraChannel',
      entryId: 'feat',
      ruleValueIndex: 0,
      unit: 'uses',
      value: 2,
      sources: [],
      pool: {
        key: 'extraChannel',
        amount: 2,
        targets: [
          { key: channel.key, name: 'Channel Energy' },
          { key: 'school', name: 'Power over Undead' },
        ],
      },
    },
  );
  const view = render(<Rows resources={mixed} saved={saved} />);
  const [host, cleric, school] = view.container.children;
  expect(host).toHaveTextContent(
    'Channel Energy · uses · 2 over the daily allowance',
  );
  expect(host).toHaveTextContent(
    'This balance covers only this ability’s own uses. Spending here leaves shared extras unchanged.',
  );
  for (const [row, name] of [
    [cleric, 'Channel Energy'],
    [school, 'Power over Undead'],
  ] as const) {
    expect(row).toHaveTextContent('Extra Channel · ' + name);
    expect(row).toHaveTextContent('2 of 2 left across all abilities');
    expect(row).toHaveTextContent(
      'Only spending recorded as extras reduces this pool.',
    );
  }
  const inputs = screen.getAllByRole('spinbutton');
  expect(inputs).toHaveLength(3);
  expect(inputs[0]).toHaveValue(11);
  expect(inputs[1]).toHaveValue(0);
  expect(inputs[2]).toHaveValue(0);
  fireEvent.change(inputs[1]!, { target: { value: '-1' } });
  for (const row of [cleric, school])
    expect(row).not.toHaveTextContent(/left|over the daily/);
  expect(host).toHaveTextContent('2 over the daily allowance');
  const reloaded = saveValues(playForm(mixed, saved), saved);
  expect(reloaded).toEqual(saved);
  view.unmount();
  const restored = render(
    <Rows resources={channels(11, reloaded)} saved={reloaded} />,
  );
  expect(restored.container).toHaveTextContent('0 of 11 left');
  expect(restored.container).toHaveTextContent('11 base · 0 extra');
});

test('hidden spending counts after removing a Rage host and until rest', () => {
  const rage: DailyMaximum = {
    key: 'classFeat_rage',
    entryId: 'rage',
    ruleValueIndex: 0,
    sources: [{ entryId: 'rage', name: 'Rage' }],
    unit: 'rounds',
    value: 18,
    pool: {
      key: 'extraRage',
      amount: 6,
      targets: [{ key: 'classFeat_rage', name: 'Rage' }],
    },
  };
  const saved = {
    rows: [
      { key: 'daily:0:rage', value: 13 },
      { key: 'daily:pool:extraRage:classFeat_bloodrage', value: 4 },
    ],
  };
  const plain = counters({ ...rage, pool: undefined, value: 12 }, saved);
  expect(
    unassignedExtras(plain, saved, [{ ...rage, pool: undefined, value: 12 }]),
  ).toEqual([
    { name: 'Extra Rage', unit: 'rounds', spent: 4, reason: 'inactive' },
  ]);
  expect(unassignedExtras(counters(rage, saved), saved, [rage])).toEqual([]);
  const withoutFeat = render(<Rows resources={plain} saved={saved} />);
  expect(withoutFeat.container).toHaveTextContent('1 over the daily allowance');
  expect(saveValues(playForm(plain, saved), saved)).toEqual(saved);
  withoutFeat.unmount();
  const resources = counters(rage, saved);
  const { container } = render(<Rows resources={resources} saved={saved} />);
  expect(container).toHaveTextContent('1 of 18 left');
  expect(container).toHaveTextContent(
    '4 spent on abilities outside this list still counts against this allowance.',
  );
  fireEvent.click(screen.getByRole('button', { name: /Increase Extra Rage/ }));
  expect(container).toHaveTextContent('0 of 18 left');
  fireEvent.click(screen.getByRole('button', { name: /Increase Rage/ }));
  expect(container).toHaveTextContent('1 over the daily allowance');
  expect(saveValues(playForm([], saved), saved)).toEqual(saved);
  expect(saveValues(playForm([], saved), saved, true).rows).toEqual([]);
});

test('reservoir spending and timed effects survive capacity changes, edits and advancement', () => {
  const reservoir = (value: number) =>
    counters({
      key: 'classFeat_arcaneReservoir',
      entryId: 'reservoir',
      ruleValueIndex: 0,
      unit: 'points',
      value,
      sources: [{ entryId: 'reservoir', name: 'Arcane Reservoir' }],
    });
  const old = playForm(reservoir(5));
  const effect = { key: 'effect:1', label: 'Haste', value: 3 };
  old.rows[0]!.value = 4;
  old.rows.push(effect);
  const saved = saveValues(old);
  const current = playForm(reservoir(7), saved);
  expect(current.rows).toEqual([
    { key: 'daily:0:reservoir', value: 4 },
    effect,
  ]);
  current.rows[0]!.value = 8;
  const edited = saveValues(current, saved);
  const reloaded = saveValues(playForm(reservoir(7), edited), edited);
  expect(playForm(reservoir(8), reloaded).rows).toEqual([
    { key: 'daily:0:reservoir', value: 8 },
    effect,
  ]);
  const { container } = render(
    <Rows resources={reservoir(7)} saved={reloaded} />,
  );
  expect(screen.getByRole('spinbutton')).toHaveValue(8);
  expect(container).toHaveTextContent('regain points');
  expect(container).not.toHaveTextContent(/left|over the daily/);
});

test('a lower maximum and an absent feat or host never reallocate a saved split', () => {
  const saved = {
    rows: [
      { key: 'daily:1:grant', value: 5 },
      { key: 'daily:pool:extraChannel:classFeat_channelEnergy', value: 1 },
    ],
  };
  const removed = counters(
    { ...channel, sources: [...channel.sources], value: 4 },
    saved,
  );
  expect(removed).toHaveLength(1);
  expect(unassignedExtras(removed, saved, [])).toEqual([]);
  expect(unassignedExtras([], saved, [])).toEqual([
    { name: 'Extra Channel', unit: 'uses', spent: 1, reason: 'inactive' },
  ]);
  const withoutFeat = saveValues(playForm(removed, saved), saved);
  expect(withoutFeat).toEqual(saved);
  const withoutHost = saveValues(playForm([], withoutFeat), withoutFeat);
  expect(withoutHost).toEqual(saved);
  const view = render(
    <Rows resources={channels(5, withoutHost)} saved={withoutHost} />,
  );
  expect(view.container).toHaveTextContent('1 over the daily allowance');
  view.rerender(<Rows resources={channels(6, saved)} saved={saved} />);
  expect(view.container).toHaveTextContent('0 of 6 left');
  expect(view.container).toHaveTextContent('5 base · 1 extra');
});

test('limited destinations use their own names and supplied limits', () => {
  const targets = [
    { key: 'other', name: 'Other ability', limit: 1 },
    { key: 'pf1/tHObxrPeyhimmz9V', name: 'Channel Positive Energy', limit: 3 },
  ];
  const maximum: DailyMaximum = {
    key: 'extraChannel',
    entryId: 'feat',
    ruleValueIndex: 0,
    unit: 'uses',
    value: 4,
    sources: [],
    pool: { key: 'extraChannel', amount: 4, targets },
  };
  const { container } = render(
    <Rows resources={counters(maximum)} saved={{ rows: [] }} />,
  );
  expect(container).toHaveTextContent('Other ability channels');
  expect(container).not.toHaveTextContent(/Cleric/);
  expect(container).toHaveTextContent('3 extra channels');
});

test.each([
  {
    key: 'classFeat_channelEnergy',
    name: 'Channel Energy',
    feat: 'extraChannel',
    base: 9,
    amount: 2,
    unit: 'uses',
  },
  {
    key: 'classFeat_rage',
    name: 'Rage',
    feat: 'extraRage',
    base: 12,
    amount: 6,
    unit: 'rounds',
  },
  {
    key: 'classFeat_bloodrage',
    name: 'Bloodrage',
    feat: 'extraRage',
    base: 12,
    amount: 6,
    unit: 'rounds',
  },
] as const)(
  'a saved extra stays separate after removing the feat from $name',
  ({ key, name, feat, base, amount, unit }) => {
    const sheet = classLevelSheet(
      [],
      [
        {
          _id: 'grant',
          catalogEntryId: key,
          kind: 'classFeature',
          active: true,
          state: { kind: 'classFeature' },
        },
        {
          _id: 'selection',
          catalogEntryId: feat,
          kind: 'feat',
          active: true,
          state: { kind: 'feat' },
        },
      ],
      [
        baseScores(),
        {
          _id: key,
          ruleIdentity: key,
          name,
          modifiers: [],
          detail: { kind: 'classFeature' },
          ruleValues: [{ kind: 'dailyMaximum', key, unit, amount: base }],
        },
        {
          _id: feat,
          ruleIdentity: feat,
          name: feat,
          modifiers: [],
          detail: { kind: 'feat', repeatable: 'yes' },
          ruleValues: [
            {
              kind: 'dailyMaximumIncrease',
              key: feat === 'extraRage' ? 'classFeat_rage' : key,
              amount,
              shared: feat,
              ...(feat === 'extraChannel' && { oncePerSource: true }),
            },
          ],
        },
      ],
    );
    const activeMaxima = calculateCharacterSheet(sheet).dailyMaxima;
    expect(activeMaxima).toMatchObject([
      {
        key,
        unit,
        value: base + amount,
        pool: { key: feat, amount, targets: [{ key, name }] },
      },
    ]);
    const [activeMaximum] = activeMaxima;
    const wrongUnit = unit === 'rounds' ? 'uses' : 'rounds';
    const wrong = calculateCharacterSheet({
      ...sheet,
      catalogEntries: sheet.catalogEntries.map((entry) =>
        entry._id === key
          ? {
              ...entry,
              ruleValues: [
                { kind: 'dailyMaximum', key, unit: wrongUnit, amount: base },
              ],
            }
          : entry,
      ),
    }).dailyMaxima;
    expect(wrong).toMatchObject([{ key, unit: wrongUnit, value: base }]);
    expect(wrong[0]?.pool).toBeUndefined();
    const [maximum] = calculateCharacterSheet({
      ...sheet,
      entries: sheet.entries.filter((entry) => entry.kind !== 'feat'),
    }).dailyMaxima;
    const saved = {
      rows: [
        { key: 'daily:0:grant', value: base },
        { key: 'daily:pool:' + feat + ':' + key, value: 1 },
      ],
    };
    expect(counters(wrong[0]!, saved)[0]?.inactiveExtra).toBeUndefined();
    const plain = counters(maximum!, saved);
    const reloaded = saveValues(playForm(plain, saved), saved);
    expect(reloaded).toEqual(saved);
    const view = render(<Rows resources={plain} saved={reloaded} />);
    expect(view.container.children[0]).toHaveTextContent(
      '0 of ' + base + ' left',
    );
    expect(view.container.children[0]).toHaveTextContent(
      (unit === 'rounds' ? '1 round' : '1 use') +
        ' spent. The extra counter is inactive. Excluded from this allowance.',
    );
    view.rerender(<Rows resources={plain} saved={reloaded} rested />);
    expect(view.container).not.toHaveTextContent('extra counter is inactive');
    expect(saveValues(playForm(plain), reloaded, true).rows).toEqual([]);
    view.rerender(<Rows resources={plain} saved={reloaded} />);
    expect(view.container.children[0]).toHaveTextContent(
      (unit === 'rounds' ? '1 round' : '1 use') +
        ' spent. The extra counter is inactive. Excluded from this allowance.',
    );
    view.unmount();
    const active = counters(activeMaximum!, reloaded);
    const restored = render(<Rows resources={active} saved={reloaded} />);
    expect(restored.container.children[0]).toHaveTextContent(
      amount - 1 + ' of ' + (base + amount) + ' left',
    );
    expect(restored.container.children[0]).toHaveTextContent(
      base + ' base · 1 extra',
    );
    expect(restored.container.children[1]).not.toHaveTextContent(
      /left|over the daily|extra counter is inactive/,
    );
    expect(saveValues(playForm(active, reloaded), reloaded)).toEqual(saved);
  },
);

test('Bloodrage keeps all 18 rounds on its 12-round counter when Rage joins', () => {
  const host: DailyMaximum = {
    ...channel,
    key: 'classFeat_bloodrage',
    unit: 'rounds',
    sources: [{ entryId: 'grant', name: 'Bloodrage' }],
    value: 12,
  };
  const saved = { rows: [{ key: 'daily:1:grant', value: 18 }] };
  const rage: DailyMaximum = {
    ...host,
    key: 'classFeat_rage',
    entryId: 'rage',
    sources: [{ entryId: 'rage', name: 'Rage' }],
  };
  const resources = counters(host, saved, rage, {
    ...host,
    key: 'extraRage',
    value: 6,
    pool: {
      key: 'extraRage',
      amount: 6,
      targets: [
        { key: host.key, name: 'Bloodrage' },
        { key: 'classFeat_rage', name: 'Rage' },
      ],
    },
  });
  const { container } = render(<Rows resources={resources} saved={saved} />);
  expect(container.children[0]).toHaveTextContent(
    'Bloodrage · rounds · 6 over the daily allowance',
  );
  expect(container.children[0]).toHaveTextContent(
    'This balance covers only this ability’s own uses. Spending here leaves shared extras unchanged.',
  );
  expect(container.children[1]).toHaveTextContent(
    'Rage · rounds · 12 of 12 left',
  );
  expect(container.children[1]).toHaveTextContent(
    'This balance covers only this ability’s own uses. Spending here leaves shared extras unchanged.',
  );
  for (const [i, name] of [
    [2, 'Bloodrage'],
    [3, 'Rage'],
  ] as const) {
    expect(container.children[i]).toHaveTextContent('Extra Rage · ' + name);
    expect(container.children[i]).toHaveTextContent(
      '6 of 6 left across all abilities',
    );
    expect(container.children[i]).toHaveTextContent(
      'Only spending recorded as extras reduces this pool.',
    );
  }
});

test.each(['', '-1'])(
  'invalid count "%s" hides plain and combined balances',
  (value) => {
    const saved = { rows: [] };
    const plain = counters({
      ...channel,
      sources: [...channel.sources],
      value: 9,
    });
    const view = render(<Rows resources={plain} saved={saved} />);
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value } });
    expect(view.container).not.toHaveTextContent(/left|over the daily/);
    view.unmount();
    const combined = render(<Rows resources={channels(11)} saved={saved} />);
    fireEvent.change(screen.getAllByRole('spinbutton')[1]!, {
      target: { value },
    });
    expect(combined.container).not.toHaveTextContent(/left|over the daily/);
  },
);

test.each([
  [1, '1/2 left', '1 of 2 left'],
  [2, '0/2 left', '0 of 2 left'],
  [3, '1 over the daily allowance', '1 over the daily allowance'],
] as const)(
  'spell tracking shows %i spent collapsed and expanded',
  (value, summary, detail) => {
    const spellLevel = { key: 'spell:bard:1', name: 'Bard level 1' };
    const resources: Resource[] = [
      { ...spellLevel, spellLevel, kind: 'daily', limit: 2 },
    ];
    const saved = { rows: [{ key: spellLevel.key, value }] };
    const live = { ...tracking(buildSheet({})), resources, saved };
    const view = render(
      <TrackingSummary tracking={live} hidden={false} open={() => undefined} />,
    );
    expect(view.container).toHaveTextContent('Bard level 1 ' + summary);
    view.rerender(<Rows resources={resources} saved={saved} />);
    expect(view.container).toHaveTextContent('Bard level 1 · ' + detail);
  },
);
