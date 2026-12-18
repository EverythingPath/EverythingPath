import { parseCharacterSheetBreakdowns } from '~/lib/character-sheet-breakdowns';
import { abilityTargets, type Ability } from '~/lib/character-sheet';
import { characterLedgerDetails } from '~/lib/character-ledger';
import { listSpellNames } from './archetype-casting-view-model';
import {
  isCatalogSheetEntry,
  isCatalogSheetDefinition,
} from '~/lib/character-sheet-entries';
import { buildCharacterSheetGrantsView } from './character-sheet-grants-view-model';
import {
  indexEntryRuleValues,
  repeatedClericChannels,
} from './entry-rule-values';
import {
  buildCharacterSheetSelectionsView,
  buildEntryPrerequisiteView,
} from './character-sheet-selections-view-model';
import {
  buildCharacterSheetRacesView,
  buildRaceStatisticsView,
  listRaceNames,
} from './character-sheet-races-view-model';
import type { Id } from '@convex/_generated/dataModel';
import type { CharacterSheetSnapshot } from './use-character-sheet';
import { buildSheetWarningViews } from './character-sheet-warning-view-model';

type CatalogDefinition = CharacterSheetSnapshot['catalogEntries'][number];

/**
 * Builds the map from each class member not offered to the member offered
 * instead: a shared original and the campaign's preferred copy of it are one
 * class. The copy is offered, which the favored class writer stores for
 * either, unless a Class Level stores the original and none the copy, as
 * before the campaign customized it.
 */
function buildOfferedInstead(
  classes: readonly CatalogDefinition[],
  levelClasses: ReadonlySet<string>,
) {
  const loaded = new Set<string>(classes.map((entry) => entry._id));
  const offeredInstead = new Map<string, Id<'catalogEntry'>>();
  for (const copy of classes) {
    const original = copy.copiedFrom;
    const isPreferredCopy =
      copy.scope === 'campaign' && copy.campaignPreference === true;
    if (!isPreferredCopy || !original || !loaded.has(original)) continue;
    if (!levelClasses.has(original)) offeredInstead.set(original, copy._id);
    else if (!levelClasses.has(copy._id))
      offeredInstead.set(copy._id, original);
  }
  return offeredInstead;
}

/**
 * Builds the class choices offered by name, one per class
 * (`buildOfferedInstead`), and the favored classes as the offered ones, so a
 * favored class saved as the other member of its class shows ticked on that
 * one choice.
 */
function buildClassChoices(
  snapshot: CharacterSheetSnapshot,
  classes: readonly CatalogDefinition[],
) {
  const levelClasses = new Set<string>();
  for (const entry of snapshot.entries)
    if (entry.kind === 'classLevel' && entry.state.classEntryId)
      levelClasses.add(entry.state.classEntryId);
  const offeredInstead = buildOfferedInstead(classes, levelClasses);
  const base = snapshot.entries.find((entry) => entry.kind === 'base');
  return {
    classChoices: classes.filter((entry) => !offeredInstead.has(entry._id)),
    favoredClassIds: [
      ...new Set(
        (base?.state.favoredClassIds ?? []).map(
          (id) => offeredInstead.get(id) ?? id,
        ),
      ),
    ],
  };
}

export function buildCharacterSheetView(
  snapshot: CharacterSheetSnapshot,
  /** Undefined while the read's catalog choices are loading. */
  catalogChoices?: CharacterSheetSnapshot['catalogEntries'],
) {
  const calculated = {
    ...snapshot.calculated,
    breakdowns: parseCharacterSheetBreakdowns(snapshot.calculated.breakdowns),
  };
  /**
   * An entry's own dice and per-day maxima (rotation-6 fix r1), grouped by
   * entry once per sheet view (fix r3) and given to every view model that
   * builds a row: the grant rows, the saved feats and traits, the race panel,
   * and here the sheet entries and personal adjustments.
   */
  const ownRuleValues = indexEntryRuleValues(
    calculated,
    repeatedClericChannels(snapshot),
  );
  const selections = buildCharacterSheetSelectionsView(
    snapshot,
    catalogChoices,
    ownRuleValues,
  );
  const selectionsById = new Map(
    selections.allRows.map((row) => [row.rowId, row]),
  );
  const resolvedByStoredId = new Map(
    calculated.resolvedEntries.map((resolved) => [
      resolved.storedEntryId,
      resolved,
    ]),
  );
  const classLevelIds = new Set(
    snapshot.entries
      .filter((entry) => entry.kind === 'classLevel')
      .map((entry) => entry._id),
  );
  const currentEntries = snapshot.entries.filter((entry) => {
    const resolved = resolvedByStoredId.get(entry._id);
    return !resolved || (!resolved.dormant && resolved.origin !== 'grant');
  });
  function baseScore(ability: Ability) {
    const modifier = snapshot.baseScoresEntry.modifiers.find(
      (item) =>
        item.target === abilityTargets[ability] && item.bonusType === 'base',
    );
    if (!modifier) throw new Error('Base score is unavailable.');
    return modifier.value;
  }

  const classes = snapshot.catalogEntries.filter(
    (entry) => entry.detail.kind === 'class' && 'hitDie' in entry.detail,
  );
  const { classChoices, favoredClassIds } = buildClassChoices(
    snapshot,
    classes,
  );
  const { canBuildOut } = characterLedgerDetails(snapshot.character);
  const minimal = canBuildOut;
  const warning = minimal
    ? (calculated.warnings.find((warning) => warning.check === 'levelZero')
        ?.message ?? null)
    : null;
  return {
    catalogView: snapshot.catalogView,
    character: snapshot.character,
    owner: snapshot.owner,
    campaign: snapshot.campaign,
    canBuildOut,
    calculated,
    permanentCalculated: {
      ...snapshot.permanentCalculated,
      breakdowns: parseCharacterSheetBreakdowns(
        snapshot.permanentCalculated.breakdowns,
      ),
    },
    grants: buildCharacterSheetGrantsView({
      entries: calculated.resolvedEntries,
      catalogEntries: snapshot.catalogEntries,
      classLevelIds,
      selectionRows: selections.allRows,
      ruleValuesOf: ownRuleValues,
    }),
    races: buildCharacterSheetRacesView(snapshot, catalogChoices, {
      selectionRows: selections.allRows,
      ruleValuesOf: ownRuleValues,
    }),
    selections,
    raceStatistics: buildRaceStatisticsView(snapshot),
    raceNames: listRaceNames(snapshot, catalogChoices),
    classFeatureNames: Object.fromEntries(
      snapshot.catalogEntries
        .filter((entry) => entry.detail.kind === 'classFeature')
        .map((entry) => [entry._id, entry.name]),
    ),
    spellNames: listSpellNames(snapshot.catalogEntries),
    abilityChanges: currentEntries.filter(
      (entry) =>
        entry.kind === 'abilityDamage' || entry.kind === 'abilityDrain',
    ),
    sheetEntries: currentEntries.filter(isCatalogSheetEntry).map((entry) => {
      const catalog = snapshot.catalogEntries.find(
        (row) => row._id === entry.catalogEntryId,
      );
      if (!isCatalogSheetDefinition(catalog))
        throw new Error('Character Sheet Entry is unavailable.');
      return {
        entryId: entry._id,
        selection: selectionsById.get(entry._id),
        active: entry.active,
        name: catalog.name,
        modifiers: catalog.modifiers,
        detail: catalog.detail,
        state: entry.state,
        // A Spell Effect's caster level default, duration and item target.
        spellEffect:
          calculated.spellEffects.find(
            (effect) => effect.entryId === entry._id,
          ) ?? null,
        ...ownRuleValues(entry._id),
      };
    }),
    baseScores: {
      strength: baseScore('strength'),
      dexterity: baseScore('dexterity'),
      constitution: baseScore('constitution'),
      intelligence: baseScore('intelligence'),
      wisdom: baseScore('wisdom'),
      charisma: baseScore('charisma'),
    },
    adjustments: currentEntries
      .filter((entry) => entry.kind === 'manual')
      .map((entry) => {
        const catalogEntry = snapshot.catalogEntries.find(
          (
            item,
          ): item is Extract<typeof item, { detail: { kind: 'manual' } }> =>
            item._id === entry.catalogEntryId && item.detail.kind === 'manual',
        );
        if (!catalogEntry)
          throw new Error('Personal adjustment is unavailable.');
        return {
          entryId: entry._id,
          selection: selectionsById.get(entry._id),
          catalogEntryId: catalogEntry._id,
          active: entry.active,
          name: catalogEntry.name,
          modifiers: catalogEntry.modifiers,
          ...ownRuleValues(entry._id),
        };
      }),
    classChoices,
    favoredClassIds,
    unplacedSelections: currentEntries
      .filter(
        (entry) =>
          'gainedAtClassLevel' in entry &&
          entry.gainedAtClassLevel !== undefined &&
          resolvedByStoredId.get(entry._id)?.origin === 'selection' &&
          resolvedByStoredId.get(entry._id)?.counting &&
          !classLevelIds.has(entry.gainedAtClassLevel),
      )
      .map((entry) => ({
        ...entry,
        name:
          snapshot.catalogEntries.find(
            (catalog) =>
              'catalogEntryId' in entry && catalog._id === entry.catalogEntryId,
          )?.name ?? 'Unavailable entry',
      })),
    levels: snapshot.entries
      .filter((entry) => entry.kind === 'classLevel')
      .map((entry) => {
        const selected = classes.find(
          (choice) => choice._id === entry.state.classEntryId,
        );
        return {
          ...entry,
          prerequisites: buildEntryPrerequisiteView({
            snapshot,
            entryId: entry._id,
            recordedLevelPosition: snapshot.calculated.prerequisites.some(
              (check) =>
                check.entryId === entry._id && check.view === 'recorded',
            )
              ? entry.state.position
              : null,
          }),
          className: selected?.name ?? 'Unspecified',
          isUnspecified: selected === undefined,
        };
      }),
    warning,
    warnings: buildSheetWarningViews(
      calculated.warnings,
      snapshot.acceptedWarnings,
    ),
    permanentWarnings: buildSheetWarningViews(
      snapshot.permanentCalculated.warnings,
      snapshot.acceptedWarnings,
    ),
    showMissingChoices: !minimal,
  };
}
