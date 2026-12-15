import { projectCampaignCopies } from '@convex/lib/catalogCopies';
import {
  buildSheet,
  calculateFixtureSheetProjections,
  characterId,
} from './character-sheet-test-fixture';
import type { CharacterSheetSnapshot } from './use-character-sheet';

// pool-pick-data: a read snapshot of an Exploiter Wizard, shaped as the
// released Exploiter Exploit (an Archetype's added feature whose pool
// prompts take one Arcanist Exploit at 1st, 5th and 9th here, as the release
// has at 1, 5, 9, 13 and 17), for the pool pick view model and hook tests.
// As a sheet read returns them: the released definitions are global, a
// campaign copy belongs to the sheet's campaign, and the sheet's load
// projects references onto the campaign's preferred copies.

type Entry = CharacterSheetSnapshot['entries'][number];
type CatalogEntry = CharacterSheetSnapshot['catalogEntries'][number];

export const exploitGrantKey = {
  source: 'archetype/exploiter',
  classLevel: 1,
  entry: 'feature/exploit',
};
export const exploitOptions = {
  acid: { name: 'Acid Jet', description: 'A jet of acid.' },
  potent: { name: 'Potent Magic', description: 'Spells are harder to resist.' },
  slide: { name: 'Dimensional Slide', description: 'A short teleport.' },
} as const;
export type ExploitOptionId = keyof typeof exploitOptions;

const definition = (fields: Record<string, unknown>) =>
  ({
    modifiers: [],
    _creationTime: 3,
    scope: 'global',
    ...fields,
  }) as unknown as CatalogEntry;

/** The class, the Archetype, its Exploit and the three options. */
export const poolCatalog: CatalogEntry[] = [
  definition({
    _id: 'wizard',
    name: 'Wizard',
    ruleIdentity: 'class/wizard',
    detail: {
      kind: 'class',
      classKind: 'base',
      hitDie: 6,
      bab: 'half',
      saves: { fort: 'poor', ref: 'poor', will: 'good' },
      skillRanksPerLevel: 2,
      classSkills: [],
      featuresByLevel: [],
      picksByLevel: [],
    },
  }),
  definition({
    _id: 'exploiter',
    name: 'Exploiter Wizard',
    ruleIdentity: 'archetype/exploiter',
    detail: {
      kind: 'archetype',
      classEntryIds: ['wizard'],
      replaces: [],
      adds: [{ classLevel: 1, catalogEntryId: 'exploit' }],
    },
  }),
  definition({
    _id: 'exploit',
    name: 'Exploiter Exploit',
    ruleIdentity: 'feature/exploit',
    detail: {
      kind: 'classFeature',
      picksByLevel: [1, 5, 9].map((classLevel) => ({
        kind: 'pool',
        classLevel,
        list: 'Arcanist Exploit',
        count: 1,
        members: Object.keys(exploitOptions).map((id) => ({
          catalogEntryId: id,
          ruleIdentity: `option/${id}`,
        })),
      })),
    },
  }),
  ...Object.entries(exploitOptions).map(([id, { name, description }]) =>
    definition({
      _id: id,
      name,
      description,
      ruleIdentity: `option/${id}`,
      detail: { kind: 'classFeature' },
    }),
  ),
];

export type FixturePick = {
  id: string;
  option: string;
  /** Left out: a pick stored without a level. */
  classLevel?: number;
  /** The Grant it is picked under: the Exploiter's Exploit by default. */
  grantKey?: typeof exploitGrantKey;
};

/** A second Archetype of the Wizard whose added feature has the same Arcanist Exploit pools. */
export const secondExploitGrantKey = {
  source: 'archetype/second-exploiter',
  classLevel: 1,
  entry: 'feature/second-exploit',
};
export const secondExploiter = {
  catalog: [
    definition({
      _id: 'second-exploiter',
      name: 'Second Exploiter',
      ruleIdentity: 'archetype/second-exploiter',
      detail: {
        kind: 'archetype',
        classEntryIds: ['wizard'],
        replaces: [],
        adds: [{ classLevel: 1, catalogEntryId: 'second-exploit' }],
      },
    }),
    definition({
      _id: 'second-exploit',
      name: 'Second Exploit',
      ruleIdentity: 'feature/second-exploit',
      detail: {
        kind: 'classFeature',
        picksByLevel: [1, 5].map((classLevel) => ({
          kind: 'pool',
          classLevel,
          list: 'Arcanist Exploit',
          count: 1,
          members: Object.keys(exploitOptions).map((id) => ({
            catalogEntryId: id,
            ruleIdentity: `option/${id}`,
          })),
        })),
      },
    }),
  ],
  entries: [
    {
      _id: 'second-exploiter-row',
      kind: 'archetype',
      catalogEntryId: 'second-exploiter',
      state: { kind: 'archetype', classEntryId: 'wizard' },
    },
  ],
};

/** The Exploit with its 1st-level pool taking `count` picks. */
function exploitTaking(count: number): CatalogEntry[] {
  return poolCatalog.map((entry) =>
    entry._id === 'exploit' && entry.detail.kind === 'classFeature'
      ? {
          ...entry,
          detail: {
            ...entry.detail,
            picksByLevel: entry.detail.picksByLevel?.map((prompt) =>
              prompt.classLevel === 1 ? { ...prompt, count } : prompt,
            ),
          },
        }
      : entry,
  );
}

/**
 * The sheet's campaign's Customize copy of a released option, which the
 * campaign prefers: owned by the campaign, never by a Character.
 */
export function campaignCopy(
  optionId: ExploitOptionId,
  fields: { name: string; description?: string },
): CatalogEntry {
  const original = poolCatalog.find(({ _id }) => _id === optionId);
  if (!original) throw new Error(`No option ${optionId}`);
  return {
    ...original,
    ...fields,
    _id: `${optionId}-copy`,
    _creationTime: 5,
    scope: 'campaign',
    campaignId: buildSheet().character.campaignId,
    campaignPreference: true,
    copiedFrom: optionId,
  } as unknown as CatalogEntry;
}

/** A Character's own option outside the pool, as its owner made it. */
export function ownOption(id: string, name: string): CatalogEntry {
  return {
    _id: id,
    _creationTime: 6,
    name,
    ruleIdentity: `option/${id}`,
    modifiers: [],
    scope: 'character',
    characterId,
    detail: { kind: 'classFeature' },
  } as unknown as CatalogEntry;
}

/** An Exploiter Wizard of `levels` levels with these picks. */
export function buildPoolPicksSheet({
  levels,
  picks = [],
  isExploiter = true,
  catalog = [],
  lastOperationId = 'seed',
  extraEntries = [],
  firstLevelCount = 1,
}: {
  /** The picks the 1st-level pool takes. */
  firstLevelCount?: number;
  /** Further stored rows, such as a second Archetype. */
  extraEntries?: Record<string, unknown>[];
  levels: number;
  picks?: FixturePick[];
  isExploiter?: boolean;
  /** Further definitions, such as a campaign copy. */
  catalog?: CatalogEntry[];
  lastOperationId?: string;
}): CharacterSheetSnapshot {
  const seed = buildSheet({ lastOperationId });
  const row = (fields: Record<string, unknown>) =>
    ({ _creationTime: 4, characterId, active: true, ...fields }) as Entry;
  const entries: Entry[] = [
    ...seed.entries.filter((entry) => entry.kind === 'base'),
    ...Array.from({ length: levels }, (_, index) =>
      row({
        _id: `wizard-${index + 1}`,
        kind: 'classLevel',
        state: {
          kind: 'classLevel',
          classEntryId: 'wizard',
          position: index + 1,
          hpGained: 4,
        },
      }),
    ),
    ...(isExploiter
      ? [
          row({
            _id: 'exploiter-row',
            kind: 'archetype',
            catalogEntryId: 'exploiter',
            state: { kind: 'archetype', classEntryId: 'wizard' },
          }),
        ]
      : []),
    ...extraEntries.map(row),
    ...picks.map(({ id, option, classLevel, grantKey = exploitGrantKey }) =>
      row({
        _id: id,
        kind: 'classFeature',
        catalogEntryId: option,
        state: { kind: 'classFeature' },
        selectionSource: {
          kind: 'prompt',
          source: { kind: 'grant', grantKey },
          list: 'Arcanist Exploit',
          ...(classLevel === undefined ? {} : { classLevel }),
        },
      }),
    ),
  ];
  // The sheet's load names the campaign's preferred copies in the released
  // definitions' references (convex/lib/catalogCopies.ts).
  const catalogEntries = projectCampaignCopies([
    ...seed.catalogEntries.filter((entry) => entry.detail.kind === 'base'),
    ...exploitTaking(firstLevelCount),
    ...catalog,
  ]);
  const calculated = calculateFixtureSheetProjections({
    characterKind: 'pc',
    entries,
    catalogEntries,
  });
  return {
    ...seed,
    entries,
    catalogEntries,
    calculated: calculated.current,
    permanentCalculated: calculated.permanent,
  };
}
