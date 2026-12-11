// @vitest-environment node
// versatile-performance-choice (PRD #251; root's amendments 1 and 2 of
// 2026-12-08): the reviewed prompt map (scripts/catalog/reviewed-option-prompts.json)
// that gives a Foundry class feature its pool prompts, checked against the
// pinned store and the book, and what the import writes from it.
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import {
  mapEntry,
  upstreamRecord,
  type LoadedRecord,
  type PreviewEntry,
} from '../../scripts/catalog/map';
import {
  emitPcgenOwners,
  pcgenOptionSelection,
  pcgenOwnerSelection,
} from '../../scripts/catalog/pcgen-owners';
import {
  optionPromptDescriptionSha256,
  parseOptionPromptMap,
  reviewedOptionPrompts,
  withOptionPrompts,
  type OptionPromptRow,
} from '../../scripts/catalog/option-prompts';
import reviewedOptionPromptsData from '../../scripts/catalog/reviewed-option-prompts.json';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import { pcgen716IdentityFiles } from '../fixtures/pcgen-file-lists/identity-files';
import { readPcgenFixtureTree } from './pcgen-716-tree';
import { pinnedRecordFile, pinnedStore } from './pinned-sources';

const versatilePerformance = 'pf1/HAqAsb5H56C6cZm3';
/**
 * Core Rulebook p. 38: the nine types of Perform, in the book's order, as
 * the reviewed option selection emits them.
 */
const options = [
  'everythingpath/bard-versatile-performance-act',
  'everythingpath/bard-versatile-performance-comedy',
  'everythingpath/bard-versatile-performance-dance',
  'everythingpath/bard-versatile-performance-keyboard-instruments',
  'everythingpath/bard-versatile-performance-oratory',
  'everythingpath/bard-versatile-performance-percussion-instruments',
  'everythingpath/bard-versatile-performance-sing',
  'everythingpath/bard-versatile-performance-string-instruments',
  'everythingpath/bard-versatile-performance-wind-instruments',
];

/** Versatile Performance as the import maps it from the pinned store. */
async function pinnedFeature(): Promise<PreviewEntry> {
  const file = await pinnedRecordFile(versatilePerformance);
  const source: LoadedRecord = {
    repo: 'pf1',
    pack: 'class-abilities',
    path: file.slice('pf1/'.length),
    record: upstreamRecord.parse(
      parse(await readFile(`${pinnedStore}/${file}`, 'utf8')),
    ),
  };
  return mapEntry({
    source,
    kind: 'classFeature',
    resolveKey: (key) => key,
    lookup: new Map(),
    spellClassTags: new Set(),
  });
}

/** An emitted option, as the PCGen import gives it. */
const option = (externalKey: string): PreviewEntry =>
  ({
    externalKey,
    upstreamKey: `pcgen:roleplaying_game/core_rulebook/cr_abilities_class.lst#${externalKey}`,
    pack: 'core_rulebook',
    name: externalKey,
    detail: { kind: 'classFeature' },
    description: '',
    sources: [],
    modifiers: [],
    unsupported: [],
  }) as PreviewEntry;
/** The nine options emitted by Versatile Performance's selector. */
const emitted = {
  entries: options.map(option),
  features: [versatilePerformance],
};

describe('the committed prompt map', () => {
  it('gives Versatile Performance one pick of the nine types of Perform at Bard levels 2, 6, 10, 14 and 18', () => {
    expect(
      reviewedOptionPrompts.map(
        ({ descriptionSha256: _hash, rationale: _why, ...row }) => row,
      ),
    ).toEqual([
      {
        featureKey: versatilePerformance,
        list: 'Versatile Performance',
        classLevels: [2, 6, 10, 14, 18],
        count: 1,
        members: options,
        status: 'drafted',
      },
    ]);
  });

  it('is bound to the description the import emits for the pinned Versatile Performance', async () => {
    const [row] = reviewedOptionPrompts;
    const feature = await pinnedFeature();
    expect(feature.detail.kind).toBe('classFeature');
    expect(optionPromptDescriptionSha256(feature.description)).toBe(
      row?.descriptionSha256,
    );
  });

  it('accepts drafted rows only: any other status waits for versatile-performance-choice-promotion (#757)', () => {
    const [row] = reviewedOptionPromptsData.features;
    const checked = {
      ...row,
      status: 'checked',
      reviewedAt: '2026-12-08',
      receipt: 'r'.repeat(64),
    };
    expect(() =>
      parseOptionPromptMap({ version: 1, features: [checked] }),
    ).toThrow(/versatile-performance-choice-promotion/);
  });

  it('refuses a feature listed twice, a member named twice and levels out of order', () => {
    const [row] = reviewedOptionPromptsData.features;
    const map = (features: unknown[]) => () =>
      parseOptionPromptMap({ version: 1, features });
    expect(map([row, row])).toThrow(/Two option-prompt rows list/);
    expect(
      map([{ ...row, members: [options[0], options[0]] }]),
    ).toThrow(/each member once/);
    expect(map([{ ...row, classLevels: [6, 2] }])).toThrow(/ascending/);
  });
});

describe('what the import writes from a row', () => {
  const rows = (): readonly OptionPromptRow[] => reviewedOptionPrompts;

  it('writes the five pool prompts on the bound feature and labels it unreviewed', async () => {
    const feature = await pinnedFeature();
    const unreviewed = new Set<string>();
    const [written] = withOptionPrompts({
      entries: [feature],
      emitted,
      unreviewed,
      rows: rows(),
    });
    const prompts =
      written?.detail.kind === 'classFeature'
        ? written.detail.picksByLevel
        : undefined;
    expect(prompts?.map(({ classLevel }) => classLevel)).toEqual([
      2, 6, 10, 14, 18,
    ]);
    for (const prompt of prompts ?? [])
      expect(prompt).toEqual({
        kind: 'pool',
        classLevel: prompt.classLevel,
        list: 'Versatile Performance',
        count: 1,
        members: options,
      });
    expect([...unreviewed]).toEqual([versatilePerformance]);
  });

  it('refuses a feature whose description changed', async () => {
    const feature = await pinnedFeature();
    expect(() =>
      withOptionPrompts({
        entries: [{ ...feature, description: `${feature.description} ` }],
        emitted,
        rows: rows(),
      }),
    ).toThrow(/reviewed against another description/);
  });

  it('refuses options the import does not emit, and a feature that is not a class feature', async () => {
    const feature = await pinnedFeature();
    expect(() =>
      withOptionPrompts({
        entries: [feature],
        emitted: { ...emitted, entries: emitted.entries.slice(1) },
        rows: rows(),
      }),
    ).toThrow(/does not emit: everythingpath\/bard-versatile-performance-act/);
    expect(() =>
      withOptionPrompts({
        entries: [{ ...feature, detail: { kind: 'manual' } }],
        emitted,
        rows: rows(),
      }),
    ).toThrow(
      `The import emits the PCGen options of ${versatilePerformance} but has no class feature of that key`,
    );
  });

  it('refuses emitted options whose feature the import does not load, partial inputs or not', async () => {
    const feature = await pinnedFeature();
    const other = { ...feature, externalKey: 'pf1/other' };
    expect(() =>
      withOptionPrompts({ entries: [other], emitted, rows: rows() }),
    ).toThrow(
      `The import emits the PCGen options of ${versatilePerformance} but has no class feature of that key`,
    );
    expect(() =>
      withOptionPrompts({ entries: [], emitted, rows: [] }),
    ).toThrow(/has no class feature of that key/);
  });

  it('applies nothing without PCGen data, or with the feature’s selector off', async () => {
    const feature = await pinnedFeature();
    expect(
      withOptionPrompts({ entries: [feature], emitted: undefined, rows: rows() }),
    ).toEqual([feature]);
    const unreviewed = new Set<string>();
    expect(
      withOptionPrompts({
        entries: [feature],
        emitted: { entries: emitted.entries.slice(6, 7), features: [] },
        unreviewed,
        rows: rows(),
      }),
    ).toEqual([feature]);
    expect([...unreviewed]).toEqual([]);
  });

  it('leaves the feature unprompted in a scope built without PCGen data, as the launch-inventory scope is', async () => {
    const feature = await pinnedFeature();
    expect(
      withOptionPrompts({
        entries: [feature],
        emitted: undefined,
        rows: rows(),
      }),
    ).toEqual([feature]);
  });
});

const tree = await readPcgenFixtureTree(pcgen716IdentityFiles);
const dragonYapper = pcgenOwnerSelection.find(
  ({ key }) => key === 'Bard Archetype ~ Dragon Yapper',
);
if (!dragonYapper) throw new Error('The Dragon Yapper is not selected.');
const sing = 'everythingpath/bard-versatile-performance-sing';
/** The Dragon Yapper's emission, with the given options and release scope. */
const yapper = ({
  optionSelection,
  scopeKeys,
}: {
  optionSelection: typeof pcgenOptionSelection;
  scopeKeys?: string[];
}) =>
  emitPcgenOwners({
    tree,
    data: reviewedCuration,
    selection: [dragonYapper],
    options: optionSelection,
    ...(scopeKeys && { scopeKeys }),
  });
/** A narrowed scope: the Dragon Yapper's own rows, its Sing among them. */
const yapperScope = yapper({ optionSelection: [] }).entries.map(
  ({ externalKey }) => externalKey,
);
const keysOf = (entries: readonly PreviewEntry[]) =>
  entries.map(({ externalKey }) => externalKey);

describe('the shared Sing on a narrowed scope: the Dragon Yapper grants it on its own', () => {
  it('a scope with the Dragon Yapper and its Sing, without the feature, emits Sing once under its identity, as the Yapper’s row', () => {
    expect(yapperScope).toContain(sing);
    expect(yapperScope).not.toContain(versatilePerformance);
    const emission = yapper({
      optionSelection: pcgenOptionSelection,
      scopeKeys: yapperScope,
    });
    expect(emission.emittedOptions).toEqual([]);
    expect(keysOf(emission.entries).filter((key) => key === sing)).toEqual([
      sing,
    ]);
    expect(keysOf(emission.entries).filter((key) => options.includes(key))).toEqual([
      sing,
    ]);
  });

  it('the same scope loading the feature with its selector off is accepted, and the feature is unprompted', async () => {
    const feature = await pinnedFeature();
    const emission = yapper({
      optionSelection: [],
      scopeKeys: [...yapperScope, versatilePerformance],
    });
    const unreviewed = new Set<string>();
    const [written] = withOptionPrompts({
      entries: [feature, ...emission.entries],
      emitted: {
        entries: emission.entries,
        features: emission.emittedOptions.map(({ feature: key }) => key),
      },
      unreviewed,
    });
    expect(written).toEqual(feature);
    expect(unreviewed.has(versatilePerformance)).toBe(false);
  });

  it('the feature’s selector on with a member missing from the scope is refused, naming each missing member', () => {
    expect(() =>
      yapper({
        optionSelection: pcgenOptionSelection,
        scopeKeys: [...yapperScope, versatilePerformance],
      }),
    ).toThrow(
      `the release scope names the feature without ${options.filter((key) => key !== sing).join(', ')}.`,
    );
  });
});
