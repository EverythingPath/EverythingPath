// @vitest-environment node
// party-importer-gaps (PRD #251): Bardic Knowledge's ten Knowledge changes
// read `@class.level`, which cannot map on a body that lists two classes and
// has no `system.class`, so they imported as unsupported. Ten drafted change
// replacements (scripts/catalog/reviewed-change-replacements.ts) read both
// granting classes' levels and take the higher. The Core Rulebook (p. 35,
// PRD coreRulebook/classes/bard.html:410): "A bard adds half his class level
// (minimum 1) on all Knowledge skill checks"; the Advanced Class Guide
// (p. 50, PRD advancedClassGuide/classes/skald.html:442) gives the skald the
// same. Every record is the pinned one, from the shared store; the classes
// are the imported Bard and Skald, whose tags the formula reads.
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { mapEntry, type PreviewEntry } from '../../scripts/catalog/map';
import { upstreamRecord } from '../../scripts/catalog/records';
import {
  reviewedChangeReplacements,
  type ReviewedChangeReplacement,
} from '../../scripts/catalog/reviewed-change-replacements';
import {
  abilityKeys,
  abilityTargets,
  calculateCharacterSheet,
  type CharacterSheetCatalogEntry,
  type SheetEntry,
} from '../../src/lib/character-sheet';
import { readPinned } from './pinned-sources';

const bardicKnowledgeKey = 'pf1/Pb9pxYrx6tS87euP';
const knowledgeSkills = [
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
] as const;

const pinned = {
  bardicKnowledge: [
    'class-abilities/bardic-knowledge.Pb9pxYrx6tS87euP.yaml',
    'classFeature',
  ],
  bard: ['classes/bard.6GjOjO6r3R06fLwE.yaml', 'class'],
  skald: ['classes/skald.G2SqFdNKFxbujzbH.yaml', 'class'],
} as const;
type Name = keyof typeof pinned;
const records = Object.fromEntries(
  await Promise.all(
    (Object.entries(pinned) as [Name, (typeof pinned)[Name]][]).map(
      async ([name, [file]]) => {
        const path = `packs/${file}`;
        return [
          name,
          {
            path,
            record: upstreamRecord.parse(parse(await readPinned('pf1', path))),
          },
        ] as const;
      },
    ),
  ),
) as Record<
  Name,
  { path: string; record: ReturnType<typeof upstreamRecord.parse> }
>;

/** The importer's entry for a pinned record, with these replacement rows. */
function imported(
  name: Name,
  changeReplacements: readonly ReviewedChangeReplacement[] = reviewedChangeReplacements,
  unreviewed = new Set<string>(),
): PreviewEntry {
  const [file, kind] = pinned[name];
  const { path, record } = records[name];
  return mapEntry({
    source: { repo: 'pf1', pack: file.split('/')[0] ?? '', path, record },
    kind,
    resolveKey: (key) => key,
    lookup: new Map(),
    spellClassTags: new Set(),
    changeReplacements,
    unreviewed,
  });
}

const formula = 'max(1, floor(max(@classLevel.bard, @classLevel.skald) / 2))';

describe('the importer', () => {
  it('gives Bardic Knowledge an untyped Modifier on each of the ten Knowledge skills, reading both classes, and marks it unreviewed', () => {
    const unreviewed = new Set<string>();
    const entry = imported(
      'bardicKnowledge',
      reviewedChangeReplacements,
      unreviewed,
    );
    expect(entry.modifiers).toEqual(
      knowledgeSkills.map((target) => ({
        target,
        bonusType: 'untyped',
        value: { formula },
      })),
    );
    expect(
      entry.unsupported.filter(({ field }) => field === 'changes'),
    ).toEqual([]);
    expect([...unreviewed]).toEqual([bardicKnowledgeKey]);
    expect(
      reviewedChangeReplacements.filter(
        ({ externalKey }) => externalKey === bardicKnowledgeKey,
      ),
    ).toEqual(
      knowledgeSkills.map((target) =>
        expect.objectContaining({
          change: {
            target,
            formula: 'max(1, floor(@class.level / 2))',
            type: 'untyped',
          },
          formula,
          status: 'drafted',
        }),
      ),
    );
  });

  it('without the rows, the ten changes import as nothing', () => {
    const entry = imported('bardicKnowledge', []);
    expect(entry.modifiers).toEqual([]);
    expect(
      entry.unsupported.filter(({ field }) => field === 'changes'),
    ).toHaveLength(10);
  });
});

const toCatalog = (entry: PreviewEntry): CharacterSheetCatalogEntry =>
  ({
    _id: entry.externalKey,
    ruleIdentity: entry.externalKey,
    name: entry.name,
    modifiers: entry.modifiers,
    detail: entry.detail,
  }) as CharacterSheetCatalogEntry;

/**
 * Bardic Knowledge's part of each Knowledge skill on a sheet of these class
 * levels, in order, with the feature as a class feature row.
 */
function bardicKnowledgeOn(
  levels: readonly (readonly ['bard' | 'skald', number])[],
) {
  const classes = { bard: imported('bard'), skald: imported('skald') };
  let position = 0;
  const classLevels = levels.flatMap(([name, count]) =>
    Array.from({ length: count }, (): SheetEntry => {
      position += 1;
      return {
        _id: `${name}-${position}`,
        kind: 'classLevel',
        active: true,
        state: {
          kind: 'classLevel',
          classEntryId: classes[name].externalKey,
          position,
          hpGained: 6,
        },
      } as SheetEntry;
    }),
  );
  const sheet = calculateCharacterSheet({
    characterKind: 'pc',
    entries: [
      {
        _id: 'base-row',
        kind: 'base',
        active: true,
        catalogEntryId: 'base',
        state: { kind: 'base' },
      },
      ...classLevels,
      {
        _id: 'bardic-knowledge-row',
        kind: 'classFeature',
        active: true,
        catalogEntryId: bardicKnowledgeKey,
        state: { kind: 'classFeature' },
      } as SheetEntry,
    ],
    catalogEntries: [
      {
        _id: 'base',
        ruleIdentity: 'base',
        modifiers: abilityKeys.map((key) => ({
          target: abilityTargets[key],
          bonusType: 'base',
          value: 10,
        })),
      },
      toCatalog(classes.bard),
      toCatalog(classes.skald),
      toCatalog(imported('bardicKnowledge')),
    ] as CharacterSheetCatalogEntry[],
  });
  return knowledgeSkills.map(
    (skill) =>
      sheet.breakdowns[skill].applied.find(
        ({ source }) => source === bardicKnowledgeKey,
      )?.value,
  );
}

describe('the sheet', () => {
  // CRB p. 35: half the bard level, minimum 1: Bard 1 → 1 (the minimum),
  // 2 → 1, 3 → 1 (floor 1.5), 4 → 2, 20 → 10.
  it.each([
    [1, 1],
    [2, 1],
    [3, 1],
    [4, 2],
    [20, 10],
  ])('a Bard %i adds +%i on every Knowledge skill', (level, bonus) => {
    expect(bardicKnowledgeOn([['bard', level]])).toEqual(
      knowledgeSkills.map(() => bonus),
    );
  });

  // ACG p. 50: a Skald 4 adds 1/2 of 4 = 2. The Skald is not released in
  // campaign-mvp-v1 (a remainder key of batch 592); the formula reads its tag.
  it('a Skald 4 adds +2 on every Knowledge skill', () => {
    expect(bardicKnowledgeOn([['skald', 4]])).toEqual(
      knowledgeSkills.map(() => 2),
    );
  });

  // The higher class, not the sum (root ruling): Bard 4 gives 2, Skald 2
  // gives 1, so +2, not +3.
  it('a Bard 4 / Skald 2 adds +2, the higher class’s, not +3', () => {
    expect(
      bardicKnowledgeOn([
        ['bard', 4],
        ['skald', 2],
      ]),
    ).toEqual(knowledgeSkills.map(() => 2));
  });
});
