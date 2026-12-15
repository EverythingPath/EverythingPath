/// <reference types="vite/client" />
// @vitest-environment edge-runtime

// The class switch preview (PRD #251, kind-choices-classes) against the real
// switch write: on one fixture each case builds the Rules panel's preview from
// the sheet read and the `byKind`/`byIds` answers, then switches the
// Character's first class level with `switchClassVersion` and reads the
// sheet again. The preview's target is the sheet load's own projection
// (`projectHeldCatalog`), so what it lists dormant and its Reflex are the
// write's. A Monk of two levels with a note on Evasion switches to the
// Unchained Monk; another Character's Customize copies the target's Evasion
// for the campaign, adding +2 Reflex.

import { afterEach, expect, test, vi } from 'vitest';
import {
  buildClassSwitchPreview,
  classSwitchFeatureIds,
} from '../src/components/character-sheet/class-choices-view-model';
import type { CatalogChoicesByIdsState } from '../src/components/character-sheet/use-catalog-choices';
import { releaseFixture } from '../tests/catalog-release-fixture';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';

const modules = import.meta.glob('./**/*.ts');

afterEach(() => vi.useRealTimers());

const note = 'Saved Evasion note';
const reflexBonus = [
  { target: 'save.ref' as const, bonusType: 'untyped' as const, value: 2 },
];

type Switch = {
  /** The Unchained Monk the switch targets: the global row or the campaign's copy of it. */
  target: 'global' | 'copy';
  /** Both versions name the original Monk's Evasion. */
  sharedEvasion?: boolean;
  /** The campaign's Customize of the target's Evasion (+2 Reflex), its name kept or not. */
  customizedEvasion?: 'kept' | 'renamed';
  /** The Character carries the target's Evasion as its own row (+2 Reflex). */
  carriedEvasion?: boolean;
  /** The target's Evasion row is gone. */
  goneEvasion?: boolean;
};

/** The Character's Monk levels and the catalog of `options`, before the switch. */
async function monkSheet(options: Switch) {
  const { t, owner, create, scope } = await releaseFixture(modules);
  const other = { ...scope, characterId: await create('2') };
  const rows = await t.run(async (ctx) => {
    const seed = await ctx.db
      .query('catalogEntry')
      .withIndex('by_characterId_and_ruleIdentity', (q) =>
        q.eq('characterId', scope.characterId).eq('ruleIdentity', 'monk'),
      )
      .unique();
    if (seed?.detail.kind !== 'class' || !('featuresByLevel' in seed.detail))
      throw new Error('Missing the seeded class');
    const fields = {
      scope: 'global' as const,
      sources: [],
      modifiers: [],
      stacksWithItself: false,
    };
    const originalEvasion = await ctx.db.insert('catalogEntry', {
      ...fields,
      name: 'Evasion',
      ruleIdentity: 'review-monk-evasion',
      detail: { kind: 'classFeature' },
    });
    const targetEvasion = options.sharedEvasion
      ? originalEvasion
      : await ctx.db.insert('catalogEntry', {
          ...fields,
          name: 'Evasion',
          ruleIdentity: 'review-unchained-monk-evasion',
          detail: { kind: 'classFeature' },
        });
    const monk = await ctx.db.insert('catalogEntry', {
      ...fields,
      name: 'Monk',
      ruleIdentity: 'review-monk',
      detail: {
        ...seed.detail,
        featuresByLevel: [{ catalogEntryId: originalEvasion, classLevel: 2 }],
      },
    });
    const unchained = await ctx.db.insert('catalogEntry', {
      ...fields,
      name: 'Unchained Monk',
      ruleIdentity: 'review-unchained-monk',
      detail: {
        ...seed.detail,
        counterpartOf: monk,
        featuresByLevel: [{ catalogEntryId: targetEvasion, classLevel: 2 }],
      },
    });
    return { originalEvasion, targetEvasion, monk, unchained };
  });
  const read = async () => {
    const sheet = await owner.query(api.characterSheet.read, scope);
    if (!sheet) throw new Error('No sheet');
    return sheet;
  };
  const firstLevel = (await read()).entries.find(
    (row) => row.kind === 'classLevel',
  )?._id;
  if (!firstLevel) throw new Error('No class level');
  await owner.mutation(api.characterSheet.editClassLevel, {
    ...scope,
    entryId: firstLevel,
    classEntryId: rows.monk,
    operationId: 'monk-level-1',
  });
  const recordEvasion = async () => {
    await owner.mutation(api.characterSheet.addClassLevel, {
      ...scope,
      classEntryId: rows.monk,
      operationId: 'monk-level-2',
    });
    await owner.mutation(api.characterSheet.editGrantState, {
      ...scope,
      grantKey: {
        source: 'review-monk',
        classLevel: 2,
        entry: 'review-monk-evasion',
      },
      state: { notes: note },
      operationId: 'evasion-note',
    });
  };
  // A shared Evasion is customized before the note, which the sheet then
  // keeps on the campaign's copy.
  if (!options.sharedEvasion) await recordEvasion();
  vi.useFakeTimers();
  const target =
    options.target === 'copy'
      ? await owner.mutation(api.catalogCopies.customizeForCampaign, {
          ...other,
          catalogEntryId: rows.unchained,
          operationId: 'copy-class',
        })
      : rows.unchained;
  let evasionCopy: Id<'catalogEntry'> | null = null;
  if (options.customizedEvasion) {
    evasionCopy = await owner.mutation(api.catalogCopies.customizeForCampaign, {
      ...other,
      catalogEntryId: rows.targetEvasion,
      operationId: 'copy-feature',
    });
    await owner.mutation(api.catalogCopies.editDefinition, {
      ...other,
      catalogEntryId: evasionCopy,
      ...(options.customizedEvasion === 'renamed'
        ? { name: 'Evasion (house rule)' }
        : {}),
      modifiers: reflexBonus,
      operationId: 'edit-feature',
    });
  }
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  if (options.sharedEvasion) await recordEvasion();
  if (options.carriedEvasion)
    await t.run(async (ctx) => {
      const carried = await ctx.db.insert('catalogEntry', {
        scope: 'character',
        characterId: scope.characterId,
        name: 'Evasion',
        ruleIdentity: 'review-unchained-monk-evasion',
        copiedFrom: rows.targetEvasion,
        sources: [],
        modifiers: reflexBonus,
        stacksWithItself: false,
        detail: { kind: 'classFeature' },
      });
      await ctx.db.patch('character', scope.characterId, {
        carriedCatalogReferences: { [rows.targetEvasion]: carried },
      });
    });
  if (options.goneEvasion)
    await t.run((ctx) => ctx.db.delete('catalogEntry', rows.targetEvasion));
  return { owner, scope, rows, target, evasionCopy, firstLevel, read };
}

type Sheet = Awaited<ReturnType<typeof monkSheet>>;

/** The Rules panel's preview of switching the first level to the target. */
async function previewSwitch({
  owner,
  scope,
  target,
  firstLevel,
  read,
}: Sheet) {
  const before = await read();
  const answer = await owner.query(api.catalogChoices.byKind, {
    ...scope,
    kind: 'class',
  });
  if (!answer) throw new Error('No classes');
  const classes = { kind: 'ready' as const, ...answer };
  const ids = classSwitchFeatureIds(before, classes, target);
  const byIds = ids.length
    ? await owner.query(api.catalogChoices.byIds, { ...scope, ids })
    : null;
  const features: CatalogChoicesByIdsState = byIds
    ? { kind: 'ready', retry: () => undefined, ...byIds }
    : { kind: 'closed' };
  const preview = buildClassSwitchPreview(before, {
    classes,
    features,
    entryId: firstLevel,
    classEntryId: target,
  });
  return { before, ids, byIds, preview };
}

type Read = Awaited<ReturnType<Sheet['read']>>;

const noteOf = (sheet: Read) =>
  sheet.calculated.resolvedEntries.find(
    (row) => 'notes' in row.entry && row.entry.notes === note,
  );
const reflexOf = (sheet: Read) =>
  sheet.calculated.derivedStatistics.reflex.total;

/** The preview, then the real switch write: what each says of the note and Reflex. */
async function previewAndSwitch(options: Switch) {
  const sheet = await monkSheet(options);
  const { before, ids, preview } = await previewSwitch(sheet);
  if (preview.kind !== 'ready') throw new Error(`Preview ${preview.kind}`);
  expect(preview.isSwitchEnabled).toBe(true);
  await sheet.owner.mutation(api.characterSheet.switchClassVersion, {
    ...sheet.scope,
    entryId: sheet.firstLevel,
    classEntryId: sheet.target,
    operationId: 'switch',
  });
  const after = await sheet.read();
  return {
    ...sheet,
    ids,
    previewDormant: preview.description?.dormant.map((row) => row.name) ?? [],
    previewReflex:
      preview.description?.statistics.find((row) => row.key === 'reflex')
        ?.after ?? reflexOf(before),
    noteBefore: noteOf(before),
    noteAfter: noteOf(after),
    beforeReflex: reflexOf(before),
    afterReflex: reflexOf(after),
  };
}

test('(i) switching to the campaign’s copy of the Unchained Monk, whose Evasion another Customize renamed, previews nothing dormant, and the write keeps the note active', async () => {
  const run = await previewAndSwitch({
    target: 'copy',
    customizedEvasion: 'renamed',
  });
  // The copy keeps its frozen reference to the Evasion it copied.
  expect(run.ids).toEqual([run.rows.targetEvasion]);
  expect(run.previewDormant).toEqual([]);
  expect(run.noteAfter?.dormant).toBe(false);
  expect(run.previewReflex).toBe(run.afterReflex);
}, 60_000);

test('(ii) both versions name the same Evasion and the campaign prefers a copy adding +2 Reflex: preview and write keep the +2', async () => {
  const run = await previewAndSwitch({
    target: 'global',
    sharedEvasion: true,
    customizedEvasion: 'kept',
  });
  // The sheet holds the Evasion and its copy: nothing is asked.
  expect(run.ids).toEqual([]);
  expect(run.noteBefore?.dormant).toBe(false);
  expect(run.afterReflex).toBe(run.beforeReflex);
  expect(run.previewReflex).toBe(run.afterReflex);
  expect(run.previewDormant).toEqual([]);
  expect(run.noteAfter?.dormant).toBe(false);
}, 60_000);

test.each([
  ['the original name', 'kept', false],
  ['a renamed feature', 'renamed', true],
] as const)(
  '(iii) a global Unchained Monk with its own Evasion, customized under %s: the preview lists dormant what the write makes dormant, with the write’s Reflex',
  async (_name, customizedEvasion, isDormant) => {
    const run = await previewAndSwitch({ target: 'global', customizedEvasion });
    expect(run.ids).toEqual([run.rows.targetEvasion]);
    expect(run.previewDormant).toEqual(isDormant ? ['Evasion'] : []);
    expect(run.noteAfter?.dormant).toBe(isDormant);
    expect(run.afterReflex).toBe(run.beforeReflex + 2);
    expect(run.previewReflex).toBe(run.afterReflex);
  },
  60_000,
);

test('(iv) a target feature the answer by IDs does not return reads the failed state with no Switch all', async () => {
  const sheet = await monkSheet({ target: 'global', goneEvasion: true });
  const { ids, byIds, preview } = await previewSwitch(sheet);
  expect(ids).toEqual([sheet.rows.targetEvasion]);
  expect(byIds?.missingIds).toEqual([sheet.rows.targetEvasion]);
  expect(preview).toMatchObject({
    kind: 'failed',
    alert: 'Class features could not be loaded.',
  });
  expect(preview).not.toHaveProperty('isSwitchEnabled');
  // The write cannot grant it either.
  const write = sheet.owner.mutation(api.characterSheet.switchClassVersion, {
    ...sheet.scope,
    entryId: sheet.firstLevel,
    classEntryId: sheet.target,
    operationId: 'switch',
  });
  await expect(write).rejects.toThrow(
    'Catalog dependency does not belong to this Character',
  );
}, 60_000);

test('the sheet read of a Monk of the original version holds its Evasion and the campaign’s preferred copy of it (L2), which the preview reads without asking', async () => {
  const sheet = await monkSheet({
    target: 'global',
    sharedEvasion: true,
    customizedEvasion: 'kept',
  });
  const before = await sheet.read();
  const held = new Set<string>(before.catalogEntries.map((row) => row._id));
  expect(held.has(sheet.rows.originalEvasion)).toBe(true);
  expect(sheet.evasionCopy && held.has(sheet.evasionCopy)).toBe(true);
}, 60_000);

test('a Character that carries the target’s Evasion as its own row (L3): the preview reads the carried row, as the write grants it', async () => {
  const run = await previewAndSwitch({
    target: 'global',
    carriedEvasion: true,
  });
  expect(run.ids).toEqual([run.rows.targetEvasion]);
  expect(run.afterReflex).toBe(run.beforeReflex + 2);
  expect(run.previewReflex).toBe(run.afterReflex);
  expect(run.noteAfter?.dormant).toBe(false);
}, 60_000);
