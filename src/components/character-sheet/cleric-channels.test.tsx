import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { expect, test, vi } from 'vitest';
import {
  calculateCharacterSheet,
  type CharacterSheetCatalogEntry,
} from '../../lib/character-sheet';
import {
  baseClass,
  baseScores,
  classLevelSheet,
} from '../../lib/character-sheet-rule-value-fixture';
import type { PlayState } from '../../lib/sheet-play';
import { buildSheet } from './character-sheet-test-fixture';
import {
  playForm,
  playResources,
  saveValues,
  type Resource,
} from './play-resources';
import { buildCharacterSheetView } from './character-sheet-view-model';
import { RuleValueChips } from './rule-value-chips';
import { TrackingRow } from './tracking-row';
import { tracking } from './daily-tracking';
import { TrackingEditor } from './tracking-editor';
import {
  indexEntryRuleValues,
  repeatedClericChannels,
} from './entry-rule-values';
import {
  PendingEdits,
  type PendingEdit,
} from '../campaign-shell/pending-edits';

vi.mock('../use-initial-migration-maintenance', () => ({
  useInitialMigrationMaintenance: () => ({ readOnly: false }),
}));

const key = 'classFeat_channelEnergy';
const channel: CharacterSheetCatalogEntry = {
  _id: 'channel',
  ruleIdentity: 'pf1/kXXz1lO4i7CibHJ9',
  name: 'Channel Energy',
  detail: { kind: 'classFeature' },
  modifiers: [],
  ruleValues: [
    {
      kind: 'dailyMaximum',
      key,
      unit: 'uses',
      amount: { formula: '3 + @ability.cha.mod' },
    },
  ],
};
function channels(
  charisma: number,
  mixed: boolean | 'school' = false,
  {
    feat = true,
    manual = 'active',
  }: {
    feat?: boolean;
    manual?: 'active' | 'inactive' | 'other' | 'removed' | 'reselected';
  } = {},
) {
  const other = { ...channel, _id: 'other', ruleIdentity: 'other' };
  const sheet = classLevelSheet(
    mixed ? ['cleric', 'paladin', 'paladin', 'paladin', 'paladin'] : ['cleric'],
    [
      {
        _id: manual === 'reselected' ? 'new-selection' : 'manual',
        kind: 'classFeature',
        active: manual !== 'inactive',
        catalogEntryId: manual === 'other' ? 'other' : 'channel',
        state: { kind: 'classFeature' },
      },
      {
        _id: 'third',
        kind: 'classFeature',
        active: mixed === 'school',
        catalogEntryId: 'channel',
        state: { kind: 'classFeature' },
      },
      {
        _id: 'school',
        kind: 'classFeature',
        active: mixed === 'school',
        catalogEntryId: 'school',
        state: { kind: 'classFeature' },
      },
      {
        _id: 'extra',
        kind: 'feat',
        active: feat,
        catalogEntryId: 'feat',
        state: { kind: 'feat' },
      },
    ],
    [
      baseScores({ charisma }),
      baseClass('cleric', 'Cleric', [
        { classLevel: 1, catalogEntryId: 'channel' },
      ]),
      channel,
      other,
      baseClass('paladin', 'Paladin', [
        { classLevel: 4, catalogEntryId: 'positive' },
      ]),
      {
        _id: 'positive',
        name: 'Channel Positive Energy',
        ruleIdentity: 'pf1/tHObxrPeyhimmz9V',
        detail: { kind: 'classFeature' },
        modifiers: [],
      },
      {
        _id: 'school',
        name: 'Necromancy',
        ruleIdentity: 'pf1/ZuFI7iaKeWv3n5pA',
        modifiers: [],
        detail: { kind: 'classFeature' },
      },
      {
        _id: 'feat',
        name: 'Extra Channel',
        ruleIdentity: 'feat',
        modifiers: [],
        detail: { kind: 'feat', repeatable: 'yes' },
        ruleValues: [
          {
            kind: 'dailyMaximumIncrease',
            key,
            amount: 2,
            shared: 'extraChannel',
            oncePerSource: true,
          },
        ],
      },
    ],
  );
  const { dailyMaxima, resolvedEntries } = calculateCharacterSheet({
    ...sheet,
    entries: sheet.entries.filter(
      (row) => manual !== 'removed' || row._id !== 'manual',
    ),
  });
  const snapshot = buildSheet({
    hasRaces: true,
    extraCatalog: [channel, other],
  });
  return {
    ...snapshot,
    calculated: { ...snapshot.calculated, dailyMaxima, resolvedEntries },
  };
}

function Counters({
  resources,
  saved,
}: {
  resources: Resource[];
  saved?: PlayState;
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
          rested={false}
          change={(index, value) => form.setValue(`rows.${index}.value`, value)}
          remove={() => undefined}
        />
      ))}
    </>
  );
}

test.each([false, true])(
  'duplicate grants keep both spends against one allowance with Extra Channel %s',
  (feat) => {
    const snapshot = channels(18, false, { feat });
    const ordinary = snapshot.calculated.dailyMaxima.filter(
      (m) => m.key === key,
    );
    expect(ordinary.map((m) => m.value)).toEqual([7, 7]);
    const saved = {
      rows: ordinary.map((m) => ({
        key: 'daily:0:' + m.entryId,
        value: m.entryId === 'manual' ? 1 : 2,
      })),
    };
    for (const dailyMaxima of [
      snapshot.calculated.dailyMaxima,
      [...snapshot.calculated.dailyMaxima].reverse(),
    ]) {
      const { resources } = playResources({
        ...snapshot,
        calculated: { ...snapshot.calculated, dailyMaxima },
      });
      expect(
        resources.filter((r) => r.limit !== undefined).map((r) => r.limit),
      ).toEqual([7]);
      const form = playForm(resources, saved);
      expect(saveValues(form, saved).rows).toHaveLength(2);
      expect(saveValues(form, saved).rows).toEqual(
        expect.arrayContaining(saved.rows),
      );
      const view = render(<Counters resources={resources} saved={saved} />);
      expect(screen.getByText(/4 of 7 left/)).toBeVisible();
      expect(screen.getAllByText(/of 7 left/)).toHaveLength(1);
      const inputs = screen.getAllByRole('spinbutton', {
        name: /^Channel Energy/,
      });
      expect(inputs).toHaveLength(2);
      expect(screen.getByText(/^Class grant/)).toBeVisible();
      expect(screen.getByText(/^Manual selection/)).toBeVisible();
      expect(
        screen.queryAllByText(
          /Spending here leaves separate extras unchanged\./,
        ),
      ).toHaveLength(feat ? 1 : 0);
      expect(screen.queryByText(/shared extras/)).toBeNull();
      fireEvent.change(screen.getByDisplayValue('1'), {
        target: { value: '6' },
      });
      expect(screen.getByText(/1 over the daily allowance/)).toBeVisible();
      view.unmount();
    }
  },
);

test.each([false, true])(
  'negative Cleric bases constrain the feat with Paladin %s',
  (mixed) => {
    const snapshot = channels(1, mixed);
    const maxima = snapshot.calculated.dailyMaxima;
    expect(
      maxima.filter((m) => m.key === key).map((m) => m.floor?.sum),
    ).toEqual([-2, -2]);
    const grants = maxima.filter((m) => m.key === 'extraChannel');
    expect(grants).toMatchObject([{ value: 2 }]);
    expect(grants[0]?.pool?.targets).toHaveLength(mixed ? 2 : 1);
    const { resources } = playResources(snapshot);
    render(
      <>
        <RuleValueChips {...grantValues(snapshot)} />
        <Counters resources={resources} />
      </>,
    );
    expect(
      screen.getByText(
        mixed ? 'Shared grant · 2/day' : 'Grant · 2/day before the minimum',
      ),
    ).toBeVisible();
    expect(
      screen.getByText(/Extra Cleric channels · 0 of 0 left/),
    ).toBeVisible();
    expect(Boolean(screen.queryByText(/Check a split/))).toBe(mixed);
    if (!mixed)
      expect(
        screen.queryByText(/shared grant|across all abilities|up to/i),
      ).toBeNull();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Increase Extra Channel · Channel Energy',
      }),
    );
    expect(
      screen.getByRole('spinbutton', {
        name: 'Extra Channel · Channel Energy spent',
      }),
    ).toHaveValue(1);
    expect(screen.getByText(/spent above the current limit/)).toBeVisible();
  },
);

test('both feature rows identify the same Cleric allowance', () => {
  const snapshot = channels(18);
  const features = buildCharacterSheetView(snapshot)
    .grants.find((section) => section.kind === 'classFeature')!
    .rows.filter((row) => row.dailyMaxima?.some((m) => m.key === key));
  expect(features).toHaveLength(2);
  render(
    <>
      {features.map((row) => (
        <RuleValueChips key={row.rowId} dailyMaxima={row.dailyMaxima} />
      ))}
    </>,
  );
  expect(screen.getAllByText('One Cleric allowance · 7/day')).toHaveLength(2);
});

function grantValues(snapshot: ReturnType<typeof channels>) {
  return indexEntryRuleValues(
    snapshot.calculated,
    repeatedClericChannels(snapshot),
  )('extra');
}

test.each([1, 3, 18])(
  'a different definition with the same target stays separate at Cha %i',
  (cha) => {
    const snapshot = channels(cha, false, { manual: 'other' });
    const { resources } = playResources(snapshot);
    const limit = cha === 18 ? 7 : 0;
    expect(
      resources.filter((r) => r.key.startsWith('daily:0:')).map((r) => r.limit),
    ).toEqual([limit, limit]);
    expect(repeatedClericChannels(snapshot).size).toBe(0);
    expect(
      resources.find((r) => r.key === extraKey)?.shared?.clericOnly,
    ).toBeUndefined();
    render(
      <>
        <RuleValueChips {...grantValues(snapshot)} />
        <Counters resources={resources} />
      </>,
    );
    expect(screen.queryByText(/before the minimum$/)).toBeNull();
    if (cha === 3) expect(screen.getByText(/up to 1 of 1 left/)).toBeVisible();
    if (cha !== 18)
      expect(
        screen.getByText(
          cha === 1
            ? /gives 0 Cleric channels\. Check a split with your GM\.$/
            : /gives 1 Cleric channel\. Check a split with your GM\.$/,
        ),
      ).toBeVisible();
  },
);

test.each([null, 0, -1])(
  'a second raw value of %s cannot confirm a base of -2',
  (sum) => {
    const sheet = channels(1, false, { feat: false });
    const dailyMaxima = sheet.calculated.dailyMaxima.map((row) =>
      row.entryId === 'manual'
        ? {
            ...row,
            value: sum === null ? null : 0,
            floor: sum ? { sum } : undefined,
          }
        : row,
    );
    const { resources } = playResources({
      ...sheet,
      calculated: { ...sheet.calculated, dailyMaxima },
    });
    expect(resources.map((row) => row.limit)).toEqual(
      sum === null ? [0] : [0, 0],
    );
    expect(resources.some((row) => row.ordinaryChannels)).toBe(false);
  },
);

test('spending on an active copy past the tracking limit still counts', () => {
  const sheet = channels(18, false, { feat: false });
  const [first, second] = sheet.calculated.dailyMaxima;
  const dailyMaxima = [
    ...Array.from({ length: 299 }, (_, i) => ({
      ...first!,
      key: 'other',
      entryId: String(i),
    })),
    first!,
    second!,
  ];
  const saved = { rows: [{ key: 'daily:0:' + second!.entryId, value: 3 }] };
  const { resources, truncated } = playResources({
    ...sheet,
    entries: sheet.entries.map((entry) =>
      entry.kind === 'base'
        ? { ...entry, play: { revision: 1, data: saved } }
        : entry,
    ),
    calculated: { ...sheet.calculated, dailyMaxima },
  });
  expect(truncated).toBe(true);
  expect(
    savedTracking(
      { ...sheet, calculated: { ...sheet.calculated, dailyMaxima } },
      saved,
    ).notices,
  ).toEqual([]);
  expect(saveValues(playForm(resources, saved), saved)).toEqual(saved);
  render(<Counters resources={resources.slice(-1)} saved={saved} />);
  expect(screen.getByText(/4 of 7 left/)).toHaveTextContent(
    '3 spent on abilities outside this list',
  );
});

test('three copies keep one allowance beside the Paladin and school', () => {
  const snapshot = channels(3, 'school');
  expect(
    snapshot.calculated.dailyMaxima.filter((row) => row.key === key),
  ).toHaveLength(3);
  const { resources } = playResources(snapshot);
  render(<Counters resources={resources} />);
  expect(
    screen.getAllByRole('spinbutton', { name: /^Channel Energy/ }),
  ).toHaveLength(3);
  expect(screen.getAllByText(/0 of 0 left/)).toHaveLength(1);
  expect(
    screen.getByText(/Extra Cleric channels · up to 1 of 1 left/),
  ).toBeVisible();
  fireEvent.click(
    screen.getByRole('button', { name: 'Increase Extra Channel · Necromancy' }),
  );
  expect(screen.getAllByText(/1 of 2 left across all abilities/)).toHaveLength(
    2,
  );
  expect(
    screen.getByText(/Extra Cleric channels · up to 1 of 1 left/),
  ).toBeVisible();
});

const extraKey = 'daily:pool:extraChannel:' + key;
const manualKey = 'daily:0:manual';

test.each([1, 2, 3, 4, 18])(
  'the grant and usable channels at Charisma %i',
  (cha) => {
    const amount = cha === 1 ? 0 : cha < 4 ? 1 : 2;
    for (const mixed of [false, true]) {
      const snapshot = channels(cha, mixed);
      const { resources } = playResources(snapshot);
      const extra = resources.find((r) => r.key === extraKey)!;
      expect(extra.shared?.amount).toBe(amount);
      const noun = amount === 1 ? 'channel' : 'channels';
      const split = mixed ? ' Check a split with your GM.' : '';
      expect(extra.instruction).toBe(
        amount === 2
          ? undefined
          : `With a base of ${amount - 2}, applying all 2 extra uses before the minimum of zero gives ${amount} Cleric ${noun}.${split}`,
      );
      const view = render(<RuleValueChips {...grantValues(snapshot)} />);
      const label =
        amount < 2 ? 'Grant · 2/day before the minimum' : 'Grant · 2/day';
      expect(
        screen.getByText(mixed ? 'Shared grant · 2/day' : label),
      ).toBeVisible();
      view.unmount();
    }
  },
);

function savedTracking(snapshot: ReturnType<typeof channels>, data: PlayState) {
  return tracking({
    ...snapshot,
    entries: snapshot.entries.map((entry) =>
      entry.kind === 'base' ? { ...entry, play: { revision: 1, data } } : entry,
    ),
  });
}

function spending() {
  return {
    rows: [
      { key: manualKey, value: 1 },
      { key: 'daily:0:grant:6:cleric:1:20:pf1/kXXz1lO4i7CibHJ9', value: 2 },
    ],
  };
}

test('mixed edits use the original keys and only the first input carries a balance', () => {
  const snapshot = channels(18, true);
  const saved = spending();
  saved.rows.push({ key: extraKey, value: 1 });
  const { resources } = savedTracking(snapshot, saved);
  const keys = saved.rows.slice(0, 2).map((row) => row.key);
  const ordinary = resources.filter((r) => keys.includes(r.key));
  expect(ordinary.map((r) => r.key)).toEqual(keys);
  expect(ordinary.map((r) => r.limit)).toEqual([7, undefined]);
  expect(ordinary[0]?.ordinaryChannels?.keys).toEqual(keys);
  expect(ordinary[1]?.ordinaryChannels).toBeUndefined();
  const view = render(<Counters resources={resources} saved={saved} />);
  expect(screen.getByText(/4 of 7 left/)).toBeVisible();
  expect(screen.getByText(/^Manual selection/)).toHaveTextContent(
    'Spending here leaves shared extras unchanged.',
  );
  expect(screen.getByText(/^Class grant/)).not.toHaveTextContent(
    'shared extras',
  );
  for (const [i, row] of ordinary.entries()) {
    const index = resources.indexOf(row);
    const input = view.container.querySelector(
      `input[name="rows.${index}.value"]`,
    )!;
    expect(input).toHaveValue(i + 1);
    fireEvent.change(input, { target: { value: String(i + 2) } });
    expect(screen.getByText(`${3 - i} of 7 left`)).toBeVisible();
    expect(
      screen.getAllByText(/1 of 2 left across all abilities/),
    ).toHaveLength(2);
  }
});

test.each([
  ['Cleric Channel', 'Cleric Channel'],
  ['   ', 'Channel Energy'],
])('the disabled copy notice uses the definition name %j', (name, expected) => {
  const snapshot = channels(3, false, { manual: 'inactive' });
  const catalogEntries = snapshot.catalogEntries.map((row) =>
    row._id === channel._id ? { ...row, name } : row,
  );
  expect(
    savedTracking({ ...snapshot, catalogEntries }, spending()).notices,
  ).toMatchObject([{ key: manualKey, name: expected, spent: 1 }]);
});

test('only an identified disabled copy discloses a saved spend', () => {
  const active = channels(18, false, { feat: false });
  const saved = spending();
  for (const manual of ['inactive', 'removed', 'other', 'active'] as const) {
    const snapshot = channels(18, false, { manual, feat: false });
    const live = savedTracking(snapshot, saved);
    expect(live.notices.map((n) => [n.key, n.spent])).toEqual(
      manual === 'inactive' ? [[manualKey, 1]] : [],
    );
    expect(saveValues(playForm(live.resources, saved), saved).rows).toEqual(
      expect.arrayContaining(saved.rows),
    );
    if (manual === 'inactive') {
      for (const row of [
        { key: manualKey, value: 0 },
        { key: 'daily:1:manual', value: 1 },
        { key: 'daily:0:missing', value: 1 },
      ]) {
        expect(savedTracking(snapshot, { rows: [row] }).notices).toEqual([]);
      }
    }
  }
  const dailyMaxima = active.calculated.dailyMaxima.map((m) =>
    m.entryId === 'manual' ? { ...m, value: null } : m,
  );
  expect(
    savedTracking(
      { ...active, calculated: { ...active.calculated, dailyMaxima } },
      saved,
    ).notices,
  ).toEqual([
    expect.objectContaining({ key: manualKey, spent: 1, reason: 'unresolved' }),
  ]);
});

test('reselection uses a fresh key without inheriting or losing the old spend', () => {
  const snapshot = channels(18, false, { manual: 'reselected', feat: false });
  const saved = spending();
  const { resources, notices } = savedTracking(snapshot, saved);
  expect(notices).toEqual([]);
  const form = playForm(resources, saved);
  expect(form.rows).toEqual([
    { key: 'daily:0:new-selection', value: 0 },
    saved.rows[1],
  ]);
  expect(saveValues(form, saved).rows).toEqual([saved.rows[1], saved.rows[0]]);
  render(<Counters resources={resources} saved={saved} />);
  expect(screen.getByText('5 of 7 left')).toBeVisible();
  expect(screen.queryByText(/inactive/)).toBeNull();
});

test('rest is pending until saved and an incoming change blocks a stale save', async () => {
  const snapshot = channels(18, false, { manual: 'inactive', feat: false });
  const saved = spending();
  const pending = new Set<PendingEdit>();
  const save = vi.fn(async (_data: PlayState) => undefined);
  const noop = () => undefined;
  const editor = (data: PlayState, changed = false, active = false) => {
    const sheet = active ? channels(18, false, { feat: false }) : snapshot;
    return (
      <PendingEdits.Provider value={pending}>
        <TrackingEditor
          current={savedTracking(sheet, data)}
          reveal={noop}
          dirty
          changed={changed}
          companion={false}
          begin={noop}
          discard={noop}
          save={save}
        />
      </PendingEdits.Provider>
    );
  };
  const view = render(editor(saved));
  const notice =
    'Channel Energy · 1 use spent on an inactive entry. Excluded from the current allowance.';
  const click = (name: string) => fireEvent.click(screen.getByText(name));
  expect(screen.getByText(notice)).toBeVisible();
  expect(screen.getByText(/5 of 7 left/)).toBeVisible();
  click('Save tracking');
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith({
      rows: expect.arrayContaining(saved.rows),
    }),
  );
  view.unmount();
  const reread = save.mock.calls[0]![0];
  const next = render(editor(reread));
  expect(screen.getByText(notice)).toBeVisible();
  click('Restore daily uses');
  expect(screen.queryByText(notice)).toBeNull();
  expect(screen.getByText(/7 of 7 left/)).toBeVisible();
  click('Discard edits');
  expect(screen.getByText(notice)).toBeVisible();
  expect(save).toHaveBeenCalledTimes(1);
  next.unmount();
  const enabled = render(editor(reread, false, true));
  expect(screen.queryByText(notice)).toBeNull();
  expect(screen.getByText('4 of 7 left')).toBeVisible();
  click('Restore daily uses');
  expect(screen.getByText('7 of 7 left')).toBeVisible();
  expect([...pending][0]?.save).toBeDefined();
  enabled.rerender(editor(reread, true, true));
  expect([...pending][0]?.save).toBeUndefined();
  expect(screen.getByText('Save tracking')).toBeDisabled();
  expect(save).toHaveBeenCalledTimes(1);
  enabled.unmount();
  const fresh = render(editor(reread));
  click('Restore daily uses');
  click('Save tracking');
  await waitFor(() => expect(save).toHaveBeenLastCalledWith({ rows: [] }));
  fresh.unmount();
  render(editor(save.mock.calls[1]![0]));
  expect(screen.queryByText(notice)).toBeNull();
  expect(screen.getByText(/7 of 7 left/)).toBeVisible();
});

test.each([1, 2, 3])(
  'one Cleric grant beside a Paladin at Charisma %i',
  (cha) => {
    const snapshot = channels(cha, true, { manual: 'removed' });
    const { resources } = playResources(snapshot);
    const extra = resources.find((row) => row.key === extraKey)!;
    expect(extra.shared?.amount).toBe(cha === 1 ? 0 : 1);
    expect(extra.instruction).toBe(
      cha === 1
        ? 'With a base of -2, applying all 2 extra uses before the minimum of zero gives 0 Cleric channels. Check a split with your GM.'
        : 'With a base of -1, applying all 2 extra uses before the minimum of zero gives 1 Cleric channel. Check a split with your GM.',
    );
  },
);
