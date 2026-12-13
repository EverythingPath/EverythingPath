import { expect, test, vi } from 'vitest';
import { projectHeldCatalog } from '../../lib/catalog-copy-references';
import {
  buildSheet,
  calculateFixtureSheetProjections,
  isClassCatalogEntry,
  seededClassDefinitions,
} from './character-sheet-test-fixture';
import { buildCharacterSheetClassesView } from './character-sheet-classes-view-model';
import {
  campaignFighter,
  fighterVersionSheet,
} from './class-version-test-fixture';
import {
  buildClassChoicesView,
  buildClassSwitchPreview,
  classChoicesCopy,
  classSwitchFeatureIds,
} from './class-choices-view-model';
import { retiredChoiceReason } from './retired-catalog-choices';
import type {
  CatalogChoicesByIdsState,
  CatalogChoicesState,
} from './use-catalog-choices';
import type { CharacterSheetSnapshot } from './use-character-sheet';

// The Class Levels block's class choices from its own class answer
// (kind-choices-classes, PRD #251): what each state of `useCatalogChoices`
// gives the class panel, Rules used, the class rows, the next level and the
// switch preview, with every text, and that a ready answer gives what the
// sheet view built from the sheet read's catalog list gives today.

type CatalogEntry = CharacterSheetSnapshot['catalogEntries'][number];
type Entry = CharacterSheetSnapshot['entries'][number];
type EntryId = Entry['_id'];
type ClassId = CatalogEntry['_id'];

/**
 * Rogue, Fighter, Rogue levels; the list offers the Unchained Rogue, the
 * campaign's preferred copy of the Rogue and a Prestige Class, and holds the
 * Unchained Rogue as retired. The sheet holds only what it references.
 */
function rogueSheet() {
  const sheet = buildSheet({
    levels: [
      { id: 'rogue-1', hp: 8, classId: 'rogue' },
      { id: 'fighter-1', hp: 10, classId: 'fighter' },
      { id: 'rogue-2', hp: 6, classId: 'rogue' },
    ],
  });
  const find = (identity: string) => {
    const found = sheet.catalogEntries.find(
      (entry) => isClassCatalogEntry(entry) && entry.ruleIdentity === identity,
    );
    if (!found || !isClassCatalogEntry(found))
      throw new Error(`Missing ${identity}`);
    return found;
  };
  const rogue = find('rogue');
  const fighter = find('fighter');
  // Pathfinder Unchained pp. 20–24, and the campaign's Customize copy.
  const unchained = {
    ...rogue,
    _id: 'unchained-rogue' as ClassId,
    name: 'Rogue (Unchained)',
    ruleIdentity: 'unchained-rogue',
    detail: { ...rogue.detail, counterpartOf: rogue._id },
  };
  const { characterId: _characterId, ...shared } = rogue;
  const campaignCopy = {
    ...shared,
    _id: 'rogue-campaign' as ClassId,
    scope: 'campaign' as const,
    campaignId: sheet.character.campaignId,
    copiedFrom: rogue._id,
    campaignPreference: true as const,
  };
  const prestige = {
    ...fighter,
    _id: 'prestige' as ClassId,
    name: 'Prestige example',
    ruleIdentity: 'prestige-example',
    detail: { ...fighter.detail, classKind: 'prestige' as const },
    prerequisites: [{ bab: 2 }],
  };
  const list: CatalogEntry[] = [
    ...sheet.catalogEntries,
    unchained,
    campaignCopy,
    prestige,
  ];
  const held = [unchained._id];
  // The sheet read today: its rows and the whole list with its held IDs.
  const listed = {
    ...sheet,
    catalogView: {
      releaseNumber: 3,
      definitions: list,
      heldDefinitionIds: held,
    },
  } as CharacterSheetSnapshot;
  // The same sheet once the list has left the read.
  const snapshot = {
    ...sheet,
    catalogView: { releaseNumber: 3, heldDefinitionIds: [] },
  } as unknown as CharacterSheetSnapshot;
  const answer: CatalogChoicesState = {
    kind: 'ready',
    definitions: list.filter((entry) => entry.detail.kind === 'class'),
    heldDefinitionIds: held,
  };
  return { listed, snapshot, list, answer, rogue, fighter, unchained };
}

const loading: CatalogChoicesState = { kind: 'loading' };
const closed: CatalogChoicesState = { kind: 'closed' };
const rogueLevel = 'rogue-2' as EntryId;

test('the class panel shows Loading classes… until the class answer arrives, and Unspecified stays choosable', () => {
  const { snapshot } = rogueSheet();
  for (const choices of [loading, closed]) {
    const view = buildClassChoicesView(snapshot, {
      choices,
      isReadOnly: false,
    });
    expect(view.panel).toEqual({ kind: 'loading', status: 'Loading classes…' });
    expect(view.isUnspecifiedEnabled).toBe(true);
    expect(view.isChoosingEnabled).toBe(true);
  }
});

test('a failed class answer reads Classes could not be loaded. and Try again asks again', () => {
  const { snapshot } = rogueSheet();
  const retry = vi.fn();
  const view = buildClassChoicesView(snapshot, {
    choices: { kind: 'failed', retry },
    isReadOnly: false,
  });
  expect(view.panel).toEqual({
    kind: 'failed',
    alert: 'Classes could not be loaded.',
    retryLabel: 'Try again',
    retry,
  });
  expect(view.isUnspecifiedEnabled).toBe(true);
  expect(view.rulesUsedFor(rogueLevel)).toEqual({ kind: 'hidden' });
});

test('a class answer with no classes on offer reads No classes available.', () => {
  // A sheet with no class of its own yet.
  const view = buildClassChoicesView(buildSheet(), {
    choices: { kind: 'ready', definitions: [], heldDefinitionIds: [] },
    isReadOnly: false,
  });
  expect(view.panel).toEqual({
    kind: 'empty',
    status: 'No classes available.',
  });
  expect(view.isUnspecifiedEnabled).toBe(true);
});

test('a ready class answer gives the class panel the cards, their order and the retired mark the sheet’s catalog list gave, and Rules used its choices', () => {
  const { listed, snapshot, list, answer, unchained } = rogueSheet();
  const today = buildCharacterSheetClassesView(listed, list);
  const view = buildClassChoicesView(snapshot, {
    choices: answer,
    isReadOnly: false,
  });
  if (view.panel.kind !== 'ready') throw new Error('Expected the cards');
  expect(view.panel.choices).toEqual(today.choices);
  expect(
    view.panel.choices.find((choice) => choice.classEntryId === unchained._id)
      ?.unavailableReason,
  ).toBe(retiredChoiceReason);
  for (const entry of snapshot.entries)
    expect(view.rulesUsedFor(entry._id)).toEqual(
      today.rulesChoicesFor(entry._id).length > 1
        ? {
            kind: 'shown',
            choices: today.rulesChoicesFor(entry._id),
            isOpenEnabled: true,
          }
        : { kind: 'hidden' },
    );
  expect(view.rulesUsedFor(rogueLevel).kind).toBe('shown');
  expect(view.preview('prestige' as ClassId, rogueLevel)).toEqual(
    today.preview('prestige' as ClassId, rogueLevel),
  );
});

test('two Character-owned classes come in creation order, as the class answer gives them, whatever order the sheet holds them in; every other card as the list-built view orders it', () => {
  const { listed, snapshot, list, answer, fighter } = rogueSheet();
  const own = (id: string, name: string, created: number) =>
    ({
      ...fighter,
      _id: id as ClassId,
      _creationTime: created,
      name,
      ruleIdentity: id,
    }) as CatalogEntry;
  const older = own('homebrew-older', 'Older homebrew', 100);
  const newer = own('homebrew-newer', 'Newer homebrew', 101);
  if (answer.kind !== 'ready') throw new Error('Expected the answer');
  // byKind: the Character's own rows first, in creation order
  // (convex/catalogChoices.ts:495).
  const kindAnswer = {
    ...answer,
    definitions: [older, newer, ...answer.definitions],
  };
  const isOwn = (name: string) => name.endsWith(' homebrew');
  // The sheet's load holds its own rows in its walk's order, which differs
  // from load to load (convex/lib/characterSheetData.ts:268-330).
  for (const ownOrder of [
    [newer, older],
    [older, newer],
  ]) {
    const sheet = {
      ...snapshot,
      catalogEntries: [...ownOrder, ...snapshot.catalogEntries],
    } as CharacterSheetSnapshot;
    const today = buildCharacterSheetClassesView(
      {
        ...listed,
        catalogEntries: sheet.catalogEntries,
      } as CharacterSheetSnapshot,
      [...ownOrder, ...list],
    );
    const view = buildClassChoicesView(sheet, {
      choices: kindAnswer,
      isReadOnly: false,
    });
    if (view.panel.kind !== 'ready') throw new Error('Expected the cards');
    const names = view.panel.choices.map((choice) => choice.name);
    expect(names.filter(isOwn)).toEqual(['Older homebrew', 'Newer homebrew']);
    expect(names.filter((name) => !isOwn(name))).toEqual(
      today.choices.map((choice) => choice.name).filter((name) => !isOwn(name)),
    );
  }
});

test('Rules used is hidden until the class answer arrives; under maintenance it shows with opening disabled and described by the reason', () => {
  const { snapshot, answer } = rogueSheet();
  expect(
    buildClassChoicesView(snapshot, {
      choices: loading,
      isReadOnly: false,
    }).rulesUsedFor(rogueLevel),
  ).toEqual({ kind: 'hidden' });
  const view = buildClassChoicesView(snapshot, {
    choices: answer,
    isReadOnly: true,
  });
  expect(view.rulesUsedFor(rogueLevel)).toMatchObject({
    kind: 'shown',
    isOpenEnabled: false,
  });
  expect(view.isChoosingEnabled).toBe(false);
  expect(view.isChoosingDescribedByReason).toBe(true);
  expect(view.panel.kind).toBe('ready');
});

test('the class rows read their class’s name and hit die, and the first level of each class, from the sheet while the class answer loads', () => {
  const { snapshot, rogue, fighter } = rogueSheet();
  const view = buildClassChoicesView(snapshot, {
    choices: loading,
    isReadOnly: false,
  });
  expect(view.classOf(rogue._id)).toEqual({ name: 'Rogue', hitDie: 8 });
  expect(view.classOf(fighter._id)).toEqual({ name: 'Fighter', hitDie: 10 });
  expect(view.classOf(null)).toBeNull();
  expect(view.firstLevelOfClass(rogueLevel)).toBe('rogue-1');
  expect(view.firstLevelOfClass('fighter-1' as EntryId)).toBe('fighter-1');
});

test('each row’s class field keeps the row’s class while the class answer loads, and takes the cards the sheet’s catalog list gave once it arrives', () => {
  const { listed, snapshot, list, answer, rogue, fighter, unchained } =
    rogueSheet();
  const today = buildCharacterSheetClassesView(listed, list);
  const loadingView = buildClassChoicesView(snapshot, {
    choices: loading,
    isReadOnly: false,
  });
  expect(loadingView.rowChoices.map(({ _id }) => _id)).toEqual(
    expect.arrayContaining([rogue._id, fighter._id]),
  );
  expect(loadingView.isVersionChange(rogue._id, fighter._id)).toBe(false);
  const ready = buildClassChoicesView(snapshot, {
    choices: answer,
    isReadOnly: false,
  });
  expect(ready.rowChoices).toEqual(
    today.choices.map((choice) => choice.definition),
  );
  expect(ready.isVersionChange(rogue._id, unchained._id)).toBe(
    today.isVersionChange(rogue._id, unchained._id),
  );
  expect(ready.isVersionChange(rogue._id, unchained._id)).toBe(true);
});

test('a class picked for the next level stays picked, with its name and hit die, when the class answer drops, and a reload refreshes them', () => {
  const { snapshot, answer } = rogueSheet();
  const prestige = 'prestige' as ClassId;
  const ready = buildClassChoicesView(snapshot, {
    choices: answer,
    isReadOnly: false,
  });
  if (ready.panel.kind !== 'ready') throw new Error('Expected the cards');
  // The Prestige example, which only the answer offers: a card the player
  // can pick.
  const card = ready.panel.choices.find(
    (choice) => choice.classEntryId === prestige,
  );
  if (!card) throw new Error('Expected the Prestige example');
  expect(card.unavailableReason).toBeNull();
  const picked = ready.pickNextLevelClass(card);
  const expected = {
    classEntryId: prestige,
    name: 'Prestige example',
    hitDie: 10,
  };
  expect(ready.nextLevelClass(picked)).toEqual(expected);
  for (const choices of [
    loading,
    closed,
    { kind: 'failed', retry: () => undefined } as const,
    { ...answer, definitions: [] },
    answer,
  ])
    expect(
      buildClassChoicesView(snapshot, {
        choices,
        isReadOnly: false,
      }).nextLevelClass(picked),
    ).toEqual(expected);
  // Its definition changes its name and hit die: the reloaded answer's card
  // refreshes the pick, which stays picked.
  if (answer.kind !== 'ready') throw new Error('Expected the answer');
  const reloaded = {
    ...answer,
    definitions: answer.definitions.map((definition) =>
      definition._id === prestige && definition.detail.kind === 'class'
        ? {
            ...definition,
            name: 'Prestige example, revised',
            detail: { ...definition.detail, hitDie: 12 },
          }
        : definition,
    ),
  } as CatalogChoicesState;
  expect(
    buildClassChoicesView(snapshot, {
      choices: reloaded,
      isReadOnly: false,
    }).nextLevelClass(picked),
  ).toEqual({
    classEntryId: prestige,
    name: 'Prestige example, revised',
    hitDie: 12,
  });
  expect(ready.nextLevelClass({ kind: 'unspecified' })).toBeNull();
});

test('until the player picks, the next level takes the last level’s class from the sheet, loaded or not', () => {
  const { snapshot, answer, rogue } = rogueSheet();
  for (const choices of [loading, answer])
    expect(
      buildClassChoicesView(snapshot, {
        choices,
        isReadOnly: false,
      }).nextLevelClass(null),
    ).toEqual({ classEntryId: rogue._id, name: 'Rogue', hitDie: 8 });
});

/**
 * Two levels of the seeded Monk (CRB Table 3–10) with a note recorded on
 * its 2nd-level Evasion. The sheet holds what it references, as the sheet
 * read gives it: the Monk and its own features, never the Unchained Monk's.
 */
function monkSheet() {
  const base = buildSheet({
    levels: [
      { id: 'a', hp: 8, classId: 'fighter' },
      { id: 'b', hp: 6, classId: 'fighter' },
    ],
  });
  const global = (definitions: ReturnType<typeof seededClassDefinitions>) =>
    definitions.map(
      (definition) => ({ ...definition, scope: 'global' }) as CatalogEntry,
    );
  const monk = global(seededClassDefinitions(['monk']));
  // Pathfinder Unchained p. 14: the Unchained Monk and its features.
  const unchainedMonk = global(seededClassDefinitions(['unchained-monk']));
  const evasion = {
    _id: 'evasion-note',
    _creationTime: 60,
    characterId: base.character._id,
    kind: 'classFeature',
    active: true,
    catalogEntryId: 'monk-evasion',
    grantKey: { source: 'monk', classLevel: 2, entry: 'monk-evasion' },
    notes: 'Light armor only',
    state: { kind: 'classFeature' },
  } as unknown as Entry;
  const entries = [
    ...base.entries.map((entry) =>
      entry.kind === 'classLevel'
        ? ({
            ...entry,
            state: { ...entry.state, classEntryId: 'monk' },
          } as Entry)
        : entry,
    ),
    evasion,
  ];
  const catalogEntries = [...base.catalogEntries, ...monk];
  const calculated = calculateFixtureSheetProjections({
    characterKind: 'pc',
    entries,
    catalogEntries,
  });
  const snapshot = {
    ...base,
    entries,
    catalogEntries,
    calculated: calculated.current,
    permanentCalculated: calculated.permanent,
  };
  const [target, ...targetFeatures] = unchainedMonk;
  if (!target) throw new Error('Missing the Unchained Monk');
  const classes: CatalogChoicesState = {
    kind: 'ready',
    definitions: [...catalogEntries, target].filter(
      (entry) => entry.detail.kind === 'class',
    ),
    heldDefinitionIds: [],
  };
  const features: CatalogChoicesByIdsState = {
    kind: 'ready',
    definitions: targetFeatures,
    heldDefinitionIds: [],
    missingIds: [],
    retry: vi.fn(),
  };
  return { snapshot, target, targetFeatures, unchainedMonk, classes, features };
}

const monkLevel = 'b' as EntryId;

test('switching a Monk to the Unchained Monk previews another result without the Unchained Monk’s class features, so the preview asks for them', () => {
  const { snapshot, target, unchainedMonk } = monkSheet();
  const withFeatures = buildCharacterSheetClassesView(
    snapshot,
    unchainedMonk,
  ).previewDefinitionSwitch(monkLevel, target._id);
  const classOnly = buildCharacterSheetClassesView(snapshot, [
    target,
  ]).previewDefinitionSwitch(monkLevel, target._id);
  // With them Evasion carries on as the Unchained Monk's; without, it would
  // read as no longer counting.
  expect(withFeatures?.dormant).toEqual([]);
  expect(classOnly?.dormant).toMatchObject([
    { storedEntryId: 'evasion-note', name: 'Evasion' },
  ]);
});

test('a switch preview asks for the target’s class features the sheet does not hold and, once they arrive, equals the preview the sheet’s catalog list gave', () => {
  const { snapshot, target, unchainedMonk, classes, features } = monkSheet();
  const ids = classSwitchFeatureIds(snapshot, classes, target._id);
  // The Unchained Monk's five seeded features through 4th level.
  expect([...ids].sort()).toEqual([
    'unchained-monk-bonus-feat-1',
    'unchained-monk-evasion',
    'unchained-monk-flurry',
    'unchained-monk-ki-pool',
    'unchained-monk-unarmed-strike',
  ]);
  expect(classSwitchFeatureIds(snapshot, loading, target._id)).toEqual([]);
  const input = { classes, entryId: monkLevel, classEntryId: target._id };
  expect(
    buildClassSwitchPreview(snapshot, {
      ...input,
      features: { kind: 'loading' },
    }),
  ).toEqual({ kind: 'loading', status: 'Loading class features…' });
  expect(
    buildClassSwitchPreview(snapshot, {
      ...input,
      features: { kind: 'closed' },
    }),
  ).toEqual({ kind: 'loading', status: 'Loading class features…' });
  expect(buildClassSwitchPreview(snapshot, { ...input, features })).toEqual({
    kind: 'ready',
    description: buildCharacterSheetClassesView(
      snapshot,
      unchainedMonk,
    ).previewDefinitionSwitch(monkLevel, target._id),
    isSwitchEnabled: true,
  });
});

test('a failed class features answer reads Class features could not be loaded. and Try again asks again', () => {
  const { snapshot, target, classes } = monkSheet();
  const retry = vi.fn();
  expect(
    buildClassSwitchPreview(snapshot, {
      classes,
      features: { kind: 'failed', retry },
      entryId: monkLevel,
      classEntryId: target._id,
    }),
  ).toEqual({
    kind: 'failed',
    alert: 'Class features could not be loaded.',
    retryLabel: 'Try again',
    retry,
  });
});

test('a class feature the answer by IDs names missing reads Class features could not be loaded., with Try again asking again and no Switch all', () => {
  // A feature that is really gone (no longer in the Character's catalog):
  // the preview cannot show what the switch write grants.
  const { snapshot, target, targetFeatures, classes, features } = monkSheet();
  const evasion = 'unchained-monk-evasion';
  const preview = buildClassSwitchPreview(snapshot, {
    classes,
    features: {
      ...features,
      definitions: targetFeatures.filter((row) => row._id !== evasion),
      missingIds: [evasion],
    },
    entryId: monkLevel,
    classEntryId: target._id,
  });
  expect(preview).toEqual({
    kind: 'failed',
    alert: 'Class features could not be loaded.',
    retryLabel: 'Try again',
    retry: features.kind === 'ready' ? features.retry : null,
  });
  expect(preview).not.toHaveProperty('isSwitchEnabled');
});

test('in a campaign that customized the Unchained Monk’s Evasion, the switch preview reads the campaign’s copy the answer by IDs holds beside the original, as the switch write grants it: the complete preview, Switch all enabled', () => {
  const { snapshot, target, targetFeatures, unchainedMonk, classes, features } =
    monkSheet();
  const evasion = 'unchained-monk-evasion' as ClassId;
  const original = targetFeatures.find((row) => row._id === evasion);
  if (!original) throw new Error('Missing Evasion');
  // Another Character's Customize, its name kept (a switch carries a
  // feature's note by name): the campaign's preferred copy.
  const copy = {
    ...original,
    _id: 'evasion-house' as ClassId,
    description: 'House rule: also against breath weapons.',
    modifiers: [{ target: 'save.ref', bonusType: 'untyped', value: 2 }],
    scope: 'campaign',
    campaignId: snapshot.character.campaignId,
    copiedFrom: evasion,
    campaignPreference: true,
  } as CatalogEntry;
  // The answer by IDs holds the original as stored and the copy beside it.
  const preview = buildClassSwitchPreview(snapshot, {
    classes,
    features: {
      ...features,
      definitions: [...targetFeatures, copy],
      missingIds: [],
    },
    entryId: monkLevel,
    classEntryId: target._id,
  });
  // What the switch write's sheet load holds: the class naming the copy
  // (`projectHeldCatalog`, the load's own last step).
  const loaded = projectHeldCatalog<CatalogEntry>([...unchainedMonk, copy]);
  const loadedTarget = loaded.find((row) => row._id === target._id);
  if (
    loadedTarget?.detail.kind !== 'class' ||
    !('featuresByLevel' in loadedTarget.detail)
  )
    throw new Error('Missing the loaded Unchained Monk');
  expect(
    loadedTarget.detail.featuresByLevel.map((row) => row.catalogEntryId),
  ).toContain(copy._id);
  const written = buildCharacterSheetClassesView(
    snapshot,
    loaded,
  ).previewDefinitionSwitch(monkLevel, target._id);
  expect(preview).toEqual({
    kind: 'ready',
    description: written,
    isSwitchEnabled: true,
  });
  // Evasion carries on as the campaign's, as without the Customize, with
  // the copy's +2 Reflex.
  if (preview.kind !== 'ready' || !preview.description)
    throw new Error('No preview');
  expect(preview.description.dormant).toEqual([]);
  const reflex = preview.description.statistics.find(
    (row) => row.key === 'reflex',
  );
  expect(reflex?.after).toBe((reflex?.before ?? 0) + 2);
});

test('a switch to a copy whose class features the sheet holds asks for none and previews at once', () => {
  // The seeded Fighter's levels, and the campaign's Customize copy of it.
  const snapshot = fighterVersionSheet();
  const copy = snapshot.catalogEntries.find(
    (entry) => entry._id === campaignFighter.id,
  );
  if (copy?.detail.kind !== 'class' || !('featuresByLevel' in copy.detail))
    throw new Error('Missing the campaign Fighter');
  expect(copy.detail.featuresByLevel.length).toBeGreaterThan(0);
  const classes: CatalogChoicesState = {
    kind: 'ready',
    definitions: snapshot.catalogEntries.filter(
      (entry) => entry.detail.kind === 'class',
    ),
    heldDefinitionIds: [],
  };
  expect(classSwitchFeatureIds(snapshot, classes, copy._id)).toEqual([]);
  expect(
    buildClassSwitchPreview(snapshot, {
      classes,
      features: { kind: 'closed' },
      entryId: 'b' as EntryId,
      classEntryId: copy._id,
    }),
  ).toEqual({
    kind: 'ready',
    description: buildCharacterSheetClassesView(
      snapshot,
    ).previewDefinitionSwitch('b' as EntryId, copy._id),
    isSwitchEnabled: true,
  });
});

test('the class texts name no kind, definition, limit or row count', () => {
  const texts = [
    ...Object.values(classChoicesCopy.classes),
    ...Object.values(classChoicesCopy.classFeatures),
    classChoicesCopy.retry,
  ].join(' ');
  expect(texts).toBe(
    'Loading classes… Classes could not be loaded. No classes available. Loading class features… Class features could not be loaded. Try again',
  );
  expect(texts).not.toMatch(/kind|definition|limit|row|\d/i);
});
