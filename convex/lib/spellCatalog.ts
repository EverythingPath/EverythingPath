import { ConvexError } from 'convex/values';
import { recordCatalogImpactSpellReference } from './catalogReleaseImpact';
import type { WithoutSystemFields } from 'convex/server';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { listCatalogDependencies } from './characterSheetData';
import type { LoadedCharacterSheet } from './characterSheet';
import {
  effectiveSpellListLevel,
  type ResolvedArchetypeSpellList,
} from '../../src/lib/character-sheet-archetype-casting';
import {
  addSpellCatalogSummaryRows,
  maxSpellBrowserMetadataRows,
  updateSpellCatalogSummary,
} from './spellCatalogSummary';
import {
  projectSelectedCatalogDefinition,
  readSelectedCatalogBoundary,
} from './catalogReleaseBoundary';
import { spellListName } from '../../src/lib/character-sheet-casting-copy';

const maxCastingListsPerSpell = 64;

/** One Spell's index rows, refusing more casting lists than a sheet allows. */
export async function takeSpellListRows<Row>(query: {
  take(count: number): Promise<Row[]>;
}) {
  const rows = await query.take(maxCastingListsPerSpell + 1);
  if (rows.length > maxCastingListsPerSpell)
    throw new ConvexError('Spell has too many casting lists');
  return rows;
}

export type SpellCatalogSheet = Pick<
  LoadedCharacterSheet,
  'character' | 'entries' | 'catalogEntries'
> & {
  calculated?: {
    spellcastings: readonly {
      classEntryId: string;
      spellList: ResolvedArchetypeSpellList;
    }[];
  };
};

/** A Spellcasting's effective list (#422), or the class's own list. */
export function spellcastingListFor(
  sheet: SpellCatalogSheet,
  castingClassId: string,
  classTag: string | undefined,
): ResolvedArchetypeSpellList {
  return (
    sheet.calculated?.spellcastings.find(
      (casting) => casting.classEntryId === castingClassId,
    )?.spellList ?? {
      classTag: classTag ?? null,
      name: classTag ? spellListName(classTag) : null,
      added: [],
      removed: [],
      unresolved: [],
    }
  );
}

/** Whether a Spell is on an effective list, and the level the browser files it at. */
export function spellListPlacement({
  list,
  ruleIdentity,
  levels,
  recordedLevel,
}: {
  list: ResolvedArchetypeSpellList;
  ruleIdentity: string;
  levels: Readonly<Record<string, number>>;
  /** The recorded Spell's own level, or undefined when it is not recorded. */
  recordedLevel: number | null | undefined;
}) {
  const listLevel = effectiveSpellListLevel(list, { ruleIdentity, levels });
  const lowest = Object.values(levels).length
    ? Math.min(...Object.values(levels))
    : null;
  const onList = typeof listLevel === 'number';
  return {
    onList,
    level: onList
      ? listLevel
      : recordedLevel !== undefined
        ? (recordedLevel ?? lowest)
        : lowest,
  };
}

export async function reconcileSpellDefinition({
  ctx,
  sheet,
  catalogEntryId,
}: {
  ctx: MutationCtx;
  sheet: SpellCatalogSheet;
  catalogEntryId: Id<'catalogEntry'>;
}) {
  const rawDefinition = await ctx.db.get('catalogEntry', catalogEntryId);
  const definition = rawDefinition
    ? await projectSelectedCatalogDefinition(ctx, rawDefinition)
    : null;
  if (definition?.detail.kind !== 'spell') return;
  if (!belongsToSheet({ definition, sheet }))
    throw new ConvexError('Spell does not belong to this Character');
  if (definition.importedSpell && definition.scope === 'character') {
    const isNeeded =
      sheet.entries.some(
        (entry) =>
          'catalogEntryId' in entry && entry.catalogEntryId === catalogEntryId,
      ) ||
      sheet.catalogEntries.some(
        (catalog) =>
          catalog._id !== catalogEntryId &&
          listCatalogDependencies(catalog).some(
            ({ id }) => id === catalogEntryId,
          ),
      );
    const browseOnly = isNeeded ? undefined : true;
    if (definition.browseOnly !== browseOnly)
      await ctx.db.patch('catalogEntry', catalogEntryId, { browseOnly });
    sheet.catalogEntries = sheet.catalogEntries.filter(
      (row) => row._id !== catalogEntryId,
    );
    if (isNeeded) sheet.catalogEntries.push({ ...definition, browseOnly });
  }
  const previous = await takeSpellListRows(
    ctx.db
      .query('spellCatalogIndex')
      .withIndex('by_characterId_and_ruleIdentity', (q) =>
        q
          .eq('characterId', sheet.character._id)
          .eq('ruleIdentity', definition.ruleIdentity),
      ),
  );
  // Rows installed before identity indexing are reconciled without crossing sheets.
  for (const catalog of [
    definition,
    ...sheet.catalogEntries.filter(
      (catalog) => catalog.ruleIdentity === definition.ruleIdentity,
    ),
  ]) {
    const legacyRows = await takeSpellListRows(
      ctx.db
        .query('spellCatalogIndex')
        .withIndex('by_characterId_and_catalogEntryId', (q) =>
          q
            .eq('characterId', sheet.character._id)
            .eq('catalogEntryId', catalog._id),
        ),
    );
    previous.push(
      ...legacyRows.filter(
        (row) =>
          row.characterId === sheet.character._id &&
          row.ruleIdentity === undefined,
      ),
    );
  }
  await writeSpellRows({
    ctx,
    sheet,
    previous,
    built: await buildDefinitionRows({ ctx, sheet, definition }),
  });
}

type BuiltSpellRow = NonNullable<ReturnType<typeof buildSpellIndexRow>>;

/** Each casting class's row for a Spell definition. */
async function buildDefinitionRows({
  ctx,
  sheet,
  definition,
}: {
  ctx: MutationCtx;
  sheet: SpellCatalogSheet;
  definition: Doc<'catalogEntry'>;
}) {
  if (definition.detail.kind !== 'spell') return [];
  const spell = {
    _id: definition._id,
    name: definition.name,
    school: definition.detail.school ?? '',
    levels: definition.detail.levels ?? {},
  };
  return (await readCastingClasses({ ctx, sheet })).flatMap((castingClass) => {
    const built = buildSpellIndexRow({
      sheet,
      castingClass,
      ruleIdentity: definition.ruleIdentity,
      spell,
    });
    return built
      ? [
          {
            ...built,
            selectedDefinition: built.selectedDefinition ?? definition,
          },
        ]
      : [];
  });
}

/** Whether a stored row already says what a built row says. */
function isSameSpellRow(
  held: Doc<'spellCatalogIndex'>,
  row: BuiltSpellRow['row'],
) {
  const levels = (value: Record<string, number> | undefined) =>
    value && JSON.stringify(Object.entries(value).sort());
  return (
    held.castingClassId === row.castingClassId &&
    held.catalogEntryId === row.catalogEntryId &&
    held.ruleIdentity === row.ruleIdentity &&
    held.name === row.name &&
    held.school === row.school &&
    held.level === row.level &&
    held.available === row.available &&
    held.recorded === row.recorded &&
    levels(held.levels) === levels(row.levels)
  );
}

/**
 * Leaves a Spell's rows as `built` says: a previous row equal to a built
 * row is kept, every other previous row is removed, and a built row with no
 * equal is inserted, so rows that are already right cost no write. The
 * Character's reference to each built row's definition is recorded for
 * release impact.
 */
async function writeSpellRows({
  ctx,
  sheet,
  previous,
  built,
}: {
  ctx: MutationCtx;
  sheet: SpellCatalogSheet;
  previous: readonly Doc<'spellCatalogIndex'>[];
  built: readonly (BuiltSpellRow & {
    selectedDefinition: Doc<'catalogEntry'>;
  })[];
}) {
  const unmatched = new Map(previous.map((row) => [row._id, row]));
  const inserted = [];
  for (const { row } of built) {
    const same = [...unmatched.values()].find((held) =>
      isSameSpellRow(held, row),
    );
    if (same) unmatched.delete(same._id);
    else inserted.push(row);
  }
  for (const row of unmatched.values()) {
    await updateSpellCatalogSummary({ ctx, row, delta: -1 });
    await ctx.db.delete('spellCatalogIndex', row._id);
  }
  for (const row of inserted) {
    await ctx.db.insert('spellCatalogIndex', row);
    await updateSpellCatalogSummary({ ctx, row, delta: 1 });
  }
  for (const { selectedDefinition } of built)
    await recordCatalogImpactSpellReference(
      ctx,
      sheet.character._id,
      selectedDefinition,
    );
}

/**
 * Rewrite a Spell's rows once a definition behind them is gone. They follow a
 * definition the rows still use, else the Character's own definition of that
 * Spell, else the original a deleted copy was made from. With none left, rows
 * naming missing definitions are removed.
 */
export async function reconcileSpellIdentity({
  ctx,
  sheet,
  ruleIdentity,
  removed,
}: {
  ctx: MutationCtx;
  sheet: SpellCatalogSheet;
  ruleIdentity: string;
  removed?: Pick<Doc<'catalogEntry'>, '_id' | 'copiedFrom'>;
}) {
  const rows = await takeSpellListRows(
    ctx.db
      .query('spellCatalogIndex')
      .withIndex('by_characterId_and_ruleIdentity', (q) =>
        q
          .eq('characterId', sheet.character._id)
          .eq('ruleIdentity', ruleIdentity),
      ),
  );
  const own = await takeSpellListRows(
    ctx.db
      .query('catalogEntry')
      .withIndex('by_characterId_and_ruleIdentity', (q) =>
        q
          .eq('characterId', sheet.character._id)
          .eq('ruleIdentity', ruleIdentity),
      ),
  );
  const candidates = [
    ...rows.filter((row) => !row.recorded).map((row) => row.catalogEntryId),
    ...rows.filter((row) => row.recorded).map((row) => row.catalogEntryId),
    ...own.sort(compareOwnSpells).map((row) => row._id),
    ...(removed?.copiedFrom ? [removed.copiedFrom] : []),
  ];
  for (const id of new Set(candidates)) {
    if (id === removed?._id) continue;
    const definition = await ctx.db.get('catalogEntry', id);
    if (
      definition?.detail.kind === 'spell' &&
      definition.ruleIdentity === ruleIdentity &&
      belongsToSheet({ definition, sheet })
    )
      return await reconcileSpellDefinition({
        ctx,
        sheet,
        catalogEntryId: id,
      });
  }
  for (const row of rows) {
    if (await ctx.db.get('catalogEntry', row.catalogEntryId)) continue;
    await updateSpellCatalogSummary({ ctx, row, delta: -1 });
    await ctx.db.delete('spellCatalogIndex', row._id);
  }
}

/** Among a Character's own definitions of one Spell: the imported one, then a one-off, then a copy. */
function compareOwnSpells(
  left: Doc<'catalogEntry'>,
  right: Doc<'catalogEntry'>,
) {
  const preference = (row: Doc<'catalogEntry'>) =>
    row.copiedFrom ? 2 : row.importedSpell ? 0 : 1;
  return preference(left) - preference(right);
}

function belongsToSheet({
  definition,
  sheet,
}: {
  definition: Doc<'catalogEntry'>;
  sheet: SpellCatalogSheet;
}) {
  return (
    definition.scope === 'global' ||
    (definition.scope === 'campaign' &&
      definition.campaignId === sheet.character.campaignId) ||
    (definition.scope === 'character' &&
      definition.characterId === sheet.character._id)
  );
}

export async function deleteSpellCatalogIndex(
  ctx: MutationCtx,
  catalogEntryId: Id<'catalogEntry'>,
) {
  const rows = await takeSpellListRows(
    ctx.db
      .query('spellCatalogIndex')
      .withIndex('by_catalogEntryId', (q) =>
        q.eq('catalogEntryId', catalogEntryId),
      ),
  );
  for (const row of rows) {
    await updateSpellCatalogSummary({ ctx, row, delta: -1 });
    await ctx.db.delete('spellCatalogIndex', row._id);
  }
}

/** The Character's casting classes, browse-only seeds included. */
async function readCastingClasses({
  ctx,
  sheet,
}: {
  ctx: MutationCtx;
  sheet: SpellCatalogSheet;
}) {
  // Browse-only classes are not loaded with the sheet, yet a Spellcasting
  // taken later still needs their lists indexed.
  const browseOnlyClasses = await ctx.db
    .query('catalogEntry')
    .withIndex('by_characterId_and_browseOnly_and_detail_kind', (q) =>
      q
        .eq('characterId', sheet.character._id)
        .eq('browseOnly', true)
        .eq('detail.kind', 'class'),
    )
    .take(257);
  if (browseOnlyClasses.length > 256)
    throw new ConvexError('Character has too many classes');
  const loadedIds = new Set(sheet.catalogEntries.map((row) => row._id));
  const classes = [
    ...sheet.catalogEntries,
    ...browseOnlyClasses.filter((row) => !loadedIds.has(row._id)),
  ].filter(
    (row) =>
      row.detail.kind === 'class' &&
      'casting' in row.detail &&
      row.detail.casting,
  );
  if (classes.length > 64)
    throw new ConvexError('Character has too many casting lists');
  return classes;
}

/** The Spell a Spellcasting recorded under this rule identity, if any. */
function findRecordedSpell({
  sheet,
  castingClassId,
  ruleIdentity,
}: {
  sheet: SpellCatalogSheet;
  castingClassId: Id<'catalogEntry'>;
  ruleIdentity: string;
}) {
  const entry = sheet.entries
    .filter(
      (row) =>
        row.kind === 'spell' &&
        !row.grantKey &&
        sheet.catalogEntries.some(
          (catalog) =>
            catalog._id === row.catalogEntryId &&
            catalog.ruleIdentity === ruleIdentity,
        ) &&
        row.state.castingClassId === castingClassId,
    )
    .at(-1);
  if (entry?.kind !== 'spell') return undefined;
  return {
    level: entry.state.level ?? null,
    definition: sheet.catalogEntries.find(
      (catalog) => catalog._id === entry.catalogEntryId,
    ),
  };
}

/** One Spellcasting's browser row for a Spell: its recorded copy, else `spell`. */
function buildSpellIndexRow({
  sheet,
  castingClass,
  ruleIdentity,
  spell,
}: {
  sheet: SpellCatalogSheet;
  castingClass: Doc<'catalogEntry'>;
  ruleIdentity: string;
  spell: {
    _id: Id<'catalogEntry'>;
    name: string;
    school: string;
    levels: Record<string, number>;
  };
}) {
  if (
    castingClass.detail.kind !== 'class' ||
    !('casting' in castingClass.detail) ||
    !castingClass.detail.casting
  )
    return null;
  const recorded = findRecordedSpell({
    sheet,
    castingClassId: castingClass._id,
    ruleIdentity,
  });
  const recordedDetail = recorded?.definition?.detail;
  if (recordedDetail && recordedDetail.kind !== 'spell') return null;
  const selected =
    recorded?.definition && recordedDetail
      ? {
          _id: recorded.definition._id,
          name: recorded.definition.name,
          school: recordedDetail.school ?? '',
          levels: recordedDetail.levels ?? {},
        }
      : spell;
  const { onList, level } = spellListPlacement({
    list: spellcastingListFor(
      sheet,
      castingClass._id,
      castingClass.detail.casting.classTag,
    ),
    ruleIdentity,
    levels: selected.levels,
    recordedLevel: recorded?.level,
  });
  return {
    selectedDefinition: recorded?.definition,
    row: {
      characterId: sheet.character._id,
      ruleIdentity,
      levels: selected.levels,
      catalogEntryId: selected._id,
      castingClassId: castingClass._id,
      level,
      school: selected.school,
      name: selected.name,
      available: onList || Boolean(recorded),
      recorded: Boolean(recorded),
    },
  };
}

/**
 * Writes one casting class's row for a Spell definition, the row an edit of
 * that Spell writes, and records the Character's reference to the definition
 * the row names for release impact. The caller adds the row to the summary.
 */
async function insertSpellIndexRow({
  ctx,
  sheet,
  castingClass,
  definition,
}: {
  ctx: MutationCtx;
  sheet: SpellCatalogSheet;
  castingClass: Doc<'catalogEntry'>;
  definition: Doc<'catalogEntry'>;
}) {
  if (definition.detail.kind !== 'spell') return null;
  const built = buildSpellIndexRow({
    sheet,
    castingClass,
    ruleIdentity: definition.ruleIdentity,
    spell: {
      _id: definition._id,
      name: definition.name,
      school: definition.detail.school ?? '',
      levels: definition.detail.levels ?? {},
    },
  });
  if (!built) return null;
  await ctx.db.insert('spellCatalogIndex', built.row);
  await recordCatalogImpactSpellReference(
    ctx,
    sheet.character._id,
    built.selectedDefinition ?? definition,
  );
  return built.row;
}

/** A casting class's rows, read in one index range. */
async function readSpellcastingRows({
  ctx,
  characterId,
  castingClassId,
}: {
  ctx: MutationCtx;
  characterId: Id<'character'>;
  castingClassId: Id<'catalogEntry'>;
}) {
  const rows = await ctx.db
    .query('spellCatalogIndex')
    .withIndex('by_characterId_and_castingClassId_and_name', (q) =>
      q.eq('characterId', characterId).eq('castingClassId', castingClassId),
    )
    .take(8193);
  if (rows.length > 8192)
    throw new ConvexError('Spellcasting catalog is too large to index');
  return rows;
}

/**
 * Definitions a write holds already: a row naming one is checked without a
 * read of its own. When the write skipped a campaign part, `isComplete` is
 * false: a row naming a definition it does not hold may belong to that part,
 * so it is left as it is, without a read.
 */
type KnownDefinitions = {
  byId: ReadonlyMap<Id<'catalogEntry'>, Doc<'catalogEntry'>>;
  isComplete: boolean;
};

/** The campaign parts a write reads; `isSkipped` when either is past a bound. */
type CampaignParts = {
  copies: readonly Doc<'catalogEntry'>[];
  homebrew: readonly Doc<'catalogEntry'>[];
  isSkipped: boolean;
};

const skippedParts: CampaignParts = {
  copies: [],
  homebrew: [],
  isSkipped: true,
};

function knownDefinitions(
  sheet: SpellCatalogSheet,
  parts: CampaignParts,
): KnownDefinitions {
  return {
    byId: new Map(
      [...sheet.catalogEntries, ...parts.copies, ...parts.homebrew].map(
        (row) => [row._id, row],
      ),
    ),
    isComplete: !parts.isSkipped,
  };
}

/** The Spells of the parts a class indexes: preferred Spell copies, then homebrew Spells. */
function partSpells(parts: CampaignParts) {
  return [
    ...parts.copies.filter(
      (row) => row.campaignPreference && row.detail.kind === 'spell',
    ),
    ...parts.homebrew.filter((row) => row.detail.kind === 'spell'),
  ];
}

function isCastingClass(row: Doc<'catalogEntry'>) {
  return Boolean(
    row.detail.kind === 'class' &&
    'casting' in row.detail &&
    row.detail.casting,
  );
}

/** Each casting class's rows, the classes that appear included, each class read once. */
async function readClassRows({
  ctx,
  sheet,
  targets,
}: {
  ctx: MutationCtx;
  sheet: SpellCatalogSheet;
  targets: readonly Doc<'catalogEntry'>[];
}) {
  const classRows = new Map<Id<'catalogEntry'>, Doc<'spellCatalogIndex'>[]>();
  for (const castingClass of [
    ...(await readCastingClasses({ ctx, sheet })),
    ...targets,
  ])
    if (!classRows.has(castingClass._id))
      classRows.set(
        castingClass._id,
        await readSpellcastingRows({
          ctx,
          characterId: sheet.character._id,
          castingClassId: castingClass._id,
        }),
      );
  return classRows;
}

/**
 * Each class's rule identities, and for each identity the row another class
 * copies, taken from the class with the most rows first.
 */
async function readHeldIdentities({
  ctx,
  sheet,
  known,
  classRows,
}: {
  ctx: MutationCtx;
  sheet: SpellCatalogSheet;
  known: KnownDefinitions;
  classRows: ReadonlyMap<
    Id<'catalogEntry'>,
    readonly Doc<'spellCatalogIndex'>[]
  >;
}) {
  const held = new Map<Id<'catalogEntry'>, Set<string>>();
  const sources = new Map<string, Doc<'spellCatalogIndex'>>();
  for (const [castingClassId, rows] of [...classRows].sort(
    ([, left], [, right]) => right.length - left.length,
  )) {
    const identities = new Set<string>();
    for (const row of rows) {
      const ruleIdentity =
        row.ruleIdentity ??
        (await readRowSpell({ ctx, sheet, row, known })).ruleIdentity;
      if (!ruleIdentity) continue;
      identities.add(ruleIdentity);
      if (!sources.has(ruleIdentity)) sources.set(ruleIdentity, row);
    }
    held.set(castingClassId, identities);
  }
  return { held, sources };
}

/**
 * Index for each class that appears the Spells another class's rows hold.
 * A Spell whose row names a definition that is gone, or not the Character's
 * to use, is never copied; it is returned as stale, for its rows to be
 * repaired. A Spell whose row names a definition of a skipped part that the
 * write does not hold is not copied either, and costs no read.
 */
async function copyHeldSpells({
  ctx,
  sheet,
  known,
  targets,
  held,
  sources,
}: {
  ctx: MutationCtx;
  sheet: SpellCatalogSheet;
  known: KnownDefinitions;
  targets: readonly Doc<'catalogEntry'>[];
  held: ReadonlyMap<Id<'catalogEntry'>, Set<string>>;
  sources: ReadonlyMap<string, Doc<'spellCatalogIndex'>>;
}) {
  const copied = new Map<string, SpellIndexDefinition | null | undefined>();
  const stale = new Set<string>();
  const added = [];
  for (const castingClass of targets) {
    const identities = held.get(castingClass._id) ?? new Set<string>();
    for (const [ruleIdentity, row] of sources) {
      if (identities.has(ruleIdentity)) continue;
      identities.add(ruleIdentity);
      if (!copied.has(ruleIdentity))
        copied.set(
          ruleIdentity,
          (await readRowSpell({ ctx, sheet, row, known })).definition,
        );
      const spell = copied.get(ruleIdentity);
      if (spell === undefined) continue;
      if (!spell) {
        stale.add(ruleIdentity);
        continue;
      }
      const built = buildSpellIndexRow({
        sheet,
        castingClass,
        ruleIdentity,
        spell,
      });
      if (!built) continue;
      await ctx.db.insert('spellCatalogIndex', built.row);
      added.push(built.row);
    }
  }
  return { added, stale };
}

/**
 * Index for each class that appears each Spell of `spells` whose rule
 * identity it has no row for, the first definition of an identity standing
 * for it: the row `reconcileSpellDefinition` writes for that definition.
 */
async function indexMissingSpells({
  ctx,
  sheet,
  targets,
  held,
  spells,
}: {
  ctx: MutationCtx;
  sheet: SpellCatalogSheet;
  targets: readonly Doc<'catalogEntry'>[];
  held: ReadonlyMap<Id<'catalogEntry'>, Set<string>>;
  spells: readonly Doc<'catalogEntry'>[];
}) {
  if (!spells.length) return [];
  const boundary = await readSelectedCatalogBoundary(ctx);
  const added = [];
  for (const castingClass of targets) {
    const identities = held.get(castingClass._id) ?? new Set<string>();
    for (const stored of spells) {
      if (identities.has(stored.ruleIdentity)) continue;
      identities.add(stored.ruleIdentity);
      const row = await insertSpellIndexRow({
        ctx,
        sheet,
        castingClass,
        definition: await projectSelectedCatalogDefinition(
          ctx,
          stored,
          boundary,
        ),
      });
      if (row) added.push(row);
    }
  }
  return added;
}

/**
 * Casting classes added after the Character's Spells were indexed get their
 * browser rows: every Spell another casting class has a row for, then one
 * for each Spell of the Character's own, each Spell copy its campaign
 * prefers and each homebrew Spell of its campaign whose rule identity the
 * class still has no row for, so the Character's own copy of a Spell wins.
 * Each class's rows are read once, in one index range, and each campaign
 * part once, within its bounds; when the parts would give the classes more
 * rows than one write keeps (`isPastPlannedBound`), both are skipped for the
 * write. A Spell whose row names a definition that is gone is repaired
 * before any class is given a row for it, so one write leaves rows a second
 * leaves unchanged. A move skips the campaign's Spells: its paged
 * publication indexes the destination's.
 */
export async function indexSpellcastingClasses({
  ctx,
  sheet,
  castingClassIds,
  isCampaignSkipped = false,
}: {
  ctx: MutationCtx;
  sheet: SpellCatalogSheet;
  castingClassIds: readonly Id<'catalogEntry'>[];
  isCampaignSkipped?: boolean;
}) {
  const targets = sheet.catalogEntries.filter(
    (row) => castingClassIds.includes(row._id) && isCastingClass(row),
  );
  if (!targets.length) return;
  const classRows = await readClassRows({ ctx, sheet, targets });
  let parts = await readCampaignParts(
    ctx,
    isCampaignSkipped ? undefined : sheet.character.campaignId,
  );
  const { held, sources } = await readHeldIdentities({
    ctx,
    sheet,
    known: knownDefinitions(sheet, parts),
    classRows,
  });
  for (const castingClass of targets)
    if (!held.has(castingClass._id)) held.set(castingClass._id, new Set());
  if (isPastPlannedBound({ targets, held, sources, parts, classRows }))
    parts = skippedParts;
  const copiedRows = await copyHeldSpells({
    ctx,
    sheet,
    known: knownDefinitions(sheet, parts),
    targets,
    held,
    sources,
  });
  await repairStaleSpells({
    ctx,
    sheet,
    targets,
    held,
    stale: copiedRows.stale,
  });
  const indexedRows = await indexMissingSpells({
    ctx,
    sheet,
    targets,
    held,
    spells: [
      ...sheet.catalogEntries
        .filter(
          (row) =>
            row.scope === 'character' &&
            row.characterId === sheet.character._id &&
            row.detail.kind === 'spell',
        )
        .sort(compareOwnSpells),
      ...partSpells(parts),
    ],
  });
  await addSpellCatalogSummaryRows({
    ctx,
    rows: [...copiedRows.added, ...indexedRows],
  });
}

/**
 * Repairs the rows of each stale Spell before any class is given a row for
 * it (`reconcileSpellIdentity`), then reads which classes hold a row for it
 * afterwards, so a class whose rows were removed gets the Spell of the
 * Character's own, the campaign's preferred copy or its homebrew Spell in
 * the same write.
 */
async function repairStaleSpells({
  ctx,
  sheet,
  targets,
  held,
  stale,
}: {
  ctx: MutationCtx;
  sheet: SpellCatalogSheet;
  targets: readonly Doc<'catalogEntry'>[];
  held: ReadonlyMap<Id<'catalogEntry'>, Set<string>>;
  stale: ReadonlySet<string>;
}) {
  for (const ruleIdentity of stale) {
    await reconcileSpellIdentity({ ctx, sheet, ruleIdentity });
    const rows = await takeSpellListRows(
      ctx.db
        .query('spellCatalogIndex')
        .withIndex('by_characterId_and_ruleIdentity', (q) =>
          q
            .eq('characterId', sheet.character._id)
            .eq('ruleIdentity', ruleIdentity),
        ),
    );
    for (const castingClass of targets) {
      const identities = held.get(castingClass._id);
      if (rows.some((row) => row.castingClassId === castingClass._id))
        identities?.add(ruleIdentity);
      else identities?.delete(ruleIdentity);
    }
  }
}

/** Each part's rows the classes that appear would get: copied from another class's row, or indexed. */
function plannedPartRows({
  castingClass,
  held,
  sources,
  parts,
}: {
  castingClass: Doc<'catalogEntry'>;
  held: ReadonlyMap<Id<'catalogEntry'>, ReadonlySet<string>>;
  sources: ReadonlyMap<string, Doc<'spellCatalogIndex'>>;
  parts: CampaignParts;
}) {
  const partIds = new Set(
    [...parts.copies, ...parts.homebrew].map((row) => row._id),
  );
  const holds = held.get(castingClass._id) ?? new Set<string>();
  // Rule identity to school, the school being a summary group of the row.
  const planned = new Map<string, string>();
  for (const [ruleIdentity, row] of sources)
    if (partIds.has(row.catalogEntryId) && !holds.has(ruleIdentity))
      planned.set(ruleIdentity, row.school);
  for (const spell of partSpells(parts))
    if (
      spell.detail.kind === 'spell' &&
      !holds.has(spell.ruleIdentity) &&
      !planned.has(spell.ruleIdentity)
    )
      planned.set(spell.ruleIdentity, spell.detail.school ?? '');
  return planned;
}

/**
 * Whether the campaign parts would give the classes that appear more rows
 * than `maxCampaignRowsIndexed`, or a class more schools than its browser
 * summary keeps (`maxSpellBrowserMetadataRows`). Counted from the rows and
 * definitions the write holds, before its first write and without a read.
 */
function isPastPlannedBound({
  targets,
  held,
  sources,
  parts,
  classRows,
}: {
  targets: readonly Doc<'catalogEntry'>[];
  held: ReadonlyMap<Id<'catalogEntry'>, ReadonlySet<string>>;
  sources: ReadonlyMap<string, Doc<'spellCatalogIndex'>>;
  parts: CampaignParts;
  classRows: ReadonlyMap<
    Id<'catalogEntry'>,
    readonly Doc<'spellCatalogIndex'>[]
  >;
}) {
  let count = 0;
  for (const castingClass of targets) {
    const planned = plannedPartRows({ castingClass, held, sources, parts });
    const schools = new Set([
      ...(classRows.get(castingClass._id) ?? []).map((row) => row.school),
      ...planned.values(),
    ]);
    if (schools.size > maxSpellBrowserMetadataRows) return true;
    count += planned.size;
  }
  return count > maxCampaignRowsIndexed;
}

/**
 * Bounds on the two campaign parts a casting class that appears reads: the
 * campaign's Catalog Copies, of every kind, and its homebrew definitions
 * (not copies), of every kind. Each part is streamed up to the first row
 * past its row bound or its byte bound (`readCampaignPart`), and a part past
 * a bound is dropped; both parts are dropped, after both scans, when they
 * would give the write's classes more than `maxCampaignRowsIndexed` rows, or
 * a class more schools than its browser summary keeps. For a row of a
 * dropped part the template copy (`copyHeldSpells`) makes no definition
 * lookup, so a class gets of a dropped part only the Spells whose definition
 * the sheet already holds, and the write succeeds. Convex allows one transaction
 * 16 MiB and 32,000 documents read, 4,096 index ranges, and 16 MiB and
 * 16,000 documents written.
 * Measured (`catalogReleaseSpellCopies.integration.test.ts`,
 * `spellCatalogBackfill.integration.test.ts`): a Wizard level added to a
 * Bard 1 whose rows hold every Spell of both parts at their row bounds reads
 * 294 ranges and 8,377 documents and writes 4,100 documents, keeping a
 * quarter of each limit free with both parts just under their byte bounds;
 * the backfill's call, every Spell on every list, writes 4,098 documents
 * for one casting class and 8,196 (about 51%) for two, and skips both parts
 * for three or four.
 */
export const maxCampaignCopiesIndexed = 2048;
export const maxCampaignCopyBytesIndexed = 4 * 2 ** 20;
export const maxCampaignHomebrewIndexed = 2048;
export const maxCampaignHomebrewBytesIndexed = 4 * 2 ** 20;
export const maxCampaignRowsIndexed = 8192;

/**
 * A campaign part, streamed in index order, or null when it is past either
 * bound. The skip is decided during the one read, which stops at the first
 * row past the row bound or past the byte bound, so deciding costs at most
 * the bound and one row.
 */
/** Both campaign parts, a part past a bound as none. */
async function readCampaignParts(
  ctx: MutationCtx,
  campaignId: Id<'campaign'> | undefined,
): Promise<CampaignParts> {
  const copies = await readCampaignCopies(ctx, campaignId);
  const homebrew = await readCampaignHomebrew(ctx, campaignId);
  return {
    copies: copies ?? [],
    homebrew: homebrew ?? [],
    isSkipped: !copies || !homebrew,
  };
}

async function readCampaignPart(
  ctx: MutationCtx,
  part: AsyncIterable<Doc<'catalogEntry'>>,
  bounds: { rows: number; bytes: number },
) {
  const start = (await ctx.meta.getTransactionMetrics()).bytesRead.used;
  const rows: Doc<'catalogEntry'>[] = [];
  for await (const row of part) {
    rows.push(row);
    if (rows.length > bounds.rows) return null;
    const { bytesRead } = await ctx.meta.getTransactionMetrics();
    if (bytesRead.used - start > bounds.bytes) return null;
  }
  return rows;
}

/** The campaign's Catalog Copies, of every kind, or null past a bound. */
async function readCampaignCopies(
  ctx: MutationCtx,
  campaignId: Id<'campaign'> | undefined,
) {
  if (!campaignId) return [];
  return await readCampaignPart(
    ctx,
    ctx.db
      .query('catalogEntry')
      .withIndex(
        'by_campaignId_and_scope_and_copiedFrom_and_campaignPreference',
        (q) =>
          q
            .eq('campaignId', campaignId)
            .eq('scope', 'campaign')
            .gt('copiedFrom', undefined),
      ),
    { rows: maxCampaignCopiesIndexed, bytes: maxCampaignCopyBytesIndexed },
  );
}

/** The campaign's homebrew definitions, of every kind, or null past a bound. */
async function readCampaignHomebrew(
  ctx: MutationCtx,
  campaignId: Id<'campaign'> | undefined,
) {
  if (!campaignId) return [];
  return await readCampaignPart(
    ctx,
    ctx.db
      .query('catalogEntry')
      .withIndex(
        'by_campaignId_and_scope_and_copiedFrom_and_campaignPreference',
        (q) =>
          q
            .eq('campaignId', campaignId)
            .eq('scope', 'campaign')
            .eq('copiedFrom', undefined),
      ),
    {
      rows: maxCampaignHomebrewIndexed,
      bytes: maxCampaignHomebrewBytesIndexed,
    },
  );
}

type SpellIndexDefinition = {
  _id: Id<'catalogEntry'>;
  name: string;
  school: string;
  levels: Record<string, number>;
};

/**
 * A row's Spell: its rule identity and, when it has no level snapshot, the
 * levels of its definition. A row whose definition is gone or not the
 * Character's to use has a null definition, so it is never copied. A
 * definition in `known` is not read again, and with a part skipped one not
 * in `known` is not read at all: its definition is undefined.
 */
async function readRowSpell({
  ctx,
  sheet,
  row,
  known,
}: {
  ctx: MutationCtx;
  sheet: SpellCatalogSheet;
  row: Doc<'spellCatalogIndex'>;
  known: KnownDefinitions;
}): Promise<{
  ruleIdentity: string | undefined;
  definition: SpellIndexDefinition | null | undefined;
}> {
  const stored = await readKnownDefinition(ctx, known, row.catalogEntryId);
  if (stored === undefined)
    return { ruleIdentity: row.ruleIdentity, definition: undefined };
  if (
    stored?.detail.kind !== 'spell' ||
    !belongsToSheet({ definition: stored, sheet })
  )
    return { ruleIdentity: row.ruleIdentity, definition: null };
  return {
    ruleIdentity: row.ruleIdentity ?? stored.ruleIdentity,
    definition: {
      _id: row.catalogEntryId,
      name: row.name,
      school: row.school,
      levels: row.levels ?? (await readSpellLevels(ctx, stored)),
    },
  };
}

async function readKnownDefinition(
  ctx: MutationCtx,
  known: KnownDefinitions,
  id: Id<'catalogEntry'>,
) {
  const held = known.byId.get(id);
  if (held) return held;
  return known.isComplete ? await ctx.db.get('catalogEntry', id) : undefined;
}

/** A stored Spell's levels as the selected release gives them. */
async function readSpellLevels(ctx: MutationCtx, stored: Doc<'catalogEntry'>) {
  const projected = await projectSelectedCatalogDefinition(ctx, stored);
  return (
    (projected.detail.kind === 'spell' ? projected.detail.levels : {}) ?? {}
  );
}

/** A casting copy has the same list facts; move its lightweight browser state. */
export async function reconcileCopiedSpellcasting({
  ctx,
  sheet,
  originalId,
  copyId,
}: {
  ctx: MutationCtx;
  sheet: SpellCatalogSheet;
  originalId: Id<'catalogEntry'>;
  copyId: Id<'catalogEntry'>;
}) {
  const copy = sheet.catalogEntries.find((row) => row._id === copyId);
  if (copy?.detail.kind !== 'class') return;
  const rows = await ctx.db
    .query('spellCatalogIndex')
    .withIndex('by_characterId_and_castingClassId_and_name', (q) =>
      q.eq('characterId', sheet.character._id).eq('castingClassId', originalId),
    )
    .take(8193);
  if (rows.length > 8192)
    throw new ConvexError('Spellcasting catalog is too large to copy');
  for (const row of rows)
    await ctx.db.patch('spellCatalogIndex', row._id, {
      castingClassId: copyId,
    });
  const summaries = await ctx.db
    .query('spellCatalogSummary')
    .withIndex('by_characterId_and_castingClassId_and_kind_and_value', (q) =>
      q.eq('characterId', sheet.character._id).eq('castingClassId', originalId),
    )
    .take(257);
  if (summaries.length > 256)
    throw new ConvexError('Spell catalog has too many levels or schools');
  for (const row of summaries)
    await ctx.db.patch('spellCatalogSummary', row._id, {
      castingClassId: copyId,
    });
}

/** Remove one bounded chunk of a deleted Character's shared browser rows. */
export async function cleanupCharacterSpellIndex(
  ctx: MutationCtx,
  characterId: Id<'character'>,
) {
  const rows = await ctx.db
    .query('spellCatalogIndex')
    .withIndex('by_characterId_and_ruleIdentity', (q) =>
      q.eq('characterId', characterId),
    )
    .take(64);
  for (const row of rows) {
    await updateSpellCatalogSummary({ ctx, row, delta: -1 });
    await ctx.db.delete('spellCatalogIndex', row._id);
  }
  return rows.length === 64;
}

/** Recalculate a changed list from indexed facts, without loading browse descriptions. */
export async function reconcileSpellcastingDefinition({
  ctx,
  sheet,
  catalogEntryId,
}: {
  ctx: MutationCtx;
  sheet: SpellCatalogSheet;
  catalogEntryId: Id<'catalogEntry'>;
}) {
  // #422: the effective list after Archetypes, else the class's own.
  const listOf = (classTag: string | undefined) =>
    spellcastingListFor(sheet, catalogEntryId, classTag);
  const definition = sheet.catalogEntries.find(
    (row) => row._id === catalogEntryId,
  );
  if (definition?.detail.kind !== 'class') return;
  const casting =
    'casting' in definition.detail ? definition.detail.casting : undefined;
  const rows = await ctx.db
    .query('spellCatalogIndex')
    .withIndex('by_characterId_and_castingClassId_and_name', (q) =>
      q
        .eq('characterId', sheet.character._id)
        .eq('castingClassId', catalogEntryId),
    )
    .take(8193);
  if (rows.length > 8192)
    throw new ConvexError('Spellcasting catalog is too large to edit');
  const summaries = await ctx.db
    .query('spellCatalogSummary')
    .withIndex('by_characterId_and_castingClassId_and_kind_and_value', (q) =>
      q
        .eq('characterId', sheet.character._id)
        .eq('castingClassId', catalogEntryId),
    )
    .take(257);
  if (summaries.length > 256)
    throw new ConvexError('Spell catalog has too many levels or schools');
  const groups = new Map<
    string,
    WithoutSystemFields<Doc<'spellCatalogSummary'>>
  >();
  const hasLegacyRows = rows.some((row) => row.levels === undefined);
  const boundary = hasLegacyRows
    ? await readSelectedCatalogBoundary(ctx)
    : undefined;
  for (const row of rows) {
    const stored =
      row.levels === undefined
        ? await ctx.db.get('catalogEntry', row.catalogEntryId)
        : null;
    const legacyDefinition = stored
      ? await projectSelectedCatalogDefinition(ctx, stored, boundary)
      : null;
    const levels =
      row.levels ??
      (legacyDefinition?.detail.kind === 'spell'
        ? legacyDefinition.detail.levels
        : {}) ??
      {};
    const recorded = sheet.entries
      .filter(
        (entry) =>
          entry.kind === 'spell' &&
          !entry.grantKey &&
          entry.catalogEntryId === row.catalogEntryId &&
          entry.state.castingClassId === catalogEntryId,
      )
      .at(-1);
    const { onList, level } = spellListPlacement({
      list: listOf(casting?.classTag),
      ruleIdentity: row.ruleIdentity ?? '',
      levels,
      recordedLevel:
        recorded?.state.kind === 'spell'
          ? (recorded.state.level ?? null)
          : undefined,
    });
    const available = onList || Boolean(recorded);
    // customize-fanout-limit: only a row whose facts change is written, so
    // reconciling a list that is already current writes nothing.
    if (
      JSON.stringify(row.levels) !== JSON.stringify(levels) ||
      row.level !== level ||
      row.available !== available ||
      row.recorded !== Boolean(recorded)
    )
      await ctx.db.patch('spellCatalogIndex', row._id, {
        levels,
        level,
        available,
        recorded: Boolean(recorded),
      });
    const values = [
      { kind: 'level', value: level },
      { kind: 'school', value: row.school },
    ] as const;
    for (const value of values) {
      const key = JSON.stringify(value);
      const previous = groups.get(key);
      groups.set(key, {
        ...value,
        characterId: sheet.character._id,
        castingClassId: catalogEntryId,
        count: (previous?.count ?? 0) + 1,
        availableCount: (previous?.availableCount ?? 0) + Number(available),
        unrecordedCount:
          (previous?.unrecordedCount ?? 0) + Number(available && !recorded),
      });
    }
  }
  if (groups.size > 256)
    throw new ConvexError('Spell catalog has too many levels or schools');
  // Each summary that stays as it is keeps its row; a changed one is patched,
  // a gone one deleted and a new one inserted.
  for (const row of summaries) {
    const key = JSON.stringify({ kind: row.kind, value: row.value });
    const group = groups.get(key);
    groups.delete(key);
    if (!group) await ctx.db.delete('spellCatalogSummary', row._id);
    else if (
      row.count !== group.count ||
      row.availableCount !== group.availableCount ||
      row.unrecordedCount !== group.unrecordedCount
    )
      await ctx.db.patch('spellCatalogSummary', row._id, {
        count: group.count,
        availableCount: group.availableCount,
        unrecordedCount: group.unrecordedCount,
      });
  }
  for (const group of groups.values())
    await ctx.db.insert('spellCatalogSummary', group);
}

/**
 * customize-fanout-limit: brings the stored Spell browser rows and summaries
 * of the sheet to what its calculation gives, whichever definition changed
 * and however the sheet came to depend on it. It asks the calculation which
 * Spellcastings the sheet has, and compares the stored rows of each of them,
 * and of each other class the sheet's catalog holds (a class whose casting
 * the calculation no longer gives, filed under its own list or none), with
 * what that gives: each write only of a row that differs. A Spellcasting
 * with no stored row is indexed, as the indexer indexes a class that casts
 * by itself (`indexSpellcastingClasses`).
 */
export async function reconcileSheetSpellcastings({
  ctx,
  sheet,
}: {
  ctx: MutationCtx;
  sheet: SpellCatalogSheet;
}) {
  const spellcastings = new Set<string>(
    sheet.calculated?.spellcastings.map((casting) => casting.classEntryId),
  );
  const classes = sheet.catalogEntries.filter(
    (row) => spellcastings.has(row._id) || row.detail.kind === 'class',
  );
  for (const { _id: classId } of classes) {
    const shouldRefile =
      !spellcastings.has(classId) ||
      (await ctx.db
        .query('spellCatalogIndex')
        .withIndex('by_characterId_and_castingClassId_and_name', (q) =>
          q
            .eq('characterId', sheet.character._id)
            .eq('castingClassId', classId),
        )
        .first()) !== null;
    if (shouldRefile)
      await reconcileSpellcastingDefinition({
        ctx,
        sheet,
        catalogEntryId: classId,
      });
    else
      await indexSpellcastingClasses({
        ctx,
        sheet,
        castingClassIds: [classId],
      });
  }
}
