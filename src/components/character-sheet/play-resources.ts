import type { PlayState } from '~/lib/sheet-play';
import type { CharacterSheetSnapshot } from './use-character-sheet';

export type Resource = {
  key: string;
  name: string;
  kind: 'prepared' | 'atWill' | 'daily' | 'stock' | 'effect';
  limit?: number;
  instruction?: string;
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
    const atWill = slot.spellLevel === 0 && casting.cantrips;
    if (casting.type !== 'prepared' && !atWill && slot.total > 0) {
      add({ key, name, kind: 'daily', limit: slot.total });
    }
    if (casting.type === 'spontaneous') return;

    addPreparations({ casting, slot, name, key, atWill: Boolean(atWill) });
  }
  function addPreparations({
    casting,
    slot,
    name,
    key,
    atWill,
  }: {
    casting: Casting;
    slot: Casting['slots'][number];
    name: string;
    key: string;
    atWill: boolean;
  }) {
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
        key: key + ':' + i,
        name: `${name} · slot ${i}`,
        slot: { castingId: casting.classEntryId, level: slot.spellLevel },
        kind,
      });
    }
    for (const extra of casting.extraSlots.slice(0, slot.extra)) {
      add({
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
  for (const maximum of snapshot.calculated.dailyMaxima) {
    if (maximum.value === null) continue;
    add({
      key: `daily:${maximum.ruleValueIndex}:${maximum.entryId}`,
      name: (maximum.sources[0]?.name ?? maximum.key) + ' · ' + maximum.unit,
      kind: 'daily',
      limit: maximum.value,
    });
  }
  addStock();
  return { resources, truncated };
}

export function playForm(resources: Resource[], saved?: PlayState): PlayState {
  const rows = new Map(saved?.rows.map((row) => [row.key, row]));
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
