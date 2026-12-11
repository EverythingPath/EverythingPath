/// <reference types="vite/client" />
// @vitest-environment edge-runtime
// pbl-released-race-batches (PRD #251): the integration tests of the race
// batch races-328 (races328), on entries imported from the pinned store. Each
// row saves the held Gnoll and its ability score trait, as the landed held
// adapters build them (released-race-sheet.ts), as character-scoped Catalog
// Entries of an isolated campaign's Character with ten in every ability, and
// runs the steps its old test ran: the saved sheet's reads, the client
// preview against the saved sheet, the member's reads and the outsider's
// refusals. The numbers each step reads are literals in the row.
import { convexTest } from 'convex-test';
import type { FunctionReturnType } from 'convex/server';
import { describe, expect, test } from 'vitest';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import schema from '../../convex/schema';
import { calculateCharacterSheetPreview } from '../../src/components/character-sheet/calculate-character-sheet-preview';
import { abilityKeys } from '../../src/lib/character-sheet';
import { findRacialProgression } from '../../src/lib/character-sheet-creature-types';
import { withSheetCatalog } from '../character-sheet-catalog';
import { preloadCalledConvexModules } from '../convex-modules';
import { importReleasedEntries } from './released-entries';
import {
  heldRaceDefinition,
  heldRaceKeys,
  heldRaceTraitDefinition,
} from './released-race-sheet';

const modules = import.meta.glob('../../convex/**/*.ts');
preloadCalledConvexModules({ modules, testFile: import.meta.url });

const GNOLL = heldRaceKeys.gnoll;
/** The Gnoll's ability score trait, which comes with the race (#721). */
const GNOLL_ABILITIES = `local/race-ability-scores/${GNOLL}`;
const imported = await importReleasedEntries([GNOLL]);
/**
 * The identities the saved copies must record, literals of their own and not
 * the selection above: the Gnoll and its ability score trait.
 */
const RECORDED_GNOLL = 'pf1/ITHs6VCRdSQUsoen';
const RECORDED_GNOLL_ABILITIES =
  'local/race-ability-scores/pf1/ITHs6VCRdSQUsoen';

type Fixture = Awaited<ReturnType<typeof fixture>>;
type SavedSheet = NonNullable<
  FunctionReturnType<typeof api.characterSheet.read>
>;

/** A non-empty list, so a row cannot skip the step that iterates it. */
type Some<T> = readonly [T, ...T[]];

type HeldRaceRow = {
  /** What the row exercises, as the test title. */
  title: string;
  /**
   * Every Catalog Copy the Character holds once the row is set up, by kind
   * and rule identity: its base scores, and the held race and the traits
   * saved with it.
   */
  recorded: Some<readonly [kind: string, ruleIdentity: unknown]>;
  /** How many Catalog Copies the Character holds. */
  recordedCount: number;
  check(fixture: Fixture): Promise<void>;
};

/** The saved sheet's reads, which the client preview agrees with. */
async function read(owner: Fixture['owner'], scope: Fixture['scope']) {
  const saved = withSheetCatalog(
    await owner.query(api.characterSheet.read, scope),
  );
  if (!saved) throw new Error('Missing isolated saved sheet');
  return saved;
}

const scores = (sheet: SavedSheet) =>
  abilityKeys.map((ability) => sheet.calculated.abilities[ability].score);

const rows: Some<HeldRaceRow> = [
  {
    title:
      'an isolated held Gnoll agrees through saved-sheet reads and the application catalog preview, and an outsider is refused',
    recorded: [
      ['base', expect.stringMatching(/^base:/)],
      ['race', RECORDED_GNOLL],
      ['racialTrait', RECORDED_GNOLL_ABILITIES],
    ],
    recordedCount: 3,
    async check({ owner, member, outsider, scope, raceId, traitId }) {
      await member.mutation(api.characterSheet.selectRace, {
        ...scope,
        catalogEntryId: raceId,
        operationId: 'select',
      });
      const saved = await read(owner, scope);
      expect(saved.entries.filter((row) => row.kind === 'race')).toHaveLength(
        1,
      );
      expect(saved.calculated).toMatchObject({
        level: 1,
        racialHitDice: 0,
        hitDice: 1,
      });
      // The Gnoll's ability score trait: +2 Str, +2 Con, as one racial
      // Strength Modifier.
      expect(scores(saved)).toEqual([12, 10, 12, 10, 10, 10]);
      expect(
        saved.calculated.breakdowns['ability.str'].applied.filter(
          (modifier) => modifier.bonusType === 'racial',
        ),
      ).toHaveLength(1);
      expect(calculateCharacterSheetPreview(saved).abilities).toEqual(
        saved.calculated.abilities,
      );
      expect(
        (await member.query(api.catalogCopies.list, scope)).find(
          (entry) => entry._id === raceId,
        ),
      ).toMatchObject({
        scope: 'character',
        name: 'Held fixture: Gnoll',
        ruleIdentity: RECORDED_GNOLL,
        detail: { racialHitDice: 0, racialTraits: [traitId] },
      });
      expect(
        (await member.query(api.characterSheet.read, scope))?.calculated
          .abilities,
      ).toEqual(saved.calculated.abilities);
      await expect(
        outsider.query(api.characterSheet.read, scope),
      ).rejects.toThrow('You do not have access to this org');
      await expect(
        outsider.query(api.catalogCopies.list, scope),
      ).rejects.toThrow('You do not have access to this org');
    },
  },
  {
    title:
      'a fixture customization of the held Gnoll records fixed racial HP and ranks separately without creating Class Levels',
    recorded: [
      ['base', expect.stringMatching(/^base:/)],
      ['race', RECORDED_GNOLL],
      ['racialTrait', RECORDED_GNOLL_ABILITIES],
    ],
    recordedCount: 3,
    async check({ owner, member, scope, raceId }) {
      await owner.mutation(api.characterSheet.selectRace, {
        ...scope,
        catalogEntryId: raceId,
        operationId: 'select',
      });
      const before = await read(owner, scope);
      const race = before.entries.find((entry) => entry.kind === 'race');
      if (!race) throw new Error('Missing isolated race');
      await member.mutation(api.characterSheet.editRaceStatistics, {
        ...scope,
        entryId: race._id,
        racialHitDice: 3,
        racialProgression: findRacialProgression('humanoid'),
        racialHpGained: 7,
        racialSkillRanks: { per: 2 },
        operationId: 'custom-fixed-hd',
      });
      const saved = await read(owner, scope);
      expect(saved.calculated).toMatchObject({
        level: 1,
        racialHitDice: 3,
        hitDice: 4,
      });
      expect(
        saved.entries.filter((entry) => entry.kind === 'classLevel'),
      ).toEqual(before.entries.filter((entry) => entry.kind === 'classLevel'));
      expect(
        saved.entries.find((entry) => entry._id === race._id),
      ).toMatchObject({
        state: { racialHpGained: 7, racialSkillRanks: { per: 2 } },
      });
      expect(calculateCharacterSheetPreview(saved).hitDice).toBe(
        saved.calculated.hitDice,
      );
      expect(
        calculateCharacterSheetPreview(saved).budgets.racialSkillRanks,
      ).toBe(saved.calculated.budgets.racialSkillRanks);
    },
  },
];

/**
 * The old test's users, campaign and Character, with the held Gnoll and its
 * ability score trait saved as character-scoped copies, linked to each other.
 * Direct seeding is limited to convex-test's isolated database: no global
 * definition, accepted assessment or release admission is made.
 */
async function fixture() {
  const t = convexTest(schema, modules);
  const campaignId = await t.run(async (ctx) => {
    for (const [name, orgId] of [
      ['owner', 'org'],
      ['member', 'org'],
      ['outsider', 'other'],
    ] as const)
      await ctx.db.insert('user', {
        tokenIdentifier: `race328|${name}`,
        orgIds: [{ orgId, role: 'member' }],
        characterSheetDemo: true,
      });
    return ctx.db.insert('campaign', {
      name: 'Held race #328 fixture',
      description: '',
      organizationId: 'org',
      ownerId: 'race328|owner',
      e2eFixture: {
        namespace: 'race328',
        version: 1,
        workerKey: '0',
        caseKey: 'held',
        campaignKey: 'held',
      },
    });
  });
  const owner = t.withIdentity({ tokenIdentifier: 'race328|owner' });
  const member = t.withIdentity({ tokenIdentifier: 'race328|member' });
  const outsider = t.withIdentity({ tokenIdentifier: 'race328|outsider' });
  const characterId = await owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId,
    name: 'Isolated held-content Gnoll',
    kind: 'pc',
    operationId: 'create',
  });
  const scope = { organizationId: 'org', campaignId, characterId };
  await owner.mutation(api.characterSheet.editBaseScores, {
    ...scope,
    scores: {
      strength: 10,
      dexterity: 10,
      constitution: 10,
      intelligence: 10,
      wisdom: 10,
      charisma: 10,
    },
    operationId: 'base',
  });
  const raceEntry = imported.entries.get(GNOLL);
  const traitEntry = imported.entries.get(GNOLL_ABILITIES);
  if (!raceEntry || !traitEntry) throw new Error('Missing imported Gnoll');
  const { raceId, traitId } = await t.run(async (ctx) => {
    const race = heldRaceDefinition(raceEntry);
    const raceId = await ctx.db.insert('catalogEntry', {
      ...race,
      scope: 'character',
      characterId,
    });
    const trait = heldRaceTraitDefinition(traitEntry);
    const traitId: Id<'catalogEntry'> = await ctx.db.insert('catalogEntry', {
      ...trait,
      detail: { ...trait.detail, raceEntryIds: [raceId] },
      scope: 'character',
      characterId,
    });
    await ctx.db.patch('catalogEntry', raceId, {
      detail: { ...race.detail, racialTraits: [traitId] },
    });
    return { raceId, traitId };
  });
  // Every Catalog Copy the Character holds (its browse-only definitions,
  // which a new Character's catalog holds, aside), in the order saved.
  const recorded = await t.run((ctx) =>
    ctx.db
      .query('catalogEntry')
      .withIndex('by_characterId_and_browseOnly', (q) =>
        q.eq('characterId', characterId).eq('browseOnly', undefined),
      )
      .collect(),
  );
  return { owner, member, outsider, scope, raceId, traitId, recorded };
}

describe('the held race rows', () => {
  test('import the Gnoll with its ability score trait alone', () => {
    expect([...imported.entries.keys()]).toEqual([
      RECORDED_GNOLL_ABILITIES,
      RECORDED_GNOLL,
    ]);
    expect(imported.resources.size).toBe(0);
    expect(imported.entries.get(RECORDED_GNOLL)?.detail).toMatchObject({
      kind: 'race',
      racialTraits: [RECORDED_GNOLL_ABILITIES],
    });
  });

  test.each(rows.map((row) => ({ title: row.title, row })))(
    '$title',
    async ({ row }) => {
      const setUp = await fixture();
      expect(setUp.recorded).toHaveLength(row.recordedCount);
      expect(
        setUp.recorded.map((entry) => [entry.detail.kind, entry.ruleIdentity]),
      ).toEqual(row.recorded);
      await row.check(setUp);
    },
  );
});
