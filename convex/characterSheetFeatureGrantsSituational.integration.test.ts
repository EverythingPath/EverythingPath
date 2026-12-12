// @vitest-environment edge-runtime
import { expect, test } from 'vitest';
import { releaseFixture } from '../tests/catalog-release-fixture';
import {
  installReleasedBodies,
  readSavedSheet,
} from '../tests/released-catalog-entries';
import { reviewedLevelGrants } from '../scripts/catalog/launch-mechanism-proofs';
import { reviewedCuration } from '../scripts/catalog/reviewed-curation-data';
import {
  conditionalOf,
  localSituations,
  resolved,
} from '../tests/situational-sheet';
import type { ResolvedStatistic } from '../src/lib/character-sheet';
import { findReviewedClassCasting } from '../src/lib/character-sheet-casting-tables';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import type { MutationCtx } from './_generated/server';

const modules = import.meta.glob('./**/*.ts');

// The class-feature level-grant family's public proof for parents with
// curated Situational Modifiers (#775 slice 1b,
// `scripts/catalog/launch-mechanism-proofs.ts`, `class-feature-level-grants`):
// a released class's `featuresByLevel` grants the parent, and its Modifiers,
// formulas on `@classLevel.<tag>`, stay out of every total, are listed in
// `conditional` with their Situation and apply in it, as the client requests
// it; a multiclass sum and a dodge bonus, a higher-class max and a cap, local
// Situations on skills and routine lines, dormancy, replacement and access
// hold. The six features carry their release keys, class levels and the
// exact Modifiers the importer gives them (pf1 418761d2 packs/class-abilities:
// Bravery CRB p. 55, Trap Sense CRB pp. 31 and 69, Poison Resistance APG
// p. 31, Studied Target ACG p. 53, Inspire Courage CRB p. 37 and Smite Evil
// CRB p. 60, the last two from class-situational-party, each attack bonus
// also on combat maneuver checks, CRB p. 199, and the last two carry their
// records' Notes); the classes carry their release keys,
// tags and the real `featuresByLevel` for these features and their schedule
// increments (packs/classes). The Investigator lists none of them here: it
// only gives `@classLevel.investigator` levels. The Archetype is shaped as
// the Two-Handed Fighter's Shattering Strike, which replaces Bravery. Every
// read and write the test makes is public.
const keys = {
  fighter: 'pf1/WLqBCT5DqmGAx8Wd',
  rogue: 'pf1/24b0LaabeAlUx5gN',
  barbarian: 'pf1/g3pq7xWWdUVYw6ai',
  alchemist: 'pf1/JcaqlAawhf14q1lq',
  investigator: 'pf1/s27zdYVFenYBVtfu',
  slayer: 'pf1/cOY76lMUkupH534m',
  bard: 'pf1/6GjOjO6r3R06fLwE',
  paladin: 'pf1/ohptcds1d5oG6Bjh',
  bravery: 'pf1/h0Brxw6khcjlEf1T',
  trapSense: 'pf1/BoEkMviJrW0PKmhj',
  poisonResistance: 'pf1/2qcz39w9O2Qlms0Q',
  studiedTarget: 'pf1/JnXrphJlr1ULx1MK',
  inspireCourage: 'pf1/h56K6HEBOItImPPL',
  smiteEvil: 'pf1/2TsDfK0SKC8IGVx4',
  archetype: 'pf1/featureGrantsSituationalProofArchetype',
  paladinArchetype: 'pf1/featureGrantsSituationalProofPaladinArchetype',
  bardArchetype: 'pf1/featureGrantsSituationalProofBardArchetype',
  sword: 'pf1/featureGrantsSituationalProofSword',
  bow: 'pf1/featureGrantsSituationalProofBow',
} as const;
type ClassName = keyof typeof classes;

type Body = {
  externalKey: string;
  name: string;
  pack: string;
  detail: Record<string, unknown>;
  modifiers?: unknown[];
  situationalNotes?: unknown[];
};
function body({
  externalKey,
  name,
  pack,
  detail,
  modifiers = [],
  situationalNotes,
}: Body) {
  return {
    externalKey,
    upstreamKey: externalKey,
    pack,
    name,
    detail,
    description: `<p>${name} body.</p>`,
    sources: [{ book: 'PZO1110', pages: '9' }],
    modifiers,
    ...(situationalNotes ? { situationalNotes } : {}),
    unsupported: [],
  };
}
/** A Situational Modifier: `<target> <bonus type> <formula>` in a Situation. */
const modifier = (
  [target, bonusType, formula]: [string, string, string],
  situation: string | { local: string },
) => ({ target, bonusType, value: { formula }, condition: { situation } });
const trapSenseFormula =
  'floor(@classLevel.barbarian / 3) + floor(@classLevel.rogue / 3) + floor(@classLevel.investigator / 3)';
const studied = { local: 'against studied target' };
const courageFormula = 'min(4, floor((@classLevel.bard + 7) / 6))';
const courage = { local: 'while affected by inspire courage' };
const courageSaves = {
  local: 'while affected by inspire courage, against charm and fear effects',
};
const smite = { local: 'against the target of smite evil' };
const studiedTargets = [
  'skill.blf',
  'skill.kar',
  'skill.kdu',
  'skill.ken',
  'skill.kge',
  'skill.khi',
  'skill.klo',
  'skill.kna',
  'skill.kno',
  'skill.kpl',
  'skill.kre',
  'skill.per',
  'skill.sur',
  'attack.melee',
  'damage.melee',
  'attack.ranged',
  'damage.ranged',
  'skill.sen',
] as const;
/** Each feature's Modifiers, exactly as the importer emits them. */
const featureModifiers = {
  [keys.bravery]: [
    modifier(
      ['save.will', 'untyped', 'floor((@classLevel.fighter + 2) / 4)'],
      'fear',
    ),
  ],
  [keys.trapSense]: [
    modifier(['save.ref', 'untyped', trapSenseFormula], { local: 'vs. traps' }),
    modifier(['ac', 'dodge', trapSenseFormula], { local: 'vs. traps' }),
  ],
  [keys.poisonResistance]: [
    modifier(
      [
        'saves',
        'untyped',
        'min(6, floor((max(@classLevel.alchemist, @classLevel.investigator) + 1) / 3) * 2)',
      ],
      'poison',
    ),
  ],
  [keys.studiedTarget]: studiedTargets.map((target) =>
    modifier([target, 'untyped', 'floor(@classLevel.slayer / 5) + 1'], studied),
  ),
  [keys.inspireCourage]: [
    modifier(['saves', 'morale', courageFormula], courageSaves),
    modifier(['attack', 'competence', courageFormula], courage),
    modifier(['cmb', 'competence', courageFormula], courage),
    modifier(['damage', 'competence', courageFormula], courage),
  ],
  [keys.smiteEvil]: [
    modifier(['attack', 'untyped', 'max(0, @ability.cha.mod)'], smite),
    modifier(['cmb', 'untyped', 'max(0, @ability.cha.mod)'], smite),
    modifier(['damage', 'untyped', '@classLevel.paladin'], smite),
    modifier(['ac', 'deflection', 'max(0, @ability.cha.mod)'], smite),
  ],
};
const featureNames = {
  [keys.bravery]: 'Bravery',
  [keys.trapSense]: 'Trap Sense',
  [keys.poisonResistance]: 'Poison Resistance',
  [keys.studiedTarget]: 'Studied Target',
  [keys.inspireCourage]: 'Inspire Courage',
  [keys.smiteEvil]: 'Smite Evil',
};
type FeatureKey = keyof typeof featureModifiers;
/**
 * The Situational Notes the two class-situational-party records carry, as the
 * importer gives them (`scripts/catalog/reviewed-curation.json`): Smite
 * Evil's damage Note and each record's entry-level Note on spell and
 * special-ability rolls, in the record's Situation. The first test holds
 * them to the records.
 */
const smiteDamageNote =
  'If the target of smite evil is an outsider with the evil subtype, an evil-aligned dragon, or an undead creature, the bonus to damage on the first successful attack increases to 2 points of damage per level the paladin possesses. Regardless of the target, smite evil attacks automatically bypass any DR the creature might possess.';
const smiteSpellNote =
  'Smite evil’s bonus on attack rolls also applies to a spell or special ability that requires an attack roll against the target of the smite, unless the spell calls out that it doesn’t apply such modifiers (spiritual weapon, for instance, isn’t affected by feats and combat actions). Its bonus on damage rolls applies only to a spell or special ability that deals damage on a successful attack roll, on hit point damage only and only once per casting or use, rather than once per attack; it doesn’t apply on an area effect with the rare potential for extraneous attack rolls, like fireball (Core Rulebook FAQ). The sheet shows these bonuses on weapon attack routines and combat maneuver checks only.';
const courageSpellNote =
  'Inspire courage’s bonus on attack rolls also applies to a spell or special ability that requires an attack roll, unless the spell calls out that it doesn’t apply such modifiers (spiritual weapon, for instance, isn’t affected by feats and combat actions). Its bonus on weapon damage rolls applies only to a spell or special ability that deals damage on a successful attack roll, on hit point damage only and only once per casting or use, rather than once per attack; it doesn’t apply on an area effect with the rare potential for extraneous attack rolls, like fireball. Rays are treated as weapons, so the bonus applies to ray attack and damage rolls, and the same rule applies to weapon-like spells such as flame blade, mage’s sword and spiritual weapon (Core Rulebook FAQ). The sheet shows these bonuses on weapon attack routines and combat maneuver checks only.';
const featureNotes: Partial<Record<FeatureKey, unknown[]>> = {
  [keys.smiteEvil]: [
    { target: 'damage', situation: smite, text: smiteDamageNote },
    { situation: smite, text: smiteSpellNote },
  ],
  [keys.inspireCourage]: [{ situation: courage, text: courageSpellNote }],
};
const features = Object.entries(featureModifiers).map(
  ([externalKey, modifiers]) =>
    body({
      externalKey,
      name: featureNames[externalKey as FeatureKey],
      pack: 'class-abilities',
      detail: { kind: 'classFeature' },
      modifiers,
      situationalNotes: featureNotes[externalKey as FeatureKey],
    }),
);
/** A feature's schedule increments, as the importer gives them. */
const incrementKeys = (prefix: string, parent: string, levels: number[]) =>
  Object.fromEntries(
    levels.map((level) => [
      `everythingpath/${prefix}-${level}`,
      { level, parent },
    ]),
  );
const increments = {
  ...incrementKeys('fighter-bravery', keys.bravery, [6, 10, 14, 18]),
  ...incrementKeys(
    'alchemist-poison-resistance',
    keys.poisonResistance,
    [5, 8],
  ),
  ...incrementKeys(
    'slayer-studied-target',
    keys.studiedTarget,
    [5, 10, 15, 20],
  ),
  ...incrementKeys('bard-inspire-courage', keys.inspireCourage, [5, 11, 17]),
  ...incrementKeys(
    'paladin-smite-evil',
    keys.smiteEvil,
    [4, 7, 10, 13, 16, 19],
  ),
};
const incrementBodies = Object.entries(increments).map(
  ([externalKey, { level, parent }]) =>
    body({
      externalKey,
      name: `${featureNames[parent as FeatureKey]} ${level}`,
      pack: 'everythingpath-schedules',
      detail: {
        kind: 'classFeature',
        parentFeature: parent,
        part: `${level}:${parent}`,
      },
    }),
);
const listed = (prefix: string) =>
  Object.fromEntries(
    Object.entries(increments)
      .filter(([key]) => key.startsWith(`everythingpath/${prefix}-`))
      .map(([key, { level }]) => [key, level]),
  );

const alchemy = {
  type: 'prepared',
  spellKind: 'alchemy',
  casterLevelOffset: 0,
};
/** Each released class: its tag, the features it lists and its casting. */
const classes = {
  fighter: {
    name: 'Fighter',
    tag: 'fighter',
    features: { [keys.bravery]: 2, ...listed('fighter-bravery') },
  },
  rogue: { name: 'Rogue', tag: 'rogue', features: { [keys.trapSense]: 3 } },
  barbarian: {
    name: 'Barbarian',
    tag: 'barbarian',
    features: { [keys.trapSense]: 3 },
  },
  alchemist: {
    name: 'Alchemist',
    tag: 'alchemist',
    features: {
      [keys.poisonResistance]: 2,
      ...listed('alchemist-poison-resistance'),
    },
    casting: alchemy,
  },
  investigator: {
    name: 'Investigator',
    tag: 'investigator',
    features: {},
    casting: alchemy,
  },
  slayer: {
    name: 'Slayer',
    tag: 'slayer',
    features: { [keys.studiedTarget]: 1, ...listed('slayer-studied-target') },
  },
  bard: {
    name: 'Bard',
    tag: 'bard',
    features: {
      [keys.inspireCourage]: 1,
      ...listed('bard-inspire-courage'),
    },
  },
  paladin: {
    name: 'Paladin',
    tag: 'paladin',
    features: { [keys.smiteEvil]: 1, ...listed('paladin-smite-evil') },
  },
} satisfies Record<
  string,
  {
    name: string;
    tag: string;
    features: Record<string, number>;
    casting?: Record<string, unknown>;
  }
>;
const classBodies = Object.entries(classes).map(([className, value]) =>
  body({
    externalKey: keys[className as ClassName],
    name: value.name,
    pack: 'classes',
    detail: {
      kind: 'class',
      hitDie: 10,
      bab: 'full',
      saves: { fort: 'good', ref: 'poor', will: 'poor' },
      classSkills: [],
      tag: value.tag,
      classKind: 'base',
      skillRanksPerLevel: 2,
      featuresByLevel: Object.entries(value.features).map(
        ([externalKey, classLevel]) => ({ classLevel, externalKey }),
      ),
      picksByLevel: [],
      ...('casting' in value ? { casting: value.casting } : {}),
    },
  }),
);
const archetypeBody = body({
  externalKey: keys.archetype,
  name: 'Proof Shattering Archetype',
  pack: 'archetypes',
  detail: {
    kind: 'archetype',
    classKeys: [keys.fighter],
    replaces: [{ classLevel: 2, externalKey: keys.bravery, scope: 'whole' }],
    adds: [],
  },
});
/** An Archetype replacing a 1st-level feature whole, as one replacing Smite Evil or Inspire Courage is shaped. */
const replacing = ({
  externalKey,
  name,
  classKey,
  feature,
}: Record<'externalKey' | 'name' | 'classKey' | 'feature', string>) =>
  body({
    externalKey,
    name,
    pack: 'archetypes',
    detail: {
      kind: 'archetype',
      classKeys: [classKey],
      replaces: [{ classLevel: 1, externalKey: feature, scope: 'whole' }],
      adds: [],
    },
  });
const archetypeBodies = [
  archetypeBody,
  replacing({
    externalKey: keys.paladinArchetype,
    name: 'Proof Smiteless Archetype',
    classKey: keys.paladin,
    feature: keys.smiteEvil,
  }),
  replacing({
    externalKey: keys.bardArchetype,
    name: 'Proof Uninspiring Archetype',
    classKey: keys.bard,
    feature: keys.inspireCourage,
  }),
];
const weapon = (
  externalKey: string,
  name: string,
  profile: Record<string, unknown>,
) =>
  body({
    externalKey,
    name,
    pack: 'weapons-and-ammo',
    detail: {
      kind: 'item',
      consumable: false,
      price: 15,
      weight: 3,
      weapon: {
        proficiency: 'martial',
        threat: 20,
        mult: 2,
        finesse: false,
        monk: false,
        thrown: false,
        ...profile,
      },
    },
  });
const weaponBodies = [
  weapon(keys.sword, 'Proof Sword', {
    baseType: 'Longsword',
    groups: ['bladesHeavy'],
    handedness: 'oneHanded',
    attackType: 'melee',
    dice: '1d8',
    damageTypes: ['slashing'],
    strengthDamage: 'melee',
  }),
  weapon(keys.bow, 'Proof Bow', {
    baseType: 'Shortbow',
    groups: ['bows'],
    handedness: 'twoHanded',
    attackType: 'ranged',
    dice: '1d6',
    damageTypes: ['piercing'],
    rangeIncrement: 60,
    strengthDamage: 'bow',
    reload: 'free',
  }),
];
const bodies = [
  ...features,
  ...incrementBodies,
  ...classBodies,
  ...archetypeBodies,
  ...weaponBodies,
];

type Viewer = Awaited<ReturnType<typeof releaseFixture>>['owner'];
type Sheet = Awaited<ReturnType<typeof readSavedSheet>>;

const identity = (externalKey: string, name: string) => ({
  scope: 'global' as const,
  name,
  ruleIdentity: externalKey,
  modifiers: [],
  sources: [],
  stacksWithItself: false,
});
/** The stored identity a body starts from, before the release. */
function insertIdentity(
  ctx: MutationCtx,
  { externalKey, name, detail }: (typeof bodies)[number],
  id: (key: string) => Id<'catalogEntry'>,
) {
  switch (detail.kind) {
    case 'classFeature':
      return ctx.db.insert('catalogEntry', {
        ...identity(externalKey, name),
        detail: { kind: 'classFeature' },
      });
    case 'item':
      return ctx.db.insert('catalogEntry', {
        ...identity(externalKey, name),
        detail: { kind: 'item', consumable: false },
      });
    case 'archetype':
      return ctx.db.insert('catalogEntry', {
        ...identity(externalKey, name),
        detail: {
          kind: 'archetype',
          classEntryIds: (detail.classKeys as string[]).map(id),
          replaces: [],
          adds: [],
        },
      });
    default: {
      const tag = detail.tag as string;
      const casting =
        'casting' in detail ? findReviewedClassCasting(tag) : undefined;
      return ctx.db.insert('catalogEntry', {
        ...identity(externalKey, name),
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
          ...(casting ? { casting } : {}),
        },
      });
    }
  }
}

/**
 * The bodies through a prepared Catalog Release and the app's candidate
 * conversion, as `characterSheetFeatureGrants.integration.test.ts` installs
 * them: stored identity stubs (a caster's with its reviewed casting), then
 * each replaced by its release candidate.
 */
async function fixture() {
  const { t, owner, outsider, scope, create } = await releaseFixture(modules);
  await t.run((ctx) =>
    ctx.db.insert('user', {
      tokenIdentifier: 'test|member',
      orgIds: [{ orgId: 'org', role: 'member' }],
    }),
  );
  const member = t.withIdentity({ tokenIdentifier: 'test|member' });
  const ids = new Map<string, Id<'catalogEntry'>>();
  const id = (key: string) => {
    const found = ids.get(key);
    if (!found) throw new Error(`Missing ${key}`);
    return found;
  };
  await t.run(async (ctx) => {
    // The classes before the Archetype, which names the Fighter.
    const ordered = [...bodies].sort(
      (a, b) =>
        Number(a.detail.kind === 'archetype') -
        Number(b.detail.kind === 'archetype'),
    );
    for (const entry of ordered)
      ids.set(entry.externalKey, await insertIdentity(ctx, entry, id));
  });
  await installReleasedBodies(t, bodies, id);

  let characters = 0;
  /**
   * A Character whose Class Levels are these released classes in order, the
   * first replacing the initial Class Level, with every score 10 unless
   * Charisma is given.
   */
  async function character(levels: readonly ClassName[], charisma = 10) {
    characters += 1;
    const characterId =
      characters === 1
        ? scope.characterId
        : await create(`Situational ${characters}`);
    const own = { organizationId: 'org', characterId };
    const read = (viewer: Viewer = member) => readSavedSheet(viewer, own);
    const first = (await read(owner)).entries.find(
      (entry) => entry.kind === 'classLevel',
    );
    if (!first) throw new Error('Missing first Class Level');
    await member.mutation(api.characterSheet.editBaseScores, {
      ...own,
      scores: {
        strength: 10,
        dexterity: 10,
        constitution: 10,
        intelligence: 10,
        wisdom: 10,
        charisma,
      },
      operationId: 'scores',
    });
    let count = 0;
    const add = async (className: ClassName) => {
      count += 1;
      const classEntryId = id(keys[className]);
      if (count === 1)
        await member.mutation(api.characterSheet.editClassLevel, {
          ...own,
          entryId: first._id,
          classEntryId,
          operationId: 'first-level',
        });
      else
        await member.mutation(api.characterSheet.addClassLevel, {
          ...own,
          classEntryId,
          operationId: `level-${count}`,
        });
    };
    for (const className of levels) await add(className);
    return { scope: own, read, add };
  }
  return { t, owner, member, outsider, id, character };
}

type Statistic = Pick<ResolvedStatistic, 'total' | 'conditional'>;
type Calculated = ReturnType<typeof resolved> | Sheet['calculated'];
/** The totals the features' Modifiers reach. */
function totals(calculated: Calculated) {
  const { derivedStatistics: statistics } = calculated;
  return {
    fortitude: statistics.fortitude.total,
    reflex: statistics.reflex.total,
    will: statistics.will.total,
    ac: statistics.ac.total,
    touchAc: statistics.touchAc.total,
    flatFootedAc: statistics.flatFootedAc.total,
    cmd: statistics.cmd.total,
    cmb: statistics.cmb.total,
  };
}
function formulaWarnings(sheet: Sheet) {
  return sheet.calculated.warnings.filter(({ check }) =>
    ['unsupportedFormula', 'formulaDependency'].includes(check),
  );
}
const repeat = (className: ClassName, count: number) =>
  Array.from({ length: count }, () => className);

test('the proof’s features carry exactly the reviewed Situation outputs of the family’s listed parents', () => {
  const reviewed = reviewedLevelGrants.filter(({ situational }) => situational);
  expect(reviewed.map(({ key }) => key).sort()).toEqual(
    Object.keys(featureModifiers).sort(),
  );
  for (const { key, name, situational } of reviewed) {
    expect(featureModifiers[key as FeatureKey], name).toEqual(
      situational?.modifiers,
    );
    // Its Notes are its curation record's, each text, target and Situation
    // in order (none for a parent whose record has none).
    const record = reviewedCuration.records.find(
      (found) => found.kind === 'description' && found.externalKey === key,
    );
    expect(featureNotes[key as FeatureKey] ?? [], `${name} Notes`).toEqual(
      (record?.outputs ?? []).flatMap((output) => {
        if (output.kind !== 'note') return [];
        const { kind: _, ...note } = output;
        return [note];
      }),
    );
  }
});

test('Bravery on a released Fighter stays out of the Will total, is listed in fear, and applies there by level', async () => {
  const { character } = await fixture();
  const fighter = await character([]);
  const fear = { value: 0, bonusType: 'untyped', situation: 'fear' };
  // CRB p. 55: +1 at 2nd, and +1 more for every four levels beyond 2nd; the
  // increments add nothing of their own.
  const expected = new Map([
    [1, 0],
    [2, 1],
    [5, 1],
    [6, 2],
    [10, 3],
    [18, 5],
  ]);
  for (let level = 1; level <= 18; level += 1) {
    await fighter.add('fighter');
    const bonus = expected.get(level);
    if (bonus === undefined) continue;
    const sheet = await fighter.read();
    const { will } = sheet.calculated.derivedStatistics;
    expect(formulaWarnings(sheet), `level ${level}`).toEqual([]);
    expect(
      will.applied.some(({ source }) => source === keys.bravery),
      `level ${level}`,
    ).toBe(false);
    expect(conditionalOf(will, keys.bravery), `level ${level}`).toEqual(
      bonus ? [{ ...fear, value: bonus }] : [],
    );
    const base = totals(sheet.calculated);
    expect(totals(resolved(sheet, [])), `level ${level}`).toEqual(base);
    expect(totals(resolved(sheet, ['fear'])), `level ${level}`).toEqual({
      ...base,
      will: base.will + bonus,
    });
    expect(totals(resolved(sheet, ['poison'])), `level ${level}`).toEqual(base);
  }
});

test('Trap Sense sums a released Rogue and Barbarian once, on Reflex and dodge AC against traps: touch AC, never flat-footed AC', async () => {
  const { character } = await fixture();
  const rogue = await character(repeat('rogue', 3));
  const rogueSheet = await rogue.read();
  const vsTraps = (value: number, bonusType = 'untyped') => ({
    value,
    bonusType,
    situation: { local: 'vs. traps' },
  });
  const rogueStatistics = rogueSheet.calculated.derivedStatistics;
  // Rogue 3: the absent Barbarian and Investigator tags read 0.
  expect(conditionalOf(rogueStatistics.reflex, keys.trapSense)).toEqual([
    vsTraps(1),
  ]);
  const rogueBase = totals(rogueSheet.calculated);
  expect(
    totals(
      resolved(
        rogueSheet,
        localSituations(rogueStatistics.reflex, keys.trapSense, 'vs. traps'),
      ),
    ),
  ).toEqual({
    ...rogueBase,
    reflex: rogueBase.reflex + 1,
    ac: rogueBase.ac + 1,
    touchAc: rogueBase.touchAc + 1,
    cmd: rogueBase.cmd + 1,
  });

  for (const className of repeat('barbarian', 3)) await rogue.add(className);
  const sheet = await rogue.read();
  const statistics = sheet.calculated.derivedStatistics;
  expect(formulaWarnings(sheet)).toEqual([]);
  // "Bonuses gained from multiple classes stack": each class's Grant lists
  // the sum, floor(3 / 3) + floor(3 / 3).
  expect(conditionalOf(statistics.reflex, keys.trapSense)).toEqual([
    vsTraps(2),
    vsTraps(2),
  ]);
  for (const ac of ['ac', 'touchAc', 'cmd'] as const)
    expect(conditionalOf(statistics[ac], keys.trapSense), ac).toEqual([
      vsTraps(2, 'dodge'),
      vsTraps(2, 'dodge'),
    ]);
  expect(conditionalOf(statistics.flatFootedAc, keys.trapSense)).toEqual([]);
  for (const save of ['fortitude', 'will'] as const)
    expect(conditionalOf(statistics[save], keys.trapSense), save).toEqual([]);
  const base = totals(sheet.calculated);
  expect(
    statistics.reflex.applied.some(({ source }) => source === keys.trapSense),
  ).toBe(false);
  const grants = localSituations(
    statistics.reflex,
    keys.trapSense,
    'vs. traps',
  );
  expect(grants).toHaveLength(2);
  const againstTraps = {
    ...base,
    reflex: base.reflex + 2,
    ac: base.ac + 2,
    touchAc: base.touchAc + 2,
    cmd: base.cmd + 2,
  };
  // Either Grant's Situation, or both: one Source, so +2, never +4.
  expect(totals(resolved(sheet, grants.slice(0, 1)))).toEqual(againstTraps);
  expect(totals(resolved(sheet, grants.slice(1)))).toEqual(againstTraps);
  expect(totals(resolved(sheet, grants))).toEqual(againstTraps);
  // A local Situation named alike on another entry matches nothing.
  expect(
    totals(
      resolved(sheet, [{ local: 'vs. traps', sheetEntryId: 'another-entry' }]),
    ),
  ).toEqual(base);
});

test('Poison Resistance takes the higher of a released Alchemist and Investigator, capped at +6', async () => {
  const { character } = await fixture();
  const poison = (value: number) => ({
    value,
    bonusType: 'untyped',
    situation: 'poison',
  });
  // One Grant each: only the Alchemist lists the feature.
  const onSaves = async (sheet: Sheet, bonus: number, label: string) => {
    expect(formulaWarnings(sheet), label).toEqual([]);
    const { derivedStatistics: statistics } = sheet.calculated;
    for (const save of ['fortitude', 'reflex', 'will'] as const)
      expect(
        conditionalOf(statistics[save], keys.poisonResistance),
        `${label} ${save}`,
      ).toEqual([poison(bonus)]);
    const base = totals(sheet.calculated);
    expect(totals(resolved(sheet, ['poison'])), label).toEqual({
      ...base,
      fortitude: base.fortitude + bonus,
      reflex: base.reflex + bonus,
      will: base.will + bonus,
    });
  };
  const alchemist = await character(repeat('alchemist', 5));
  // APG p. 31: +4 at 5th.
  await onSaves(await alchemist.read(), 4, 'Alchemist 5');
  // Alchemist 5 / Investigator 3: max(5, 3) gives +4; the sum, 8, would give +6.
  for (const className of repeat('investigator', 3))
    await alchemist.add(className);
  await onSaves(await alchemist.read(), 4, 'Alchemist 5 / Investigator 3');
  // Alchemist 8: +6; Alchemist 20 stays +6 (the formula alone would give +14).
  const capped = await character(repeat('alchemist', 8));
  await onSaves(await capped.read(), 6, 'Alchemist 8');
  for (const className of repeat('alchemist', 12)) await capped.add(className);
  await onSaves(await capped.read(), 6, 'Alchemist 20');
});

/** One weapon's first single-attack line. */
function line(calculated: Calculated, weaponEntryId: string) {
  const found = calculated.attackRoutines.find(
    (routine) => routine.weaponEntryId === weaponEntryId,
  )?.single[0];
  if (!found) throw new Error(`Missing a routine for ${weaponEntryId}`);
  return found;
}
const studiedSkills = studiedTargets.filter((target) =>
  target.startsWith('skill.'),
);

test('Studied Target on a released Slayer reaches every listed skill and the melee and ranged routine lines against the studied target, with a non-zero slayer value', async () => {
  const { character, member, id } = await fixture();
  const slayer = await character(['slayer']);
  const select = (key: string) =>
    member.mutation(api.characterSheet.selectEntry, {
      ...slayer.scope,
      catalogEntryId: id(key),
      operationId: `select-${key}`,
    });
  const sword = await select(keys.sword);
  const bow = await select(keys.bow);
  const skills = (calculated: Calculated) =>
    Object.fromEntries(
      studiedSkills.map((target) => [
        target,
        calculated.breakdowns[target].total,
      ]),
    );
  const lines = (calculated: Calculated) => ({
    swordAttack: line(calculated, sword).attackBonus.total,
    swordDamage: line(calculated, sword).damageBonus.total,
    bowAttack: line(calculated, bow).attackBonus.total,
    bowDamage: line(calculated, bow).damageBonus.total,
  });
  const plus = (values: Record<string, number>, bonus: number) =>
    Object.fromEntries(
      Object.entries(values).map(([key, value]) => [key, value + bonus]),
    );
  const check = async (bonus: number, label: string) => {
    const sheet = await slayer.read();
    const { breakdowns } = sheet.calculated;
    expect(formulaWarnings(sheet), label).toEqual([]);
    const listed = [{ value: bonus, bonusType: 'untyped', situation: studied }];
    // Bluff, every Knowledge, Perception, Sense Motive and Survival, and
    // melee and ranged attack and damage, each listed once.
    for (const target of studiedTargets)
      expect(
        conditionalOf(breakdowns[target], keys.studiedTarget),
        `${label} ${target}`,
      ).toEqual(listed);
    for (const weapon of [sword, bow]) {
      expect(
        conditionalOf(
          line(sheet.calculated, weapon).attackBonus,
          keys.studiedTarget,
        ),
        label,
      ).toEqual(listed);
      expect(
        conditionalOf(
          line(sheet.calculated, weapon).damageBonus,
          keys.studiedTarget,
        ),
        label,
      ).toEqual(listed);
    }
    const situations = localSituations(
      breakdowns['skill.per'],
      keys.studiedTarget,
      studied.local,
    );
    expect(situations, label).toHaveLength(1);
    // Out of every total and line; against the studied target, +bonus on
    // each skill and line, and nothing else changes.
    const ordinary = resolved(sheet, []);
    expect(skills(ordinary), label).toEqual(skills(sheet.calculated));
    expect(lines(ordinary), label).toEqual(lines(sheet.calculated));
    const against = resolved(sheet, situations);
    expect(skills(against), label).toEqual(
      plus(skills(sheet.calculated), bonus),
    );
    expect(lines(against), label).toEqual(plus(lines(sheet.calculated), bonus));
    expect(totals(against), label).toEqual(totals(sheet.calculated));
    expect(
      against.breakdowns['skill.dip'].total,
      `${label} Diplomacy is not listed`,
    ).toBe(sheet.calculated.breakdowns['skill.dip'].total);
  };
  // ACG p. 53: +1 at 1st, +1 more at 5th.
  await check(1, 'Slayer 1');
  for (const className of repeat('slayer', 4)) await slayer.add(className);
  await check(2, 'Slayer 5');
});

test('Inspire Courage on a released Bard stays out of every total and line, is listed in its two local Situations, and applies there by Bard level on saves, attack, combat maneuver checks and damage, the increments adding nothing', async () => {
  const { character, member, id } = await fixture();
  const bard = await character(['bard']);
  const sword = await member.mutation(api.characterSheet.selectEntry, {
    ...bard.scope,
    catalogEntryId: id(keys.sword),
    operationId: 'select-sword',
  });
  // CRB p. 37: +1, increasing by +1 at 5th and every six bard levels
  // thereafter, to a maximum of +4 at 17th.
  const expected = new Map([
    [1, 1],
    [4, 1],
    [5, 2],
    [10, 2],
    [11, 3],
    [16, 3],
    [17, 4],
    [20, 4],
  ]);
  const swordLine = (calculated: Calculated) => ({
    attack: line(calculated, sword).attackBonus.total,
    damage: line(calculated, sword).damageBonus.total,
  });
  for (let level = 1; level <= 20; level += 1) {
    if (level > 1) await bard.add('bard');
    const bonus = expected.get(level);
    if (bonus === undefined) continue;
    // The ordinary CMB, which inspire courage never moves: base attack bonus
    // plus Strength 10 (+0), CRB p. 199; every class here is shaped with a
    // full base attack bonus, so it is the level.
    const cmb = level;
    const label = `Bard ${level}`;
    const sheet = await bard.read();
    const { derivedStatistics: statistics, breakdowns } = sheet.calculated;
    expect(formulaWarnings(sheet), label).toEqual([]);
    // Morale on every save against charm and fear; competence on attack,
    // combat maneuver checks (attack rolls, CRB p. 199) and weapon damage;
    // one line each, whatever increments the level lists.
    for (const save of ['fortitude', 'reflex', 'will'] as const)
      expect(
        conditionalOf(statistics[save], keys.inspireCourage),
        `${label} ${save}`,
      ).toEqual([
        { value: bonus, bonusType: 'morale', situation: courageSaves },
      ]);
    const competence = [
      { value: bonus, bonusType: 'competence', situation: courage },
    ];
    for (const target of [
      'attack.melee',
      'attack.ranged',
      'damage.melee',
      'damage.ranged',
    ] as const)
      expect(
        conditionalOf(breakdowns[target], keys.inspireCourage),
        `${label} ${target}`,
      ).toEqual(competence);
    expect(
      conditionalOf(statistics.cmb, keys.inspireCourage),
      `${label} cmb`,
    ).toEqual(competence);
    for (const part of ['attackBonus', 'damageBonus'] as const)
      expect(
        conditionalOf(line(sheet.calculated, sword)[part], keys.inspireCourage),
        `${label} ${part}`,
      ).toEqual(competence);
    for (const target of ['ac', 'touchAc', 'flatFootedAc', 'cmd'] as const)
      expect(
        conditionalOf(statistics[target], keys.inspireCourage),
        `${label} ${target}`,
      ).toEqual([]);
    const base = totals(sheet.calculated);
    const ordinary = swordLine(sheet.calculated);
    expect(base.cmb, `${label} ordinary CMB`).toBe(cmb);
    expect(totals(resolved(sheet, [])), label).toEqual(base);
    expect(swordLine(resolved(sheet, [])), label).toEqual(ordinary);
    const affected = localSituations(
      breakdowns['attack.melee'],
      keys.inspireCourage,
      courage.local,
    );
    const againstCharm = localSituations(
      statistics.will,
      keys.inspireCourage,
      courageSaves.local,
    );
    expect(affected, label).toHaveLength(1);
    expect(againstCharm, label).toHaveLength(1);
    // Affected: +bonus on the sword's attack and damage and on CMB, no save
    // moves.
    const inspired = resolved(sheet, affected);
    expect(swordLine(inspired), label).toEqual({
      attack: ordinary.attack + bonus,
      damage: ordinary.damage + bonus,
    });
    expect(totals(inspired), label).toEqual({ ...base, cmb: cmb + bonus });
    // Against charm and fear too: +bonus on every save.
    const both = resolved(sheet, [...affected, ...againstCharm]);
    expect(totals(both), label).toEqual({
      ...base,
      cmb: cmb + bonus,
      fortitude: base.fortitude + bonus,
      reflex: base.reflex + bonus,
      will: base.will + bonus,
    });
    expect(swordLine(both), label).toEqual(swordLine(inspired));
  }
});

test('Smite Evil on a released Paladin lists Charisma (if any) on attack, combat maneuver checks and deflection AC and the paladin level on damage against its target, out of every total and line, each bonus once', async () => {
  const { character, member, id } = await fixture();
  const check = async (
    charisma: number,
    paladinLevels: number,
    {
      attack,
      damage,
      deflection,
    }: Record<'attack' | 'damage' | 'deflection', number>,
  ) => {
    const label = `Paladin ${paladinLevels}, Charisma ${charisma}`;
    const paladin = await character(repeat('paladin', paladinLevels), charisma);
    const sword = await member.mutation(api.characterSheet.selectEntry, {
      ...paladin.scope,
      catalogEntryId: id(keys.sword),
      operationId: 'select-sword',
    });
    const sheet = await paladin.read();
    const { derivedStatistics: statistics, breakdowns } = sheet.calculated;
    expect(formulaWarnings(sheet), label).toEqual([]);
    const listed = (value: number, bonusType: string) => [
      { value, bonusType, situation: smite },
    ];
    for (const target of ['attack.melee', 'attack.ranged'] as const)
      expect(
        conditionalOf(breakdowns[target], keys.smiteEvil),
        `${label} ${target}`,
      ).toEqual(listed(attack, 'untyped'));
    for (const target of ['damage.melee', 'damage.ranged'] as const)
      expect(
        conditionalOf(breakdowns[target], keys.smiteEvil),
        `${label} ${target}`,
      ).toEqual(listed(damage, 'untyped'));
    // Combat maneuver checks are attack rolls (CRB p. 199).
    expect(
      conditionalOf(statistics.cmb, keys.smiteEvil),
      `${label} cmb`,
    ).toEqual(listed(attack, 'untyped'));
    // Deflection reaches touch and flat-footed AC and CMD as well.
    for (const target of [
      'ac',
      'touchAc',
      'flatFootedAc',
      'cmd',
      'flatFootedCmd',
    ] as const)
      expect(
        conditionalOf(statistics[target], keys.smiteEvil),
        `${label} ${target}`,
      ).toEqual(listed(deflection, 'deflection'));
    for (const save of ['fortitude', 'reflex', 'will'] as const)
      expect(
        conditionalOf(statistics[save], keys.smiteEvil),
        `${label} ${save}`,
      ).toEqual([]);
    const swordLine = (calculated: Calculated) => ({
      attack: line(calculated, sword).attackBonus.total,
      damage: line(calculated, sword).damageBonus.total,
    });
    const base = totals(sheet.calculated);
    const ordinary = swordLine(sheet.calculated);
    // The ordinary CMB: the Paladin's full base attack bonus, one per level
    // (CRB p. 61), plus Strength 10 (+0), CRB p. 199.
    expect(base.cmb, `${label} ordinary CMB`).toBe(paladinLevels);
    expect(totals(resolved(sheet, [])), label).toEqual(base);
    expect(swordLine(resolved(sheet, [])), label).toEqual(ordinary);
    const situations = localSituations(
      breakdowns['attack.melee'],
      keys.smiteEvil,
      smite.local,
    );
    expect(situations, label).toHaveLength(1);
    const against = resolved(sheet, situations);
    expect(totals(against), label).toEqual({
      ...base,
      ac: base.ac + deflection,
      touchAc: base.touchAc + deflection,
      flatFootedAc: base.flatFootedAc + deflection,
      cmd: base.cmd + deflection,
      cmb: base.cmb + attack,
    });
    expect(swordLine(against), label).toEqual({
      attack: ordinary.attack + attack,
      damage: ordinary.damage + damage,
    });
    return { sheet, sword };
  };
  // CRB p. 60: Charisma 14 (+2) on attack and as deflection AC; the paladin
  // level on damage.
  await check(14, 1, { attack: 2, damage: 1, deflection: 2 });
  const { sheet, sword } = await check(14, 4, {
    attack: 2,
    damage: 4,
    deflection: 2,
  });
  // "(if any)": Charisma 8 (-1) adds nothing, a +0 line and never a negative
  // one; the level still does.
  await check(8, 1, { attack: 0, damage: 1, deflection: 0 });
  // The Paladin 4 with Charisma 14, every conditional row its sheet lists:
  // each bonus once on each statistic and routine line, CMB's +2 apart from
  // the attack lines' (CRB pp. 60 and 199).
  const rows = (statistic: Statistic) =>
    statistic.conditional.map(({ source, value, bonusType, condition }) => ({
      source,
      value,
      bonusType,
      situation: condition?.situation,
    }));
  const { derivedStatistics: statistics } = sheet.calculated;
  const swordParts = line(sheet.calculated, sword);
  const whole = Object.fromEntries(
    Object.entries({
      ...statistics,
      'sword attack': swordParts.attackBonus,
      'sword damage': swordParts.damageBonus,
    })
      .map(([name, statistic]) => [name, rows(statistic)] as const)
      .filter(([, listed]) => listed.length > 0),
  );
  const smiteRow = (value: number, bonusType: string) => [
    { source: keys.smiteEvil, value, bonusType, situation: smite },
  ];
  expect(whole).toEqual({
    ac: smiteRow(2, 'deflection'),
    touchAc: smiteRow(2, 'deflection'),
    flatFootedAc: smiteRow(2, 'deflection'),
    cmd: smiteRow(2, 'deflection'),
    flatFootedCmd: smiteRow(2, 'deflection'),
    cmb: smiteRow(2, 'untyped'),
    'sword attack': smiteRow(2, 'untyped'),
    'sword damage': smiteRow(4, 'untyped'),
  });
});

test('Smite Evil and Inspire Courage, their lines and their Notes, go while their recorded Grant is dormant (sourceMissing) or replaced and return with it', async () => {
  const { character, member, id } = await fixture();
  const sheet = await character(['fighter', 'paladin', 'bard'], 14);
  // A member's Note records each Grant, so it is kept while dormant.
  const grants = [
    [keys.paladin, keys.smiteEvil],
    [keys.bard, keys.inspireCourage],
  ] as const;
  for (const [source, entry] of grants)
    await member.mutation(api.characterSheet.editGrantState, {
      ...sheet.scope,
      grantKey: { source, classLevel: 1, entry },
      state: { notes: 'Table note' },
      operationId: `note-${entry}`,
    });
  const grant = async (feature: string) => {
    const row = (await sheet.read()).calculated.resolvedEntries.find(
      ({ entry }) =>
        entry.kind === 'classFeature' && entry.catalogEntryId === id(feature),
    );
    return {
      counting: row?.counting ?? false,
      dormant: row?.dormant ?? null,
      reason: row?.reason?.kind ?? null,
    };
  };
  const counting = { counting: true, dormant: false, reason: null };
  const dormant = { counting: false, dormant: true, reason: 'sourceMissing' };
  for (const [, entry] of grants) expect(await grant(entry)).toEqual(counting);
  // Every statistic and attack and damage breakdown each feature is listed
  // on, with its value.
  const shown = async () => {
    const { derivedStatistics, breakdowns } = (await sheet.read()).calculated;
    const statistics: Record<string, Statistic> = {
      ...derivedStatistics,
      'attack.melee': breakdowns['attack.melee'],
      'attack.ranged': breakdowns['attack.ranged'],
      'damage.melee': breakdowns['damage.melee'],
      'damage.ranged': breakdowns['damage.ranged'],
    };
    const listed = (key: FeatureKey) =>
      Object.fromEntries(
        Object.entries(statistics).flatMap(([name, statistic]) =>
          conditionalOf(statistic, key).map(({ value }) => [name, value]),
        ),
      );
    return {
      smite: listed(keys.smiteEvil),
      courage: listed(keys.inspireCourage),
    };
  };
  // Charisma 14, Paladin 1 and Bard 1 (CRB pp. 37, 60 and 199).
  const granted = {
    smite: {
      ac: 2,
      touchAc: 2,
      flatFootedAc: 2,
      cmd: 2,
      flatFootedCmd: 2,
      cmb: 2,
      'attack.melee': 2,
      'attack.ranged': 2,
      'damage.melee': 1,
      'damage.ranged': 1,
    },
    courage: {
      fortitude: 1,
      reflex: 1,
      will: 1,
      cmb: 1,
      'attack.melee': 1,
      'attack.ranged': 1,
      'damage.melee': 1,
      'damage.ranged': 1,
    },
  };
  expect(await shown()).toEqual(granted);
  // Each feature's Notes where the sheet shows them (its entry-level Notes
  // and the Notes on the attack and damage breakdowns), on the saved read
  // and in each feature's local Situation, which leaves none of them
  // excluded.
  const notesIn = (calculated: Calculated) => {
    const placed = [
      ...calculated.entryNotes.map((note) => ['entry', note] as const),
      ...Object.entries(calculated.breakdowns).flatMap(([where, statistic]) =>
        (statistic.notes ?? []).map((note) => [where, note] as const),
      ),
    ];
    const of = (key: FeatureKey) =>
      placed
        .filter(([, note]) => note.source === key)
        .map(([where, { text, excluded }]) => ({
          where,
          text,
          excluded: excluded ?? false,
        }));
    return { smite: of(keys.smiteEvil), courage: of(keys.inspireCourage) };
  };
  const noted = async () => {
    const saved = await sheet.read();
    const melee = saved.calculated.breakdowns['attack.melee'];
    const requests = [
      [smite.local, localSituations(melee, keys.smiteEvil, smite.local)],
      [
        courage.local,
        localSituations(melee, keys.inspireCourage, courage.local),
      ],
    ] as const;
    return {
      saved: notesIn(saved.calculated),
      requested: requests.flatMap(([name, found]) => found.map(() => name)),
      inSituation: notesIn(
        resolved(
          saved,
          requests.flatMap(([, found]) => found),
        ),
      ),
    };
  };
  const shownNotes = {
    smite: [
      { where: 'entry', text: smiteSpellNote, excluded: false },
      { where: 'damage.melee', text: smiteDamageNote, excluded: false },
      { where: 'damage.ranged', text: smiteDamageNote, excluded: false },
    ],
    courage: [{ where: 'entry', text: courageSpellNote, excluded: false }],
  };
  const notesWith = (notes: Partial<typeof shownNotes>) => ({
    saved: { ...shownNotes, ...notes },
    requested: [
      ...('smite' in notes ? [] : [smite.local]),
      ...('courage' in notes ? [] : [courage.local]),
    ],
    inSituation: { ...shownNotes, ...notes },
  });
  expect(await noted()).toEqual(notesWith({}));
  const level = async (index: number) => {
    const found = (await sheet.read()).entries.filter(
      (entry) => entry.kind === 'classLevel',
    )[index];
    if (!found) throw new Error(`Missing Class Level ${index}`);
    return found._id;
  };
  // The Paladin level goes: Smite Evil's Grant is dormant; it returns.
  await member.mutation(api.characterSheet.deleteClassLevel, {
    ...sheet.scope,
    entryId: await level(1),
    operationId: 'delete-paladin',
  });
  expect(await grant(keys.smiteEvil)).toEqual(dormant);
  expect(await shown()).toEqual({ ...granted, smite: {} });
  expect(await noted()).toEqual(notesWith({ smite: [] }));
  await sheet.add('paladin');
  expect(await grant(keys.smiteEvil)).toEqual(counting);
  expect(await shown()).toEqual(granted);
  expect(await noted()).toEqual(notesWith({}));
  // The Bard level goes: Inspire Courage's Grant is dormant; it returns.
  await member.mutation(api.characterSheet.deleteClassLevel, {
    ...sheet.scope,
    entryId: await level(1),
    operationId: 'delete-bard',
  });
  expect(await grant(keys.inspireCourage)).toEqual(dormant);
  expect(await shown()).toEqual({ ...granted, courage: {} });
  expect(await noted()).toEqual(notesWith({ courage: [] }));
  await sheet.add('bard');
  expect(await grant(keys.inspireCourage)).toEqual(counting);
  expect(await shown()).toEqual(granted);
  expect(await noted()).toEqual(notesWith({}));
  // An Archetype replacing each whole removes it, and returns it unselected.
  for (const [classKey, archetype, gone] of [
    [keys.paladin, keys.paladinArchetype, 'smite'],
    [keys.bard, keys.bardArchetype, 'courage'],
  ] as const) {
    const select = (selected: boolean) =>
      member.mutation(api.characterSheet.setArchetypeSelected, {
        ...sheet.scope,
        classEntryId: id(classKey),
        catalogEntryId: id(archetype),
        selected,
        operationId: `${archetype}-${String(selected)}`,
      });
    await select(true);
    expect(await shown()).toEqual({ ...granted, [gone]: {} });
    expect(await noted()).toEqual(notesWith({ [gone]: [] }));
    await select(false);
    expect(await shown()).toEqual(granted);
    expect(await noted()).toEqual(notesWith({}));
  }
});

test('deleting the granting Class Level makes Bravery dormant and removes its contribution, an Archetype replacing it removes it too, and only members read it', async () => {
  const { character, member, owner, outsider, id } = await fixture();
  const fighter = await character(['fighter', 'fighter']);
  const bravery = async (viewer?: Viewer) => {
    const sheet = await fighter.read(viewer);
    const row = sheet.calculated.resolvedEntries.find(
      ({ entry }) =>
        entry.kind === 'classFeature' &&
        entry.catalogEntryId === id(keys.bravery),
    );
    const { will } = sheet.calculated.derivedStatistics;
    return {
      counting: row?.counting ?? false,
      dormant: row?.dormant ?? null,
      reason: row?.reason?.kind ?? null,
      listed: conditionalOf(will, keys.bravery).map(({ value }) => value),
      inFear: totals(resolved(sheet, ['fear'])).will - will.total,
    };
  };
  // A member's note records the Grant, so it is kept while dormant.
  await member.mutation(api.characterSheet.editGrantState, {
    ...fighter.scope,
    grantKey: { source: keys.fighter, classLevel: 2, entry: keys.bravery },
    state: { notes: 'Table note' },
    operationId: 'grant-note',
  });
  const granted = {
    counting: true,
    dormant: false,
    reason: null,
    listed: [1],
    inFear: 1,
  };
  expect(await bravery()).toEqual(granted);
  // Another member's read and the owner's match.
  expect(await bravery(owner)).toEqual(granted);

  const second = (await fighter.read()).entries.filter(
    (entry) => entry.kind === 'classLevel',
  )[1];
  if (!second) throw new Error('Missing second Class Level');
  await member.mutation(api.characterSheet.deleteClassLevel, {
    ...fighter.scope,
    entryId: second._id,
    operationId: 'delete-level',
  });
  expect(await bravery()).toEqual({
    counting: false,
    dormant: true,
    reason: 'sourceMissing',
    listed: [],
    inFear: 0,
  });
  await fighter.add('fighter');
  expect(await bravery()).toEqual(granted);

  const archetype = (selected: boolean) =>
    member.mutation(api.characterSheet.setArchetypeSelected, {
      ...fighter.scope,
      classEntryId: id(keys.fighter),
      catalogEntryId: id(keys.archetype),
      selected,
      operationId: `archetype-${String(selected)}`,
    });
  await archetype(true);
  expect(await bravery()).toEqual({
    counting: false,
    dormant: true,
    reason: 'replaced',
    listed: [],
    inFear: 0,
  });
  await archetype(false);
  expect(await bravery()).toEqual(granted);

  await expect(
    outsider.query(api.characterSheet.read, fighter.scope),
  ).rejects.toThrow('You do not have access to this org');
  await expect(
    outsider.mutation(api.characterSheet.setArchetypeSelected, {
      ...fighter.scope,
      classEntryId: id(keys.fighter),
      catalogEntryId: id(keys.archetype),
      selected: true,
      operationId: 'outsider-archetype',
    }),
  ).rejects.toThrow('You do not have access to this org');
});
