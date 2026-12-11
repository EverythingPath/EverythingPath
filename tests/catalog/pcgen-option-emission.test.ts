// @vitest-environment node
// versatile-performance-choice (PRD #251; root's amendment 2 of 2026-12-08,
// Route P): the reviewed option selection emits the options of a Foundry
// class feature's choice from the pinned PCGen data, through the identity
// ledger and the structure gate, beside the archetype and prestige owners.
import { describe, expect, it } from 'vitest';
import { collectReferences } from '../../scripts/catalog/admission';
import {
  emitPcgenOwners,
  pcgenOptionSelection,
  pcgenOwnerSelection,
  type PcgenOptionSelector,
} from '../../scripts/catalog/pcgen-owners';
import { reviewedOptionSelection } from '../../scripts/catalog/pcgen/owner-selection';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import { pcgen716IdentityFiles } from '../fixtures/pcgen-file-lists/identity-files';
import { readPcgenFixtureTree } from './pcgen-716-tree';

const tree = await readPcgenFixtureTree(pcgen716IdentityFiles);
const file = 'roleplaying_game/core_rulebook/cr_abilities_class.lst';
const [versatilePerformance] = pcgenOptionSelection;
if (!versatilePerformance) throw new Error('No option selection.');
const dragonYapper = pcgenOwnerSelection.find(
  ({ key }) => key === 'Bard Archetype ~ Dragon Yapper',
);
if (!dragonYapper) throw new Error('The Dragon Yapper is not selected.');

/**
 * Core Rulebook p. 38 (PRD coreRulebook/classes/bard.html:434-435): each
 * type of Perform with its two associated skills, and the substitution.
 */
const substitution =
  "He can use his bonus in that skill in place of his bonus in associated skills. When substituting in this way, the bard uses his total Perform skill bonus, including class skill bonus, in place of its associated skill's bonus, whether or not he has ranks in that skill or if it is a class skill.";
const book = [
  ['act', 'Versatile Performance (Act)', 'Act (Bluff, Disguise)'],
  ['comedy', 'Versatile Performance (Comedy)', 'Comedy (Bluff, Intimidate)'],
  ['dance', 'Versatile Performance (Dance)', 'Dance (Acrobatics, Fly)'],
  [
    'keyboard-instruments',
    'Versatile Performance (Keyboard Instruments)',
    'Keyboard Instruments (Diplomacy, Intimidate)',
  ],
  [
    'oratory',
    'Versatile Performance (Oratory)',
    'Oratory (Diplomacy, Sense Motive)',
  ],
  [
    'percussion-instruments',
    'Versatile Performance (Percussion Instruments)',
    'Percussion (Handle Animal, Intimidate)',
  ],
  ['sing', 'Versatile Performance (Sing)', 'Sing (Bluff, Sense Motive)'],
  [
    'string-instruments',
    'Versatile Performance (String Instruments)',
    'String (Bluff, Diplomacy)',
  ],
  [
    'wind-instruments',
    'Versatile Performance (Wind Instruments)',
    'Wind (Diplomacy, Handle Animal)',
  ],
] as const;
const keyOf = (slug: string) => `everythingpath/bard-versatile-performance-${slug}`;
const optionKeys = book.map(([slug]) => keyOf(slug));

const emit = ({
  options = [versatilePerformance],
  selection = [],
  structures = reviewedCuration.structures,
  scopeKeys,
}: {
  options?: readonly PcgenOptionSelector[];
  selection?: readonly (typeof pcgenOwnerSelection)[number][];
  structures?: typeof reviewedCuration.structures;
  scopeKeys?: string[];
} = {}) =>
  emitPcgenOwners({
    tree,
    data: { ...reviewedCuration, structures },
    selection,
    options,
    ...(scopeKeys && { scopeKeys }),
  });

describe('the reviewed option selection', () => {
  it('names the Bard’s Versatile Performance and its nine options, on Core Rulebook p. 38', () => {
    expect(reviewedOptionSelection).toEqual([
      {
        kind: 'featureOptions',
        feature: 'pf1/HAqAsb5H56C6cZm3',
        className: 'Bard',
        file,
        keys: [
          'Versatile Performance ~ Act',
          'Versatile Performance ~ Comedy',
          'Versatile Performance ~ Dance',
          'Versatile Performance ~ Keyboard Instruments',
          'Versatile Performance ~ Oratory',
          'Versatile Performance ~ Percussion Instruments',
          'Versatile Performance ~ Sing',
          'Versatile Performance ~ String Instruments',
          'Versatile Performance ~ Wind Instruments',
        ],
        reason: { kind: 'choice', book: 'PZO1110', page: 38 },
      },
    ]);
  });
});

describe('emitting the options', () => {
  it('emits each as a class feature under its ledger key, on PZO1110 p. 38, with the book’s description, settled by its drafted structure record', () => {
    const emitted = emit();
    expect(
      emitted.entries.map(({ externalKey, name, detail, sources, description }) => ({
        externalKey,
        name,
        detail,
        books: sources.map(({ book: code, pages }) => `${code} ${pages}`),
        description,
      })),
    ).toEqual(
      book.map(([slug, name, entry]) => ({
        externalKey: keyOf(slug),
        name,
        detail: { kind: 'classFeature' },
        books: ['PZO1110 38'],
        description: `${entry}. ${substitution}`,
      })),
    );
    expect(emitted.reviewHolds).toEqual([]);
    expect(emitted.structure.unreviewed).toEqual(optionKeys);
    expect(emitted.emittedOptions).toEqual([versatilePerformance]);
  });

  it('holds each on its owned-feature item without a structure record', () => {
    const emitted = emit({ structures: [] });
    expect(emitted.reviewHolds.map(({ externalKey }) => externalKey)).toEqual(
      optionKeys,
    );
    for (const { reason } of emitted.reviewHolds)
      expect(reason).toMatch(/^Structure hand review \(#716 plan §6\): owned feature pcgen:roleplaying_game\/core_rulebook\/cr_abilities_class\.lst#Versatile Performance ~ /);
  });

  it('gives Sing the identity the Dragon Yapper’s feature has: one record, one entry', () => {
    const both = emit({ selection: [dragonYapper] });
    const sing = both.entries.filter(
      ({ upstreamKey }) => upstreamKey === `pcgen:${file}#Versatile Performance ~ Sing`,
    );
    expect(sing.map(({ externalKey }) => externalKey)).toEqual([keyOf('sing')]);
    const alone = emit({ selection: [dragonYapper], options: [] });
    // The Dragon Yapper's grant of Sing resolves to an emitted entry, with
    // the options emitted beside it and without.
    for (const emitted of [both, alone]) {
      const archetype = emitted.entries.find(
        ({ externalKey }) => externalKey === 'everythingpath/bard-dragon-yapper',
      );
      expect(archetype && collectReferences(archetype)).toContain(keyOf('sing'));
      expect(
        emitted.entries.filter(({ externalKey }) => externalKey === keyOf('sing')),
      ).toHaveLength(1);
    }
    expect(
      alone.entries.filter(({ externalKey }) => optionKeys.includes(externalKey)).map(({ externalKey }) => externalKey),
    ).toEqual([keyOf('sing')]);
  });

  it('emits no options unless its caller names them (the import names the committed ones), so the owners emit as they did', () => {
    const unnamed = emitPcgenOwners({
      tree,
      data: reviewedCuration,
      selection: [dragonYapper],
    });
    expect(unnamed.emittedOptions).toEqual([]);
    expect(unnamed.entries).toEqual(
      emit({ selection: [dragonYapper], options: [] }).entries,
    );
  });

  it('emits nothing when the release scope does not name the feature; with the feature named, emits all nine and refuses a scope without one, naming it', () => {
    const exploiter = pcgenOwnerSelection.find(
      ({ key }) => key === 'Wizard Archetype ~ Exploiter Wizard',
    );
    if (!exploiter) throw new Error('The Exploiter Wizard is not selected.');
    const exploiterKeys = emit({ selection: [exploiter], options: [] }).entries.map(
      ({ externalKey }) => externalKey,
    );
    expect(
      emit({ selection: [exploiter], scopeKeys: exploiterKeys }).emittedOptions,
    ).toEqual([]);
    const feature = versatilePerformance.feature;
    expect(
      emit({ scopeKeys: [feature, ...optionKeys] }).emittedOptions,
    ).toEqual([versatilePerformance]);
    expect(() =>
      emit({ scopeKeys: [feature, ...optionKeys.slice(1)] }),
    ).toThrow(
      `the release scope names the feature without ${keyOf('act')}.`,
    );
  });

  it('refuses a key the PCGen tree lacks, and a key named twice', () => {
    expect(() =>
      emit({
        options: [
          { ...versatilePerformance, keys: ['Versatile Performance ~ Juggling'] },
        ],
      }),
    ).toThrow(/Versatile Performance ~ Juggling is not in the PCGen tree/);
    expect(() =>
      emit({
        options: [
          {
            ...versatilePerformance,
            keys: ['Versatile Performance ~ Act', 'Versatile Performance ~ act'],
          },
        ],
      }),
    ).toThrow(/name Versatile Performance ~ act twice/);
  });

  it('refuses an option the ledger has not frozen', () => {
    // Skald Versatile Performance (Sing), a record of another class's choice
    // the ledger gives no identity.
    expect(() =>
      emit({
        options: [
          {
            ...versatilePerformance,
            file: 'roleplaying_game/advanced_class_guide/acg_abilities_class.lst',
            keys: ['Skald Versatile Performance ~ Sing'],
          },
        ],
      }),
    ).toThrow(/has no frozen identity in everythingpath-identities\.json/);
  });
});
