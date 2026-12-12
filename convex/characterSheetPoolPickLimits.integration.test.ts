/// <reference types="vite/client" />
// @vitest-environment edge-runtime
import { afterAll, beforeAll, expect, test } from 'vitest';
import { refuseRepeatedPaginatedQueries } from '../tests/convex-paginated-queries';
import { preloadCalledConvexModules } from '../tests/convex-modules';
import { releaseFixture } from '../tests/catalog-release-fixture';
import { createPartyReleaseBuilder } from '../tests/catalog/party-sheet-release';
import { installPartyRelease } from '../tests/catalog/party-release-install';
import { selectCharacterAuthority } from '../tests/character-authority';
import { pcgenOwnerEmissionFiles } from '../tests/fixtures/pcgen-file-lists/owner-emission-files';
import { computeFingerprint } from '../scripts/catalog/admission';
import {
  promptPickRefusal,
  type PromptPickRefusalReason,
} from '../src/lib/character-sheet-prompt-picks';
import { readPoolPrompts } from '../src/lib/character-sheet-pool-prompts';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { holdScheduledFunctions } from '../tests/catalog-copy-turns';

holdScheduledFunctions();

// pool-pick-data (PRD #251): a pool prompt level takes its count of picks,
// and an option once across the levels of its list. On a Catalog Release of
// the committed party scope narrowed to character 11's rows, built from the
// pinned store and installed by the operator, in an ORDINARY campaign, an
// Exploiter Wizard picks arcanist exploits at the Exploiter Exploit's pool
// prompts (levels 1, 5, 9, 13 and 17, count 1, 24 members each) through the
// public functions a signed-in player's client calls: selectEntry and
// editSelection refuse a pick beyond the count and a repeated option, each
// with its typed reason; removePromptPick removes a pick. Characters by
// number only. edit-selection-gaps: an edit that changes the chosen entry
// resolves and checks it as selectEntry does (the campaign's preferred copy,
// retired content); other edits keep a pick as saved.

const modules = import.meta.glob('./**/*.ts');
beforeAll(() => refuseRepeatedPaginatedQueries(schema, modules));
preloadCalledConvexModules({ modules, testFile: import.meta.url });

const slow = 120_000;
const keys = {
  wizard: 'pf1/0c4lYDywj6bQ0i8r',
  exploiter: 'everythingpath/wizard-exploiter-wizard',
  exploit: 'everythingpath/wizard-exploiter-wizard-exploiter-exploit',
  acidJet: 'pf1/bDES4OvFrtuMmPsW',
  potentMagic: 'pf1/ByZBsqXi9uhbPSJn',
  dimensionalSlide: 'pf1/P17L09Wh6jFpIPWh',
  toughness: 'pf1/8snLqsJN4LLL00Nq',
  improvedInitiative: 'pf1/Uuiu3p982omhMEPj',
} as const;
type Key = keyof typeof keys;
const list = 'Arcanist Exploit';

let builder: Awaited<ReturnType<typeof createPartyReleaseBuilder>>;
let fixture: Awaited<ReturnType<typeof releaseFixture>>;
const released = new Map<Key, Id<'catalogEntry'>>();
beforeAll(async () => {
  builder = await createPartyReleaseBuilder(['11'], {
    pcgenFiles: pcgenOwnerEmissionFiles,
  });
  const release = await builder.build({ number: 1 });
  fixture = await releaseFixture(modules);
  await selectCharacterAuthority(fixture.t, 'sheet');
  await installPartyRelease(fixture.t, {
    artifactPath: release.artifactPath,
    number: 1,
    activate: true,
  });
  const found = await fixture.t.run(async (ctx) => {
    const pairs: [Key, Id<'catalogEntry'>][] = [];
    for (const [name, key] of Object.entries(keys) as [Key, string][]) {
      const rows = await ctx.db
        .query('catalogEntry')
        .withIndex('by_scope_and_ruleIdentity', (q) =>
          q.eq('scope', 'global').eq('ruleIdentity', key),
        )
        .take(2);
      if (rows.length === 1 && rows[0]) pairs.push([name, rows[0]._id]);
    }
    return pairs;
  });
  for (const [name, id] of found) released.set(name, id);
}, slow);
afterAll(async () => {
  await builder?.dispose();
});

function idOf(name: Key) {
  const id = released.get(name);
  if (!id) throw new Error(`The release has no stored identity for ${name}.`);
  return id;
}

/** The refusal's `ConvexError` data. */
async function refusalOf(write: Promise<unknown>) {
  return await write.then(
    () => {
      throw new Error('The write was saved');
    },
    (error: { data?: unknown }) => error.data,
  );
}
const refused = (reason: PromptPickRefusalReason) => promptPickRefusal(reason);
const retiredRefusal =
  'Catalog Entry is retired; keep existing selections or choose another entry';

/**
 * edit-selection-gaps: the installed release with these definitions retired,
 * as a later release that drops them records it (the definition row moved to
 * a held retirement report keeping it as its last usable definition), until
 * the returned function restores them. The party scope cannot drop one
 * exploit, so the case moves the rows itself.
 */
async function retire(ruleIdentities: readonly string[]) {
  const moved = await fixture.t.run(async (ctx) => {
    const control = await ctx.db
      .query('catalogReleaseControl')
      .withIndex('by_key', (q) => q.eq('key', 'global'))
      .unique();
    const releaseId = control?.releaseId;
    if (!releaseId) throw new Error('No selected release');
    const rows = [];
    for (const key of ruleIdentities) {
      const row = await ctx.db
        .query('catalogReleaseRow')
        .withIndex('by_releaseId_and_kind_and_key', (q) =>
          q.eq('releaseId', releaseId).eq('kind', 'definition').eq('key', key),
        )
        .unique();
      if (!row) throw new Error(`The release does not define ${key}`);
      const { _id, _creationTime, ...body } = row;
      await ctx.db.delete('catalogReleaseRow', _id);
      const retirementId = await ctx.db.insert('catalogReleaseRow', {
        releaseId,
        batchIndex: row.batchIndex,
        kind: 'report',
        key: `retirement:${key}`,
        payload: {
          externalKey: key,
          kind: 'definition',
          state: 'held',
          lastUsableDefinition: row.payload,
          definitionFingerprint: computeFingerprint(row.payload),
        },
      });
      rows.push({ body, retirementId });
    }
    return rows;
  });
  return () =>
    fixture.t.run(async (ctx) => {
      for (const { body, retirementId } of moved) {
        await ctx.db.delete('catalogReleaseRow', retirementId);
        await ctx.db.insert('catalogReleaseRow', body);
      }
    });
}

/**
 * An Exploiter Wizard of `levels` levels in an ordinary campaign of its own,
 * so a campaign preference one case makes reaches no other.
 */
async function exploiterWizard(name: string, levels: number) {
  const { owner } = fixture;
  const ordinary = await fixture.t.run((ctx) =>
    ctx.db.insert('campaign', {
      name,
      description: '',
      organizationId: 'org',
      ownerId: 'test|owner',
    }),
  );
  const characterId = await owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId: ordinary,
    name,
    kind: 'pc',
    operationId: `create-${name}`,
  });
  const scope = { organizationId: 'org', campaignId: ordinary, characterId };
  let operation = 0;
  const operationId = () => `${name}-${(operation += 1)}`;
  const read = async () => {
    const sheet = await owner.query(api.characterSheet.read, { characterId });
    if (!sheet) throw new Error('No sheet');
    return sheet;
  };
  const first = (await read()).entries.find((row) => row.kind === 'classLevel');
  if (!first) throw new Error('No first Class Level');
  await owner.mutation(api.characterSheet.editClassLevel, {
    ...scope,
    entryId: first._id,
    classEntryId: idOf('wizard'),
    operationId: operationId(),
  });
  for (let level = 2; level <= levels; level++)
    await owner.mutation(api.characterSheet.addClassLevel, {
      ...scope,
      classEntryId: idOf('wizard'),
      operationId: operationId(),
    });
  const setExploiter = (selected: boolean) =>
    owner.mutation(api.characterSheet.setArchetypeSelected, {
      ...scope,
      classEntryId: idOf('wizard'),
      catalogEntryId: idOf('exploiter'),
      selected,
      operationId: operationId(),
    });
  await setExploiter(true);
  const exploit = (await read()).calculated.resolvedEntries.find(
    ({ entry }) =>
      'catalogEntryId' in entry && entry.catalogEntryId === idOf('exploit'),
  );
  if (!exploit || !('grantKey' in exploit.entry) || !exploit.entry.grantKey)
    throw new Error('Missing the Exploiter Exploit Grant');
  const grantKey = exploit.entry.grantKey;
  const source = (classLevel: number) => ({
    kind: 'prompt' as const,
    source: { kind: 'grant' as const, grantKey },
    list,
    classLevel,
  });
  const pickId = (catalogEntryId: Id<'catalogEntry'>, classLevel: number) =>
    owner.mutation(api.characterSheet.selectEntry, {
      ...scope,
      catalogEntryId,
      selectionSource: source(classLevel),
      operationId: operationId(),
    });
  const pick = (name: Key, classLevel: number) =>
    pickId(idOf(name), classLevel);
  const edit = (
    entryId: Id<'characterSheetEntry'>,
    change: {
      catalogEntryId?: Id<'catalogEntry'>;
      selectionSource?: ReturnType<typeof source>;
      notes?: string;
    },
  ) =>
    owner.mutation(api.characterSheet.editSelection, {
      ...scope,
      entryId,
      ...change,
      operationId: operationId(),
    });
  const remove = (entryId: Id<'characterSheetEntry'>) =>
    owner.mutation(api.characterSheet.removePromptPick, {
      ...scope,
      entryId,
      operationId: operationId(),
    });
  const detach = (entryId: Id<'characterSheetEntry'>) =>
    owner.mutation(api.catalogCopies.detach, {
      ...scope,
      target: { kind: 'entry', entryId },
      operationId: operationId(),
    });
  const customizeId = (catalogEntryId: Id<'catalogEntry'>) =>
    owner.mutation(api.catalogCopies.customizeForCampaign, {
      ...scope,
      catalogEntryId,
      operationId: operationId(),
    });
  const customize = (name: Key) => customizeId(idOf(name));
  const row = async (entryId: Id<'characterSheetEntry'>) =>
    (await read()).calculated.resolvedEntries.find(
      ({ storedEntryId }) => storedEntryId === entryId,
    );
  const keep = (entryId: Id<'characterSheetEntry'>) =>
    owner.mutation(api.characterSheet.setDormantEntryKept, {
      ...scope,
      target: { entryId },
      kept: true,
      operationId: operationId(),
    });
  const fillFeat = (name: Key) =>
    owner.mutation(api.characterSheet.fillSelectionSlot, {
      ...scope,
      slotId: 'feat:general',
      position: 0,
      catalogEntryId: idOf(name),
      operationId: operationId(),
    });
  /** The pool's members no other case picks, in the prompt's order. */
  const spareMembers = async () => {
    const exploit = (await read()).catalogEntries.find(
      ({ _id }) => _id === idOf('exploit'),
    );
    const [first] =
      exploit?.detail.kind === 'classFeature'
        ? (exploit.detail.picksByLevel ?? [])
        : [];
    const named = new Set<string>(Object.values(keys));
    return (first?.kind === 'pool' ? first.members : []).filter(
      ({ ruleIdentity }) => !named.has(ruleIdentity),
    );
  };
  return {
    read,
    source,
    pick,
    pickId,
    edit,
    remove,
    detach,
    customize,
    customizeId,
    row,
    setExploiter,
    keep,
    fillFeat,
    spareMembers,
    characterId,
    campaignId: ordinary,
  };
}

/** Moves the Character to another campaign through the public move. */
async function completeMove(
  characterId: Id<'character'>,
  destinationCampaignId: Id<'campaign'>,
) {
  const operationId = `move-${characterId}`;
  let progress = await fixture.owner.mutation(api.characterMoves.start, {
    characterId,
    operationId,
    destinationCampaignId,
  });
  for (let i = 0; i < 150 && progress.state !== 'completed'; i++)
    progress = await fixture.owner.mutation(api.characterMoves.resume, {
      characterId,
      operationId,
    });
  expect(progress.state).toBe('completed');
}

test(
  'the release gives the Exploiter Exploit five pool prompts of one Arcanist Exploit each, at levels 1, 5, 9, 13 and 17, with the same 24 members',
  async () => {
    const { read } = await exploiterWizard('Exploiter 1 prompts', 1);
    const exploit = (await read()).catalogEntries.find(
      ({ _id }) => _id === idOf('exploit'),
    );
    const prompts =
      exploit?.detail.kind === 'classFeature'
        ? (exploit.detail.picksByLevel ?? [])
        : [];
    expect(
      prompts.map((prompt) => [
        prompt.kind,
        prompt.classLevel,
        prompt.list,
        prompt.count,
        prompt.kind === 'pool' ? prompt.members.length : 0,
      ]),
    ).toEqual([1, 5, 9, 13, 17].map((level) => ['pool', level, list, 1, 24]));
    const [first, ...rest] = prompts;
    for (const prompt of rest) expect(prompt.members).toEqual(first?.members);
  },
  slow,
);

test(
  'selectEntry refuses a second pick at a count-1 level and an option picked at another level, by rule identity, so a Catalog Copy of it too, and saves nothing',
  async () => {
    const { read, pick, pickId, detach, customize, row } =
      await exploiterWizard('Exploiter 5', 5);
    const acidJet = await pick('acidJet', 1);
    expect(await row(acidJet)).toMatchObject({
      counting: true,
      dormant: false,
    });

    const before = (await read()).entries;
    expect(await refusalOf(pick('potentMagic', 1)), 'a second pick').toEqual(
      refused('countReached'),
    );
    expect(await refusalOf(pick('acidJet', 5)), 'a repeated option').toEqual(
      refused('alreadyPicked'),
    );
    expect((await read()).entries).toEqual(before);

    // Detached, the pick holds a Catalog Copy: another entry with the
    // option's rule identity, so the original is still the same option.
    await detach(acidJet);
    const copied = await row(acidJet);
    expect(copied?.entry).not.toMatchObject({
      catalogEntryId: idOf('acidJet'),
    });
    const detached = (await read()).entries;
    expect(
      await refusalOf(pick('acidJet', 5)),
      'the original of a copy picked at another level',
    ).toEqual(refused('alreadyPicked'));
    expect((await read()).entries).toEqual(detached);
    // A campaign copy of the member is the same option too.
    const campaignCopy = await customize('acidJet');
    const customized = (await read()).entries;
    expect(
      await refusalOf(pickId(campaignCopy, 5)),
      'a campaign copy of it',
    ).toEqual(refused('alreadyPicked'));
    expect((await read()).entries).toEqual(customized);

    const potentMagic = await pick('potentMagic', 5);
    expect(await row(potentMagic)).toMatchObject({
      counting: true,
      dormant: false,
    });
  },
  slow,
);

test(
  'editSelection refuses moving a pick to a full level and changing it to an option picked at another level; changing a pick in place succeeds',
  async () => {
    const { read, source, pick, edit, row } = await exploiterWizard(
      'Exploiter 5 edits',
      5,
    );
    const acidJet = await pick('acidJet', 1);
    const potentMagic = await pick('potentMagic', 5);

    const before = (await read()).entries;
    expect(
      await refusalOf(edit(potentMagic, { selectionSource: source(1) })),
      'to a full level',
    ).toEqual(refused('countReached'));
    expect(
      await refusalOf(edit(potentMagic, { catalogEntryId: idOf('acidJet') })),
      'to an option picked at another level',
    ).toEqual(refused('alreadyPicked'));
    expect(
      await refusalOf(
        edit(potentMagic, {
          catalogEntryId: idOf('dimensionalSlide'),
          selectionSource: source(1),
        }),
      ),
      'both, to a full level',
    ).toEqual(refused('countReached'));
    expect((await read()).entries).toEqual(before);

    // The edited pick is left out of its own level's count and of the
    // repeat: another option in place, and back.
    await edit(acidJet, { catalogEntryId: idOf('dimensionalSlide') });
    expect(await row(acidJet)).toMatchObject({
      counting: true,
      dormant: false,
      entry: { catalogEntryId: idOf('dimensionalSlide') },
    });
    await edit(acidJet, {
      catalogEntryId: idOf('acidJet'),
      selectionSource: source(1),
    });
    expect(await row(acidJet)).toMatchObject({
      counting: true,
      entry: { catalogEntryId: idOf('acidJet') },
    });
    // Its own option, moved to an empty level.
    await edit(potentMagic, { selectionSource: source(9) });
    expect(await row(potentMagic)).toMatchObject({
      entry: { selectionSource: source(9) },
    });
  },
  slow,
);

test(
  'a pick at a class level the Character has not reached is accepted and counts, as today (queued: pool-pick-unreached-dormant)',
  async () => {
    // Character 11 is a Wizard 4: only the 1st-level prompt is reached. The
    // owner decides whether a 5th-level pick waits for Wizard 5.
    const { read, pick, row } = await exploiterWizard('Exploiter 4', 4);
    const acidJet = await pick('acidJet', 1);
    const unreached = await pick('potentMagic', 5);
    expect(await row(unreached)).toMatchObject({
      counting: true,
      dormant: false,
    });
    // The pool prompt reader lists it at its level, not reached.
    expect(
      readPoolPrompts(await read()).map(({ name, className, levels }) => ({
        name,
        className,
        levels: levels.map(({ classLevel, reached, picks, members }) => ({
          classLevel,
          reached,
          picks: picks.map(({ entryId, counting }) => ({ entryId, counting })),
          members: members.length,
        })),
      })),
    ).toEqual([
      {
        name: 'Exploiter Exploit',
        className: 'Wizard',
        levels: [
          {
            classLevel: 1,
            reached: true,
            picks: [{ entryId: acidJet, counting: true }],
            members: 24,
          },
          {
            classLevel: 5,
            reached: false,
            picks: [{ entryId: unreached, counting: true }],
            members: 24,
          },
          ...[9, 13, 17].map((classLevel) => ({
            classLevel,
            reached: false,
            picks: [],
            members: 24,
          })),
        ],
      },
    ]);
  },
  slow,
);

test(
  'editSelection, changing a pick to an option the campaign prefers a copy of, saves the copy, as selectEntry does',
  async () => {
    const { pick, edit, remove, customize, row } = await exploiterWizard(
      'Exploiter 1 preferred',
      1,
    );
    const preferred = await customize('dimensionalSlide');
    const picked = await pick('acidJet', 1);
    // selectEntry of the same option, at the level the Character has not
    // reached, saves the copy; removed, so the edit below picks it once.
    const viaSelect = await pick('dimensionalSlide', 5);
    expect(await row(viaSelect)).toMatchObject({
      entry: { catalogEntryId: preferred },
    });
    await remove(viaSelect);
    await edit(picked, { catalogEntryId: idOf('dimensionalSlide') });
    expect(await row(picked)).toMatchObject({
      counting: true,
      dormant: false,
      entry: { catalogEntryId: preferred },
    });
  },
  slow,
);

test(
  'editSelection refuses changing a pick to an option whose preferred copy is picked at another level (alreadyPicked), by the resolved copy, and saves nothing',
  async () => {
    const { read, pick, edit, customize, row } = await exploiterWizard(
      'Exploiter 5 preferred repeat',
      5,
    );
    const preferred = await customize('dimensionalSlide');
    const slide = await pick('dimensionalSlide', 1);
    expect(await row(slide)).toMatchObject({
      entry: { catalogEntryId: preferred },
    });
    const acidJet = await pick('acidJet', 5);
    const before = (await read()).entries;
    expect(
      await refusalOf(
        edit(acidJet, { catalogEntryId: idOf('dimensionalSlide') }),
      ),
    ).toEqual(refused('alreadyPicked'));
    expect((await read()).entries).toEqual(before);
  },
  slow,
);

test(
  "editSelection refuses changing a pick to retired content with selectEntry's message, and saves nothing",
  async () => {
    const { read, source, pick, pickId, edit, spareMembers } =
      await exploiterWizard('Exploiter 5 retired target', 5);
    const [spare] = await spareMembers();
    if (!spare) throw new Error('No spare member');
    const acidJet = await pick('acidJet', 1);
    const restore = await retire([spare.ruleIdentity]);
    try {
      const before = (await read()).entries;
      await expect(
        pickId(spare.catalogEntryId as Id<'catalogEntry'>, 5),
        'selectEntry',
      ).rejects.toThrow(retiredRefusal);
      await expect(
        edit(acidJet, {
          catalogEntryId: spare.catalogEntryId as Id<'catalogEntry'>,
        }),
        'the option changed',
      ).rejects.toThrow(retiredRefusal);
      await expect(
        edit(acidJet, {
          catalogEntryId: spare.catalogEntryId as Id<'catalogEntry'>,
          selectionSource: source(5),
        }),
        'the option and the level changed',
      ).rejects.toThrow(retiredRefusal);
      expect((await read()).entries).toEqual(before);
    } finally {
      await restore();
    }
  },
  slow,
);

test(
  'a Character that holds an original and joins a campaign preferring a copy of it keeps the original when editSelection resends it with another change',
  async () => {
    const arriving = await exploiterWizard('Exploiter 5 arriving', 5);
    const destination = await exploiterWizard('Exploiter 1 destination', 1);
    const held = await arriving.pick('dimensionalSlide', 1);
    const preferred = await destination.customize('dimensionalSlide');
    await completeMove(arriving.characterId, destination.campaignId);
    const stored = async () =>
      (await arriving.read()).entries.find(({ _id }) => _id === held);
    // Arrival keeps the carried original: the preference is for new picks.
    expect(await stored()).toMatchObject({
      catalogEntryId: idOf('dimensionalSlide'),
    });
    await fixture.owner.mutation(api.characterSheet.editSelection, {
      organizationId: 'org',
      campaignId: destination.campaignId,
      characterId: arriving.characterId,
      entryId: held,
      catalogEntryId: idOf('dimensionalSlide'),
      notes: 'Carried from the first campaign',
      operationId: 'arrived-note',
    });
    const after = await stored();
    expect(after).toMatchObject({
      catalogEntryId: idOf('dimensionalSlide'),
      notes: 'Carried from the first campaign',
    });
    expect(after).not.toMatchObject({ catalogEntryId: preferred });
  },
  slow,
);

test(
  'a pick whose entry is retired keeps its edits: notes, a source-only edit and Keep save it as it is, and changing it to the entry it holds, or to the original of the preferred copy it holds, changes nothing',
  async () => {
    const {
      read,
      source,
      pickId,
      edit,
      customizeId,
      row,
      keep,
      setExploiter,
      spareMembers,
    } = await exploiterWizard('Exploiter 5 retired picks', 5);
    const [held, copied] = await spareMembers();
    if (!held || !copied) throw new Error('No spare members');
    const heldId = held.catalogEntryId as Id<'catalogEntry'>;
    const copiedId = copied.catalogEntryId as Id<'catalogEntry'>;
    const preferred = await customizeId(copiedId);
    const heldPick = await pickId(heldId, 1);
    const copiedPick = await pickId(copiedId, 5);
    expect(await row(copiedPick)).toMatchObject({
      entry: { catalogEntryId: preferred },
    });
    const restore = await retire([held.ruleIdentity, copied.ruleIdentity]);
    try {
      await edit(heldPick, { notes: 'Still known' });
      await edit(heldPick, { selectionSource: source(9) });
      expect(await row(heldPick)).toMatchObject({
        entry: {
          catalogEntryId: heldId,
          notes: 'Still known',
          selectionSource: source(9),
        },
      });

      const before = (await read()).entries;
      await edit(heldPick, { catalogEntryId: heldId });
      await edit(copiedPick, { catalogEntryId: copiedId });
      expect((await read()).entries).toEqual(before);

      await setExploiter(false);
      await keep(heldPick);
      expect(await row(heldPick)).toMatchObject({
        dormant: true,
        entry: { catalogEntryId: heldId, kept: true },
      });
    } finally {
      await restore();
    }
  },
  slow,
);

test(
  "editSelection, changing a feat slot's Selection to a feat the campaign prefers a copy of, saves the copy, as filling the slot does",
  async () => {
    const { fillFeat, edit, customize, row } = await exploiterWizard(
      'Exploiter 1 feat copy',
      1,
    );
    const toughness = await fillFeat('toughness');
    const preferred = await customize('improvedInitiative');
    await edit(toughness, { catalogEntryId: idOf('improvedInitiative') });
    expect(await row(toughness)).toMatchObject({
      entry: { catalogEntryId: preferred },
    });
  },
  slow,
);

test(
  'removePromptPick removes an exploit pick, counting, then dormant once the Exploiter is deselected, and nothing else',
  async () => {
    const { read, pick, remove, row, setExploiter } = await exploiterWizard(
      'Exploiter 1 removal',
      1,
    );
    const acidJet = await pick('acidJet', 1);
    const before = (await read()).entries;
    await remove(acidJet);
    expect((await read()).entries).toEqual(
      before.filter(({ _id }) => _id !== acidJet),
    );
    // The level reads unpicked again: a new pick there is accepted.
    const potentMagic = await pick('potentMagic', 1);
    const unreached = await pick('acidJet', 5);

    await setExploiter(false);
    expect(await row(potentMagic)).toMatchObject({
      counting: false,
      dormant: true,
    });
    const dormant = (await read()).entries;
    await remove(potentMagic);
    expect((await read()).entries).toEqual(
      dormant.filter(({ _id }) => _id !== potentMagic),
    );
    expect(await row(unreached)).toMatchObject({ dormant: true });
  },
  slow,
);
