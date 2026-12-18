import type { DailyMaximum } from '~/lib/character-sheet';
import type { PlayState } from '~/lib/sheet-play';
import {
  channelDestination,
  singleClericGrant,
  inactiveClericCopies,
  repeatedClericChannels,
  isReservoir,
  trainingDescription,
} from './entry-rule-values';
import type { CharacterSheetSnapshot } from './use-character-sheet';

export type Resource = {
  key: string;
  name: string;
  kind: 'prepared' | 'atWill' | 'daily' | 'stock' | 'effect';
  limit?: number;
  instruction?: string;
  inactiveExtra?: { key: string; value: number; unit: ExtraUnit };
  ordinaryChannels?: { keys: string[]; hiddenSpent: number };
  combined?: {
    total: number;
    extraKey: string;
    savedExtra: number;
    hiddenSpent: number;
  };
  shared?: {
    includedInHost?: boolean;
    clericOnly?: boolean;
    destination: string;
    prefix: string;
    amount: number;
    /** Shared grant before a negative base limits this destination. */
    poolAmount?: number;
    hiddenSpent: number;
    paladin: boolean;
  };
  spellLevel?: { key: string; name: string };
  /** Only ordinary slots can be filled from the spellbook. */
  slot?: { castingId: string; level: number };
};

// Core Rulebook, special substances and items. Tie reminders to reviewed
// identities so a player-created item never acquires an effect from its name.
const throwing = new Map([
  [
    'pf1/qozwdcnkxulxsepe',
    'Direct hit deals 1d6 acid. Splash deals 1 acid within 5 feet.',
  ],
  [
    'pf1/sUw8RMVNvDOCBl4u',
    'Direct hit deals 1d6 fire. Splash deals 1 fire within 5 feet. Track another 1d6 next round unless extinguished (full-round action, Reflex DC 15).',
  ],
  [
    'pf1/utncinnlwzscpzbd',
    'Entangle for 2d4 rounds. Reflex DC 15 to avoid sticking or falling in winged flight. Break free with Strength DC 17 or 15 slashing damage. Ineffective underwater or against Huge or larger creatures.',
  ],
]);

type Casting = CharacterSheetSnapshot['calculated']['spellcastings'][number];

export function playResources(snapshot: CharacterSheetSnapshot) {
  const resources: Resource[] = [];
  let truncated = false;
  const catalog = new Map(
    snapshot.catalogEntries.map((entry) => [String(entry._id), entry]),
  );
  const keys = new Set<string>();
  function add(row: Resource) {
    if (row.key.length > 240 || keys.has(row.key) || resources.length >= 300) {
      truncated = true;
      return;
    }
    resources.push(row);
    keys.add(row.key);
  }
  function addSpellLevel(
    casting: Casting,
    identity: string,
    slot: Casting['slots'][number],
  ) {
    if (slot.total === null) return;
    const name = `${casting.name} level ${slot.spellLevel}`;
    const key = `spell:${identity}:${slot.spellLevel}`;
    const spellLevel = { key, name };
    const atWill = slot.spellLevel === 0 && casting.cantrips;
    if (casting.type !== 'prepared' && !atWill && slot.total > 0) {
      add({ key, name, spellLevel, kind: 'daily', limit: slot.total });
    }
    if (casting.type === 'spontaneous') return;

    addPreparations({ casting, slot, spellLevel, atWill: Boolean(atWill) });
  }
  function addPreparations({
    casting,
    slot,
    spellLevel,
    atWill,
  }: {
    casting: Casting;
    slot: Casting['slots'][number];
    spellLevel: NonNullable<Resource['spellLevel']>;
    atWill: boolean;
  }) {
    const { key, name } = spellLevel;
    const kind = atWill || casting.type === 'hybrid' ? 'atWill' : 'prepared';
    const count =
      casting.type === 'hybrid'
        ? (slot.prepared ?? 0)
        : (slot.total ?? 0) - slot.extra;
    // Scores may exceed the table. Bound work before expanding bonus slots.
    const visible = Math.min(count, 300 - resources.length);
    if (visible < count) truncated = true;
    for (let i = 1; i <= visible; i++) {
      add({
        spellLevel,
        key: key + ':' + i,
        name: `${name} · slot ${i}`,
        slot: { castingId: casting.classEntryId, level: slot.spellLevel },
        kind,
      });
    }
    for (const extra of casting.extraSlots.slice(0, slot.extra)) {
      add({
        spellLevel,
        key: key + ':' + extra.kind,
        name: name + ' · ' + extra.label,
        kind,
      });
    }
  }
  function addStock() {
    for (const row of snapshot.entries) {
      if (row.kind !== 'item' || !row.active) continue;
      const item = catalog.get(row.catalogEntryId);
      if (item?.detail.kind !== 'item' || !item.detail.consumable) continue;
      const effect = throwing.get(item.ruleIdentity);
      add({
        key: 'stock:' + row._id,
        name: item.name,
        kind: 'stock',
        instruction:
          effect && 'Ranged touch attack, 10-foot range increment. ' + effect,
      });
    }
  }
  for (const casting of snapshot.calculated.spellcastings) {
    if (!casting.type) continue;
    const identity =
      catalog.get(casting.classEntryId)?.ruleIdentity ?? casting.classTag;
    for (const slot of casting.slots) {
      addSpellLevel(casting, identity, slot);
    }
  }
  const saved = snapshot.entries.find((entry) => entry.kind === 'base')?.play;
  const data = saved?.data;
  const repeated = repeatedClericChannels(snapshot);
  addDailyResources(snapshot.calculated.dailyMaxima, {
    saved: data,
    add,
    repeated,
  });
  linkClericSpending(resources, repeated, data);
  if (truncated) includeOmittedSpending(resources, keys, data);
  addStock();
  return { resources, truncated, saved };
}

// Keep every input and saved key. Only the first visible input carries
// the balance, including any active copies past the tracking row limit.
function linkClericSpending(
  resources: Resource[],
  channels: ReadonlyMap<DailyMaximum, string>,
  saved?: PlayState,
) {
  if (!channels.size) return;
  const origins = new Map(
    Array.from(channels, ([maximum, label]) => [dailyKey(maximum), label]),
  );
  const keys = new Set(origins.keys());
  const [first, ...copies] = resources.filter((row) => keys.has(row.key));
  if (!first) return;
  const visible = [first, ...copies].map((row) => row.key);
  for (const key of visible) keys.delete(key);
  const hiddenSpent =
    saved?.rows.reduce(
      (sum, row) => (keys.has(row.key) ? sum + row.value : sum),
      0,
    ) ?? 0;
  first.ordinaryChannels = { keys: visible, hiddenSpent };
  first.instruction =
    origins.get(first.key) +
    '. These Cleric entries share one ordinary allowance. Record each use once.' +
    (first.instruction ? ' ' + first.instruction : '');
  for (const [index, copy] of copies.entries()) {
    delete copy.limit;
    copy.name += ' · entry ' + (index + 2);
    copy.instruction =
      origins.get(copy.key) + '. Counts toward the same ordinary allowance.';
  }
}

// When the row limit cuts through a pool, the form cannot supply the
// omitted destinations' counts. Include their saved spending until rest.
function includeOmittedSpending(
  resources: Resource[],
  keys: ReadonlySet<string>,
  saved?: PlayState,
) {
  if (!saved) return;
  for (const { shared } of resources) {
    if (shared)
      shared.hiddenSpent = hiddenPoolSpend(shared.prefix, keys, saved);
  }
}

function clericChannelBase(maxima: readonly DailyMaximum[]) {
  const channels = maxima.filter(
    (row) => row.key === 'classFeat_channelEnergy' && row.unit === 'uses',
  );
  // Two grants can both show zero but have different sums before the floor.
  const sum = channels[0]?.floor?.sum;
  if (sum === undefined) return undefined;
  return channels.every((row) => row.value === 0 && row.floor?.sum === sum)
    ? sum
    : undefined;
}

function addDailyResources(
  maxima: readonly DailyMaximum[],
  {
    saved,
    add,
    repeated,
  }: {
    saved: PlayState | undefined;
    add: (resource: Resource) => void;
    repeated: ReadonlyMap<DailyMaximum, string>;
  },
) {
  const grant = singleClericGrant(maxima, repeated);
  const channelBase = clericChannelBase(maxima);
  const hostNotes = dailyHostNotes(maxima, saved);
  for (const maximum of maxima) {
    const { pool, value } = maximum;
    if (!pool || value === null) {
      const singleCleric = grant !== undefined && repeated.has(maximum);
      addDailyMaximum(maximum, add, hostNotes(maximum, singleCleric));
      continue;
    }
    const { prefix, hiddenSpent, combined } = poolSpending(
      { key: maximum.key, value, pool },
      saved,
    );
    addDailyMaximum(maximum, add, { combined });
    addExtraUses(
      { ...pool, amount: Math.min(value, pool.amount) },
      {
        prefix,
        hiddenSpent,
        includedInHost: Boolean(combined),
        singleCleric: maximum === grant?.maximum,
        add,
        channelBase: maximum.key === 'extraChannel' ? channelBase : undefined,
      },
    );
  }
}

function dailyHostNotes(maxima: readonly DailyMaximum[], saved?: PlayState) {
  const separate = new Set(
    maxima.flatMap(({ key, pool }) =>
      pool?.key === key ? pool.targets.map((target) => target.key) : [],
    ),
  );
  const savedCounts = savedRows(saved);
  // A destination can name several grants. Only associate a saved extra
  // with an individual counter when the destination identifies it uniquely.
  const counts = new Map<string, number>();
  for (const { key } of maxima) counts.set(key, (counts.get(key) ?? 0) + 1);
  return (maximum: DailyMaximum, singleCleric: boolean) => {
    if (separate.has(maximum.key)) {
      const extras = singleCleric ? 'separate' : 'shared';
      return {
        instruction: `This balance covers only this ability’s own uses. Spending here leaves ${extras} extras unchanged.`,
      };
    }
    const extra =
      counts.get(maximum.key) === 1
        ? inactiveSpend(maximum, savedCounts)
        : undefined;
    return extra?.value ? { inactiveExtra: extra } : {};
  };
}

type PoolKey = NonNullable<DailyMaximum['pool']>['key'];

// Keep the display names exhaustive over the engine's pool keys. Only
// destinations with their own daily maximum can carry a row-level note.
const extraPools = {
  extraChannel: {
    name: 'Extra Channel',
    unit: 'uses',
    hosts: ['classFeat_channelEnergy'],
  },
  extraRage: {
    name: 'Extra Rage',
    unit: 'rounds',
    hosts: ['classFeat_rage', 'classFeat_bloodrage'],
  },
} satisfies Record<
  PoolKey,
  { name: string; unit: DailyMaximum['unit']; hosts: string[] }
>;

type ExtraUnit = (typeof extraPools)[PoolKey]['unit'];

export function spentCount(value: number, unit: DailyMaximum['unit']) {
  return `${value} ${value === 1 ? unit.slice(0, -1) : unit}`;
}

function inactiveSpend(
  { key, unit }: DailyMaximum,
  saved: ReturnType<typeof savedRows>,
) {
  for (const [pool, definition] of Object.entries(extraPools)) {
    if (unit === definition.unit && definition.hosts.includes(key)) {
      const row = saved.get('daily:pool:' + pool + ':' + key);
      return row && { ...row, unit };
    }
  }
}

function dailyKey({
  ruleValueIndex,
  entryId,
}: Pick<DailyMaximum, 'ruleValueIndex' | 'entryId'>) {
  return `daily:${ruleValueIndex}:${entryId}`;
}

export function inactiveChannelNotices(
  snapshot: CharacterSheetSnapshot,
  saved?: PlayState,
) {
  if (!saved?.rows.length) return [];
  const copies = inactiveClericCopies(snapshot);
  if (!copies.length) return [];
  const names = new Map(copies.map((copy) => [dailyKey(copy), copy.name]));
  // A maximum still present (including unresolved or truncated rows)
  // already has its own spending treatment.
  for (const row of snapshot.calculated.dailyMaxima)
    names.delete(dailyKey(row));
  return saved.rows.flatMap(({ key, value }) => {
    const name = names.get(key);
    if (!name || !value) return [];
    return [
      {
        key,
        name,
        unit: 'uses' as const,
        spent: value,
        reason: 'inactiveChannel' as const,
      },
    ];
  });
}

export function spendingNotices(
  resources: Resource[],
  saved: PlayState | undefined,
  maxima: readonly DailyMaximum[],
) {
  if (!saved?.rows.length) return [];
  const counts = savedRows(saved);
  const shown = new Set(resources.map(({ key }) => key));
  const ordinary = maxima.flatMap((maximum) => {
    if (maximum.value !== null || maximum.key === maximum.pool?.key) return [];
    const key = dailyKey(maximum);
    const spent = counts.get(key)?.value;
    if (!spent || shown.has(key)) return [];
    shown.add(key);
    const name = maximum.sources[0]?.name ?? maximum.key;
    return [
      { key, name, unit: maximum.unit, spent, reason: 'unresolved' as const },
    ];
  });
  const extras = unassignedExtras(resources, saved, maxima).map((notice) => ({
    ...notice,
    key: notice.name + notice.reason,
  }));
  return [...ordinary, ...extras];
}

type ExtraNotice = {
  name: string;
  unit: ExtraUnit;
  spent: number;
  reason: 'unresolved' | 'omitted' | 'inactive';
};

// Determine activity before truncation, even if none of the pool fits.
export function unassignedExtras(
  resources: Resource[],
  saved: PlayState | undefined,
  maxima: readonly DailyMaximum[],
) {
  if (!saved) return [];
  const shown = new Set(
    resources.flatMap(({ inactiveExtra }) =>
      inactiveExtra ? [inactiveExtra.key] : [],
    ),
  );
  // An unresolved increase can leave a host without a pool. Only the
  // exact destination identifies that spending. Other keys stay inactive.
  const unresolvedExtraSpend = (
    prefix: string,
    { hosts, unit }: (typeof extraPools)[PoolKey],
  ) => {
    let spent = 0;
    for (const host of hosts) {
      const matches = maxima.filter(
        (row) => row.key === host && row.unit === unit,
      );
      if (matches.length !== 1 || matches[0]?.value !== null) continue;
      const destination = prefix + host;
      if (shown.has(destination)) continue;
      spent += saved.rows.find((row) => row.key === destination)?.value ?? 0;
    }
    return spent;
  };

  return Object.entries(extraPools).flatMap<ExtraNotice>(
    ([key, definition]) => {
      const { name, unit } = definition;
      const prefix = 'daily:pool:' + key + ':';
      // A single host can show the full balance even when its extra input
      // falls beyond the limit. Any visible shared balance also includes
      // spending on omitted destinations.
      if (
        resources.some(
          ({ combined, shared }) =>
            shared?.prefix === prefix || combined?.extraKey.startsWith(prefix),
        )
      )
        return [];
      const spent = hiddenPoolSpend(prefix, shown, saved);
      if (!spent) return [];
      const active = maxima.find(({ pool }) => pool?.key === key);
      if (active) {
        const reason = active.value === null ? 'unresolved' : 'omitted';
        return [{ name, unit, spent, reason }];
      }

      const unresolved = unresolvedExtraSpend(prefix, definition);
      const notices: ExtraNotice[] = [
        { name, unit, spent: unresolved, reason: 'unresolved' },
        { name, unit, spent: spent - unresolved, reason: 'inactive' },
      ];
      return notices.filter((notice) => notice.spent > 0);
    },
  );
}

function hiddenPoolSpend(
  prefix: string,
  visible: ReadonlySet<string>,
  saved?: PlayState,
) {
  return (
    saved?.rows.reduce(
      (sum, row) =>
        row.key.startsWith(prefix) && !visible.has(row.key)
          ? sum + row.value
          : sum,
      0,
    ) ?? 0
  );
}

function poolSpending(
  {
    key: host,
    value: total,
    pool,
  }: { key: string; value: number; pool: NonNullable<DailyMaximum['pool']> },
  saved?: PlayState,
) {
  const prefix = 'daily:pool:' + pool.key + ':';
  const visible = new Set(pool.targets.map((target) => prefix + target.key));
  const hiddenSpent = hiddenPoolSpend(prefix, visible, saved);
  // The engine folds a lone host's grant into its maximum. Keep the two
  // recorded spends on their original keys, including after an upgrade.
  const extraKey = prefix + host;
  const combined =
    host !== pool.key && visible.has(extraKey)
      ? {
          total,
          extraKey,
          hiddenSpent,
          // A sheet at the tracking row limit may omit the extra input.
          savedExtra:
            saved?.rows.find((row) => row.key === extraKey)?.value ?? 0,
        }
      : undefined;
  return { prefix, hiddenSpent, combined };
}

function addDailyMaximum(
  maximum: DailyMaximum,
  add: (resource: Resource) => void,
  notes: Pick<Resource, 'combined' | 'instruction' | 'inactiveExtra'>,
) {
  const { pool, unit, value } = maximum;
  if (maximum.training) {
    add({
      key: 'daily:training:abundantTactics',
      name: maximum.training.feat + ' · conditional extra uses',
      kind: 'daily',
      limit: maximum.training.amount,
      instruction: trainingDescription(maximum),
    });
  }
  if (value === null) return;
  const bonus = pool ? Math.min(value, pool.amount) : 0;
  if (maximum.key !== pool?.key) {
    const name = maximum.sources[0]?.name ?? maximum.key;
    const resource: Resource = {
      key: dailyKey(maximum),
      name: name + ' · ' + unit,
      kind: 'daily',
    };
    if (isReservoir(maximum)) {
      resource.instruction =
        'Track points spent since preparation. You can regain points during the day.';
    } else {
      resource.limit = value - bonus;
      Object.assign(resource, notes);
      if (notes.combined) {
        resource.instruction = `Daily allowance · ${value - bonus} base + ${bonus} extra ${unit}.`;
      }
    }
    add(resource);
  }
}

// Spend in channels or rounds. The target key survives switching from a
// single ability to several, and removing one does not refund its spending.
function addExtraUses(
  pool: NonNullable<DailyMaximum['pool']>,
  {
    prefix,
    hiddenSpent,
    includedInHost,
    singleCleric,
    add,
    channelBase,
  }: {
    prefix: string;
    hiddenSpent: number;
    includedInHost: boolean;
    singleCleric: boolean;
    add: (resource: Resource) => void;
    channelBase?: number;
  },
) {
  for (const { key, name, limit: targetLimit } of pool.targets) {
    const clericLimit = clericChannelLimit(key, channelBase, pool.amount);
    const limit = clericLimit ?? targetLimit;
    const paladin = key === 'pf1/tHObxrPeyhimmz9V';
    add({
      key: prefix + key,
      kind: 'daily',
      name: extraPools[pool.key].name + ' · ' + name,
      shared: {
        prefix,
        includedInHost,
        ...(singleCleric && { clericOnly: true }),
        destination: channelDestination({ key, name }),
        amount: limit ?? pool.amount,
        ...(limit !== undefined && { poolAmount: pool.amount }),
        hiddenSpent,
        paladin,
      },
      ...(clericLimit !== undefined && {
        instruction: clericInstruction({
          base: channelBase,
          grant: pool.amount,
          limit: clericLimit,
          singleCleric,
        }),
      }),
      ...(paladin && {
        instruction: paladinInstruction(limit, pool.targets.length > 1),
      }),
    });
  }
}

// A lone Cleric already has the bonus in its daily maximum. Only a
// separate shared grant needs the full allocation applied here.
function clericChannelLimit(
  key: string,
  base: number | undefined,
  grant: number,
) {
  if (key !== 'classFeat_channelEnergy' || base === undefined) return undefined;
  return Math.max(0, base + grant);
}

function clericInstruction({
  base,
  grant,
  limit,
  singleCleric,
}: {
  base: number | undefined;
  grant: number;
  limit: number;
  singleCleric: boolean;
}) {
  const unit = limit === 1 ? 'channel' : 'channels';
  const split = singleCleric ? '' : ' Check a split with your GM.';
  return `With a base of ${base}, applying all ${grant} extra uses before the minimum of zero gives ${limit} Cleric ${unit}.${split}`;
}

function paladinInstruction(limit: number | undefined, mixed: boolean) {
  const healing = 'Leave ordinary Lay on Hands unchanged.';
  if (limit === undefined)
    return `Recording one extra channel here already accounts for two restricted uses. ${healing}`;
  const result =
    limit === 0
      ? 'no complete extra channel'
      : limit === 1
        ? 'one extra channel'
        : `${limit} extra channels`;
  const split = mixed ? ' Check a split with your GM.' : '';
  return `Applying the full grant of restricted uses before the minimum of zero gives ${result}. This limit already accounts for two restricted uses per channel plus the shortfall from the negative base. ${healing}${split}`;
}

export function sharedRemaining(
  resource: Resource,
  rows: PlayState['rows'],
  rested = false,
) {
  const pool = resource.shared;
  if (!pool) throw new Error('Missing daily pool');
  const left = rows.reduce(
    (balance, row) =>
      row.key.startsWith(pool.prefix) ? balance - row.value : balance,
    (pool.poolAmount ?? pool.amount) - (rested ? 0 : pool.hiddenSpent),
  );
  if (pool.poolAmount === undefined) return left;
  // Bound by both the unspent pool and the full allocation to this ability.
  // Spending elsewhere reduces the pool, never the endpoint a second time.
  const spent = rows.find((row) => row.key === resource.key)?.value ?? 0;
  return Math.max(0, Math.min(left, pool.amount - spent));
}

export function restoresDaily({ kind }: Resource) {
  return kind === 'prepared' || kind === 'daily';
}

export function spellSummary(resources: Resource[], saved?: PlayState) {
  const counts = new Map<
    string,
    { name: string; total: number; used: number }
  >();
  const rows = savedRows(saved);
  for (const resource of resources) {
    const { spellLevel } = resource;
    if (!spellLevel || !restoresDaily(resource)) continue;
    const count = counts.get(spellLevel.key) ?? {
      name: spellLevel.name,
      total: 0,
      used: 0,
    };
    count.total += resource.limit ?? 1;
    count.used += rows.get(resource.key)?.value ?? 0;
    counts.set(spellLevel.key, count);
  }
  const slots = resources.flatMap(({ key, kind, name }, index) => {
    const row = rows.get(key);
    if (!row?.label || (kind !== 'prepared' && kind !== 'atWill')) return [];
    return [
      {
        key,
        name,
        index,
        label: row.label,
        spent: kind === 'prepared' && row.value > 0,
      },
    ];
  });
  return { counts: [...counts.values()], slots };
}

// One lookup per spellbook, shared by every spell row at this revision.
export function spellPreparations(
  {
    resources,
    saved,
  }: Pick<ReturnType<typeof playResources>, 'resources' | 'saved'>,
  castingId: string,
  save: (revision: number, data: PlayState) => Promise<unknown>,
) {
  const ordinary = resources.filter((r) => r.slot?.castingId === castingId);
  const rows = saved?.data.rows ?? [];
  const byKey = savedRows(saved?.data);
  return (name: string, level: number) => {
    const slots = ordinary.filter((resource) => resource.slot?.level === level);
    if (!slots.length) return null;
    const copies = slots.filter(
      (slot) => byKey.get(slot.key)?.label === name,
    ).length;
    const index = slots.findIndex((slot) => {
      const row = byKey.get(slot.key);
      return !row?.value && !row?.label;
    });
    const slot = slots[index];
    if (!slot) return { copies, available: null };
    return {
      copies,
      available: {
        name: slot.name,
        number: index + 1,
        prepare: () =>
          save(saved?.revision ?? 0, {
            ...saved?.data,
            rows: [
              ...rows.filter((row) => row.key !== slot.key),
              { key: slot.key, label: name, value: 0 },
            ],
          }),
      },
    };
  };
}

function savedRows(saved?: PlayState) {
  return new Map(saved?.rows.map((row) => [row.key, row]));
}

export function playForm(resources: Resource[], saved?: PlayState): PlayState {
  const rows = savedRows(saved);
  return {
    paperHitDice: saved?.paperHitDice,
    rows: [
      ...resources.map(
        ({ key, kind }) =>
          rows.get(key) ?? { key, value: kind === 'stock' ? 1 : 0 },
      ),
      ...(saved?.rows.filter((row) => row.key.startsWith('effect:')) ?? []),
    ],
  };
}

// Store only selections and changes. Preserve records for currently
// unavailable levels and inactive entries until they return.
export function saveValues(
  data: PlayState,
  previous?: PlayState,
  rested = false,
): PlayState {
  const keys = new Set(data.rows.map((row) => row.key));
  const hidden =
    previous?.rows.filter(
      (row) => !keys.has(row.key) && !row.key.startsWith('effect:'),
    ) ?? [];
  const retained = hidden.map((row) =>
    rested && (row.key.startsWith('spell:') || row.key.startsWith('daily:'))
      ? { ...row, value: 0 }
      : row,
  );
  return {
    ...(data.paperHitDice === undefined
      ? {}
      : { paperHitDice: data.paperHitDice }),
    rows: [...data.rows, ...retained].filter(
      ({ key, label, value }) =>
        key.startsWith('effect:') ||
        Boolean(label) ||
        value !== (key.startsWith('stock:') ? 1 : 0),
    ),
  };
}
