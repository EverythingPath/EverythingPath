// @vitest-environment edge-runtime
// option-power-grants (PRD #251): an option's `grants` rows with a class
// level are given at that level of the option's class, through the public
// functions. Fixture: `optionGrantFixture` beside the representative
// catalog's seeded Cleric and Fighter. C is the Cleric,
// whose Domains (P) offer the option O (Fire Domain); D is Domain Warden, a
// homebrew class that also grants Domains; E is the Fighter. O grants A (Fire
// Bolt) at 1, B (Fire Resistance) at 6 and X (Domain Note) with no level.
// Fix round 1 adds two homebrew Archetypes (one adds Domains to the Fighter at
// 3rd level, one replaces the Cleric's Domains) and a homebrew feature that
// grants O, for an option nested under another entry. Fix round 2 adds the
// homebrew class Wanderer (no features), lets Domain Soldier apply to it as
// well, and adds Patron Gift, a homebrew feature with an open prompt.
import { convexTest } from 'convex-test';
import { expect, test } from 'vitest';
import { prepare } from '../tests/catalog-release-fixture';
import { withSheetCatalog } from '../tests/character-sheet-catalog';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { readRetiredSheetIdentities } from './lib/catalogReleaseBoundary';
import { buildCharacterSheetInput } from './lib/characterSheetData';
import schema from './schema';
import type { CharacterSheetInput } from '../src/lib/character-sheet';
import { resolveCharacterSheetGrants } from '../src/lib/character-sheet-grants';
import {
  expectSheetIsReferencePlusL,
  referenceInput,
} from '../src/lib/character-sheet-grants-test-helpers';

/** Each sheet state a case reads, for the comparison at the end. */
const sheetStates: CharacterSheetInput[] = [];
/** The name of the case that read each of `sheetStates`. */
const sheetStateCases: string[] = [];

const modules = import.meta.glob('./**/*.ts');

/**
 * option-power-grants: a mechanism fixture for an option whose powers arrive
 * at class levels, inserted by this test only. The option names the Cleric's
 * Domains (`cleric-domains`) as the feature that offers it; its first two
 * powers take the names and levels of the Fire domain's (CRB p. 43), the
 * third is an entry given with no level; the class is homebrew that also
 * grants Domains at 1st level. `_id`s are keys, listed so that each row names
 * only keys before it or `cleric-domains`.
 */
type OptionGrantFixtureRow = {
  _id: string;
  name: string;
  ruleIdentity: string;
  sources: { book: string; pages?: string }[];
  grants?: { catalogEntryId: string; classLevel?: number }[];
  detail:
    | {
        kind: 'classFeature';
        optionOf?: string[];
        spellcasting?: { optionKind: 'domain' };
        picksByLevel?: {
          kind: 'open';
          classLevel: number;
          list: string;
          count: number;
        }[];
      }
    | {
        kind: 'class';
        classKind: 'base';
        hitDie: number;
        bab: 'threeQuarters';
        saves: Record<'fort' | 'ref' | 'will', 'good' | 'poor'>;
        skillRanksPerLevel: number;
        classSkills: string[];
        featuresByLevel: { classLevel: number; catalogEntryId: string }[];
        picksByLevel: [];
      };
};
const optionGrantFixture: readonly OptionGrantFixtureRow[] = [
  {
    _id: 'option-grant-fire-bolt',
    name: 'Fire Bolt',
    ruleIdentity: 'option-grant-fire-bolt',
    sources: [{ book: 'Pathfinder RPG Core Rulebook', pages: '43' }],
    // Fix round 3 (homebrew): an open prompt, for a cycle through it.
    detail: {
      kind: 'classFeature',
      picksByLevel: [
        { kind: 'open', classLevel: 1, list: 'Bolt Gifts', count: 1 },
      ],
    },
  },
  {
    _id: 'option-grant-unlevelled',
    name: 'Domain Note',
    ruleIdentity: 'option-grant-unlevelled',
    sources: [],
    detail: { kind: 'classFeature' },
  },
  {
    _id: 'option-grant-fire-resistance',
    name: 'Fire Resistance',
    ruleIdentity: 'option-grant-fire-resistance',
    sources: [{ book: 'Pathfinder RPG Core Rulebook', pages: '43' }],
    // Fix round 3 (homebrew): an unlevelled row below a levelled one.
    grants: [{ catalogEntryId: 'option-grant-unlevelled' }],
    detail: { kind: 'classFeature' },
  },
  {
    _id: 'option-grant-fire-domain',
    name: 'Fire Domain',
    ruleIdentity: 'option-grant-fire-domain',
    sources: [{ book: 'Pathfinder RPG Core Rulebook', pages: '43' }],
    grants: [
      { catalogEntryId: 'option-grant-fire-bolt', classLevel: 1 },
      { catalogEntryId: 'option-grant-fire-resistance', classLevel: 6 },
      { catalogEntryId: 'option-grant-unlevelled' },
    ],
    detail: {
      kind: 'classFeature',
      optionOf: ['cleric-domains'],
      // The Domains prompt takes only a domain (`requireSpellcastingOption`).
      spellcasting: { optionKind: 'domain' },
    },
  },
  {
    _id: 'option-grant-domain-class',
    name: 'Domain Warden',
    ruleIdentity: 'option-grant-domain-class',
    sources: [],
    detail: {
      kind: 'class',
      classKind: 'base',
      hitDie: 8,
      bab: 'threeQuarters',
      saves: { fort: 'good', ref: 'poor', will: 'good' },
      skillRanksPerLevel: 2,
      classSkills: [],
      featuresByLevel: [{ classLevel: 1, catalogEntryId: 'cleric-domains' }],
      picksByLevel: [],
    },
  },
];

async function fixture() {
  const t = convexTest(schema, modules);
  const campaignId = await t.run(async (ctx) => {
    await ctx.db.insert('user', {
      tokenIdentifier: 'test|owner',
      orgIds: [{ orgId: 'org', role: 'member' }],
    });
    return ctx.db.insert('campaign', {
      name: 'Option grants',
      description: '',
      organizationId: 'org',
      ownerId: 'test|owner',
      e2eFixture: {
        namespace: 'option-grants',
        version: 1,
        workerKey: '0',
        caseKey: 'option-grants',
        campaignKey: 'option-grants',
      },
    });
  });
  const owner = t.withIdentity({ tokenIdentifier: 'test|owner' });
  const characterId = await owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId,
    name: 'Option grants',
    kind: 'pc',
    operationId: 'create',
  });
  const scope = { organizationId: 'org', campaignId, characterId };
  const ids = await t.run(async (ctx) => {
    const seeded = await ctx.db
      .query('catalogEntry')
      .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
      .collect();
    const ids = new Map<string, Id<'catalogEntry'>>(
      seeded.map((entry) => [entry.ruleIdentity, entry._id]),
    );
    const idOf = (key: string) => {
      const id = ids.get(key);
      if (!id) throw new Error(`Missing fixture key ${key}`);
      return id;
    };
    for (const { _id: key, grants, detail, ...fields } of optionGrantFixture) {
      const stored = {
        ...fields,
        scope: 'character' as const,
        characterId,
        stacksWithItself: false,
        modifiers: [],
        ...(grants
          ? {
              grants: grants.map((grant) => ({
                ...grant,
                catalogEntryId: idOf(grant.catalogEntryId),
              })),
            }
          : {}),
      };
      ids.set(
        key,
        detail.kind === 'class'
          ? await ctx.db.insert('catalogEntry', {
              ...stored,
              detail: {
                ...detail,
                featuresByLevel: detail.featuresByLevel.map((feature) => ({
                  ...feature,
                  catalogEntryId: idOf(feature.catalogEntryId),
                })),
              },
            })
          : await ctx.db.insert('catalogEntry', { ...stored, detail }),
      );
    }
    // CRB p. 46: a second domain, for editing the Selection to another option.
    ids.set(
      'sun-domain',
      await ctx.db.insert('catalogEntry', {
        scope: 'character',
        characterId,
        name: 'Sun Domain',
        ruleIdentity: 'option-grant-sun-domain',
        stacksWithItself: false,
        sources: [{ book: 'Pathfinder RPG Core Rulebook', pages: '46' }],
        modifiers: [],
        detail: { kind: 'classFeature', optionOf: ['cleric-domains'] },
      }),
    );
    // Homebrew: a Fighter Archetype that adds Domains at 3rd level, a Cleric
    // Archetype that replaces them, and a feature that grants Fire Domain.
    const homebrew = {
      scope: 'character' as const,
      characterId,
      stacksWithItself: false,
      sources: [],
      modifiers: [],
    };
    const domains = idOf('cleric-domains');
    const wanderer = await ctx.db.insert('catalogEntry', {
      ...homebrew,
      name: 'Wanderer',
      ruleIdentity: 'option-grant-wanderer',
      detail: {
        kind: 'class',
        classKind: 'base',
        hitDie: 8,
        bab: 'threeQuarters',
        saves: { fort: 'good', ref: 'good', will: 'poor' },
        skillRanksPerLevel: 4,
        classSkills: [],
        featuresByLevel: [],
        picksByLevel: [],
      },
    });
    const domainSoldier = await ctx.db.insert('catalogEntry', {
      ...homebrew,
      name: 'Domain Soldier',
      ruleIdentity: 'option-grant-domain-soldier',
      detail: {
        kind: 'archetype',
        classEntryIds: [idOf('fighter'), wanderer],
        replaces: [],
        adds: [{ classLevel: 3, catalogEntryId: domains }],
      },
    });
    const domainless = await ctx.db.insert('catalogEntry', {
      ...homebrew,
      name: 'Domainless Priest',
      ruleIdentity: 'option-grant-domainless-priest',
      detail: {
        kind: 'archetype',
        classEntryIds: [idOf('cleric')],
        replaces: [{ classLevel: 1, catalogEntryId: domains }],
        adds: [],
      },
    });
    const domainGift = await ctx.db.insert('catalogEntry', {
      ...homebrew,
      name: 'Domain Gift',
      ruleIdentity: 'option-grant-domain-gift',
      grants: [{ catalogEntryId: idOf('option-grant-fire-domain') }],
      detail: { kind: 'classFeature' },
    });
    const patronGift = await ctx.db.insert('catalogEntry', {
      ...homebrew,
      name: 'Patron Gift',
      ruleIdentity: 'option-grant-patron-gift',
      detail: {
        kind: 'classFeature',
        picksByLevel: [
          { kind: 'open', classLevel: 1, list: 'Patron Gifts', count: 2 },
        ],
      },
    });
    // Fix round 3 (homebrew): an option giving Domain Note both without a
    // level and at 3rd, and a Fighter Archetype that adds it at 3rd level.
    const stormDomain = await ctx.db.insert('catalogEntry', {
      ...homebrew,
      name: 'Storm Domain',
      ruleIdentity: 'option-grant-storm-domain',
      grants: [
        { catalogEntryId: idOf('option-grant-unlevelled') },
        { catalogEntryId: idOf('option-grant-unlevelled'), classLevel: 3 },
      ],
      detail: { kind: 'classFeature', optionOf: ['cleric-domains'] },
    });
    const stormSoldier = await ctx.db.insert('catalogEntry', {
      ...homebrew,
      name: 'Storm Soldier',
      ruleIdentity: 'option-grant-storm-soldier',
      detail: {
        kind: 'archetype',
        classEntryIds: [idOf('fighter')],
        replaces: [],
        adds: [{ classLevel: 3, catalogEntryId: stormDomain }],
      },
    });
    return {
      stormSoldier,
      cleric: idOf('cleric'),
      fighter: idOf('fighter'),
      warden: idOf('option-grant-domain-class'),
      option: idOf('option-grant-fire-domain'),
      sunDomain: idOf('sun-domain'),
      domainSoldier,
      domainless,
      domainGift,
      wanderer,
      patronGift,
    };
  });

  const read = async () => {
    const sheet = withSheetCatalog(
      await owner.query(api.characterSheet.read, scope),
    );
    if (!sheet) throw new Error('Missing sheet');
    sheetStateCases.push(expect.getState().currentTestName ?? '');
    sheetStates.push(
      await t.run(async (ctx) =>
        buildCharacterSheetInput({
          character: { kind: 'pc' },
          entries: await ctx.db
            .query('characterSheetEntry')
            .withIndex('by_characterId', (q) =>
              q.eq('characterId', characterId),
            )
            .collect(),
          catalogEntries: await ctx.db
            .query('catalogEntry')
            .withIndex('by_characterId', (q) =>
              q.eq('characterId', characterId),
            )
            .collect(),
          resources: undefined,
        }),
      ),
    );
    return sheet;
  };
  /** Gives the sheet these Class Levels, in order, replacing its first. */
  const setLevels = async (...classes: [Id<'catalogEntry'>, number][]) => {
    const [first] = (await read()).entries.filter(
      (entry) => entry.kind === 'classLevel',
    );
    if (!first) throw new Error('Missing first Class Level');
    let isFirst = true;
    for (const [classEntryId, count] of classes)
      for (let index = 0; index < count; index += 1) {
        if (isFirst)
          await owner.mutation(api.characterSheet.editClassLevel, {
            ...scope,
            entryId: first._id,
            classEntryId,
            operationId: `level-first`,
          });
        else
          await owner.mutation(api.characterSheet.addClassLevel, {
            ...scope,
            classEntryId,
            operationId: `level-${classEntryId}-${index}`,
          });
        isFirst = false;
      }
  };
  const levelsOf = async (classEntryId: Id<'catalogEntry'>) =>
    (await read()).entries.flatMap((entry) =>
      entry.kind === 'classLevel' && entry.state.classEntryId === classEntryId
        ? [entry._id]
        : [],
    );
  const chooseOption = (extra: object = {}) =>
    owner.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId: ids.option,
      operationId: 'choose-option',
      ...extra,
    });
  /** The option's Grants, by entry, as the read resolves them. */
  const optionGrants = async (optionRowId: string) =>
    (await read()).calculated.resolvedEntries
      .flatMap((row) =>
        row.origin === 'grant' &&
        'grantKey' in row.entry &&
        row.entry.grantKey?.source === optionRowId
          ? [
              {
                grantKey: row.entry.grantKey,
                recorded: row.recorded,
                dormant: row.dormant,
                counting: row.counting,
                ...(row.reason ? { reason: row.reason } : {}),
                ...('notes' in row.entry && row.entry.notes
                  ? { notes: row.entry.notes }
                  : {}),
              },
            ]
          : [],
      )
      .sort((left, right) =>
        left.grantKey.entry.localeCompare(right.grantKey.entry),
      );
  const warningsOn = async (optionRowId: string) =>
    (await read()).calculated.warnings.filter(
      (warning) =>
        warning.target.kind === 'entry' &&
        warning.target.entryId === optionRowId,
    );
  const addLevels = async (classEntryId: Id<'catalogEntry'>, count: number) => {
    for (let index = 0; index < count; index += 1)
      await owner.mutation(api.characterSheet.addClassLevel, {
        ...scope,
        classEntryId,
        operationId: `add-${classEntryId}-${index}-${Math.random()}`,
      });
  };
  const selectArchetype = (
    classEntryId: Id<'catalogEntry'>,
    catalogEntryId: Id<'catalogEntry'>,
  ) =>
    owner.mutation(api.characterSheet.setArchetypeSelected, {
      ...scope,
      classEntryId,
      catalogEntryId,
      selected: true,
      operationId: `archetype-${catalogEntryId}`,
    });
  /** Turns the Cleric's 1st-level Domains Grant (O's parent) off or on. */
  const setDomainsActive = (active: boolean) =>
    owner.mutation(api.characterSheet.editGrantState, {
      ...scope,
      grantKey: clericDomains.source.grantKey,
      state: { active },
      operationId: `domains-${String(active)}-${Math.random()}`,
    });
  /** The fingerprints of the sheet's accepted warnings on a subject. */
  const acceptedOn = async (subject: string) =>
    (await read()).acceptedWarnings.flatMap((accepted) =>
      accepted.subject === subject
        ? [[accepted.check, accepted.fingerprint]]
        : [],
    );
  return {
    t,
    owner,
    scope,
    ids,
    read,
    setLevels,
    levelsOf,
    addLevels,
    chooseOption,
    selectArchetype,
    setDomainsActive,
    optionGrants,
    warningsOn,
    acceptedOn,
  };
}

const counting = (optionRowId: string, entry: string, classLevel?: number) => ({
  grantKey: {
    source: optionRowId,
    ...(classLevel === undefined ? {} : { classLevel }),
    entry,
  },
  recorded: false,
  dormant: false,
  counting: true,
});
/** A pick through the Domains prompt of the Cleric's 1st-level Grant. */
const clericDomains = {
  kind: 'prompt',
  source: {
    kind: 'grant',
    grantKey: { source: 'cleric', classLevel: 1, entry: 'cleric-domains' },
  },
  list: 'Domains',
  classLevel: 1,
} as const;
const A = 'option-grant-fire-bolt';
const B = 'option-grant-fire-resistance';
const X = 'option-grant-unlevelled';

test('(a) Cleric 8 with Fire Domain chosen freely holds A, B and X under it, A and B keyed by level', async () => {
  // Asserts: A at 1, B at 6, X with no level, all counting Grants of O.
  const { ids, setLevels, chooseOption, optionGrants, warningsOn } =
    await fixture();
  await setLevels([ids.cleric, 8]);
  const option = await chooseOption();
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ]);
  expect(await warningsOn(option)).toEqual([]);
});

test('(b) B arrives with the sixth Cleric level and leaves with it, as an Archetype addition does', async () => {
  // Asserts: Cleric 5 gives A and X; a sixth level adds B; deleting it removes
  // an untouched B from the sheet; a B with notes stays, dormant, with them.
  const { owner, scope, ids, setLevels, levelsOf, chooseOption, optionGrants } =
    await fixture();
  await setLevels([ids.cleric, 5]);
  const option = await chooseOption();
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, X),
  ]);
  const sixth = await owner.mutation(api.characterSheet.addClassLevel, {
    ...scope,
    classEntryId: ids.cleric,
    operationId: 'sixth',
  });
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ]);
  await owner.mutation(api.characterSheet.deleteClassLevel, {
    ...scope,
    entryId: sixth,
    operationId: 'lose-sixth',
  });
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, X),
  ]);
  await owner.mutation(api.characterSheet.addClassLevel, {
    ...scope,
    classEntryId: ids.cleric,
    operationId: 'sixth-again',
  });
  await owner.mutation(api.characterSheet.editGrantState, {
    ...scope,
    grantKey: { source: option, classLevel: 6, entry: B },
    state: { notes: 'Resist fire 10' },
    operationId: 'note-b',
  });
  const [lastLevel] = (await levelsOf(ids.cleric)).slice(-1);
  if (!lastLevel) throw new Error('Missing sixth level');
  await owner.mutation(api.characterSheet.deleteClassLevel, {
    ...scope,
    entryId: lastLevel,
    operationId: 'lose-sixth-again',
  });
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    {
      grantKey: { source: option, classLevel: 6, entry: B },
      recorded: true,
      dormant: true,
      counting: false,
      reason: { kind: 'sourceMissing' },
      notes: 'Resist fire 10',
    },
    counting(option, X),
  ]);
});

test('(c) editing Fire Domain to Sun Domain leaves only its recorded Grants, dormant', async () => {
  // Asserts: with notes on A, editing O to Sun Domain leaves A dormant
  // (sourceMissing) with its notes, and B and X off the sheet.
  const { owner, scope, ids, setLevels, chooseOption, optionGrants } =
    await fixture();
  await setLevels([ids.cleric, 8]);
  const option = await chooseOption();
  await owner.mutation(api.characterSheet.editGrantState, {
    ...scope,
    grantKey: { source: option, classLevel: 1, entry: A },
    state: { notes: 'Fire bolt 1d6+4' },
    operationId: 'note-a',
  });
  await owner.mutation(api.characterSheet.editSelection, {
    ...scope,
    entryId: option,
    catalogEntryId: ids.sunDomain,
    operationId: 'to-sun',
  });
  expect(await optionGrants(option)).toEqual([
    {
      grantKey: { source: option, classLevel: 1, entry: A },
      recorded: true,
      dormant: true,
      counting: false,
      reason: { kind: 'sourceMissing' },
      notes: 'Fire bolt 1d6+4',
    },
  ]);
});

test('(c) removing Fire Domain removes its Grants and their recorded state', async () => {
  // Asserts: O picked through the Cleric's Domains with notes on A; losing the
  // Cleric levels makes O and its Grants dormant (unrecorded B and X off the
  // sheet); discarding O, the one public removal of a class feature
  // Selection, deletes A's stored row and leaves no Grant of O.
  const {
    owner,
    scope,
    ids,
    setLevels,
    levelsOf,
    chooseOption,
    optionGrants,
    read,
  } = await fixture();
  await setLevels([ids.cleric, 6]);
  const option = await chooseOption({ selectionSource: clericDomains });
  await owner.mutation(api.characterSheet.editGrantState, {
    ...scope,
    grantKey: { source: option, classLevel: 1, entry: A },
    state: { notes: 'Fire bolt 1d6+4' },
    operationId: 'note-a',
  });
  for (const entryId of await levelsOf(ids.cleric))
    await owner.mutation(api.characterSheet.deleteClassLevel, {
      ...scope,
      entryId,
      operationId: `lose-${entryId}`,
    });
  expect(await optionGrants(option)).toEqual([
    {
      grantKey: { source: option, classLevel: 1, entry: A },
      recorded: true,
      dormant: true,
      counting: false,
      reason: { kind: 'sourceMissing' },
      notes: 'Fire bolt 1d6+4',
    },
  ]);
  await owner.mutation(api.characterSheet.discardDormantEntry, {
    ...scope,
    target: { entryId: option },
    operationId: 'discard-option',
  });
  expect(await optionGrants(option)).toEqual([]);
  expect(
    (await read()).entries.filter(
      (entry) =>
        entry._id === option ||
        ('grantKey' in entry && entry.grantKey?.source === option),
    ),
  ).toEqual([]);
});

test('(d) Cleric 5 and Fighter 3 give A and X, not B: only the option class counts', async () => {
  // Asserts: eight levels in all, five of the Cleric, and no B.
  const { ids, setLevels, chooseOption, optionGrants } = await fixture();
  await setLevels([ids.cleric, 5], [ids.fighter, 3]);
  const option = await chooseOption();
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, X),
  ]);
});

test('(e) Cleric 3 and Domain Warden 6 with a free Fire Domain: one warning until the Selection names its Class Level', async () => {
  // Asserts: only X and exactly one warning on O; gained at a Cleric level,
  // A and X and no warning; gained at a Domain Warden level, A, B and X.
  const {
    owner,
    scope,
    ids,
    setLevels,
    levelsOf,
    chooseOption,
    optionGrants,
    warningsOn,
  } = await fixture();
  await setLevels([ids.cleric, 3], [ids.warden, 6]);
  const option = await chooseOption();
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  expect(await warningsOn(option)).toEqual([
    {
      kind: 'rules',
      check: 'optionClassUnresolved',
      target: { kind: 'entry', entryId: option },
      subject: option,
      fingerprint: JSON.stringify([
        'option-grant-fire-domain',
        ['cleric', 'option-grant-domain-class'],
      ]),
      message:
        'Fire Domain: its powers that depend on class level are not given, because Cleric and Domain Warden both offer it and the sheet does not record which class it was chosen for. Add those powers by hand if the Character has them.',
    },
  ]);
  const [clericLevel] = await levelsOf(ids.cleric);
  await owner.mutation(api.characterSheet.editSelection, {
    ...scope,
    entryId: option,
    gainedAtClassLevel: clericLevel,
    operationId: 'at-cleric',
  });
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, X),
  ]);
  expect(await warningsOn(option)).toEqual([]);
  const [wardenLevel] = await levelsOf(ids.warden);
  await owner.mutation(api.characterSheet.editSelection, {
    ...scope,
    entryId: option,
    gainedAtClassLevel: wardenLevel,
    operationId: 'at-warden',
  });
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ]);
});

test('(f) Fighter 8 with Fire Domain: no levelled row and the warning', async () => {
  // Asserts: only X, and the warning that no class offers the option.
  const { ids, setLevels, chooseOption, optionGrants, warningsOn } =
    await fixture();
  await setLevels([ids.fighter, 8]);
  const option = await chooseOption();
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  expect(
    (await warningsOn(option)).map(({ check, message }) => [check, message]),
  ).toEqual([
    [
      'optionClassUnresolved',
      "Fire Domain: its powers that depend on class level are not given, because none of the Character's classes offers it. Add those powers by hand if the Character has them.",
    ],
  ]);
});

test("(g) Fire Domain chosen through the Cleric's Domains prompt belongs to the Cleric beside Domain Warden", async () => {
  // Asserts: Cleric 3 and Domain Warden 6, picked through the Cleric's
  // Domains Grant: A and X, not B, and no warning.
  const { ids, setLevels, chooseOption, optionGrants, warningsOn } =
    await fixture();
  await setLevels([ids.cleric, 3], [ids.warden, 6]);
  const option = await chooseOption({ selectionSource: clericDomains });
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, X),
  ]);
  expect(await warningsOn(option)).toEqual([]);
});

test("(j) the release boundary lists a levelled grants row's entry among the automatic Grant targets", async () => {
  // Asserts: a release retiring Fire Resistance reports it retired for a
  // sheet whose option grants it at level 6, and not when no row grants it.
  const t = convexTest(schema, modules);
  await prepare(t, [
    {
      kind: 'report',
      key: 'retirement:pf1/fire-resistance',
      payload: { externalKey: 'pf1/fire-resistance', kind: 'definition' },
    },
  ]);
  await t.run(async (ctx) => {
    const release = await ctx.db
      .query('catalogRelease')
      .withIndex('by_releaseNumber', (q) => q.eq('releaseNumber', 1))
      .unique();
    if (!release) throw new Error('Missing release');
    const targetId = await ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Fire Resistance',
      ruleIdentity: 'pf1/fire-resistance',
      stacksWithItself: false,
      sources: [],
      modifiers: [],
      detail: { kind: 'classFeature' },
    });
    const optionId = await ctx.db.insert('catalogEntry', {
      scope: 'global',
      name: 'Fire Domain',
      ruleIdentity: 'pf1/fire-domain',
      stacksWithItself: false,
      sources: [],
      modifiers: [],
      detail: { kind: 'classFeature', optionOf: ['pf1/domains'] },
      grants: [{ catalogEntryId: targetId, classLevel: 6 }],
    });
    const target = await ctx.db.get('catalogEntry', targetId);
    const option = await ctx.db.get('catalogEntry', optionId);
    if (!target || !option) throw new Error('Missing definitions');
    expect(
      await readRetiredSheetIdentities(ctx, release._id, [option, target]),
    ).toEqual(['pf1/fire-resistance']);
    const { grants: _grants, ...withoutGrants } = option;
    expect(
      await readRetiredSheetIdentities(ctx, release._id, [
        withoutGrants,
        target,
      ]),
    ).toEqual([]);
  });
});

/** The one `optionClassUnresolved` warning's text on an option, if any. */
const unresolvedText = (
  warnings: readonly { check: string; message: string }[],
) =>
  warnings.flatMap(({ check, message }) =>
    check === 'optionClassUnresolved' ? [message] : [],
  );

test('fix r1 (1) a Domains Grant the player turned off names no class; on again, or with a recorded Class Level, it does', async () => {
  // Asserts: Cleric 8, O free, Domains off: only X (A and B not listed), one
  // warning that no class offers it; Domains on: A, B, X, no warning. O
  // recorded at a Cleric level with Domains off: A, B, X, no warning.
  const {
    owner,
    scope,
    ids,
    setLevels,
    levelsOf,
    chooseOption,
    setDomainsActive,
    optionGrants,
    warningsOn,
  } = await fixture();
  await setLevels([ids.cleric, 8]);
  const option = await chooseOption();
  await setDomainsActive(false);
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  expect(unresolvedText(await warningsOn(option))).toEqual([
    "Fire Domain: its powers that depend on class level are not given, because none of the Character's classes offers it. Add those powers by hand if the Character has them.",
  ]);
  await setDomainsActive(true);
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ]);
  expect(await warningsOn(option)).toEqual([]);
  const [clericLevel] = await levelsOf(ids.cleric);
  await owner.mutation(api.characterSheet.editSelection, {
    ...scope,
    entryId: option,
    gainedAtClassLevel: clericLevel,
    operationId: 'at-cleric',
  });
  await setDomainsActive(false);
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ]);
  expect(await warningsOn(option)).toEqual([]);
});

test('fix r1 (2) Domains an Archetype adds to the Fighter name the Fighter from its 3rd level; beside the Cleric, both are named', async () => {
  // Asserts: Fighter 2 with Domain Soldier (adds Domains at 3), O free: only
  // X and the no-class warning; Fighter 6: A, B, X by the Fighter's levels,
  // no warning; with a Cleric level too: only X and a warning naming both.
  const {
    ids,
    setLevels,
    addLevels,
    chooseOption,
    selectArchetype,
    optionGrants,
    warningsOn,
  } = await fixture();
  await setLevels([ids.fighter, 2]);
  await selectArchetype(ids.fighter, ids.domainSoldier);
  const option = await chooseOption();
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  expect(unresolvedText(await warningsOn(option))).toEqual([
    "Fire Domain: its powers that depend on class level are not given, because none of the Character's classes offers it. Add those powers by hand if the Character has them.",
  ]);
  await addLevels(ids.fighter, 4);
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ]);
  expect(await warningsOn(option)).toEqual([]);
  await addLevels(ids.cleric, 1);
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  expect(unresolvedText(await warningsOn(option))).toEqual([
    'Fire Domain: its powers that depend on class level are not given, because Cleric and Fighter both offer it and the sheet does not record which class it was chosen for. Add those powers by hand if the Character has them.',
  ]);
});

test('fix r1 (3) Domains an Archetype of the Cleric replaces still name the Cleric', async () => {
  // Asserts: Cleric 6 with Domainless Priest replacing Domains, O free: the
  // Domains Grant is replaced, and O gives A, B and X with no warning.
  const {
    ids,
    read,
    setLevels,
    chooseOption,
    selectArchetype,
    optionGrants,
    warningsOn,
  } = await fixture();
  await setLevels([ids.cleric, 6]);
  await selectArchetype(ids.cleric, ids.domainless);
  const archetype = (await read()).entries.find(
    (entry) => entry.kind === 'archetype',
  )?._id;
  const option = await chooseOption();
  expect(
    (await read()).calculated.resolvedEntries.find(
      ({ entry }) => entry._id === 'grant:6:cleric:1:14:cleric-domains',
    )?.reason,
  ).toEqual({ kind: 'replaced', byEntryIds: [archetype] });
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ]);
  expect(await warningsOn(option)).toEqual([]);
});

test('fix r1 (4) a recorded Class Level that is gone gives no class: Domain Warden 6 does not take over until a Warden level is recorded', async () => {
  // Asserts: Domain Warden 6 and Cleric 1, O recorded at the Cleric level:
  // A and X. The Cleric level deleted: only X and one warning that the Class
  // Level is gone. Recorded at a Warden level: A, B, X, no warning.
  const {
    owner,
    scope,
    ids,
    setLevels,
    levelsOf,
    chooseOption,
    optionGrants,
    warningsOn,
  } = await fixture();
  await setLevels([ids.warden, 6], [ids.cleric, 1]);
  const [clericLevel] = await levelsOf(ids.cleric);
  if (!clericLevel) throw new Error('Missing Cleric level');
  const option = await chooseOption({ gainedAtClassLevel: clericLevel });
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, X),
  ]);
  await owner.mutation(api.characterSheet.deleteClassLevel, {
    ...scope,
    entryId: clericLevel,
    operationId: 'lose-cleric',
  });
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  expect(await warningsOn(option)).toEqual([
    {
      kind: 'rules',
      check: 'optionClassUnresolved',
      target: { kind: 'entry', entryId: option },
      subject: option,
      fingerprint: JSON.stringify([
        'option-grant-fire-domain',
        {
          kind: 'classLevelUnread',
          holderId: option,
          classLevelId: clericLevel,
          levelPresent: false,
        },
      ]),
      message:
        'Fire Domain: its powers that depend on class level are not given, because the Class Level it was gained at is no longer on the sheet. Record the Class Level it was gained at, or add those powers by hand if the Character has them.',
    },
  ]);
  const [wardenLevel] = await levelsOf(ids.warden);
  await owner.mutation(api.characterSheet.editSelection, {
    ...scope,
    entryId: option,
    gainedAtClassLevel: wardenLevel,
    operationId: 'at-warden',
  });
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ]);
  expect(await warningsOn(option)).toEqual([]);
});

test('fix r1 (5) an accepted warning on a nested option stays accepted while its parent is off, unless the classes named changed', async () => {
  // Asserts: Cleric 3, Domain Warden 6, Domain Gift (grants O) chosen freely:
  // O's warning accepted; Gift off then on: the same warning, still
  // accepted. Fighter 2 instead: the no-class warning accepted; Gift off, a
  // Cleric and a Warden level added, Gift on: the warning names both and is
  // not accepted.
  const fingerprintBoth = JSON.stringify([
    'option-grant-fire-domain',
    ['cleric', 'option-grant-domain-class'],
  ]);
  for (const changed of [false, true]) {
    const {
      owner,
      scope,
      ids,
      setLevels,
      addLevels,
      optionGrants,
      warningsOn,
      acceptedOn,
    } = await fixture();
    await setLevels(changed ? [ids.fighter, 2] : [ids.cleric, 3], [
      ids.warden,
      changed ? 0 : 6,
    ]);
    const gift = await owner.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId: ids.domainGift,
      operationId: 'gift',
    });
    const option = `grant:${gift.length}:${gift}::24:option-grant-fire-domain`;
    expect(await optionGrants(option)).toEqual([counting(option, X)]);
    const [warning] = await warningsOn(option);
    if (!warning) throw new Error('Missing warning');
    expect(warning.fingerprint).toBe(
      changed
        ? JSON.stringify(['option-grant-fire-domain', []])
        : fingerprintBoth,
    );
    await owner.mutation(api.characterSheet.acceptWarning, {
      ...scope,
      check: warning.check,
      subject: warning.subject,
      fingerprint: warning.fingerprint,
      operationId: 'accept',
    });
    const setGift = (active: boolean) =>
      owner.mutation(api.characterSheet.editSelection, {
        ...scope,
        entryId: gift,
        active,
        operationId: `gift-${String(active)}`,
      });
    await setGift(false);
    expect(await warningsOn(option)).toEqual([]);
    if (changed) {
      await addLevels(ids.cleric, 1);
      await addLevels(ids.warden, 1);
    }
    await setGift(true);
    expect(
      (await warningsOn(option)).map(({ fingerprint }) => fingerprint),
    ).toEqual([fingerprintBoth]);
    expect(await acceptedOn(option)).toEqual(
      changed ? [] : [['optionClassUnresolved', fingerprintBoth]],
    );
  }
});

test('fix r1 (7) three classes offering the option are each named, with no "both"', async () => {
  // Asserts: Cleric 1, Domain Warden 1 and Fighter 3 with Domain Soldier, O
  // free: only X and the warning naming the three.
  const {
    ids,
    setLevels,
    chooseOption,
    selectArchetype,
    optionGrants,
    warningsOn,
  } = await fixture();
  await setLevels([ids.fighter, 3], [ids.cleric, 1], [ids.warden, 1]);
  await selectArchetype(ids.fighter, ids.domainSoldier);
  const option = await chooseOption();
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  expect(unresolvedText(await warningsOn(option))).toEqual([
    'Fire Domain: its powers that depend on class level are not given, because Cleric, Fighter and Domain Warden each offer it and the sheet does not record which class it was chosen for. Add those powers by hand if the Character has them.',
  ]);
});

/** A pick through the open prompt of a Patron Gift Selection. */
const patronPick = (giftId: Id<'characterSheetEntry'>) => ({
  kind: 'prompt' as const,
  source: { kind: 'entry' as const, entryId: giftId },
  list: 'Patron Gifts',
  classLevel: 1,
});
const noClassText =
  "Fire Domain: its powers that depend on class level are not given, because none of the Character's classes offers it. Add those powers by hand if the Character has them.";
/** Domain Soldier's Grant of Domains at Fighter 3. */
const soldierDomains =
  'grant:27:option-grant-domain-soldier:3:14:cleric-domains';

test('fix r2 (1) a Domains Grant whose Archetype lost its own source, or is off, or that is only kept, names no class', async () => {
  // Asserts: Fighter 6, Domain Soldier chosen through Patron Gift's prompt, O
  // free: A, B, X. Patron Gift off: Domain Soldier and its Domains dormant
  // (sourceMissing), only X and the no-class warning; on again: A, B, X.
  // Domain Soldier itself off: only X and the warning; on: A, B, X.
  const {
    owner,
    scope,
    ids,
    read,
    setLevels,
    chooseOption,
    selectArchetype,
    optionGrants,
    warningsOn,
  } = await fixture();
  await setLevels([ids.fighter, 6]);
  const patron = await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: ids.patronGift,
    operationId: 'patron',
  });
  await selectArchetype(ids.fighter, ids.domainSoldier);
  const archetype = (await read()).entries.find(
    (entry) => entry.kind === 'archetype',
  )?._id;
  if (!archetype) throw new Error('Missing archetype');
  await owner.mutation(api.characterSheet.editSelection, {
    ...scope,
    entryId: archetype,
    selectionSource: patronPick(patron),
    operationId: 'archetype-through-patron',
  });
  const option = await chooseOption();
  const all = [
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ];
  expect(await optionGrants(option)).toEqual(all);
  const setActive = (entryId: Id<'characterSheetEntry'>, active: boolean) =>
    owner.mutation(api.characterSheet.editSelection, {
      ...scope,
      entryId,
      active,
      operationId: `${entryId}-${String(active)}`,
    });
  await setActive(patron, false);
  const rows = (await read()).calculated.resolvedEntries;
  expect(
    [archetype, soldierDomains].map(
      (id) => rows.find(({ entry }) => entry._id === id)?.reason,
    ),
  ).toEqual([{ kind: 'sourceMissing' }, undefined]);
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  expect(unresolvedText(await warningsOn(option))).toEqual([noClassText]);
  await setActive(patron, true);
  expect(await optionGrants(option)).toEqual(all);
  expect(await warningsOn(option)).toEqual([]);
  await setActive(archetype, false);
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  expect(unresolvedText(await warningsOn(option))).toEqual([noClassText]);
  await setActive(archetype, true);
  expect(await optionGrants(option)).toEqual(all);
});

test('fix r2 (1) a Cleric Domains Grant kept after its level is gone names no class', async () => {
  // Asserts: Fighter 7 and Cleric 1, O free: A and X. Domains given a note,
  // the Cleric level deleted and Domains kept: Domains counts (kept, sourceMissing), O gives
  // only X with the no-class warning.
  const {
    owner,
    scope,
    ids,
    read,
    setLevels,
    levelsOf,
    chooseOption,
    optionGrants,
    warningsOn,
  } = await fixture();
  await setLevels([ids.fighter, 7], [ids.cleric, 1]);
  const option = await chooseOption();
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, X),
  ]);
  const [clericLevel] = await levelsOf(ids.cleric);
  if (!clericLevel) throw new Error('Missing Cleric level');
  await owner.mutation(api.characterSheet.editGrantState, {
    ...scope,
    grantKey: clericDomains.source.grantKey,
    state: { notes: 'Fire and Sun' },
    operationId: 'note-domains',
  });
  await owner.mutation(api.characterSheet.deleteClassLevel, {
    ...scope,
    entryId: clericLevel,
    operationId: 'lose-cleric',
  });
  await owner.mutation(api.characterSheet.setDormantEntryKept, {
    ...scope,
    target: { grantKey: clericDomains.source.grantKey },
    kept: true,
    operationId: 'keep-domains',
  });
  expect(
    (await read()).calculated.resolvedEntries.find(
      ({ entry }) => entry._id === 'grant:6:cleric:1:14:cleric-domains',
    ),
  ).toMatchObject({
    counting: true,
    dormant: true,
    reason: { kind: 'sourceMissing' },
  });
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  expect(unresolvedText(await warningsOn(option))).toEqual([noClassText]);
});

test('fix r2 (2) one Archetype giving Domains to two classes names both; to one of them at its level, that one', async () => {
  // Asserts: Fighter 6 and Wanderer 2, Domain Soldier selected for no class
  // (it applies to both), O free: A, B, X by the Fighter. A third Wanderer
  // level: only X and the warning naming Fighter and Wanderer.
  const {
    owner,
    scope,
    ids,
    setLevels,
    addLevels,
    chooseOption,
    optionGrants,
    warningsOn,
  } = await fixture();
  await setLevels([ids.fighter, 6], [ids.wanderer, 2]);
  await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: ids.domainSoldier,
    operationId: 'soldier-for-both',
  });
  const option = await chooseOption();
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ]);
  expect(await warningsOn(option)).toEqual([]);
  await addLevels(ids.wanderer, 1);
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  expect(unresolvedText(await warningsOn(option))).toEqual([
    'Fire Domain: its powers that depend on class level are not given, because Fighter and Wanderer both offer it and the sheet does not record which class it was chosen for. Add those powers by hand if the Character has them.',
  ]);
});

test('fix r2 (3) a Class Level that is gone, on the option behind a prompt of no class feature, gives no class; present, it stays unread', async () => {
  // Asserts: Domain Warden 6 and Fighter 1, O chosen through Patron Gift's
  // prompt and recorded at the Fighter level: unread, so step 2 gives the
  // Warden (A, B, X). The Fighter level deleted: only X and the warning that
  // the Class Level is gone.
  const {
    owner,
    scope,
    ids,
    setLevels,
    levelsOf,
    chooseOption,
    optionGrants,
    warningsOn,
  } = await fixture();
  await setLevels([ids.warden, 6], [ids.fighter, 1]);
  const [fighterLevel] = await levelsOf(ids.fighter);
  if (!fighterLevel) throw new Error('Missing Fighter level');
  const patron = await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: ids.patronGift,
    operationId: 'patron',
  });
  const option = await chooseOption({
    selectionSource: patronPick(patron),
    gainedAtClassLevel: fighterLevel,
  });
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ]);
  await owner.mutation(api.characterSheet.deleteClassLevel, {
    ...scope,
    entryId: fighterLevel,
    operationId: 'lose-fighter',
  });
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  expect(unresolvedText(await warningsOn(option))).toEqual([
    'Fire Domain: its powers that depend on class level are not given, because the Class Level it was gained at is no longer on the sheet. Record the Class Level it was gained at, or add those powers by hand if the Character has them.',
  ]);
});

test('fix r2 (3) a Class Level that is gone on an owner the walk passes gives no class', async () => {
  // Asserts: Domain Warden 6 and Fighter 1; a second Patron Gift chosen
  // through the first's prompt and recorded at the Fighter level; O chosen
  // through the second's prompt: step 2 gives the Warden (A, B, X). The
  // Fighter level deleted: only X and the warning naming Patron Gift.
  const {
    owner,
    scope,
    ids,
    setLevels,
    levelsOf,
    chooseOption,
    optionGrants,
    warningsOn,
  } = await fixture();
  await setLevels([ids.warden, 6], [ids.fighter, 1]);
  const [fighterLevel] = await levelsOf(ids.fighter);
  if (!fighterLevel) throw new Error('Missing Fighter level');
  const first = await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: ids.patronGift,
    operationId: 'patron-1',
  });
  const second = await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: ids.patronGift,
    selectionSource: patronPick(first),
    gainedAtClassLevel: fighterLevel,
    operationId: 'patron-2',
  });
  const option = await chooseOption({ selectionSource: patronPick(second) });
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ]);
  await owner.mutation(api.characterSheet.deleteClassLevel, {
    ...scope,
    entryId: fighterLevel,
    operationId: 'lose-fighter',
  });
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  expect(unresolvedText(await warningsOn(option))).toEqual([
    'Fire Domain: its powers that depend on class level are not given, because the Class Level Patron Gift was gained at is no longer on the sheet. Record the Class Level Patron Gift was gained at, or add those powers by hand if the Character has them.',
  ]);
});

test('fix r2 (4) changed facts reopen an accepted warning on a dormant option: a third class, or another Class Level', async () => {
  // Asserts: (a) Cleric 3, Domain Warden 6, Fighter 2 with Domain Soldier,
  // Domain Gift (grants O): the two-class warning accepted; Gift off, a third
  // Fighter level (a third class offers it), Gift on: the warning names three
  // and is not accepted. (b) The sheet's first, classless Class Level and
  // Domain Warden 6 and a Fighter level; Domain Gift recorded at the Fighter
  // level, which is deleted: the gone-level warning accepted; Gift off,
  // recorded at the classless level, Gift on: not accepted.
  const twoClasses = await fixture();
  {
    const { owner, scope, ids, setLevels, addLevels, selectArchetype } =
      twoClasses;
    await setLevels([ids.cleric, 3], [ids.warden, 6], [ids.fighter, 2]);
    await selectArchetype(ids.fighter, ids.domainSoldier);
    const gift = await owner.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId: ids.domainGift,
      operationId: 'gift',
    });
    const option = `grant:${gift.length}:${gift}::24:option-grant-fire-domain`;
    const [warning] = await twoClasses.warningsOn(option);
    expect(warning?.fingerprint).toBe(
      '["option-grant-fire-domain",["cleric","option-grant-domain-class"]]',
    );
    if (!warning) throw new Error('Missing warning');
    await owner.mutation(api.characterSheet.acceptWarning, {
      ...scope,
      check: warning.check,
      subject: warning.subject,
      fingerprint: warning.fingerprint,
      operationId: 'accept',
    });
    await owner.mutation(api.characterSheet.editSelection, {
      ...scope,
      entryId: gift,
      active: false,
      operationId: 'gift-off',
    });
    await addLevels(ids.fighter, 1);
    await owner.mutation(api.characterSheet.editSelection, {
      ...scope,
      entryId: gift,
      active: true,
      operationId: 'gift-on',
    });
    expect(
      (await twoClasses.warningsOn(option)).map(
        ({ fingerprint }) => fingerprint,
      ),
    ).toEqual([
      '["option-grant-fire-domain",["cleric","fighter","option-grant-domain-class"]]',
    ]);
    expect(await twoClasses.acceptedOn(option)).toEqual([]);
  }
  const levelLink = await fixture();
  {
    const { owner, scope, ids, read, addLevels, levelsOf } = levelLink;
    const [classless] = (await read()).entries.flatMap((entry) =>
      entry.kind === 'classLevel' ? [entry._id] : [],
    );
    if (!classless) throw new Error('Missing first Class Level');
    await addLevels(ids.warden, 6);
    await addLevels(ids.fighter, 1);
    const [fighterLevel] = await levelsOf(ids.fighter);
    if (!fighterLevel) throw new Error('Missing Fighter level');
    const gift = await owner.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId: ids.domainGift,
      gainedAtClassLevel: fighterLevel,
      operationId: 'gift',
    });
    const option = `grant:${gift.length}:${gift}::24:option-grant-fire-domain`;
    await owner.mutation(api.characterSheet.deleteClassLevel, {
      ...scope,
      entryId: fighterLevel,
      operationId: 'lose-fighter',
    });
    const [warning] = await levelLink.warningsOn(option);
    if (!warning) throw new Error('Missing warning');
    expect(warning.fingerprint).toBe(
      JSON.stringify([
        'option-grant-fire-domain',
        {
          kind: 'classLevelUnread',
          holderId: gift,
          classLevelId: fighterLevel,
          levelPresent: false,
        },
      ]),
    );
    await owner.mutation(api.characterSheet.acceptWarning, {
      ...scope,
      check: warning.check,
      subject: warning.subject,
      fingerprint: warning.fingerprint,
      operationId: 'accept',
    });
    await owner.mutation(api.characterSheet.editSelection, {
      ...scope,
      entryId: gift,
      active: false,
      operationId: 'gift-off',
    });
    expect(await levelLink.acceptedOn(option)).toEqual([
      ['optionClassUnresolved', warning.fingerprint],
    ]);
    await owner.mutation(api.characterSheet.editSelection, {
      ...scope,
      entryId: gift,
      gainedAtClassLevel: classless,
      operationId: 'gift-at-classless',
    });
    await owner.mutation(api.characterSheet.editSelection, {
      ...scope,
      entryId: gift,
      active: true,
      operationId: 'gift-on',
    });
    expect(unresolvedText(await levelLink.warningsOn(option))).toEqual([
      'Fire Domain: its powers that depend on class level are not given, because the Class Level Domain Gift was gained at has no class. Record the Class Level Domain Gift was gained at, or add those powers by hand if the Character has them.',
    ]);
    expect(await levelLink.acceptedOn(option)).toEqual([]);
  }
});

/** The prompt of Fire Bolt, O's 1st-level Grant. */
const boltGifts = (optionRowId: string) => ({
  kind: 'prompt' as const,
  source: {
    kind: 'grant' as const,
    grantKey: { source: optionRowId, classLevel: 1, entry: A },
  },
  list: 'Bolt Gifts',
  classLevel: 1,
});
const goneText = (holder: string) =>
  `Fire Domain: its powers that depend on class level are not given, because the Class Level ${holder} was gained at is no longer on the sheet. Record the Class Level ${holder} was gained at, or add those powers by hand if the Character has them.`;

test('fix r3 (1) a levelled Grant that supplies the prompt of an Archetype does not change the class it was given by', async () => {
  // Asserts: Domain Warden 6 and Fighter 3, O free, Domain Soldier chosen
  // through Fire Bolt's prompt. Without levelled rows Fire Bolt is absent, so
  // Domain Soldier and its Domains do not count and the Warden is O's class:
  // A, B, X. Amendment 5, Q4(a): an Archetype is not had through a levelled
  // row, so Domain Soldier stays dormant and its Domains are not on the
  // sheet; O keeps the Warden, with no warning.
  const {
    owner,
    scope,
    ids,
    read,
    setLevels,
    addLevels,
    chooseOption,
    selectArchetype,
    optionGrants,
    warningsOn,
  } = await fixture();
  await setLevels([ids.warden, 6], [ids.fighter, 2]);
  const option = await chooseOption();
  await selectArchetype(ids.fighter, ids.domainSoldier);
  const archetype = (await read()).entries.find(
    (entry) => entry.kind === 'archetype',
  )?._id;
  if (!archetype) throw new Error('Missing archetype');
  await owner.mutation(api.characterSheet.editSelection, {
    ...scope,
    entryId: archetype,
    selectionSource: boltGifts(option),
    operationId: 'archetype-through-fire-bolt',
  });
  await addLevels(ids.fighter, 1);
  const rows = (await read()).calculated.resolvedEntries;
  expect(
    [archetype, soldierDomains].map(
      (id) => rows.find(({ entry }) => entry._id === id)?.counting,
    ),
  ).toEqual([false, undefined]);
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ]);
  expect(await warningsOn(option)).toEqual([]);
});

test('fix r3 (2) a kept Archetype names its class: its Domains give the levelled Grants until it is un-kept', async () => {
  // Asserts: Fighter 6, Domain Soldier chosen through Patron Gift's prompt, O
  // free. Patron Gift off: only X and the no-class warning. Domain Soldier
  // kept: A, B, X by the Fighter, no warning. Un-kept: only X and the warning.
  const {
    owner,
    scope,
    ids,
    read,
    setLevels,
    chooseOption,
    selectArchetype,
    optionGrants,
    warningsOn,
  } = await fixture();
  await setLevels([ids.fighter, 6]);
  const patron = await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: ids.patronGift,
    operationId: 'patron',
  });
  await selectArchetype(ids.fighter, ids.domainSoldier);
  const archetype = (await read()).entries.find(
    (entry) => entry.kind === 'archetype',
  )?._id;
  if (!archetype) throw new Error('Missing archetype');
  await owner.mutation(api.characterSheet.editSelection, {
    ...scope,
    entryId: archetype,
    selectionSource: patronPick(patron),
    operationId: 'archetype-through-patron',
  });
  const option = await chooseOption();
  await owner.mutation(api.characterSheet.editSelection, {
    ...scope,
    entryId: patron,
    active: false,
    operationId: 'patron-off',
  });
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  expect(unresolvedText(await warningsOn(option))).toEqual([noClassText]);
  const keep = (kept: boolean) =>
    owner.mutation(api.characterSheet.setDormantEntryKept, {
      ...scope,
      target: { entryId: archetype },
      kept,
      operationId: `keep-${String(kept)}`,
    });
  await keep(true);
  expect(
    (await read()).calculated.resolvedEntries.find(
      ({ entry }) => entry._id === archetype,
    ),
  ).toMatchObject({ counting: true, dormant: true });
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ]);
  expect(await warningsOn(option)).toEqual([]);
  await keep(false);
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  expect(unresolvedText(await warningsOn(option))).toEqual([noClassText]);
});

test("fix r3 (3a) a class from the Cleric's Domains prompt wins over a gone Class Level", async () => {
  // Asserts: Cleric 6 and Fighter 1, O chosen through the Cleric's Domains
  // and recorded at the Fighter level: A, B, X. The Fighter level deleted:
  // still A, B, X by the Cleric, with no warning.
  const {
    owner,
    scope,
    ids,
    setLevels,
    levelsOf,
    chooseOption,
    optionGrants,
    warningsOn,
  } = await fixture();
  await setLevels([ids.cleric, 6], [ids.fighter, 1]);
  const [fighterLevel] = await levelsOf(ids.fighter);
  if (!fighterLevel) throw new Error('Missing Fighter level');
  const option = await chooseOption({
    selectionSource: clericDomains,
    gainedAtClassLevel: fighterLevel,
  });
  const all = [
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ];
  expect(await optionGrants(option)).toEqual(all);
  await owner.mutation(api.characterSheet.deleteClassLevel, {
    ...scope,
    entryId: fighterLevel,
    operationId: 'lose-fighter',
  });
  expect(await optionGrants(option)).toEqual(all);
  expect(await warningsOn(option)).toEqual([]);
});

/** Domain Warden 6, a Fighter level, and the sheet's first, classless level. */
async function goneLevelFixture() {
  const sheet = await fixture();
  const [classless] = (await sheet.read()).entries.flatMap((entry) =>
    entry.kind === 'classLevel' ? [entry._id] : [],
  );
  if (!classless) throw new Error('Missing first Class Level');
  await sheet.addLevels(sheet.ids.warden, 6);
  await sheet.addLevels(sheet.ids.fighter, 1);
  const [fighterLevel] = await sheet.levelsOf(sheet.ids.fighter);
  const [wardenLevel] = await sheet.levelsOf(sheet.ids.warden);
  if (!fighterLevel || !wardenLevel) throw new Error('Missing Class Levels');
  const patron = (extra: object, operationId: string) =>
    sheet.owner.mutation(api.characterSheet.selectEntry, {
      ...sheet.scope,
      catalogEntryId: sheet.ids.patronGift,
      operationId,
      ...extra,
    });
  const loseFighter = () =>
    sheet.owner.mutation(api.characterSheet.deleteClassLevel, {
      ...sheet.scope,
      entryId: fighterLevel,
      operationId: 'lose-fighter',
    });
  const atWarden = (entryId: Id<'characterSheetEntry'>) =>
    sheet.owner.mutation(api.characterSheet.editSelection, {
      ...sheet.scope,
      entryId,
      gainedAtClassLevel: wardenLevel,
      operationId: 'at-warden',
    });
  return { ...sheet, classless, fighterLevel, patron, loseFighter, atWarden };
}

test("fix r3 (3b) a gone Class Level on the option's own Selection wins over a classless one beside it", async () => {
  // Asserts: Patron Gift recorded at the classless level; O chosen through
  // its prompt and recorded at the Fighter level. The Fighter level deleted:
  // only X, the words say it is gone and the fingerprint names O's link. The
  // Patron Gift recorded at a Warden level: A, B, X and no warning.
  const {
    classless,
    fighterLevel,
    patron,
    loseFighter,
    atWarden,
    chooseOption,
    optionGrants,
    warningsOn,
  } = await goneLevelFixture();
  const gift = await patron({ gainedAtClassLevel: classless }, 'patron');
  const option = await chooseOption({
    selectionSource: patronPick(gift),
    gainedAtClassLevel: fighterLevel,
  });
  await loseFighter();
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  const warnings = await warningsOn(option);
  expect(unresolvedText(warnings)).toEqual([goneText('it')]);
  expect(warnings.map(({ fingerprint }) => fingerprint)).toEqual([
    JSON.stringify([
      'option-grant-fire-domain',
      {
        kind: 'classLevelUnread',
        holderId: option,
        classLevelId: fighterLevel,
        levelPresent: false,
      },
    ]),
  ]);
  await atWarden(gift);
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ]);
  expect(await warningsOn(option)).toEqual([]);
});

test('fix r3 (3c) a gone Class Level on an owner the walk passes wins over a classless one further on', async () => {
  // Asserts: a first Patron Gift recorded at the classless level; a second
  // chosen through its prompt and recorded at the Fighter level; O through
  // the second's prompt. The Fighter level deleted: only X, the words name
  // the second Patron Gift's gone level and so does the fingerprint. The
  // first recorded at a Warden level: A, B, X and no warning.
  const {
    classless,
    fighterLevel,
    patron,
    loseFighter,
    atWarden,
    chooseOption,
    optionGrants,
    warningsOn,
  } = await goneLevelFixture();
  const first = await patron({ gainedAtClassLevel: classless }, 'patron-1');
  const second = await patron(
    { selectionSource: patronPick(first), gainedAtClassLevel: fighterLevel },
    'patron-2',
  );
  const option = await chooseOption({ selectionSource: patronPick(second) });
  await loseFighter();
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  const warnings = await warningsOn(option);
  expect(unresolvedText(warnings)).toEqual([goneText('Patron Gift')]);
  expect(warnings.map(({ fingerprint }) => fingerprint)).toEqual([
    JSON.stringify([
      'option-grant-fire-domain',
      {
        kind: 'classLevelUnread',
        holderId: second,
        classLevelId: fighterLevel,
        levelPresent: false,
      },
    ]),
  ]);
  await atWarden(first);
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ]);
  expect(await warningsOn(option)).toEqual([]);
});

/** Storm Domain as Storm Soldier adds it at Fighter 3. */
const stormDomain = `grant:26:option-grant-storm-soldier:3:25:option-grant-storm-domain`;

test('fix r3 (4) an unlevelled row sharing its key with a levelled row of an option with no class is given and listed', async () => {
  // Asserts: Fighter 3 with Storm Soldier: Storm Domain has no class (the
  // no-class warning); its Domain Note, inheriting level 3, has the key its
  // levelled row would have, and is given, counting and listed.
  const { ids, read, setLevels, selectArchetype, optionGrants, warningsOn } =
    await fixture();
  await setLevels([ids.fighter, 3]);
  await selectArchetype(ids.fighter, ids.stormSoldier);
  expect(
    (await read()).calculated.resolvedEntries.find(
      ({ entry }) => entry._id === stormDomain,
    ),
  ).toMatchObject({ counting: true });
  expect(await optionGrants(stormDomain)).toEqual([
    counting(stormDomain, X, 3),
  ]);
  expect(unresolvedText(await warningsOn(stormDomain))).toEqual([
    "Storm Domain: its powers that depend on class level are not given, because none of the Character's classes offers it. Add those powers by hand if the Character has them.",
  ]);
});

test('fix r3 (5) a kept levelled Grant gives and lists what is below it', async () => {
  // Asserts: Cleric 6, O free; B given a note; a Cleric level deleted and B
  // kept: B counts (dormant, kept) and its Domain Note, keyed at 6, is given,
  // counting and listed.
  const {
    owner,
    scope,
    ids,
    read,
    setLevels,
    levelsOf,
    chooseOption,
    optionGrants,
  } = await fixture();
  await setLevels([ids.cleric, 6]);
  const option = await chooseOption();
  const fireResistance = { source: option, classLevel: 6, entry: B };
  await owner.mutation(api.characterSheet.editGrantState, {
    ...scope,
    grantKey: fireResistance,
    state: { notes: 'Fire 10' },
    operationId: 'note-b',
  });
  const [, clericLevel] = await levelsOf(ids.cleric);
  if (!clericLevel) throw new Error('Missing Cleric level');
  await owner.mutation(api.characterSheet.deleteClassLevel, {
    ...scope,
    entryId: clericLevel,
    operationId: 'lose-cleric',
  });
  await owner.mutation(api.characterSheet.setDormantEntryKept, {
    ...scope,
    target: { grantKey: fireResistance },
    kept: true,
    operationId: 'keep-b',
  });
  const b = `grant:${option.length}:${option}:6:${B.length}:${B}`;
  expect(
    (await read()).calculated.resolvedEntries.find(
      ({ entry }) => entry._id === b,
    ),
  ).toMatchObject({ counting: true, dormant: true });
  expect(await optionGrants(b)).toEqual([counting(b, X, 6)]);
});

test('fix r3 (5) a kept Archetype addition whose level is gone gives and lists what is below it', async () => {
  // Asserts: Fighter 3 with Storm Soldier; Storm Domain given a note; a
  // Fighter level deleted and Storm Domain kept: it counts (dormant, kept)
  // and its Domain Note, keyed at 3, is given, counting and listed.
  const {
    owner,
    scope,
    ids,
    read,
    setLevels,
    levelsOf,
    selectArchetype,
    optionGrants,
  } = await fixture();
  await setLevels([ids.fighter, 3]);
  await selectArchetype(ids.fighter, ids.stormSoldier);
  const storm = {
    source: 'option-grant-storm-soldier',
    classLevel: 3,
    entry: 'option-grant-storm-domain',
  };
  await owner.mutation(api.characterSheet.editGrantState, {
    ...scope,
    grantKey: storm,
    state: { notes: 'Storm' },
    operationId: 'note-storm',
  });
  const [, fighterLevel] = await levelsOf(ids.fighter);
  if (!fighterLevel) throw new Error('Missing Fighter level');
  await owner.mutation(api.characterSheet.deleteClassLevel, {
    ...scope,
    entryId: fighterLevel,
    operationId: 'lose-fighter',
  });
  await owner.mutation(api.characterSheet.setDormantEntryKept, {
    ...scope,
    target: { grantKey: storm },
    kept: true,
    operationId: 'keep-storm',
  });
  expect(
    (await read()).calculated.resolvedEntries.find(
      ({ entry }) => entry._id === stormDomain,
    ),
  ).toMatchObject({ counting: true, dormant: true });
  expect(await optionGrants(stormDomain)).toEqual([
    counting(stormDomain, X, 3),
  ]);
});

/** A Grant Key's id, written out: `grant:<n>:<source>:<level>:<n>:<entry>`. */
const keyId = (source: string, classLevel: number | '', entry: string) =>
  `grant:${source.length}:${source}:${classLevel}:${entry.length}:${entry}`;
/** The product's result for the sheet state the last read captured. */
function lastResult(reverse = false) {
  const state = sheetStates.at(-1);
  if (!state) throw new Error('Missing sheet state');
  return resolveCharacterSheetGrants(
    reverse ? { ...state, entries: [...state.entries].reverse() } : state,
  );
}
/** Fire Domain's Fire Bolt, Fire Resistance and the Domain Note below it. */
const levelledRowsOf = (option: string) => {
  const fireResistance = keyId(option, 6, B);
  return [keyId(option, 1, A), fireResistance, keyId(fireResistance, 6, X)];
};
/** The Domain Note's catalog id on the read sheet. */
const domainNoteOf = async (
  read: () => Promise<{
    catalogEntries: { _id: Id<'catalogEntry'>; ruleIdentity: string }[];
  }>,
) => {
  const id = (await read()).catalogEntries.find(
    ({ ruleIdentity }) => ruleIdentity === X,
  )?._id;
  if (!id) throw new Error('Missing Domain Note');
  return id;
};

test('fix r4 (1) L of a free Fire Domain with enough levels: Fire Bolt, Fire Resistance and the Domain Note below it', async () => {
  // Asserts: Cleric 8, O free: L is Fire Bolt, Fire Resistance and the
  // Domain Note Fire Resistance gives; the Domain Note O gives with no level
  // is not in L.
  const { ids, read, setLevels, chooseOption } = await fixture();
  await setLevels([ids.cleric, 8]);
  const option = await chooseOption();
  await read();
  expect(lastResult().belowLevelledRows).toEqual(levelledRowsOf(option).sort());
  expect(lastResult().belowLevelledRows).not.toContain(keyId(option, '', X));
});

test('fix r4 (1) L of the shared-key state of fix r3 (4) is empty', async () => {
  // Asserts: Fighter 3 with Storm Soldier: the Domain Note keyed at 3, given
  // both with no level and by the levelled row, is not in L.
  const { ids, read, setLevels, selectArchetype } = await fixture();
  await setLevels([ids.fighter, 3]);
  await selectArchetype(ids.fighter, ids.stormSoldier);
  await read();
  expect(lastResult().belowLevelledRows).toEqual([]);
});

test('fix r4 (1) L after round 1 (c) edits Fire Domain to Sun Domain is empty: recorded Grants nothing gives are not in L', async () => {
  // Asserts: Cleric 8, a note on Fire Bolt, O edited to Sun Domain: Fire
  // Bolt's stored row is dormant and not in L.
  const { owner, scope, ids, read, setLevels, chooseOption } = await fixture();
  await setLevels([ids.cleric, 8]);
  const option = await chooseOption();
  await owner.mutation(api.characterSheet.editGrantState, {
    ...scope,
    grantKey: { source: option, classLevel: 1, entry: A },
    state: { notes: 'Fire bolt 1d6+4' },
    operationId: 'note-a',
  });
  await owner.mutation(api.characterSheet.editSelection, {
    ...scope,
    entryId: option,
    catalogEntryId: ids.sunDomain,
    operationId: 'to-sun',
  });
  await read();
  expect(lastResult().belowLevelledRows).toEqual([]);
});

test('fix r4 (1) a recorded Fire Resistance below its level is in L, dormant', async () => {
  // Asserts: Cleric 6, O free, a note on Fire Resistance, a Cleric level
  // deleted: L is Fire Bolt, Fire Resistance (dormant, sourceMissing) and
  // the Domain Note below it.
  const { owner, scope, ids, read, setLevels, levelsOf, chooseOption } =
    await fixture();
  await setLevels([ids.cleric, 6]);
  const option = await chooseOption();
  await owner.mutation(api.characterSheet.editGrantState, {
    ...scope,
    grantKey: { source: option, classLevel: 6, entry: B },
    state: { notes: 'Fire 10' },
    operationId: 'note-b',
  });
  const [, clericLevel] = await levelsOf(ids.cleric);
  if (!clericLevel) throw new Error('Missing Cleric level');
  await owner.mutation(api.characterSheet.deleteClassLevel, {
    ...scope,
    entryId: clericLevel,
    operationId: 'lose-cleric',
  });
  const [, fireResistance] = levelledRowsOf(option);
  expect(
    (await read()).calculated.resolvedEntries.find(
      ({ entry }) => entry._id === fireResistance,
    ),
  ).toMatchObject({ dormant: true, reason: { kind: 'sourceMissing' } });
  expect(lastResult().belowLevelledRows).toEqual(levelledRowsOf(option).sort());
});

test("fix r4 (1) (7) a class feature picked through Fire Bolt's prompt is in L and follows Fire Bolt", async () => {
  // Asserts: Cleric 8, O free, the Domain Note picked through Fire Bolt's
  // prompt: in L and counting. O turned off (so Fire Bolt is not given):
  // the pick is dormant with sourceMissing. O on again: it counts.
  const { owner, scope, ids, read, setLevels, chooseOption } = await fixture();
  await setLevels([ids.cleric, 8]);
  const option = await chooseOption();
  const pick = await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: await domainNoteOf(read),
    selectionSource: boltGifts(option),
    operationId: 'pick-through-bolt',
  });
  const pickRow = async () =>
    (await read()).calculated.resolvedEntries.find(
      ({ entry }) => entry._id === pick,
    );
  expect(await pickRow()).toMatchObject({ counting: true, dormant: false });
  expect(lastResult().belowLevelledRows).toEqual(
    [...levelledRowsOf(option), pick].sort(),
  );
  const setOption = (active: boolean) =>
    owner.mutation(api.characterSheet.editSelection, {
      ...scope,
      entryId: option,
      active,
      operationId: `option-${String(active)}`,
    });
  await setOption(false);
  expect(await pickRow()).toMatchObject({
    counting: false,
    dormant: true,
    reason: { kind: 'sourceMissing' },
  });
  await setOption(true);
  expect(await pickRow()).toMatchObject({ counting: true, dormant: false });
});

test("fix r4 (1) an Archetype whose Selection names Fire Bolt's prompt is not in L", async () => {
  // Asserts: the state of fix r3 (1): L is Fire Bolt, Fire Resistance and
  // the Domain Note below it; Domain Soldier is not in L.
  const {
    owner,
    scope,
    ids,
    read,
    setLevels,
    addLevels,
    chooseOption,
    selectArchetype,
  } = await fixture();
  await setLevels([ids.warden, 6], [ids.fighter, 2]);
  const option = await chooseOption();
  await selectArchetype(ids.fighter, ids.domainSoldier);
  const archetype = (await read()).entries.find(
    (entry) => entry.kind === 'archetype',
  )?._id;
  if (!archetype) throw new Error('Missing archetype');
  await owner.mutation(api.characterSheet.editSelection, {
    ...scope,
    entryId: archetype,
    selectionSource: boltGifts(option),
    operationId: 'archetype-through-fire-bolt',
  });
  await addLevels(ids.fighter, 1);
  await read();
  expect(lastResult().belowLevelledRows).toEqual(levelledRowsOf(option).sort());
});

/** Gives Fire Domain Sun Domain at 1st level, and Sun Domain Fire Resistance at 1st. */
async function nestedSunDomain(sheet: Awaited<ReturnType<typeof fixture>>) {
  await sheet.t.run(async (ctx) => {
    const fireResistance = (
      await ctx.db
        .query('catalogEntry')
        .withIndex('by_characterId', (q) =>
          q.eq('characterId', sheet.scope.characterId),
        )
        .collect()
    ).find(({ ruleIdentity }) => ruleIdentity === B);
    const fireDomain = await ctx.db.get('catalogEntry', sheet.ids.option);
    if (!fireResistance || !fireDomain) throw new Error('Missing fixture');
    await ctx.db.patch('catalogEntry', sheet.ids.sunDomain, {
      grants: [{ catalogEntryId: fireResistance._id, classLevel: 1 }],
    });
    await ctx.db.patch('catalogEntry', sheet.ids.option, {
      grants: [
        ...(fireDomain.grants ?? []),
        { catalogEntryId: sheet.ids.sunDomain, classLevel: 1 },
      ],
    });
  });
}
const nestedText =
  'Sun Domain: its powers that depend on class level are not given, because the sheet has it through a power that itself depends on class level. Add those powers by hand if the Character has them.';

test('fix r4 (2) (5) a nested option given by a levelled row gets no class from a saved note, and says so', async () => {
  // Asserts: Domain Warden 6, Fire Domain free, giving Sun Domain at 1st
  // level (Sun Domain gives Fire Resistance at 1st): Sun Domain gives
  // nothing and carries the warning with amendment 5's words and the
  // belowLevelledRow fingerprint; the same with a note saved on it.
  const sheet = await fixture();
  const {
    owner,
    scope,
    ids,
    setLevels,
    chooseOption,
    optionGrants,
    warningsOn,
  } = sheet;
  await nestedSunDomain(sheet);
  await setLevels([ids.warden, 6]);
  const option = await chooseOption();
  const sunKey = {
    source: option,
    classLevel: 1,
    entry: 'option-grant-sun-domain',
  };
  const sun = keyId(option, 1, 'option-grant-sun-domain');
  const expectNoClass = async () => {
    expect(await optionGrants(sun)).toEqual([]);
    const warnings = await warningsOn(sun);
    expect(unresolvedText(warnings)).toEqual([nestedText]);
    expect(warnings.map(({ fingerprint }) => fingerprint)).toEqual([
      JSON.stringify(['option-grant-sun-domain', { kind: 'belowLevelledRow' }]),
    ]);
    expect(lastResult().optionClasses[sun]).toEqual({
      kind: 'belowLevelledRow',
    });
  };
  await expectNoClass();
  await owner.mutation(api.characterSheet.editGrantState, {
    ...scope,
    grantKey: sunKey,
    state: { notes: 'Recorded' },
    operationId: 'record-sun',
  });
  await expectNoClass();
});

test("fix r4 (2) a kept Fire Bolt whose prompt an Archetype's Selection names adds no candidate", async () => {
  // Asserts: Domain Warden 6 and Fighter 3; a first Fire Domain recorded at
  // a Warden level, Domain Soldier chosen through its Fire Bolt's prompt;
  // Fire Bolt given a note, that Warden level deleted, Fire Bolt kept. A
  // second, free Fire Domain has Fire Bolt and its Domain Note by the
  // Warden's five levels: Domain Soldier stays dormant and adds no Fighter.
  const {
    owner,
    scope,
    ids,
    read,
    setLevels,
    levelsOf,
    chooseOption,
    selectArchetype,
    optionGrants,
    warningsOn,
  } = await fixture();
  await setLevels([ids.warden, 6], [ids.fighter, 3]);
  const [recordedAt] = await levelsOf(ids.warden);
  if (!recordedAt) throw new Error('Missing Warden level');
  const source = await chooseOption({ gainedAtClassLevel: recordedAt });
  await selectArchetype(ids.fighter, ids.domainSoldier);
  const archetype = (await read()).entries.find(
    (entry) => entry.kind === 'archetype',
  )?._id;
  if (!archetype) throw new Error('Missing archetype');
  await owner.mutation(api.characterSheet.editSelection, {
    ...scope,
    entryId: archetype,
    selectionSource: boltGifts(source),
    operationId: 'link-archetype',
  });
  const bolt = { source, classLevel: 1, entry: A };
  await owner.mutation(api.characterSheet.editGrantState, {
    ...scope,
    grantKey: bolt,
    state: { notes: 'Recorded' },
    operationId: 'record-bolt',
  });
  await owner.mutation(api.characterSheet.deleteClassLevel, {
    ...scope,
    entryId: recordedAt,
    operationId: 'lose-warden',
  });
  await owner.mutation(api.characterSheet.setDormantEntryKept, {
    ...scope,
    target: { grantKey: bolt },
    kept: true,
    operationId: 'keep-bolt',
  });
  const free = await chooseOption({ operationId: 'free' });
  expect(await optionGrants(free)).toEqual([
    counting(free, A, 1),
    counting(free, X),
  ]);
  expect(await warningsOn(free)).toEqual([]);
  expect(
    (await read()).calculated.resolvedEntries.find(
      ({ entry }) => entry._id === archetype,
    ),
  ).toMatchObject({ counting: false, reason: { kind: 'sourceMissing' } });
});

const clericDomainsId = 'grant:6:cleric:1:14:cleric-domains';

test("fix r4 (3) Domainless Priest chosen through Fire Bolt's prompt leaves the Cleric's own Domains counting", async () => {
  // Asserts: Domain Warden 6 and Cleric 1, Fire Domain recorded at a Warden
  // level, Domainless Priest chosen through its Fire Bolt's prompt: the
  // Archetype is dormant (sourceMissing) and the Cleric's Domains count.
  const {
    owner,
    scope,
    ids,
    read,
    setLevels,
    levelsOf,
    chooseOption,
    selectArchetype,
  } = await fixture();
  await setLevels([ids.warden, 6], [ids.cleric, 1]);
  const [recordedAt] = await levelsOf(ids.warden);
  const option = await chooseOption({ gainedAtClassLevel: recordedAt });
  await selectArchetype(ids.cleric, ids.domainless);
  const archetype = (await read()).entries.find(
    (row) => row.kind === 'archetype',
  )?._id;
  if (!archetype) throw new Error('Missing archetype');
  await owner.mutation(api.characterSheet.editSelection, {
    ...scope,
    entryId: archetype,
    selectionSource: boltGifts(option),
    operationId: 'link-archetype',
  });
  const rows = (await read()).calculated.resolvedEntries;
  expect(rows.find(({ entry }) => entry._id === clericDomainsId)).toMatchObject(
    { counting: true, dormant: false },
  );
  expect(rows.find(({ entry }) => entry._id === archetype)).toMatchObject({
    counting: false,
    reason: { kind: 'sourceMissing' },
  });
});

test.each([false, true])(
  "fix r4 (3) Domainless Priest through Fire Bolt's prompt, Fire Domain through the Domains it would replace (Archetype first: %s)",
  async (archetypeFirst) => {
    // Asserts: Cleric 6; Domainless Priest and Fire Domain created in either
    // order; the Archetype then chosen through Fire Bolt's prompt and Fire
    // Domain through the Cleric's Domains: the Domains count and Fire Domain
    // gives A, B and X, in both orders.
    const {
      owner,
      scope,
      ids,
      read,
      setLevels,
      chooseOption,
      selectArchetype,
      optionGrants,
    } = await fixture();
    await setLevels([ids.cleric, 6]);
    const pickArchetype = () => selectArchetype(ids.cleric, ids.domainless);
    if (archetypeFirst) await pickArchetype();
    const option = await chooseOption();
    if (!archetypeFirst) await pickArchetype();
    const archetype = (await read()).entries.find(
      ({ kind }) => kind === 'archetype',
    )?._id;
    if (!archetype) throw new Error('Missing Domainless Priest');
    await owner.mutation(api.characterSheet.editSelection, {
      ...scope,
      entryId: archetype,
      selectionSource: boltGifts(option),
      operationId: 'replacement-through-bolt',
    });
    await owner.mutation(api.characterSheet.editSelection, {
      ...scope,
      entryId: option,
      selectionSource: clericDomains,
      operationId: 'option-through-domains',
    });
    expect(
      (await read()).calculated.resolvedEntries.find(
        ({ entry }) => entry._id === clericDomainsId,
      ),
    ).toMatchObject({ counting: true });
    expect(await optionGrants(option)).toEqual([
      counting(option, A, 1),
      counting(option, B, 6),
      counting(option, X),
    ]);
  },
);

test("fix r4 (3) two free options, each with an Archetype chosen through its Fire Bolt's prompt, keep the Warden in either stored order", async () => {
  // Asserts: Domain Warden 6, Fighter 3, Wanderer 3; Fire Domain and Sun
  // Domain (given Fire Domain's grants) free; Domain Soldier chosen through
  // Fire Domain's Fire Bolt prompt and Storm Soldier (for the Wanderer)
  // through Sun Domain's: both Archetypes dormant, both options take the
  // Warden and give all three Grants; the product gives the same classes and
  // Archetype rows with the stored rows reversed.
  const sheet = await fixture();
  const {
    t,
    owner,
    scope,
    ids,
    read,
    setLevels,
    addLevels,
    chooseOption,
    selectArchetype,
    optionGrants,
  } = sheet;
  await t.run(async (ctx) => {
    const domain = await ctx.db.get('catalogEntry', ids.option);
    const soldier = await ctx.db.get('catalogEntry', ids.domainSoldier);
    if (!domain?.grants || soldier?.detail.kind !== 'archetype')
      throw new Error('Missing fixture');
    await ctx.db.patch('catalogEntry', ids.sunDomain, {
      grants: domain.grants,
    });
    await ctx.db.patch('catalogEntry', ids.stormSoldier, {
      detail: { ...soldier.detail, classEntryIds: [ids.wanderer] },
    });
  });
  await setLevels([ids.warden, 6], [ids.fighter, 2], [ids.wanderer, 2]);
  const first = await chooseOption();
  const second = await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: ids.sunDomain,
    operationId: 'sun',
  });
  await selectArchetype(ids.fighter, ids.domainSoldier);
  await selectArchetype(ids.wanderer, ids.stormSoldier);
  const archetypes: Id<'characterSheetEntry'>[] = [];
  for (const [archetypeId, optionId] of [
    [ids.domainSoldier, first],
    [ids.stormSoldier, second],
  ] as const) {
    const archetype = (await read()).entries.find(
      (row) => row.kind === 'archetype' && row.catalogEntryId === archetypeId,
    );
    if (!archetype) throw new Error('Missing archetype');
    archetypes.push(archetype._id);
    await owner.mutation(api.characterSheet.editSelection, {
      ...scope,
      entryId: archetype._id,
      selectionSource: boltGifts(optionId),
      operationId: `link-${optionId}`,
    });
  }
  await addLevels(ids.fighter, 1);
  await addLevels(ids.wanderer, 1);
  const sunGrants = (option: string) => [
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ];
  expect(await optionGrants(first)).toEqual(sunGrants(first));
  expect(await optionGrants(second)).toEqual(sunGrants(second));
  const warden = { kind: 'class', family: 'option-grant-domain-class' };
  for (const reverse of [false, true]) {
    const result = lastResult(reverse);
    expect(result.optionClasses).toEqual({ [first]: warden, [second]: warden });
    expect(
      archetypes.map(
        (id) => result.allEntries.find(({ entry }) => entry._id === id)?.reason,
      ),
    ).toEqual([{ kind: 'sourceMissing' }, { kind: 'sourceMissing' }]);
  }
});

test("fix r4 (4) Keep on an Archetype chosen through Fire Bolt's prompt counts it, and its Domains make two classes offer the option", async () => {
  // Asserts: the state of fix r3 (1); Domain Soldier kept: it counts and its
  // Domains are given at Fighter 3, so O has no levelled row and the
  // warning naming Fighter and Domain Warden. Un-kept: A, B, X again and no
  // warning.
  const {
    owner,
    scope,
    ids,
    read,
    setLevels,
    addLevels,
    chooseOption,
    selectArchetype,
    optionGrants,
    warningsOn,
  } = await fixture();
  await setLevels([ids.warden, 6], [ids.fighter, 2]);
  const option = await chooseOption();
  await selectArchetype(ids.fighter, ids.domainSoldier);
  const archetype = (await read()).entries.find(
    (entry) => entry.kind === 'archetype',
  )?._id;
  if (!archetype) throw new Error('Missing archetype');
  await owner.mutation(api.characterSheet.editSelection, {
    ...scope,
    entryId: archetype,
    selectionSource: boltGifts(option),
    operationId: 'archetype-through-fire-bolt',
  });
  await addLevels(ids.fighter, 1);
  const keep = (kept: boolean) =>
    owner.mutation(api.characterSheet.setDormantEntryKept, {
      ...scope,
      target: { entryId: archetype },
      kept,
      operationId: `keep-${String(kept)}`,
    });
  await keep(true);
  const rows = (await read()).calculated.resolvedEntries;
  expect(
    [archetype, soldierDomains].map(
      (id) => rows.find(({ entry }) => entry._id === id)?.counting,
    ),
  ).toEqual([true, true]);
  expect(await optionGrants(option)).toEqual([counting(option, X)]);
  expect(unresolvedText(await warningsOn(option))).toEqual([
    'Fire Domain: its powers that depend on class level are not given, because Fighter and Domain Warden both offer it and the sheet does not record which class it was chosen for. Add those powers by hand if the Character has them.',
  ]);
  await keep(false);
  expect(await optionGrants(option)).toEqual([
    counting(option, A, 1),
    counting(option, B, 6),
    counting(option, X),
  ]);
  expect(await warningsOn(option)).toEqual([]);
});

test("fix r4 (5) two options chosen through each other's Fire Bolt prompt, the first kept: neither has a class, in either stored order", async () => {
  // Asserts: Domain Warden 6; Fire Domain and Sun Domain (given Fire
  // Domain's grants), each chosen through the other's Fire Bolt prompt, the
  // first kept: the first counts (dormant, kept) and gives only its own
  // Domain Note; the second does not count; neither has a class; the
  // product gives the same with the stored rows reversed.
  const sheet = await fixture();
  const { t, owner, scope, ids, read, setLevels, chooseOption, optionGrants } =
    sheet;
  await t.run(async (ctx) => {
    const domain = await ctx.db.get('catalogEntry', ids.option);
    if (!domain?.grants) throw new Error('Missing fixture');
    await ctx.db.patch('catalogEntry', ids.sunDomain, {
      grants: domain.grants,
    });
  });
  await setLevels([ids.warden, 6]);
  const first = await chooseOption();
  const second = await owner.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: ids.sunDomain,
    operationId: 'sun',
  });
  await owner.mutation(api.characterSheet.editSelection, {
    ...scope,
    entryId: second,
    selectionSource: boltGifts(first),
    operationId: 'link-second',
  });
  // The writer refuses a pick through a prompt the sheet does not have, and
  // with Sun Domain in L the first's Fire Bolt prompt is not there: the
  // circle is a stored state, written to the stored row directly.
  await t.run((ctx) =>
    ctx.db.patch('characterSheetEntry', first, {
      selectionSource: boltGifts(second),
    }),
  );
  await owner.mutation(api.characterSheet.setDormantEntryKept, {
    ...scope,
    target: { entryId: first },
    kept: true,
    operationId: 'keep-first',
  });
  const rows = (await read()).calculated.resolvedEntries;
  expect(
    [first, second].map((id) => {
      const row = rows.find(({ entry }) => entry._id === id);
      return row && { counting: row.counting, dormant: row.dormant };
    }),
  ).toEqual([
    { counting: true, dormant: true },
    { counting: false, dormant: true },
  ]);
  expect(await optionGrants(first)).toEqual([counting(first, X)]);
  expect(await optionGrants(second)).toEqual([]);
  const noClass = { kind: 'belowLevelledRow' };
  for (const reverse of [false, true]) {
    const result = lastResult(reverse);
    expect(result.optionClasses).toEqual({
      [first]: noClass,
      [second]: noClass,
    });
    expect(
      [first, second].map(
        (id) =>
          result.allEntries.find(({ entry }) => entry._id === id)?.counting,
      ),
    ).toEqual([true, false]);
  }
});

/** The Grant ids of a result's rows. */
const rowIdsOf = (result: ReturnType<typeof resolveCharacterSheetGrants>) =>
  result.allEntries.map(({ entry }) => entry._id);
/** The product's result for the reference of the last read state. */
function lastReference(reverse = false) {
  const state = sheetStates.at(-1);
  if (!state) throw new Error('Missing sheet state');
  const input = referenceInput(state, new Set(lastResult().belowLevelledRows));
  return resolveCharacterSheetGrants(
    reverse ? { ...input, entries: [...input.entries].reverse() } : input,
  );
}
/** The ids of the fixture's definitions with these rule identities. */
async function definitionsOf(
  sheet: Awaited<ReturnType<typeof fixture>>,
  ...identities: string[]
) {
  const definitions = await sheet.t.run((ctx) =>
    ctx.db
      .query('catalogEntry')
      .withIndex('by_characterId', (q) =>
        q.eq('characterId', sheet.scope.characterId),
      )
      .collect(),
  );
  return identities.map((identity) => {
    const definition = definitions.find(
      ({ ruleIdentity }) => ruleIdentity === identity,
    );
    if (!definition) throw new Error(`Missing ${identity}`);
    return definition;
  });
}

test('fix r5 (1) Cleric Domains giving Sun Domain without a level and a copy at 1st level: Sun Domain is the row without one', async () => {
  // Asserts (Spec 1's probe): Cleric 2; Cleric Domains gives Sun Domain
  // without a level and a Catalog Copy of it (one rule identity, giving the
  // Domain Note at 1st level) at 1st level, which names Sun Domain's Grant
  // Key: by R1 the copy is not given. Domains recorded, then Sun Domain:
  // Sun Domain has no `belowLevelledRow` warning and no class on the sheet
  // or on the reference; its Domain Note is outside L and on the reference;
  // the same with the stored rows in either order.
  const sheet = await fixture();
  const { t, owner, scope, ids, setLevels, warningsOn } = sheet;
  const [domains, note] = await definitionsOf(sheet, 'cleric-domains', X);
  await t.run(async (ctx) => {
    const original = await ctx.db.get('catalogEntry', ids.sunDomain);
    if (!original || !domains || !note) throw new Error('Missing fixture');
    const { _id, _creationTime, ...entry } = original;
    const copy = await ctx.db.insert('catalogEntry', {
      ...entry,
      name: 'Sun Domain (copy)',
      copiedFrom: ids.sunDomain,
      grants: [{ catalogEntryId: note._id, classLevel: 1 }],
    });
    await ctx.db.patch('catalogEntry', ids.sunDomain, {
      grants: [{ catalogEntryId: note._id }],
    });
    await ctx.db.patch('catalogEntry', domains._id, {
      grants: [
        { catalogEntryId: ids.sunDomain },
        { catalogEntryId: copy, classLevel: 1 },
        { catalogEntryId: note._id, classLevel: 1 },
      ],
    });
  });
  await setLevels([ids.cleric, 2]);
  const sunKey = {
    source: clericDomainsId,
    classLevel: 1,
    entry: 'option-grant-sun-domain',
  };
  const sun = keyId(sunKey.source, 1, sunKey.entry);
  const sunNote = keyId(sun, 1, X);
  await owner.mutation(api.characterSheet.editGrantState, {
    ...scope,
    grantKey: clericDomains.source.grantKey,
    state: { notes: 'Recorded Domains first' },
    operationId: 'record-domains',
  });
  await owner.mutation(api.characterSheet.editGrantState, {
    ...scope,
    grantKey: sunKey,
    state: { notes: 'Recorded Sun Domain second' },
    operationId: 'record-sun',
  });
  expect(
    (await warningsOn(sun)).filter(
      ({ check }) => check === 'optionClassUnresolved',
    ),
  ).toEqual([]);
  for (const reverse of [false, true]) {
    const result = lastResult(reverse);
    const reference = lastReference(reverse);
    expect({
      reverse,
      sunClass: result.optionClasses[sun],
      referenceSunClass: reference.optionClasses[sun],
      sunNoteInL: result.belowLevelledRows.includes(sunNote),
      sunNoteOnReference: rowIdsOf(reference).includes(sunNote),
      sunDefinition: result.allEntries.find(({ entry }) => entry._id === sun)
        ?.entry,
    }).toMatchObject({
      reverse,
      sunClass: undefined,
      referenceSunClass: undefined,
      sunNoteInL: false,
      sunNoteOnReference: true,
      sunDefinition: { catalogEntryId: ids.sunDomain },
    });
  }
});

/**
 * Standards 3's fixtures: the Domain Note becomes an option of the Cleric's
 * Domains, Storm Domain also gives Fire Resistance at 2nd level, and after
 * Storm Domain and its Domain Note are recorded, Storm Domain's row with a
 * level (the Domain Note at 3rd) names a Catalog Copy of the Domain Note
 * (one rule identity). `note` and `copy` set the two Domain Notes' rows.
 */
async function stormDomainNoteCopy(
  sheet: Awaited<ReturnType<typeof fixture>>,
  {
    note,
    copy,
    bolt,
  }: {
    note: (ids: { bolt: Id<'catalogEntry'> }) => object;
    copy: (ids: { bolt: Id<'catalogEntry'> }) => object;
    bolt?: (ids: { resistance: Id<'catalogEntry'> }) => object;
  },
) {
  const { t, owner, scope, ids, setLevels, selectArchetype } = sheet;
  const [storm, domainNote, fireBolt, resistance] = await definitionsOf(
    sheet,
    'option-grant-storm-domain',
    X,
    A,
    B,
  );
  if (!storm || !domainNote || !fireBolt || !resistance)
    throw new Error('Missing fixture');
  const copyId = await t.run(async (ctx) => {
    const { _id, _creationTime, ...fields } = domainNote;
    const inserted = await ctx.db.insert('catalogEntry', {
      ...fields,
      name: 'Domain Note (copy)',
      ...copy({ bolt: fireBolt._id }),
    });
    await ctx.db.patch(
      'catalogEntry',
      domainNote._id,
      note({ bolt: fireBolt._id }),
    );
    if (bolt)
      await ctx.db.patch(
        'catalogEntry',
        fireBolt._id,
        bolt({ resistance: resistance._id }),
      );
    await ctx.db.patch('catalogEntry', storm._id, {
      grants: [
        ...(storm.grants ?? []),
        { catalogEntryId: resistance._id, classLevel: 2 },
      ],
    });
    return inserted;
  });
  await setLevels([ids.cleric, 3], [ids.fighter, 3]);
  await selectArchetype(ids.fighter, ids.stormSoldier);
  const stormKey = {
    source: 'option-grant-storm-soldier',
    classLevel: 3,
    entry: storm.ruleIdentity,
  };
  const stormId = keyId(stormKey.source, 3, stormKey.entry);
  await owner.mutation(api.characterSheet.editGrantState, {
    ...scope,
    grantKey: stormKey,
    state: { notes: 'Recorded Storm Domain first' },
    operationId: 'record-storm',
  });
  await owner.mutation(api.characterSheet.editGrantState, {
    ...scope,
    grantKey: { source: stormId, classLevel: 3, entry: X },
    state: { notes: 'Recorded Domain Note second' },
    operationId: 'record-note',
  });
  await t.run(async (ctx) => {
    const current = await ctx.db.get('catalogEntry', storm._id);
    if (!current?.grants) throw new Error('Missing grants');
    await ctx.db.patch('catalogEntry', storm._id, {
      grants: current.grants.map((grant) =>
        grant.classLevel === 3 ? { ...grant, catalogEntryId: copyId } : grant,
      ),
    });
  });
  await sheet.read();
  return { note: keyId(stormId, 3, X), domainNote: domainNote._id };
}

test('fix r5 (1) a copy of the Domain Note at the level Storm Domain gives it without one does not change the recorded Note: it is an option with the Cleric', async () => {
  // Asserts (Standards 3, first fixture): the Domain Note an option of the
  // Cleric's Domains giving Fire Bolt at 1st level; Storm Domain gives it
  // without a level and, at 3rd (its own level), a copy (by R1 not given).
  // Cleric 3, Fighter 3 with Storm Soldier, Storm Domain and the Note
  // recorded: the Note is outside L, keeps its definition and has the Cleric
  // on the sheet and on the reference, in either stored order.
  const sheet = await fixture();
  const cleric = { kind: 'class', family: 'cleric' };
  const { note, domainNote } = await stormDomainNoteCopy(sheet, {
    note: ({ bolt }) => ({
      detail: { kind: 'classFeature', optionOf: ['cleric-domains'] },
      grants: [{ catalogEntryId: bolt, classLevel: 1 }],
    }),
    copy: () => ({}),
  });
  for (const reverse of [false, true]) {
    const result = lastResult(reverse);
    expect({
      reverse,
      inL: result.belowLevelledRows.includes(note),
      class: result.optionClasses[note],
      referenceClass: lastReference(reverse).optionClasses[note],
      definition: result.allEntries.find(({ entry }) => entry._id === note)
        ?.entry,
    }).toMatchObject({
      reverse,
      inL: false,
      class: cleric,
      referenceClass: cleric,
      definition: { catalogEntryId: domainNote },
    });
  }
});

test('fix r5 (1) a copy of the Domain Note giving Fire Bolt at 3rd adds nothing beside the Note without a level: the Fire Bolt under the Note is outside L', async () => {
  // Asserts (Standards 3, second fixture): the Domain Note gives Fire Bolt
  // without a level, its copy (an option of the Domains) at 3rd; Fire Bolt
  // is an option of the Domains giving Fire Resistance at 1st. Storm
  // Domain's row with a level names the copy at its own level (by R1 not
  // given). The Fire Bolt under the Note is outside L, is a row of the
  // reference, and has the Cleric on the sheet, on the reference and with
  // the stored rows reversed.
  const sheet = await fixture();
  const cleric = { kind: 'class', family: 'cleric' };
  const { note } = await stormDomainNoteCopy(sheet, {
    note: ({ bolt }) => ({ grants: [{ catalogEntryId: bolt }] }),
    copy: ({ bolt }) => ({
      detail: { kind: 'classFeature', optionOf: ['cleric-domains'] },
      grants: [{ catalogEntryId: bolt, classLevel: 3 }],
    }),
    bolt: ({ resistance }) => ({
      detail: { kind: 'classFeature', optionOf: ['cleric-domains'] },
      grants: [{ catalogEntryId: resistance, classLevel: 1 }],
    }),
  });
  const bolt = keyId(note, 3, A);
  for (const reverse of [false, true]) {
    const result = lastResult(reverse);
    const reference = lastReference(reverse);
    expect({
      reverse,
      inL: result.belowLevelledRows.includes(bolt),
      onReference: rowIdsOf(reference).includes(bolt),
      class: result.optionClasses[bolt],
      referenceClass: reference.optionClasses[bolt],
    }).toEqual({
      reverse,
      inL: false,
      onReference: true,
      class: cleric,
      referenceClass: cleric,
    });
  }
});

test("fix r5 (2) a kept Sun Domain that nothing gives, chosen through Fire Bolt's prompt, counts dormant and is outside L", async () => {
  // Asserts (Spec 2, Standards 2): Domain Warden 6; Fire Domain, and a
  // second Fire Domain giving Sun Domain at 1st level, recorded; the second
  // edited to the Domain Note, so nothing gives Sun Domain; its row records
  // a Selection naming the first Fire Domain's Fire Bolt prompt. Kept: it
  // counts, dormant with sourceMissing, and is not in L. Un-kept: it does
  // not count.
  const sheet = await fixture();
  const { t, owner, scope, ids, read, setLevels, chooseOption } = sheet;
  await nestedSunDomain(sheet);
  await setLevels([ids.warden, 6]);
  const fire = await chooseOption();
  const donor = await chooseOption({ operationId: 'donor' });
  const sunKey = {
    source: donor,
    classLevel: 1,
    entry: 'option-grant-sun-domain',
  };
  const sun = keyId(donor, 1, sunKey.entry);
  await owner.mutation(api.characterSheet.editGrantState, {
    ...scope,
    grantKey: sunKey,
    state: { notes: 'Recorded Sun Domain' },
    operationId: 'record-sun',
  });
  const recorded = (await read()).entries.find(
    (entry) =>
      'grantKey' in entry &&
      entry.grantKey?.source === donor &&
      entry.grantKey.entry === sunKey.entry,
  );
  if (!recorded) throw new Error('Missing recorded Sun Domain');
  await owner.mutation(api.characterSheet.editSelection, {
    ...scope,
    entryId: donor,
    catalogEntryId: await domainNoteOf(read),
    operationId: 'unlink-giver',
  });
  // The public writer does not write a Selection on a Grant; the stored
  // shape Q4(a) speaks of is written to the stored row directly.
  await t.run((ctx) =>
    ctx.db.patch('characterSheetEntry', recorded._id, {
      selectionSource: boltGifts(fire),
    }),
  );
  const keep = (kept: boolean) =>
    owner.mutation(api.characterSheet.setDormantEntryKept, {
      ...scope,
      target: { grantKey: sunKey },
      kept,
      operationId: `keep-sun-${kept}`,
    });
  const sunRow = async () => {
    const row = (await read()).calculated.resolvedEntries.find(
      ({ entry }) => entry._id === sun,
    );
    return {
      counting: row?.counting,
      dormant: row?.dormant,
      reason: row?.reason,
      inL: lastResult().belowLevelledRows.includes(sun),
    };
  };
  await keep(true);
  expect(await sunRow()).toEqual({
    counting: true,
    dormant: true,
    reason: { kind: 'sourceMissing' },
    inL: false,
  });
  await keep(false);
  expect(await sunRow()).toEqual({
    counting: false,
    dormant: true,
    reason: { kind: 'sourceMissing' },
    inL: false,
  });
});

test('fix r5 (3) a free Fire Domain at Cleric 1 lists Fire Bolt alone in L: the rows of L the sheet has', async () => {
  // Asserts (Standards 1): Cleric 1, Fire Domain free: the result lists
  // Fire Bolt alone (Fire Resistance and its Domain Note are not on the
  // sheet).
  const { ids, setLevels, chooseOption, read } = await fixture();
  await setLevels([ids.cleric, 1]);
  const option = await chooseOption();
  await read();
  expect(lastResult().belowLevelledRows).toEqual([keyId(option, 1, A)]);
});

test('fix r4 (9) on every sheet state the cases build, the sheet is its reference plus L', () => {
  // Asserts, for each distinct state read above (rounds 1 to 5), the shared
  // comparison of amendments 5 and 6 (`expectSheetIsReferencePlusL`: (i) to
  // (iv) of fix r4 row (9), (iii) over every row, and (v)).
  const states = new Map<
    string,
    { state: CharacterSheetInput; name: string }
  >();
  sheetStates.forEach((state, index) =>
    states.set(JSON.stringify(state), {
      state,
      name: sheetStateCases[index] ?? '',
    }),
  );
  expect(states.size).toBe(157);
  // A reference that differs under reversal is the base's (amendment 5,
  // "Known and not changed"); none of these states has one.
  expect(
    [...states.values()].flatMap(({ state, name }) =>
      expectSheetIsReferencePlusL(state, resolveCharacterSheetGrants)
        ? [name]
        : [],
    ),
  ).toEqual([]);
});
