import type { GrantKey } from '~/lib/character-sheet-grants';
import {
  readPoolPrompts,
  type PoolPromptFeature,
} from '~/lib/character-sheet-pool-prompts';
import type { CharacterSheetSnapshot } from './use-character-sheet';

type CatalogEntry = CharacterSheetSnapshot['catalogEntries'][number];

/** What a pool option shows and what a write sends for it. */
export type PoolOption = {
  /** The definition a write names: the campaign's preferred copy, else the member. */
  catalogEntryId: string;
  name: string;
  description: string;
  ruleIdentity: string | null;
};

/**
 * pool-pick-data: the one lookup of a pool option's name and description,
 * from where every picker reads them: the read's catalog choices
 * (`catalogView.definitions`, else the legacy list), the sheet's own version
 * first. The campaign's preferred copy of a member stands in for it, as the
 * feat picker offers it. picker-by-kind moves this lookup to its reads by id.
 */
export function poolOption(
  snapshot: Pick<CharacterSheetSnapshot, 'catalogEntries'>,
  catalogChoices: readonly CatalogEntry[] | undefined,
  catalogEntryId: string,
): PoolOption {
  return savedOption(
    snapshot,
    catalogChoices,
    preferredCopyId(catalogChoices, catalogEntryId),
  );
}

/**
 * A saved pick's own entry, its name and description as the sheet holds
 * them: never a copy the campaign came to prefer after the pick.
 */
function savedOption(
  snapshot: Pick<CharacterSheetSnapshot, 'catalogEntries'>,
  catalogChoices: readonly CatalogEntry[] | undefined,
  catalogEntryId: string,
): PoolOption {
  const definition =
    snapshot.catalogEntries.find((entry) => entry._id === catalogEntryId) ??
    catalogChoices?.find((entry) => entry._id === catalogEntryId);
  return {
    catalogEntryId,
    name: definition?.name ?? 'An option the sheet cannot name',
    description: definition?.description ?? '',
    ruleIdentity: definition?.ruleIdentity ?? null,
  };
}

/** The campaign's preferred copy of a member, else the member. */
function preferredCopyId(
  catalogChoices: readonly CatalogEntry[] | undefined,
  catalogEntryId: string,
) {
  const preferred = catalogChoices?.find(
    (entry) =>
      entry.scope === 'campaign' &&
      entry.campaignPreference &&
      entry.copiedFrom === catalogEntryId,
  );
  return preferred?._id ?? catalogEntryId;
}

export type PoolPickOptionView = {
  value: string;
  /** "Acid Jet", or "Acid Jet · picked at level 1" or "· picked at this level" when disabled. */
  label: string;
  name: string;
  disabled: boolean;
};

export type PoolPick = {
  entryId: string;
  name: string;
  description: string;
  counting: boolean;
};

/** One pick a level takes: a select under the feature's row. */
export type PoolPickSlotView = {
  /** Unique on the sheet; the write status key. */
  key: string;
  grantKey: GrantKey;
  list: string;
  /** Null for a pick stored without a level. */
  classLevel: number | null;
  /**
   * "Arcanist Exploit at Wizard level 1": unique on the sheet. The
   * feature's name leads it ("Exploiter Exploit: …") when another feature's
   * slot would read the same; slots that still read the same are each
   * numbered in the sheet's order ("… (1)", "… (2)").
   */
  label: string;
  /** "Choose an arcanist exploit": the empty option. */
  emptyLabel: string;
  /** The selected option's value (the saved pick's own entry), '' when none. */
  value: string;
  reached: boolean;
  /** Reached and empty: the blue missing-choice marker. */
  missing: boolean;
  /** Its pick does not count, or its level is not reached. */
  dimmed: boolean;
  /**
   * The slot only removes its pick (the empty option); its options are the
   * pick's own entry alone. A pick at a level not reached, or stored
   * without a level.
   */
  removalOnly: boolean;
  /**
   * "Wizard level 9 not reached", for a pick at a level not reached;
   * "Picked without a level", for a pick stored without one.
   */
  notReachedText: string | null;
  pick: PoolPick | null;
  options: PoolPickOptionView[];
};

export type PoolPickFeatureView = {
  /** The feature's Grant row id, which `renderExtra` keys by. */
  entryId: string;
  /** The feature's Grant Key, which its remote-change notice is kept under. */
  grantKey: GrantKey;
  name: string;
  slots: PoolPickSlotView[];
  /** "Next at Wizard level 5": the first level not reached, if any. */
  nextLevelText: string | null;
};

function emptyLabel(list: string) {
  const noun = list.toLowerCase();
  return `Choose ${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}`;
}

/**
 * pool-pick-data: the pool pick screen's view of a sheet. Per reached level,
 * a select for each pick it takes; a level not reached offers none (the
 * owner's default) and shows only its picks, dimmed and removal only; the
 * first level not reached is one line. An option picked at another level of
 * the list, or without a level, is disabled (the owner's default); one
 * another select of the same level holds is disabled in the others. A pick
 * outside the pool stays the value, as a disabled option. A pool pick
 * stored without a level is a removal-only slot after the levels.
 */
export function buildPoolPicksView(
  snapshot: CharacterSheetSnapshot,
  catalogChoices?: readonly CatalogEntry[],
): PoolPickFeatureView[] {
  const lookups: Lookups = {
    offered: (id) => poolOption(snapshot, catalogChoices, id),
    saved: (id) => savedOption(snapshot, catalogChoices, id),
  };
  const features = readPoolPrompts(snapshot).map((feature) => {
    const next = feature.levels.find(({ reached }) => !reached);
    return {
      entryId: feature.entryId,
      grantKey: feature.grantKey,
      name: feature.name,
      slots: [
        ...feature.levels.flatMap((level) =>
          levelSlots({ grantKey: feature.grantKey, level, lookups }),
        ),
        ...feature.unlevelledPicks.map((unlevelled) =>
          unlevelledSlot(feature, { ...unlevelled, lookups }),
        ),
      ],
      nextLevelText: next
        ? `Next at ${next.className} level ${next.classLevel}`
        : null,
    };
  });
  return numberCollidingLabels(qualifyCollidingLabels(features));
}

/** Two features' slots with the same label: each leads with its feature's name. */
function qualifyCollidingLabels(
  features: PoolPickFeatureView[],
): PoolPickFeatureView[] {
  const owners = new Map<string, Set<string>>();
  for (const { entryId, slots } of features)
    for (const { label } of slots)
      owners.set(label, (owners.get(label) ?? new Set()).add(entryId));
  return features.map((feature) => ({
    ...feature,
    slots: feature.slots.map((slot) =>
      (owners.get(slot.label)?.size ?? 0) > 1
        ? { ...slot, label: `${feature.name}: ${slot.label}` }
        : slot,
    ),
  }));
}

/** Slots still reading the same: each numbered in the sheet's order, "… (1)", "… (2)". */
function numberCollidingLabels(
  features: PoolPickFeatureView[],
): PoolPickFeatureView[] {
  const total = new Map<string, number>();
  for (const { slots } of features)
    for (const { label } of slots)
      total.set(label, (total.get(label) ?? 0) + 1);
  const seen = new Map<string, number>();
  return features.map((feature) => ({
    ...feature,
    slots: feature.slots.map((slot) => {
      if ((total.get(slot.label) ?? 0) < 2) return slot;
      const number = (seen.get(slot.label) ?? 0) + 1;
      seen.set(slot.label, number);
      return { ...slot, label: `${slot.label} (${number})` };
    }),
  }));
}

type Lookup = (catalogEntryId: string) => PoolOption;
type Lookups = { offered: Lookup; saved: Lookup };
type PoolLevel = PoolPromptFeature['levels'][number];
type PoolPromptPick = PoolLevel['picks'][number];
type LevelOption = { ruleIdentity: string; view: PoolPickOptionView };

type PoolMember = PoolLevel['members'][number];

/**
 * A member's label: "· picked at level N", "· picked without a level" or
 * "· picked at this level" when disabled.
 */
function memberLabel(
  name: string,
  { member, heldHere }: { member: PoolMember; heldHere: boolean },
) {
  if (member.pickedAtLevel !== null)
    return `${name} · picked at level ${member.pickedAtLevel}`;
  if (member.pickedWithoutLevel) return `${name} · picked without a level`;
  return heldHere ? `${name} · picked at this level` : name;
}

/**
 * A level's members as the options of one of its selects, the one holding
 * `ownPickId` if any: one picked at another level, without one, or by
 * another pick of this level is disabled.
 */
function levelOptions(
  level: PoolLevel,
  { lookup, ownPickId }: { lookup: Lookup; ownPickId: string | null },
): LevelOption[] {
  return level.members.map((member) => {
    const offered = lookup(member.catalogEntryId);
    const heldHere = member.pickedAtThisLevelBy.some((id) => id !== ownPickId);
    return {
      ruleIdentity: member.ruleIdentity,
      view: {
        value: offered.catalogEntryId,
        label: memberLabel(offered.name, { member, heldHere }),
        name: offered.name,
        disabled:
          member.pickedAtLevel !== null ||
          member.pickedWithoutLevel ||
          heldHere,
      },
    };
  });
}

/** A reached level's selects, one per pick it takes; else only its picks. */
function levelSlots({
  grantKey,
  level,
  lookups,
}: {
  grantKey: GrantKey;
  level: PoolLevel;
  lookups: Lookups;
}): PoolPickSlotView[] {
  const optionsOf = (ownPickId: string | null) =>
    levelOptions(level, { lookup: lookups.offered, ownPickId });
  const count = level.reached
    ? Math.max(level.count, level.picks.length)
    : level.picks.length;
  return Array.from({ length: count }, (_, index) => {
    const picked = level.picks.at(index);
    return {
      key: `${level.key}:${index}`,
      grantKey,
      list: level.list,
      classLevel: level.classLevel,
      label: `${level.list} at ${level.className} level ${level.classLevel}${
        count > 1 ? ` (${index + 1} of ${count})` : ''
      }`,
      emptyLabel: emptyLabel(level.list),
      reached: level.reached,
      missing: level.reached && !picked,
      ...(picked
        ? pickedSlot({
            picked,
            chosen: lookups.saved(picked.catalogEntryId),
            options: optionsOf(picked.entryId),
            reached: level.reached,
            notReachedText: level.reached
              ? null
              : `${level.className} level ${level.classLevel} not reached`,
          })
        : {
            value: '',
            dimmed: !level.reached,
            removalOnly: false,
            notReachedText: null,
            pick: null,
            options: optionsOf(null).map(({ view }) => view),
          }),
    };
  });
}

/**
 * A pool pick stored without a level: removal only, after the levels. It
 * reads as reached while the class has a level; with none left, as every
 * slot of the Grant, not reached and dimmed.
 */
function unlevelledSlot(
  feature: PoolPromptFeature,
  {
    list,
    pick: picked,
    lookups,
  }: PoolPromptFeature['unlevelledPicks'][number] & { lookups: Lookups },
): PoolPickSlotView {
  const reached = feature.classLevels > 0;
  return {
    key: JSON.stringify([feature.entryId, list, null, picked.entryId]),
    grantKey: feature.grantKey,
    list,
    classLevel: null,
    label: `${list} without a level`,
    emptyLabel: emptyLabel(list),
    reached,
    missing: false,
    ...pickedSlot({
      picked,
      chosen: lookups.saved(picked.catalogEntryId),
      options: [],
      reached,
      notReachedText: 'Picked without a level',
    }),
  };
}

/**
 * The parts of a slot its pick decides: value, dimming, pick and options.
 * The pick shows its own entry. With `notReachedText` the slot is removal
 * only: its one option is that entry.
 */
function pickedSlot({
  picked,
  chosen,
  options,
  reached,
  notReachedText,
}: {
  picked: PoolPromptPick;
  chosen: PoolOption;
  options: LevelOption[];
  reached: boolean;
  notReachedText: string | null;
}) {
  const own = {
    value: picked.catalogEntryId,
    label: chosen.name,
    name: chosen.name,
    disabled: false,
  };
  const removalOnly = notReachedText !== null;
  const match = options.find(
    ({ ruleIdentity }) => ruleIdentity === chosen.ruleIdentity,
  );
  const shown = removalOnly
    ? [own]
    : [
        // The slot's own pick is never "picked" elsewhere, and shows as
        // saved, whatever copy the campaign now prefers.
        ...options.map(({ view }) => (view === match?.view ? own : view)),
        ...(match
          ? []
          : [
              {
                ...own,
                label: `${chosen.name} · not offered here`,
                disabled: true,
              },
            ]),
      ];
  return {
    value: picked.catalogEntryId,
    dimmed: !reached || !picked.counting,
    removalOnly,
    notReachedText,
    pick: {
      entryId: picked.entryId,
      name: chosen.name,
      description: chosen.description,
      counting: picked.counting,
    },
    options: shown,
  };
}
