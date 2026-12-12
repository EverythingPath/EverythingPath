/// <reference types="vite/client" />
// @vitest-environment edge-runtime
// pbl-released-companions (PRD #251): the integration tests of the Item
// Ability, familiar-feature, natural-attack, animal-companion-feature and
// companion batches (pfSpecialQualities501, companionFeatures505,
// monsterAbilities506, pfCompanionFeatures507 and pfCompanions508), on entries
// and resources imported from the pinned store. Each sheet row records its
// batch's entries as character-scoped copies on a Convex-backed saved sheet
// and runs the steps its batch test ran: the saved totals, the client preview
// equal to the saved sheet where the batch test compared them, and the
// refusals of outsiders (and, where the batch test tried them, anonymous
// callers and another campaign's entries). Each release row builds an
// isolated Catalog Release from the records its batch test imported, alone,
// and checks what it publishes or that the release path refuses it. The rule
// values each step reads are literals in the row.
import { convexTest } from 'convex-test';
import { makeFunctionReference, type FunctionReturnType } from 'convex/server';
import { describe, expect, test } from 'vitest';
import { api, internal } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import schema from '../../convex/schema';
import { computeFingerprint } from '../../scripts/catalog/admission';
import { importCatalog } from '../../scripts/catalog/import';
import {
  createCatalogRelease,
  serializeCatalogRelease,
} from '../../scripts/catalog/release';
import remaps from '../../scripts/catalog/reviewed-remaps.json';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import { calculateCharacterSheetPreview } from '../../src/components/character-sheet/calculate-character-sheet-preview';
import { validateCatalogReleaseArtifact } from '../../src/lib/catalog/release-schema';
import type { CatalogReleaseStatus } from '../../src/lib/catalog/release-validators';
import { legalResources } from '../../src/lib/catalog/legal-resources-data';
import { catalogRuntimeCompatibility } from '../../src/lib/catalog/runtime-compatibility';
import type { NaturalAttackType } from '../../src/lib/character-sheet-attack-types';
import { withSheetCatalog } from '../character-sheet-catalog';
import { preloadCalledConvexModules } from '../convex-modules';
import { materializePinnedTree } from './pinned-sources';
import { committedRegisterAdmission } from './released-admission';
import {
  companionBatches,
  type CompanionBatch,
} from './released-companion-keys';
import {
  advancement,
  batchEntry,
  batchKey,
  featureNotesCopy,
  itemAbilityCopy,
  naturalAttackCopy,
  retained,
  wolf,
} from './released-companion-sheet';
import { ruleRows } from './released-companion-tables';
import { importReleasedEntries, releasedRecordFiles } from './released-entries';

const modules = import.meta.glob('../../convex/**/*.ts');
preloadCalledConvexModules({ modules, testFile: import.meta.url });

// The refusals' messages: an outsider's or an anonymous caller's, another
// campaign's entry, and a Character the caller cannot read.
const noAccess = 'You do not have access to this org';
const otherCharacter = 'Catalog Entry does not belong to this Character';
const notFound = 'Character not found';

/** A non-empty list, so a row cannot skip the step that iterates it. */
type Some<T> = readonly [T, ...T[]];

/** The users and campaign a batch test set up, by its literal names. */
type Campaign = {
  /** The token identifiers' prefix: `<prefix>|owner`, `|member`, `|outsider`. */
  users: string;
  name: string;
  namespace: string;
  caseKey: string;
};

/** A sheet row's entries, by name, with their number as a literal. */
type Recorded<Count extends number> = {
  recorded: Some<string>;
  recordedCount: Count;
};

/** Totals of the Item Ability sheet: Stealth, Will and Armor Class. */
type AbilityTotals = { stealth: number; will: number; ac: number };

/** The fields only an Item Ability row has. */
type ItemAbilityFields = {
  /** The three representative items and the abilities each wears. */
  worn: Some<
    readonly [representative: string, abilities: Some<string>, op: string]
  >;
  plain: AbilityTotals;
  wornTotals: AbilityTotals;
  /** The sword's first attack bonus before and with greater magic weapon. */
  swordAttack: { worn: number; enchanted: number };
};

/** The fields only a natural attack row has. */
type NaturalAttackFields = {
  /** The natural attack types the copies name, by recorded entry. */
  types: Readonly<Record<string, NaturalAttackType>>;
  /** Another campaign's copy, which the sheet refuses. */
  foreign: readonly [name: string, type: NaturalAttackType];
};

/** The fields only a familiar row has. */
type FamiliarFields = {
  /** The Familiar's first-level abilities, lower case, sorted. */
  firstLevel: Some<string>;
};

/** The fields only a companion row has. */
type CompanionFields = {
  /** The representative species the sheet calculates. */
  species: 'wolf' | 'horse';
  druidLevel: number;
  /** The companion's imported starting scores. */
  scores: Readonly<
    Record<
      | 'strength'
      | 'dexterity'
      | 'constitution'
      | 'intelligence'
      | 'wisdom'
      | 'charisma',
      number
    >
  >;
  /** Its description's advancement: level, natural armor, adjustments. */
  advancement: {
    level: number;
    naturalArmor: number;
    strength: number;
    dexterity: number;
    constitution: number;
  };
  /** The CRB animal companion's Hit Dice at the druid level. */
  hitDice: number;
  /** The saved sheet's totals at the druid level. */
  totals: {
    strength: number;
    dexterity: number;
    constitution: number;
    naturalArmor: number;
  };
};

/** Every variant's own fields. */
type OwnFields = ItemAbilityFields &
  NaturalAttackFields &
  FamiliarFields &
  CompanionFields;

/** A variant's own fields, with every other variant's typed `never`. */
type Only<Own> = Own &
  Partial<Record<Exclude<keyof OwnFields, keyof Own>, never>>;

type ItemAbilityRow = Recorded<6> & {
  kind: 'itemAbilities';
  batch: 'pf-special-qualities-501';
  campaign: Campaign;
} & Only<ItemAbilityFields>;

type NaturalAttackRow = Recorded<2> & {
  kind: 'naturalAttacks';
  batch: 'monster-abilities-506';
  campaign: Campaign;
} & Only<NaturalAttackFields>;

type FamiliarRow = Recorded<2> & {
  kind: 'familiar';
  batch: 'companion-features-505';
  campaign: Campaign;
} & Only<FamiliarFields>;

type CompanionFeatureRow = Recorded<3> & {
  kind: 'companionFeatures';
  batch: 'pf-companion-features-507';
  campaign: Campaign;
} & Only<Record<never, never>>;

/** A companion row records one companion, by name. */
type CompanionRow = {
  recorded: readonly [string];
  recordedCount: 1;
  kind: 'companion';
  batch: 'pf-companions-508';
  campaign: Campaign;
} & Only<CompanionFields>;

type SheetRow =
  | ItemAbilityRow
  | NaturalAttackRow
  | FamiliarRow
  | CompanionFeatureRow
  | CompanionRow;

const s501: ItemAbilityRow = {
  kind: 'itemAbilities',
  batch: 'pf-special-qualities-501',
  campaign: {
    users: 'abilities501',
    name: 'Isolated reviewed Item Abilities #501',
    namespace: 'pf-special-qualities-501',
    caseKey: 'reviewed',
  },
  recorded: [
    'Shadow, Greater',
    'Mind Buttressing',
    'Poison-Resistant',
    'Arrow Catching',
    'Corrosive Burst',
    'Huntsman',
  ],
  recordedCount: 6,
  worn: [
    [
      'full-plate',
      ['Shadow, Greater', 'Mind Buttressing', 'Poison-Resistant'],
      'plate',
    ],
    ['heavy-steel-shield', ['Arrow Catching'], 'shield'],
    ['longsword', ['Corrosive Burst', 'Huntsman'], 'sword'],
  ],
  // Plain: Stealth Dex +1, full plate -6 and the heavy steel shield -2; AC
  // 10 + 9 + 2 + Dex 1. Worn, +1 enhancement each: masterwork plate and
  // shield (-1 armor check penalty each), Greater Shadow +15 competence on
  // Stealth (+17 in all), Mind Buttressing +2 resistance on Will, the plate's
  // and the shield's +1 on AC.
  plain: { stealth: -7, will: 0, ac: 22 },
  wornTotals: { stealth: 10, will: 2, ac: 24 },
  // The sword's first attack bonus with its own +1, and with greater magic
  // weapon at caster level 12, whose +3 is two more.
  swordAttack: { worn: -6, enchanted: -4 },
};

const s506: NaturalAttackRow = {
  kind: 'naturalAttacks',
  batch: 'monster-abilities-506',
  campaign: {
    users: 'monster506',
    name: 'Isolated reviewed monster abilities #506',
    namespace: 'monster-abilities-506',
    caseKey: 'reviewed',
  },
  recorded: ['Bite', 'Tail Slap'],
  recordedCount: 2,
  types: { Bite: 'bite', 'Tail Slap': 'tailSlap' },
  foreign: ['Claw', 'claw'],
};

const s505: FamiliarRow = {
  kind: 'familiar',
  batch: 'companion-features-505',
  campaign: {
    users: 'companion505',
    name: 'Isolated reviewed companion features #505',
    namespace: 'companion-features-505',
    caseKey: 'reviewed',
  },
  recorded: ['Improved Evasion', 'Share Spells'],
  recordedCount: 2,
  firstLevel: [
    'alertness',
    'empathic link',
    'improved evasion',
    'share spells',
  ],
};

const s507: CompanionFeatureRow = {
  kind: 'companionFeatures',
  batch: 'pf-companion-features-507',
  campaign: {
    users: 'companion507',
    name: 'Isolated reviewed companion features #507',
    namespace: 'pf-companion-features-507',
    caseKey: 'reviewed',
  },
  recorded: ['Devotion', 'Share Spells', 'Link'],
  recordedCount: 3,
};

const companionCampaign = (caseKey: string): Campaign => ({
  users: 'companion508',
  name: 'Isolated reviewed companions #508',
  namespace: 'pf-companions-508',
  caseKey,
});

// The wolf: 13 + 8 + 2 Str, 15 - 2 + 2 Dex, 15 + 4 Con, 2 + 2 + 4 natural
// armor; the horse: 16 + 2 + 1, 13 + 0 + 1, 15 + 2, 4 + 0 + 2. Each at its
// advancement level, the table's Str/Dex bonus and natural armor beside.
const s508Wolf: CompanionRow = {
  kind: 'companion',
  batch: 'pf-companions-508',
  campaign: companionCampaign('wolf'),
  recorded: ['Wolf'],
  recordedCount: 1,
  species: 'wolf',
  druidLevel: 7,
  scores: {
    strength: 13,
    dexterity: 15,
    constitution: 15,
    intelligence: 2,
    wisdom: 12,
    charisma: 6,
  },
  advancement: {
    level: 7,
    naturalArmor: 2,
    strength: 8,
    dexterity: -2,
    constitution: 4,
  },
  // CRB Table 3–8: 6 Hit Dice at effective druid level 7.
  hitDice: 6,
  totals: { strength: 23, dexterity: 15, constitution: 19, naturalArmor: 8 },
};
const s508Horse: CompanionRow = {
  kind: 'companion',
  batch: 'pf-companions-508',
  campaign: companionCampaign('horse'),
  recorded: ['Horse'],
  recordedCount: 1,
  species: 'horse',
  druidLevel: 4,
  scores: {
    strength: 16,
    dexterity: 13,
    constitution: 15,
    intelligence: 2,
    wisdom: 12,
    charisma: 6,
  },
  advancement: {
    level: 4,
    naturalArmor: 0,
    strength: 2,
    dexterity: 0,
    constitution: 2,
  },
  // CRB Table 3–8: 4 Hit Dice at effective druid level 4.
  hitDice: 4,
  totals: { strength: 19, dexterity: 14, constitution: 17, naturalArmor: 6 },
};

const sheetRows: Some<SheetRow> = [s501, s506, s505, s507, s508Wolf, s508Horse];

// A row of one kind carries no other kind's fields, by a field written into
// it or by another row spread under it; a recorded list is never empty, and
// its count is the row's literal.
// @ts-expect-error A recorded list is never empty.
void ({ ...s505, recorded: [] } satisfies SheetRow);
// @ts-expect-error The recorded count is the row's literal.
void ({ ...s507, recordedCount: 2 } satisfies SheetRow);
// @ts-expect-error A companion row records one companion.
void ({ ...s508Wolf, recorded: ['Wolf', 'Horse'] } satisfies SheetRow);
// @ts-expect-error An Item Ability row has no types.
void ({ ...s501, types: s506.types } satisfies SheetRow);
// @ts-expect-error An Item Ability row takes no natural attack row's fields.
void ({ ...s506, ...s501 } satisfies SheetRow);
// @ts-expect-error An Item Ability row has no firstLevel.
void ({ ...s501, firstLevel: s505.firstLevel } satisfies SheetRow);
// @ts-expect-error An Item Ability row takes no familiar row's fields.
void ({ ...s505, ...s501 } satisfies SheetRow);
// @ts-expect-error An Item Ability row has no totals.
void ({ ...s501, totals: s508Wolf.totals } satisfies SheetRow);
// @ts-expect-error An Item Ability row takes no companion row's fields.
void ({ ...s508Wolf, ...s501 } satisfies SheetRow);
// @ts-expect-error A natural attack row has no worn.
void ({ ...s506, worn: s501.worn } satisfies SheetRow);
// @ts-expect-error A natural attack row takes no Item Ability row's fields.
void ({ ...s501, ...s506 } satisfies SheetRow);
// @ts-expect-error A natural attack row has no firstLevel.
void ({ ...s506, firstLevel: s505.firstLevel } satisfies SheetRow);
// @ts-expect-error A natural attack row takes no familiar row's fields.
void ({ ...s505, ...s506 } satisfies SheetRow);
// @ts-expect-error A natural attack row has no totals.
void ({ ...s506, totals: s508Wolf.totals } satisfies SheetRow);
// @ts-expect-error A natural attack row takes no companion row's fields.
void ({ ...s508Wolf, ...s506 } satisfies SheetRow);
// @ts-expect-error A familiar row has no worn.
void ({ ...s505, worn: s501.worn } satisfies SheetRow);
// @ts-expect-error A familiar row takes no Item Ability row's fields.
void ({ ...s501, ...s505 } satisfies SheetRow);
// @ts-expect-error A familiar row has no types.
void ({ ...s505, types: s506.types } satisfies SheetRow);
// @ts-expect-error A familiar row takes no natural attack row's fields.
void ({ ...s506, ...s505 } satisfies SheetRow);
// @ts-expect-error A familiar row has no totals.
void ({ ...s505, totals: s508Wolf.totals } satisfies SheetRow);
// @ts-expect-error A familiar row takes no companion row's fields.
void ({ ...s508Wolf, ...s505 } satisfies SheetRow);
// @ts-expect-error A animal companion feature row has no worn.
void ({ ...s507, worn: s501.worn } satisfies SheetRow);
// @ts-expect-error A animal companion feature row takes no Item Ability row's fields.
void ({ ...s501, ...s507 } satisfies SheetRow);
// @ts-expect-error A animal companion feature row has no types.
void ({ ...s507, types: s506.types } satisfies SheetRow);
// @ts-expect-error A animal companion feature row takes no natural attack row's fields.
void ({ ...s506, ...s507 } satisfies SheetRow);
// @ts-expect-error A animal companion feature row has no firstLevel.
void ({ ...s507, firstLevel: s505.firstLevel } satisfies SheetRow);
// @ts-expect-error A animal companion feature row takes no familiar row's fields.
void ({ ...s505, ...s507 } satisfies SheetRow);
// @ts-expect-error A animal companion feature row has no totals.
void ({ ...s507, totals: s508Wolf.totals } satisfies SheetRow);
// @ts-expect-error A animal companion feature row takes no companion row's fields.
void ({ ...s508Wolf, ...s507 } satisfies SheetRow);
// @ts-expect-error A companion row has no worn.
void ({ ...s508Wolf, worn: s501.worn } satisfies SheetRow);
// @ts-expect-error A companion row takes no Item Ability row's fields.
void ({ ...s501, ...s508Wolf } satisfies SheetRow);
// @ts-expect-error A companion row has no types.
void ({ ...s508Wolf, types: s506.types } satisfies SheetRow);
// @ts-expect-error A companion row takes no natural attack row's fields.
void ({ ...s506, ...s508Wolf } satisfies SheetRow);
// @ts-expect-error A companion row has no firstLevel.
void ({ ...s508Wolf, firstLevel: s505.firstLevel } satisfies SheetRow);
// @ts-expect-error A companion row takes no familiar row's fields.
void ({ ...s505, ...s508Wolf } satisfies SheetRow);

/**
 * The sheet rows' entries and resources, imported once: each row's recorded
 * entries and what its steps read (the Familiar, whose schedule names the
 * first-level abilities, and those abilities; the claw another campaign
 * copies). The Corrosive Burst helper record is context, as in the unit file.
 */
const sheetKeys = {
  named: [
    ...s501.recorded.map((name) => batchKey(s501.batch, name)),
    ...[...s506.recorded, s506.foreign[0]].map((name) =>
      batchKey(s506.batch, name),
    ),
    ...[...s505.recorded, 'Familiar', 'Alertness', 'Empathic Link'].map(
      (name) => batchKey(s505.batch, name),
    ),
    ...s507.recorded.map((name) => batchKey(s507.batch, name)),
    ...[s508Wolf, s508Horse].map((row) => batchKey(row.batch, row.recorded[0])),
  ],
  context: ['pf1-content/upTvrmZoeKq2LI0F'],
};
const sheetImport = await importReleasedEntries(sheetKeys.named, {
  context: sheetKeys.context,
});

const imported = (batch: CompanionBatch, name: string) =>
  batchEntry(sheetImport, batch, name);

async function setUp(campaign: Campaign, otherCampaign: boolean) {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    for (const [user, orgId] of [
      ['owner', 'org'],
      ['member', 'org'],
      ['outsider', 'other'],
    ] as const)
      await ctx.db.insert('user', {
        tokenIdentifier: `${campaign.users}|${user}`,
        orgIds: [{ orgId, role: 'member' }],
        characterSheetDemo: true,
      });
    const campaignId = await ctx.db.insert('campaign', {
      name: campaign.name,
      description: '',
      organizationId: 'org',
      ownerId: `${campaign.users}|owner`,
      e2eFixture: {
        namespace: campaign.namespace,
        version: 1,
        workerKey: '0',
        caseKey: campaign.caseKey,
        campaignKey: 'reviewed',
      },
    });
    const otherCampaignId = otherCampaign
      ? await ctx.db.insert('campaign', {
          name: 'Other isolated campaign',
          description: '',
          organizationId: 'org',
          ownerId: `${campaign.users}|owner`,
        })
      : undefined;
    return { campaignId, otherCampaignId };
  });
  const as = (user: string) =>
    t.withIdentity({ tokenIdentifier: `${campaign.users}|${user}` });
  return {
    t,
    ...ids,
    owner: as('owner'),
    member: as('member'),
    outsider: as('outsider'),
  };
}

/** A saved sheet as the steps read it. */
type SavedSheet = NonNullable<
  FunctionReturnType<typeof api.characterSheet.read>
>;

/** The first single attack of the routine with the given weapon. */
function firstAttack(saved: SavedSheet, weapon: Id<'characterSheetEntry'>) {
  const line = saved.calculated.attackRoutines.find(
    (routine) => routine.weaponEntryId === weapon,
  )?.single[0];
  if (!line) throw new Error('No attack with the weapon');
  return line;
}

/** The targets of a saved definition's Situational Notes (none: null). */
function noteTargets(saved: SavedSheet, id: Id<'catalogEntry'> | undefined) {
  const definition = saved.catalogEntries.find((entry) => entry._id === id);
  if (!definition) throw new Error('No saved definition');
  return (definition.situationalNotes ?? []).map((note) => note.target ?? null);
}

/**
 * The Item Ability sheet (pfSpecialQualities501): Greater Shadow and
 * Mind Buttressing, Poison-Resistant, Arrow Catching, Corrosive Burst and
 * Huntsman worn on representative full plate, a heavy steel shield and a
 * longsword.
 */
async function itemAbilitySheet(row: ItemAbilityRow) {
  expect(row.recorded).toHaveLength(row.recordedCount);
  const { t, campaignId, otherCampaignId, owner, member, outsider } =
    await setUp(row.campaign, true);
  if (!otherCampaignId) throw new Error('Missing the other campaign');
  const characterId = await owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId,
    name: 'Reviewed Item Abilities preview',
    kind: 'pc',
    operationId: 'create-abilities-501',
  });
  const scope = { organizationId: 'org', campaignId, characterId };
  await member.mutation(api.characterSheet.editBaseScores, {
    ...scope,
    scores: {
      strength: 16,
      dexterity: 12,
      constitution: 10,
      intelligence: 10,
      wisdom: 10,
      charisma: 10,
    },
    operationId: 'base-scores',
  });
  const read = async (identity = owner) => {
    const saved = withSheetCatalog(
      await identity.query(api.characterSheet.read, scope),
    );
    if (!saved) throw new Error('Missing saved sheet');
    expect(calculateCharacterSheetPreview(saved).derivedStatistics).toEqual(
      saved.calculated.derivedStatistics,
    );
    return saved;
  };
  const representative = async (ruleIdentity: string) => {
    const found = (await read()).catalogEntries.find(
      (entry) => entry.ruleIdentity === ruleIdentity,
    );
    if (!found) throw new Error(`Missing ${ruleIdentity}`);
    return found._id;
  };
  const ability = (name: string) => imported(row.batch, name);
  // #764: the pinned "Universal Armor & Shield Qualities" tag imports as
  // armor or shield, so Poison-Resistant now stores.
  expect(ability('Poison-Resistant').detail).toMatchObject({
    appliesTo: 'armorOrShield',
  });
  // Huntsman (pinned body): "+1d6 points of damage to creatures the wielder
  // has tracked with Survival in the past day", a die under a local
  // Situation.
  const huntsmanDamage =
    'against a creature the wielder has tracked with Survival in the past day';
  const huntsmanSurvival =
    'to track a creature the weapon has damaged in the past day';
  expect(ability('Huntsman').detail).toMatchObject({
    damageDice: [
      {
        on: 'hit',
        dice: '1d6',
        damageType: 'untyped',
        situation: { local: huntsmanDamage },
      },
    ],
  });
  const ids = new Map<string, Id<'catalogEntry'>>();
  for (const name of row.recorded)
    ids.set(
      name,
      await t.run((ctx) =>
        ctx.db.insert('catalogEntry', {
          scope: 'character',
          characterId,
          ...itemAbilityCopy(ability(name)),
        }),
      ),
    );
  const select = async (ruleIdentity: string) =>
    member.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId: await representative(ruleIdentity),
      operationId: `wear-${ruleIdentity}`,
    });
  const items = new Map<string, Id<'characterSheetEntry'>>();
  for (const [representativeKey] of row.worn)
    items.set(representativeKey, await select(representativeKey));
  const item = (key: string) => {
    const id = items.get(key);
    if (!id) throw new Error(`Missing ${key}`);
    return id;
  };
  const plate = item('full-plate');
  const sword = item('longsword');
  const totals = (saved: Awaited<ReturnType<typeof read>>) => ({
    stealth: saved.calculated.breakdowns['skill.ste'].total,
    will: saved.calculated.derivedStatistics.will.total,
    ac: saved.calculated.derivedStatistics.ac.total,
  });
  expect(totals(await read())).toEqual(row.plain);
  expect(row.worn).toHaveLength(3);
  for (const [representativeKey, abilities, operationId] of row.worn)
    await member.mutation(api.characterSheet.editEquipment, {
      ...scope,
      entryId: item(representativeKey),
      enhancement: 1,
      abilities: abilities.map((name) => ({ catalogEntryId: ids.get(name)! })),
      operationId,
    });
  const worn = await read(member);
  expect(totals(worn)).toEqual(row.wornTotals);
  // Arrow Catching's +1 deflection is conditional.
  expect(worn.calculated.breakdowns['ac.other'].conditional).toEqual([
    expect.objectContaining({
      bonusType: 'deflection',
      value: 1,
      condition: { situation: { local: 'against ranged weapons' } },
    }),
  ]);
  expect(
    firstAttack(worn, sword).extraDamage.map(
      ({ dice, on, damageType, situation, applies }) => ({
        dice,
        on,
        damageType,
        situation,
        applies,
      }),
    ),
  ).toEqual([
    {
      dice: '1d6',
      on: 'hit',
      damageType: 'acid',
      situation: null,
      applies: true,
    },
    {
      dice: '1d10',
      on: 'crit',
      damageType: 'acid',
      situation: null,
      applies: true,
    },
    // Huntsman's die waits on its local Situation.
    {
      dice: '1d6',
      on: 'hit',
      damageType: 'untyped',
      situation: { local: huntsmanDamage },
      applies: false,
    },
  ]);
  // Huntsman's Survival bonus is the sword's +1 enhancement while tracking.
  expect(worn.calculated.breakdowns['skill.sur'].conditional).toEqual([
    expect.objectContaining({
      bonusType: 'enhancement',
      value: 1,
      entryName: 'Huntsman',
      condition: { situation: { local: huntsmanSurvival } },
    }),
  ]);
  // Poison-Resistant's +3 resistance applies vs. poison, with no warning
  // that the armor can't carry it.
  expect(worn.calculated.breakdowns['save.fort'].conditional).toContainEqual(
    expect.objectContaining({
      bonusType: 'resistance',
      value: 3,
      entryName: 'Poison-Resistant',
      condition: { situation: 'poison' },
    }),
  );
  expect(
    worn.calculated.warnings.filter(
      (warning) => warning.check === 'itemAbilityAppliesTo',
    ),
  ).toEqual([]);
  // Arrow Catching's six reviewed Notes reach the saved definition, none on
  // a statistic.
  expect(noteTargets(worn, ids.get('Arrow Catching'))).toEqual([
    null,
    null,
    null,
    null,
    null,
    null,
  ]);
  // Huntsman reads the sword's effective enhancement (#764): greater magic
  // weapon at caster level 12 gives +3 (CRB p. 307, +1 per four levels),
  // which wins over the sword's own +1; with neither, it gives +0.
  const survival = (saved: Awaited<ReturnType<typeof read>>) =>
    saved.calculated.breakdowns['skill.sur'].conditional
      .filter((line) => line.entryName === 'Huntsman')
      .map((line) => line.value);
  expect(survival(worn)).toEqual([1]);
  expect(firstAttack(worn, sword).attackBonus.total).toBe(row.swordAttack.worn);
  const greater = await select(
    'representative-spell-effect-greater-magic-weapon',
  );
  await member.mutation(api.characterSheet.editSheetEntry, {
    ...scope,
    entryId: greater,
    casterLevel: 12,
    onItem: { entry: sword },
    operationId: 'gmw-on-sword',
  });
  const enchanted = await read();
  expect(survival(enchanted)).toEqual([3]);
  expect(firstAttack(enchanted, sword).attackBonus.total).toBe(
    row.swordAttack.enchanted,
  );
  await member.mutation(api.characterSheet.editSheetEntry, {
    ...scope,
    entryId: greater,
    onItem: null,
    operationId: 'gmw-off',
  });
  await member.mutation(api.characterSheet.editEquipment, {
    ...scope,
    entryId: sword,
    enhancement: 0,
    abilities: ['Corrosive Burst', 'Huntsman'].map((name) => ({
      catalogEntryId: ids.get(name)!,
    })),
    operationId: 'sword-plain',
  });
  expect(survival(await read())).toEqual([0]);
  // Outsiders, anonymous callers and another campaign's entries are refused.
  const before = await read();
  await expect(
    outsider.mutation(api.characterSheet.editEquipment, {
      ...scope,
      entryId: plate,
      abilities: [],
      operationId: 'outsider',
    }),
  ).rejects.toThrow(noAccess);
  await expect(
    t.mutation(api.characterSheet.editEquipment, {
      ...scope,
      entryId: plate,
      abilities: [],
      operationId: 'anonymous',
    }),
  ).rejects.toThrow(noAccess);
  const foreign = await t.run(async (ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'campaign',
      campaignId: otherCampaignId,
      ...itemAbilityCopy(ability('Shadow, Greater')),
    }),
  );
  await expect(
    member.mutation(api.characterSheet.editEquipment, {
      ...scope,
      entryId: plate,
      abilities: [{ catalogEntryId: foreign }],
      operationId: 'foreign',
    }),
  ).rejects.toThrow(otherCharacter);
  const after = await read();
  expect(after.entries).toEqual(before.entries);
  expect(after.revision).toBe(before.revision);
}

/**
 * The natural attack sheet (monsterAbilities506): the bite and tail slap,
 * which the committed notice register holds, as primary and secondary
 * natural attacks.
 */
async function naturalAttackSheet(row: NaturalAttackRow) {
  expect(row.recorded).toHaveLength(row.recordedCount);
  const { t, campaignId, otherCampaignId, owner, member, outsider } =
    await setUp(row.campaign, true);
  if (!otherCampaignId) throw new Error('Missing the other campaign');
  const characterId = await owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId,
    name: 'Reviewed natural attacks preview',
    kind: 'npc',
    operationId: 'create-monster-506',
  });
  const scope = { organizationId: 'org', campaignId, characterId };
  await member.mutation(api.characterSheet.editBaseScores, {
    ...scope,
    scores: {
      strength: 14,
      dexterity: 10,
      constitution: 10,
      intelligence: 10,
      wisdom: 10,
      charisma: 10,
    },
    operationId: 'base-scores',
  });
  const type = (name: string) => {
    const found = row.types[name];
    if (!found) throw new Error(`No type for ${name}`);
    return found;
  };
  const definitions = new Map<string, Id<'catalogEntry'>>();
  for (const name of row.recorded)
    definitions.set(
      name,
      await t.run((ctx) =>
        ctx.db.insert('catalogEntry', {
          scope: 'character',
          characterId,
          ...naturalAttackCopy(imported(row.batch, name), type(name)),
        }),
      ),
    );
  const read = async () => {
    const saved = withSheetCatalog(
      await owner.query(api.characterSheet.read, scope),
    );
    if (!saved) throw new Error('Missing saved sheet');
    expect(calculateCharacterSheetPreview(saved).attackRoutines).toEqual(
      saved.calculated.attackRoutines,
    );
    return saved;
  };
  const lines = (saved: Awaited<ReturnType<typeof read>>) =>
    Object.fromEntries(
      saved.calculated.attackRoutines.map((routine) => [
        routine.name,
        {
          attack: routine.single[0]?.attackBonus.total,
          damage: routine.single[0]?.damageBonus.total,
          dice: routine.single[0]?.damageDice,
          role: routine.single[0]?.naturalRole,
        },
      ]),
    );
  const bite = await member.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: definitions.get('Bite')!,
    operationId: 'carry-bite',
  });
  await member.mutation(api.characterSheet.createAttackRoutine, {
    ...scope,
    weaponEntryId: bite,
    name: 'Bite',
    operationId: 'bite-routine',
  });
  // Strength 14: a sole natural attack is primary with 1-1/2 times the
  // Strength bonus on damage (+3); the imported bite deals 1d6.
  const alone = await read();
  expect(lines(alone)).toEqual({
    Bite: { attack: 2, damage: 3, dice: '1d6', role: 'primary' },
  });
  // The reviewed Notes reach the saved definition: the role on attack and
  // the most-beneficial damage type on damage.
  expect(noteTargets(alone, definitions.get('Bite'))).toEqual([
    'attack',
    'damage',
  ]);
  const tailSlap = await member.mutation(api.characterSheet.selectEntry, {
    ...scope,
    catalogEntryId: definitions.get('Tail Slap')!,
    operationId: 'carry-tail-slap',
  });
  await member.mutation(api.characterSheet.createAttackRoutine, {
    ...scope,
    weaponEntryId: tailSlap,
    name: 'Tail Slap',
    operationId: 'tail-slap-routine',
  });
  // With two kinds of natural attack, the bite is primary (full Strength)
  // and the tail slap secondary: -5 on the attack and half Strength on
  // damage, as the reviewed Notes and Table 3-1 state.
  const both = await read();
  expect(lines(both)).toEqual({
    Bite: { attack: 2, damage: 2, dice: '1d6', role: 'primary' },
    'Tail Slap': { attack: -3, damage: 1, dice: '1d6', role: 'secondary' },
  });
  // Outsiders, anonymous callers and another campaign's entries are refused.
  const before = await read();
  await expect(
    outsider.mutation(api.characterSheet.createAttackRoutine, {
      ...scope,
      weaponEntryId: bite,
      operationId: 'outsider',
    }),
  ).rejects.toThrow(noAccess);
  await expect(
    t.mutation(api.characterSheet.createAttackRoutine, {
      ...scope,
      weaponEntryId: bite,
      operationId: 'anonymous',
    }),
  ).rejects.toThrow(noAccess);
  const [foreignName, foreignType] = row.foreign;
  const foreign = await t.run(async (ctx) =>
    ctx.db.insert('catalogEntry', {
      scope: 'campaign',
      campaignId: otherCampaignId,
      ...naturalAttackCopy(imported(row.batch, foreignName), foreignType),
    }),
  );
  await expect(
    member.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId: foreign,
      operationId: 'foreign',
    }),
  ).rejects.toThrow(otherCharacter);
  const after = await read();
  expect(after.entries).toEqual(before.entries);
  expect(after.revision).toBe(before.revision);
}

/** A character-scoped manual copy of an imported companion feature. */
async function recordFeature({
  t,
  companionId,
  row,
  modifiers,
}: {
  t: ReturnType<typeof convexTest>;
  companionId: Id<'character'>;
  row: ReturnType<typeof imported>;
  modifiers: readonly {
    target: 'save.will';
    bonusType: 'morale';
    value: number;
    condition: { situation: string };
  }[];
}) {
  await t.run(async (ctx) => {
    const catalogEntryId = await ctx.db.insert('catalogEntry', {
      scope: 'character',
      characterId: companionId,
      name: row.name,
      ruleIdentity: row.externalKey,
      stacksWithItself: false,
      modifiers: [...modifiers],
      // These reviewed Notes carry text and an optional target only.
      situationalNotes: featureNotesCopy(row),
      sources: row.sources,
      detail: { kind: 'manual' },
    });
    await ctx.db.insert('characterSheetEntry', {
      characterId: companionId,
      kind: 'manual',
      active: true,
      catalogEntryId,
      state: { kind: 'manual' },
    });
  });
}

const selectBaseCreature = makeFunctionReference<
  'mutation',
  {
    characterId: Id<'character'>;
    relationshipId: Id<'companionRelationship'>;
    baseCreatureKey: string | null;
    operationId: string;
  }
>('characterSheetFamiliars:selectBaseCreature');

/**
 * A wizard 1 with a linked cat familiar, the 505 batch test's setup with its
 * names: the familiar's sheet keeps no class level.
 */
async function wizardWithFamiliar(campaign: Campaign) {
  const setup = await setUp(campaign, false);
  const { t, campaignId, owner, member } = setup;
  const characterId = await owner.mutation(api.characterSheet.create, {
    campaignId,
    organizationId: 'org',
    name: 'Wizard',
    kind: 'pc',
    operationId: 'wizard',
  });
  const companionId = await member.mutation(api.characterSheet.create, {
    campaignId,
    organizationId: 'org',
    name: 'Cat',
    kind: 'npc',
    operationId: 'cat',
  });
  const firstClassLevel = (id: Id<'character'>) =>
    t.run((ctx) =>
      ctx.db
        .query('characterSheetEntry')
        .withIndex('by_characterId_and_kind_and_active', (q) =>
          q.eq('characterId', id).eq('kind', 'classLevel').eq('active', true),
        )
        .first(),
    );
  const companionLevel = await firstClassLevel(companionId);
  if (!companionLevel) throw new Error('Companion fixture missing');
  await member.mutation(api.characterSheet.deleteClassLevel, {
    characterId: companionId,
    entryId: companionLevel._id,
    operationId: 'creature-only',
  });
  const wizard = await t.run((ctx) =>
    ctx.db
      .query('catalogEntry')
      .withIndex('by_characterId_and_ruleIdentity', (q) =>
        q.eq('characterId', characterId).eq('ruleIdentity', 'wizard'),
      )
      .unique(),
  );
  const level = await firstClassLevel(characterId);
  if (!wizard || !level) throw new Error('Wizard fixture missing');
  await owner.mutation(api.characterSheet.editClassLevel, {
    characterId,
    entryId: level._id,
    classEntryId: wizard._id,
    hpGained: 6,
    operationId: 'wizard1',
  });
  const relationshipId = await owner.mutation(api.companionRelationships.link, {
    associatedCharacterId: characterId,
    companionCharacterId: companionId,
    kind: 'familiar',
    sources: [
      {
        key: 'wizard',
        label: 'Arcane bond',
        enabled: true,
        sheetEntryId: level._id,
      },
    ],
    operationId: 'link',
  });
  await member.mutation(selectBaseCreature, {
    characterId: companionId,
    relationshipId,
    baseCreatureKey: 'cat',
    operationId: 'choose-cat',
  });
  return { ...setup, companionId };
}

/**
 * The first-level abilities the imported Familiar's retained schedule
 * grants, by their imported names, lower case, sorted.
 */
function familiarFirstLevel(batch: CompanionBatch) {
  const names = new Map(
    [...sheetImport.resources.values()].map((entry) => [
      entry.externalKey.slice(4),
      entry.name.toLowerCase(),
    ]),
  );
  const [content] = retained(imported(batch, 'Familiar'), 'gameContent') as [
    { links: { classAssociations: { level: number; uuid: string }[] } },
  ];
  return content.links.classAssociations
    .filter((link) => link.level === 1)
    .map((link) => names.get(link.uuid.split('.').at(-1) ?? ''))
    .sort();
}

/**
 * The familiar sheet (companionFeatures505): a wizard 1 with a linked cat
 * familiar (CRB pp. 82-83) whose sheet records copies of Improved Evasion
 * and Share Spells, so their reviewed Notes reach the saved sheet.
 */
async function familiarSheet(row: FamiliarRow) {
  expect(row.recorded).toHaveLength(row.recordedCount);
  const { t, owner, member, outsider, companionId } = await wizardWithFamiliar(
    row.campaign,
  );
  // Character-scoped manual copies of two resources of the batch.
  for (const name of row.recorded) {
    const resource = imported(row.batch, name);
    expect(resource.modifiers, name).toEqual([]);
    await recordFeature({ t, companionId, row: resource, modifiers: [] });
  }
  const saved = withSheetCatalog(
    await member.query(api.characterSheet.read, { characterId: companionId }),
  );
  if (!saved) throw new Error('Missing saved familiar sheet');
  // CRB Familiar table, master level 1: natural armor +1, Intelligence 6 and
  // the four first-level abilities the imported Familiar's schedule grants.
  const firstLevel = familiarFirstLevel(row.batch);
  expect(firstLevel).toEqual(row.firstLevel);
  for (const projection of [saved.calculated, saved.permanentCalculated]) {
    expect(projection.familiar?.progression).toMatchObject({
      level: 1,
      naturalArmor: 1,
      intelligence: 6,
      spellResistance: null,
    });
    expect(
      projection.familiar?.progression?.specialAbilities
        .map((name) => name.toLowerCase())
        .sort(),
    ).toEqual(row.firstLevel);
    expect(projection.abilities.intelligence.score).toBe(6);
  }
  // Improved Evasion's one Note is on Reflex; Share Spells' is an entry Note.
  const reflexNotes = (projection: {
    breakdowns: { 'save.ref': { notes?: readonly { entryName?: string }[] } };
  }) => projection.breakdowns['save.ref'].notes?.map((note) => note.entryName);
  expect(reflexNotes(saved.calculated)).toEqual(['Improved Evasion']);
  expect(saved.calculated.entryNotes.map((note) => note.entryName)).toEqual([
    'Share Spells',
  ]);
  // The client catalog preview shows the same Notes.
  const local = calculateCharacterSheetPreview(saved);
  expect(reflexNotes(local)).toEqual(['Improved Evasion']);
  expect(local.entryNotes).toEqual(saved.calculated.entryNotes);
  // Campaign members read it; outsiders are refused.
  const ownerRead = withSheetCatalog(
    await owner.query(api.characterSheet.read, { characterId: companionId }),
  );
  if (!ownerRead) throw new Error("Missing the owner's read");
  expect(reflexNotes(ownerRead.calculated)).toEqual(['Improved Evasion']);
  await expect(
    outsider.query(api.characterSheet.read, { characterId: companionId }),
  ).rejects.toThrow(notFound);
}

/**
 * A druid of the given level with a linked animal companion whose base
 * scores are the given ones, with the given progression: the 507 and 508
 * batch tests' shared setup, with their own names.
 */
async function druidWithCompanion({
  campaign,
  druidLevel,
  companionName,
  companionOperation,
  scores,
  scoresOperation,
  progression,
  progressionOperation,
}: {
  campaign: Campaign;
  druidLevel: number;
  companionName: string;
  companionOperation: string;
  scores: CompanionRow['scores'];
  scoresOperation: string;
  progression: typeof wolf;
  progressionOperation: string;
}) {
  const setup = await setUp(campaign, false);
  const { t, campaignId, owner, member } = setup;
  const characterId = await owner.mutation(api.characterSheet.create, {
    campaignId,
    organizationId: 'org',
    name: 'Druid',
    kind: 'pc',
    operationId: 'druid',
  });
  await t.run((ctx) =>
    ctx.db.insert('catalogEntry', {
      characterId,
      scope: 'character',
      name: 'druid',
      ruleIdentity: 'druid',
      sources: [{ book: 'Pathfinder RPG Core Rulebook', pages: '48–54' }],
      modifiers: [],
      stacksWithItself: false,
      detail: {
        kind: 'class',
        classKind: 'base',
        hitDie: 8,
        bab: 'threeQuarters',
        saves: { fort: 'good', ref: 'poor', will: 'good' },
        skillRanksPerLevel: 4,
        classSkills: [],
        featuresByLevel: [],
        picksByLevel: [],
      },
    }),
  );
  const master = await owner.query(api.characterSheet.read, { characterId });
  const druid = master?.catalogEntries.find(
    (entry) => entry.ruleIdentity === 'druid',
  );
  const initialLevel = master?.entries.find(
    (entry) => entry.kind === 'classLevel',
  );
  if (!druid || !initialLevel) throw new Error('Druid fixture missing');
  await owner.mutation(api.characterSheet.editClassLevel, {
    characterId,
    entryId: initialLevel._id,
    classEntryId: druid._id,
    hpGained: 8,
    operationId: 'druid-one',
  });
  for (let position = 2; position <= druidLevel; position++)
    await owner.mutation(api.characterSheet.addClassLevel, {
      characterId,
      classEntryId: druid._id,
      operationId: `druid-${position}`,
    });
  const companionId = await member.mutation(api.characterSheet.create, {
    campaignId,
    organizationId: 'org',
    name: companionName,
    kind: 'npc',
    operationId: companionOperation,
  });
  const companion = await member.query(api.characterSheet.read, {
    characterId: companionId,
  });
  const unwantedLevel = companion?.entries.find(
    (entry) => entry.kind === 'classLevel',
  );
  if (!unwantedLevel) throw new Error('Companion fixture missing');
  await member.mutation(api.characterSheet.deleteClassLevel, {
    characterId: companionId,
    entryId: unwantedLevel._id,
    operationId: 'creature-only',
  });
  await member.mutation(api.characterSheet.editBaseScores, {
    characterId: companionId,
    scores: { ...scores },
    operationId: scoresOperation,
  });
  await owner.mutation(api.companionRelationships.link, {
    associatedCharacterId: characterId,
    companionCharacterId: companionId,
    kind: 'animalCompanion',
    sources: [
      {
        key: 'nature-bond',
        label: 'Nature bond',
        sheetEntryId: initialLevel._id,
        enabled: true,
      },
    ],
    operationId: 'link',
  });
  await member.mutation(api.characterSheet.setCompanionProgression, {
    characterId: companionId,
    operationId: progressionOperation,
    progression,
  });
  return { ...setup, companionId };
}

/** Devotion's one reviewed Modifier: +4 morale on Will under enchantment. */
const devotionModifier = {
  target: 'save.will' as const,
  bonusType: 'morale' as const,
  value: 4,
  condition: { situation: 'enchantment' },
};

/**
 * The animal companion feature sheet (pfCompanionFeatures507): a druid 6
 * with a linked wolf (CRB pp. 51-53) whose sheet records copies of
 * Devotion, Share Spells and Link, so their reviewed Notes and Devotion's
 * situational Modifier reach the saved sheet.
 */
async function companionFeatureSheet(row: CompanionFeatureRow) {
  expect(row.recorded).toHaveLength(row.recordedCount);
  const { t, owner, member, outsider, companionId } = await druidWithCompanion({
    campaign: row.campaign,
    druidLevel: 6,
    companionName: 'Wolf',
    companionOperation: 'wolf',
    scores: {
      strength: 13,
      dexterity: 15,
      constitution: 15,
      intelligence: 2,
      wisdom: 12,
      charisma: 6,
    },
    scoresOperation: 'wolf-scores',
    progression: wolf,
    progressionOperation: 'wolf-progression',
  });
  for (const name of row.recorded) {
    const resource = imported(row.batch, name);
    expect(resource.modifiers, name).toEqual(
      name === 'Devotion' ? [devotionModifier] : [],
    );
    await recordFeature({
      t,
      companionId,
      row: resource,
      modifiers: name === 'Devotion' ? [devotionModifier] : [],
    });
  }
  const saved = withSheetCatalog(
    await member.query(api.characterSheet.read, { characterId: companionId }),
  );
  if (!saved) throw new Error('Missing saved companion sheet');
  // CRB animal companion at effective druid level 6: 6 Hit Dice, natural
  // armor +4 on the wolf's +2, Str/Dex +2, and the features the Animal
  // Companion record grants by then that the progression names.
  for (const projection of [saved.calculated, saved.permanentCalculated]) {
    expect(projection.companionProgression).toMatchObject({
      status: 'active',
      effectiveLevel: 6,
      hitDice: 6,
      bonusTricks: 3,
      features: ['Link', 'Share spells', 'Evasion', 'Devotion'],
    });
    expect(projection.breakdowns['ac.natural'].total).toBe(6);
    expect(projection.abilities.strength.score).toBe(15);
  }
  // Devotion's +4 morale waits on its Situation: it is listed as
  // conditional, not added to Will.
  const will = saved.calculated.breakdowns['save.will'];
  expect(will.applied.map((line) => line.entryName)).not.toContain('Devotion');
  expect(
    will.conditional.map(({ value, bonusType, condition }) => ({
      value,
      bonusType,
      condition,
    })),
  ).toEqual([
    { value: 4, bonusType: 'morale', condition: { situation: 'enchantment' } },
  ]);
  // Share Spells' and Link's one Note each are entry Notes.
  const entryNotes = (notes: typeof saved.calculated.entryNotes) =>
    notes.map((note) => note.entryName);
  expect(entryNotes(saved.calculated.entryNotes)).toEqual([
    'Share Spells',
    'Link',
  ]);
  // The client catalog preview shows the same.
  const local = calculateCharacterSheetPreview(saved);
  expect(local.entryNotes).toEqual(saved.calculated.entryNotes);
  expect(
    local.breakdowns['save.will'].conditional.map((line) => line.value),
  ).toEqual([4]);
  // Campaign members read it; outsiders are refused.
  const ownerRead = withSheetCatalog(
    await owner.query(api.characterSheet.read, { characterId: companionId }),
  );
  if (!ownerRead) throw new Error("Missing the owner's read");
  expect(entryNotes(ownerRead.calculated.entryNotes)).toEqual([
    'Share Spells',
    'Link',
  ]);
  await expect(
    outsider.query(api.characterSheet.read, { characterId: companionId }),
  ).rejects.toThrow(notFound);
}

/**
 * The companion sheet (pfCompanions508): a druid of the row's level with a
 * linked animal companion whose base scores are the imported companion's.
 * The sheet calculates the representative CRB species of the same name
 * (#325); this shows the imported statistics through the public
 * progression.
 */
async function companionSheet(row: CompanionRow) {
  expect(row.recorded).toHaveLength(row.recordedCount);
  const [name] = row.recorded;
  const resource = imported(row.batch, name);
  const detail = resource.detail;
  if (detail.kind !== 'companion') throw new Error(`${name}: no companion`);
  expect({
    strength: detail.abilities.str,
    dexterity: detail.abilities.dex,
    constitution: detail.abilities.con,
    intelligence: detail.abilities.int,
    wisdom: detail.abilities.wis,
    charisma: detail.abilities.cha,
  }).toEqual(row.scores);
  expect(advancement(resource)).toEqual(row.advancement);
  const { outsider, member, companionId } = await druidWithCompanion({
    campaign: row.campaign,
    druidLevel: row.druidLevel,
    companionName: name,
    companionOperation: 'companion',
    scores: row.scores,
    scoresOperation: 'pinned-scores',
    progression: { ...wolf, species: row.species },
    progressionOperation: 'progression',
  });
  const saved = withSheetCatalog(
    await member.query(api.characterSheet.read, { characterId: companionId }),
  );
  if (!saved) throw new Error('Missing saved companion sheet');
  await expect(
    outsider.query(api.characterSheet.read, { characterId: companionId }),
  ).rejects.toThrow(notFound);
  // At its advancement level the imported advancement applies.
  expect(row.advancement.level).toBe(row.druidLevel);
  for (const projection of [saved.calculated, saved.permanentCalculated]) {
    expect(projection.companionProgression).toMatchObject({
      status: 'active',
      effectiveLevel: row.druidLevel,
      hitDice: row.hitDice,
      size: 'large',
      advancement: { level: row.druidLevel, applied: true },
    });
    expect({
      strength: projection.abilities.strength.score,
      dexterity: projection.abilities.dexterity.score,
      constitution: projection.abilities.constitution.score,
      naturalArmor: projection.breakdowns['ac.natural'].total,
    }).toEqual(row.totals);
  }
}

/** A sheet row's title: what its steps check. */
function sheetTitle(row: SheetRow) {
  switch (row.kind) {
    case 'itemAbilities':
      return 'a saved sheet wears Greater Shadow and Mind Buttressing, Poison-Resistant, Arrow Catching, Corrosive Burst and Huntsman, and refuses outsiders, anonymous callers and another campaign’s entries';
    case 'naturalAttacks':
      return 'a saved sheet attacks with the bite and the tail slap as primary and secondary natural attacks and refuses outsiders, anonymous callers and another campaign’s entries';
    case 'familiar':
      return 'a saved familiar sheet names the first-level abilities, shows Improved Evasion’s and Share Spells’ reviewed Notes and refuses outsiders';
    case 'companionFeatures':
      return 'a saved animal companion sheet names the features of its effective druid level, shows the reviewed Notes and Devotion’s situational Will bonus, and refuses outsiders';
    case 'companion':
      return `a saved ${row.species} companion calculates the imported starting scores, advancement and table at druid level ${row.druidLevel}, and refuses outsiders`;
  }
}

describe('the sheet rows', () => {
  test('the sheet rows import their 19 entries and resources once', () => {
    expect(sheetRows).toHaveLength(6);
    expect(sheetKeys.named).toHaveLength(19);
    expect(sheetImport.entries.size + sheetImport.resources.size).toBe(19);
  });

  test.each(
    sheetRows.map((row) => ({
      title: `${row.batch}: ${sheetTitle(row)}`,
      row,
    })),
  )(
    '$title',
    async ({ row }) => {
      switch (row.kind) {
        case 'itemAbilities':
          return itemAbilitySheet(row);
        case 'naturalAttacks':
          return naturalAttackSheet(row);
        case 'familiar':
          return familiarSheet(row);
        case 'companionFeatures':
          return companionFeatureSheet(row);
        case 'companion':
          return companionSheet(row);
      }
    },
    120_000,
  );
});

/** The steps a release row's batch test ran, by what its release does. */
type ReleaseRow = {
  batch: CompanionBatch;
  releaseNumber: number;
  /** The recorded entries, by name, with their number as a literal. */
  recorded: Some<string>;
  recordedCount: number;
  /**
   * The records the batch test imported, alone, with the SHA-256 the batch
   * review recorded for each: an edit to a record fails the
   * materialisation.
   */
  files: Readonly<Record<string, string>>;
  /** Context records the files hold beside the recorded entries'. */
  context: readonly string[];
  /** The proof name the batch test gave the release's parsers and sanitizers. */
  proof: string;
} & (
  | {
      /**
       * A release that publishes every recorded entry, as the committed
       * notice register admits each.
       */
      kind: 'published';
      /** The structure of each recorded entry's Notes: their targets. */
      noteTargets: Readonly<Record<string, readonly (string | null)[]>>;
      /** The published definitions' keys, in release order. */
      published: Some<string>;
      /** The notices the release requires. */
      requiredNotices: Some<string>;
      /** The holds report's count of held candidates. */
      held: number;
      resources?: never;
      refused?: never;
    }
  | {
      /** A release the gate refuses: every recorded entry fails. */
      kind: 'refused';
      /** The import's resources, by key, sorted: exactly the recorded ones. */
      resources: Some<string>;
      /** The recorded entries the gate fails, by key, sorted. */
      refused: Some<string>;
      noteTargets?: never;
      published?: never;
      requiredNotices?: never;
      held?: never;
    }
);

const r501: ReleaseRow = {
  kind: 'published',
  batch: 'pf-special-qualities-501',
  releaseNumber: 501,
  recorded: [
    'Corrosive Burst',
    'Shadow, Greater',
    'Poison-Resistant',
    'Arrow Catching',
  ],
  recordedCount: 4,
  // The records and the helper record Corrosive Burst's seeded curation
  // record binds.
  files: {
    'pf1-content/src/pf-special-qualities/Corrosive_Burst_18qjMjleexi1wO7R.yaml':
      '439d716694d14969c17f49e703d2ef98c9362394a8a6092a3a4e736f55902129',
    'pf1-content/src/pf-special-qualities/Shadow__Greater_4FpsrdOdZN2Guv6H.yaml':
      '3671a057eabbf78a4eb5134a14b35b92205cf7e5cdc743f71a3474a2a48e38bd',
    'pf1-content/src/pf-special-qualities/Poison_Resistant_6vSSaXW9jhdn976n.yaml':
      '869658152fc17ad74b67ced44cf6931d8ebc8ef02bee88aa9150b4af7d2a9948',
    'pf1-content/src/pf-special-qualities/Arrow_Catching_AbviDKQpdEJkzRH3.yaml':
      '4e84d20100a990667d3d98e3ee8798d1f59a41e18fbc93b26841b8b301b73b98',
    'pf1-content/src/pf-special-qualities/_Weapon_Enchant_Conditional_Modifiers_upTvrmZoeKq2LI0F.yaml':
      '586d908414ecb1a2b4b1f63b8fe6cc07388d7394e5ef9c51df072ddc2ca173a9',
  },
  context: ['pf1-content/upTvrmZoeKq2LI0F'],
  proof: 'isolated-pf-special-qualities-501-proof',
  noteTargets: {
    'Corrosive Burst': [null, 'damage'],
    'Shadow, Greater': [],
    'Poison-Resistant': [],
    'Arrow Catching': [null, null, null, null, null, null],
  },
  // Captured at c361898a (pbl-attribution-readers/probe-part2/companions-501.json).
  published: [
    'pf1-content/18qjMjleexi1wO7R',
    'pf1-content/4FpsrdOdZN2Guv6H',
    'pf1-content/6vSSaXW9jhdn976n',
    'pf1-content/AbviDKQpdEJkzRH3',
  ],
  requiredNotices: ['PZO1110', 'PZO1115', 'PZO1123'],
  held: 0,
};
const r506: ReleaseRow = {
  kind: 'published',
  batch: 'monster-abilities-506',
  releaseNumber: 506,
  // The one attack without a description link: the unarmed strike.
  recorded: ['Unarmed Strike'],
  recordedCount: 1,
  files: {
    'pf1/packs/monster-abilities/unarmed-strike.1sU57tRb1My6XZMC.yaml':
      'e7b9142087f0873ba33e166e8b775dbcec1a55bf2ad3e8acc7f0e36fb0e7d44d',
  },
  context: [],
  proof: 'isolated-monster-abilities-506-proof',
  noteTargets: { 'Unarmed Strike': ['damage', 'attack'] },
  // Captured at c361898a (pbl-attribution-readers/probe-part2/companions-506.json).
  published: ['pf1/1sU57tRb1My6XZMC'],
  requiredNotices: ['PZO1110', 'PZO1131'],
  held: 0,
};
// The wolf's and the horse's records alone, as the batch test imported them:
// without the feats their embedded Animal Companion Feats copy links and the
// system feat its wrong-pack link resolves to, those links stay unresolved
// and the gate fails both. The unit file imports the companions with those
// records, as the whole store holds them, and the gate admits both there.
const r508: ReleaseRow = {
  kind: 'refused',
  batch: 'pf-companions-508',
  releaseNumber: 508,
  recorded: ['Wolf', 'Horse'],
  recordedCount: 2,
  files: {
    'pf1-content/src/pf-companions/Wolf_9gMnOdTPE6GA1DGi.yaml':
      '86d39912b8a02415b21eca7662e04689205fbfe16829474a216cbc996a1c6929',
    'pf1-content/src/pf-companions/Horse_069F47e2x4CbT6s9.yaml':
      '89daceebb63c7555b64de4d26e49b2852d5829cc8834e3dd628e40f726aa99f6',
  },
  context: [],
  proof: 'isolated-pf-companions-508-proof',
  resources: ['pf1-content/069F47e2x4CbT6s9', 'pf1-content/9gMnOdTPE6GA1DGi'],
  refused: ['pf1-content/069F47e2x4CbT6s9', 'pf1-content/9gMnOdTPE6GA1DGi'],
};
const releaseRows: Some<ReleaseRow> = [r501, r506, r508];

// @ts-expect-error A refused release names no holds report.
void ({ ...r508, held: 2 } satisfies ReleaseRow);
// @ts-expect-error A refused release names the entries it fails.
void ({ ...r508, refused: [] } satisfies ReleaseRow);
// @ts-expect-error A published release lists no resources.
void ({ ...r506, resources: r508.resources } satisfies ReleaseRow);
// @ts-expect-error A published release names the Notes' targets it checks.
void ({ ...r506, noteTargets: undefined } satisfies ReleaseRow);

/** A release row's title: what its steps check. */
function releaseTitle(row: ReleaseRow) {
  return row.kind === 'published'
    ? `an isolated release of the ${row.recorded.join(', ')} publishes them and requires their notices (release ${row.releaseNumber})`
    : `an isolated release of the ${row.recorded.join(' and ')}, imported alone, is refused: the gate fails each on its unresolved embedded links (release ${row.releaseNumber})`;
}

const writeBatch = makeFunctionReference<
  'mutation',
  { releaseNumber: number; batchIndex: number; rows: unknown },
  CatalogReleaseStatus
>('catalogRelease:writeBatch');

type ReleaseInput = Parameters<typeof createCatalogRelease>[0];
type Emitted = ReleaseInput['artifact']['catalog']['entries'];

/** The release path refuses the row's entries: the gate fails each. */
async function refusedRelease(
  row: Extract<ReleaseRow, { kind: 'refused' }>,
  release: ReleaseInput,
  emitted: Emitted,
) {
  // The import's resources are exactly the recorded companions, as the batch
  // test asserted.
  expect(
    release.artifact.catalog.resources.map((row) => row.externalKey).sort(),
  ).toEqual(row.resources);
  // Each companion's rule-bearing detail is the one the unit file's table
  // holds.
  for (const name of row.recorded) {
    const key = batchKey(row.batch, name);
    expect(
      emitted.find((entry) => entry.externalKey === key)?.detail,
      key,
    ).toEqual(ruleRows[key]?.detail);
  }
  // No Catalog Release can carry them.
  const attempt = createCatalogRelease(release);
  await expect(attempt).rejects.toThrow(/^Catalog Release gates failed/);
  const message: string = await attempt.then(
    () => '',
    (error: Error) => error.message,
  );
  const failures = JSON.parse(
    message.replace(/^Catalog Release gates failed: /, ''),
  ).failures as { externalKey: string }[];
  expect(failures.map((failure) => failure.externalKey)).toEqual(row.refused);
}

/**
 * A release publishes the row's entries: transported unchanged, it publishes
 * exactly them, its holds report counts none, it stages and finalizes in an
 * isolated database, and it requires their notices.
 */
async function publishedRelease(
  row: Extract<ReleaseRow, { kind: 'published' }>,
  release: ReleaseInput,
  emitted: Emitted,
) {
  for (const name of row.recorded) {
    const key = batchKey(row.batch, name);
    const notes = emitted.find(
      (entry) => entry.externalKey === key,
    )?.situationalNotes;
    expect(
      (notes ?? []).map((note) => note.target ?? null),
      key,
    ).toEqual(row.noteTargets[name]);
  }
  const created = await createCatalogRelease(release);
  const transported = await validateCatalogReleaseArtifact(
    JSON.parse(serializeCatalogRelease(created)),
  );
  expect(computeFingerprint(transported)).toBe(computeFingerprint(created));
  const published = transported.batches.flat();
  expect(
    published
      .filter((candidate) => candidate.kind === 'definition')
      .map((candidate) => candidate.key),
  ).toEqual(row.published);
  expect(
    published.find(
      (candidate) => candidate.kind === 'report' && candidate.key === 'holds',
    )?.payload,
  ).toMatchObject({ held: row.held });
  const t = convexTest(schema, modules);
  await t.mutation(internal.catalogRelease.begin, {
    manifest: transported.manifest,
  });
  for (const [batchIndex, batch] of transported.batches.entries())
    await t.mutation(writeBatch, {
      releaseNumber: row.releaseNumber,
      batchIndex,
      rows: batch,
    });
  await t.mutation(internal.catalogRelease.finalize, {
    releaseNumber: row.releaseNumber,
  });
  // The published entries' notices are required. No deployment or
  // production catalog is touched by the test.
  expect(
    published.find(
      (candidate) =>
        candidate.kind === 'legal' && candidate.key === 'requiredNotices',
    )?.payload,
  ).toEqual(row.requiredNotices);
}

/**
 * A release row: its records alone, materialised with their recorded
 * digests and imported as the batch test imported them, then the release
 * its kind names.
 */
async function releaseRow(row: ReleaseRow) {
  expect(row.recorded).toHaveLength(row.recordedCount);
  const keys = row.recorded.map((name) => batchKey(row.batch, name));
  const files = await releasedRecordFiles([...keys, ...row.context]);
  expect([...files].sort()).toEqual(Object.keys(row.files).sort());
  const tree = await materializePinnedTree(files, { sha256: row.files });
  try {
    // The release is built from the whole artifact it is given, so it
    // imports its records alone, as the batch test did.
    const artifact = await importCatalog({
      ...tree,
      remaps,
      curation: reviewedCuration,
      candidateKeys: keys,
      wholeCorpus: false,
    });
    expect(artifact.curation.missing).toEqual([]);
    // The rows of the map the batch's rows are emitted in (entries or
    // resources): a recorded row emitted in the other map is not found.
    const emitted = artifact.catalog[companionBatches[row.batch].map];
    for (const name of row.recorded)
      expect(
        emitted.find((entry) => entry.externalKey === batchKey(row.batch, name))
          ?.name,
      ).toBe(name);
    const release: ReleaseInput = {
      artifact,
      attribution: committedRegisterAdmission(),
      legalResources,
      releaseNumber: row.releaseNumber,
      compatibility: catalogRuntimeCompatibility,
      inputValues: {
        remaps,
        curation: reviewedCuration,
        localData: [],
        parsers: row.proof,
        sanitizers: row.proof,
        ruleResources: [],
        upstreamVerification: { status: 'unverified' },
      },
    };
    if (row.kind === 'refused') await refusedRelease(row, release, emitted);
    else await publishedRelease(row, release, emitted);
  } finally {
    await tree.dispose();
  }
}

describe('the release rows', () => {
  test('the release rows are three', () => {
    expect(releaseRows).toHaveLength(3);
  });

  test.each(releaseRows.map((row) => ({ title: releaseTitle(row), row })))(
    '$title',
    ({ row }) => releaseRow(row),
    120_000,
  );
});
