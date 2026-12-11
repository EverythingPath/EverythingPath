import type { Id } from '@convex/_generated/dataModel';
import { expect, test } from 'vitest';
import { buildSheet } from './character-sheet-test-fixture';
import { buildCharacterSheetView } from './character-sheet-view-model';

const campaignId = 'campaign-1' as Id<'campaign'>;
const original = 'rogue' as Id<'catalogEntry'>;
const copy = 'rogue-campaign-copy' as Id<'catalogEntry'>;
const fighter = 'fighter' as Id<'catalogEntry'>;

/**
 * A sheet whose catalog holds the shared Rogue and the campaign's preferred
 * copy of it, as an Unchained Class Level loads the original beside the
 * copy, with the favored classes and the Class Level's class given.
 */
function customizedRogue({
  favoredClassIds,
  levelClassId = fighter,
}: {
  favoredClassIds: readonly Id<'catalogEntry'>[];
  levelClassId?: Id<'catalogEntry'>;
}) {
  const snapshot = buildSheet({
    levels: [{ id: 'level-1', hp: null }],
    hasClasses: true,
  });
  const rogue = snapshot.catalogEntries.find((entry) => entry._id === original);
  if (!rogue) throw new Error('Missing Rogue');
  return buildCharacterSheetView({
    ...snapshot,
    catalogEntries: [
      ...snapshot.catalogEntries.map((entry) =>
        entry._id === original
          ? { ...entry, scope: 'global' as const, characterId: undefined }
          : entry,
      ),
      {
        ...rogue,
        _id: copy,
        scope: 'campaign' as const,
        characterId: undefined,
        campaignId,
        copiedFrom: original,
        campaignPreference: true,
      },
    ],
    entries: snapshot.entries.map((entry) => {
      if (entry.kind === 'base')
        return {
          ...entry,
          state: { ...entry.state, favoredClassIds: [...favoredClassIds] },
        };
      if (entry.kind === 'classLevel')
        return {
          ...entry,
          state: { ...entry.state, classEntryId: levelClassId },
        };
      return entry;
    }),
  });
}

/** The Rogue choices the favored class control shows, and those ticked. */
const rogues = (view: ReturnType<typeof customizedRogue>) => {
  const offered = view.classChoices
    .filter((choice) => choice.name === 'Rogue')
    .map((choice) => choice._id);
  return {
    offered,
    ticked: offered.filter((id) => view.favoredClassIds.includes(id)),
  };
};

test("the favored classes offer one choice per class: the campaign's preferred copy, which the writer stores for either", () => {
  expect(rogues(customizedRogue({ favoredClassIds: [] }))).toEqual({
    offered: [copy],
    ticked: [],
  });
  expect(rogues(customizedRogue({ favoredClassIds: [copy] }))).toEqual({
    offered: [copy],
    ticked: [copy],
  });
});

test('a favored class saved as the original shows ticked on its class’s one choice', () => {
  expect(rogues(customizedRogue({ favoredClassIds: [original] }))).toEqual({
    offered: [copy],
    ticked: [copy],
  });
  expect(
    rogues(
      customizedRogue({ favoredClassIds: [original], levelClassId: copy }),
    ),
  ).toEqual({ offered: [copy], ticked: [copy] });
});

test('a Class Level of the original keeps the original as its class’s one choice and its name', () => {
  const view = customizedRogue({
    favoredClassIds: [copy],
    levelClassId: original,
  });
  expect(rogues(view)).toEqual({ offered: [original], ticked: [original] });
  expect(view.levels.map((level) => level.className)).toEqual(['Rogue']);
});
