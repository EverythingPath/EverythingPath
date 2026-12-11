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
import {
  promptPickRefusal,
  type PromptPickRefusalReason,
} from '../src/lib/character-sheet-prompt-picks';
import { readPoolPrompts } from '../src/lib/character-sheet-pool-prompts';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

// pool-pick-data (PRD #251): a pool prompt level takes its count of picks,
// and an option once across the levels of its list. On a Catalog Release of
// the committed party scope narrowed to character 11's rows, built from the
// pinned store and installed by the operator, in an ORDINARY campaign, an
// Exploiter Wizard picks arcanist exploits at the Exploiter Exploit's pool
// prompts (levels 1, 5, 9, 13 and 17, count 1, 24 members each) through the
// public functions a signed-in player's client calls: selectEntry and
// editSelection refuse a pick beyond the count and a repeated option, each
// with its typed reason; removePromptPick removes a pick. Characters by
// number only.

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
  const customize = (name: Key) =>
    owner.mutation(api.catalogCopies.customizeForCampaign, {
      ...scope,
      catalogEntryId: idOf(name),
      operationId: operationId(),
    });
  const row = async (entryId: Id<'characterSheetEntry'>) =>
    (await read()).calculated.resolvedEntries.find(
      ({ storedEntryId }) => storedEntryId === entryId,
    );
  return {
    read,
    source,
    pick,
    pickId,
    edit,
    remove,
    detach,
    customize,
    row,
    setExploiter,
  };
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
  'editSelection takes the chosen entry as given, so an option the campaign prefers a copy of is refused by the release check, where selectEntry saves the copy (pinned; queued: edit-selection-gaps)',
  async () => {
    const { read, pick, edit, customize, row } = await exploiterWizard(
      'Exploiter 1 preferred',
      1,
    );
    const preferred = await customize('dimensionalSlide');
    const picked = await pick('acidJet', 1);
    const before = (await read()).entries;
    await expect(
      edit(picked, { catalogEntryId: idOf('dimensionalSlide') }),
    ).rejects.toThrow(
      'Catalog Entry is not in the catalog; keep existing selections or choose another entry',
    );
    expect((await read()).entries).toEqual(before);
    const viaSelect = await pick('dimensionalSlide', 5);
    expect(await row(viaSelect)).toMatchObject({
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
