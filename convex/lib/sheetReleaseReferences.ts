import { ConvexError } from 'convex/values';
import type { Doc } from '../_generated/dataModel';
import type { ReadCtx } from '../types';
import {
  readSelectedCatalogBoundary,
  readSelectedChoiceStates,
  type SelectedChoiceState,
} from './catalogReleaseBoundary';
import {
  findPreferredCampaignCopy,
  projectCampaignCopies,
} from './catalogCopies';
import { buildCharacterSheetInput } from './characterSheetData';
import {
  resolveCharacterSheetGrants,
  type ResolvedSheetEntry,
} from '../../src/lib/character-sheet-grants';

/**
 * sheet-write-release-check (PRD #251): the catalog references a sheet's
 * stored rows hold, and the end-of-write check that refuses a reference new
 * to the sheet that the selected Catalog Release puts outside it.
 */

/** A sheet as a write ends it: its stored rows and what resolves its Grants. */
type SheetRows = Omit<
  Parameters<typeof buildCharacterSheetInput>[0],
  'catalogEntries'
> & {
  character: Doc<'character'>;
  catalogEntries: readonly Doc<'catalogEntry'>[];
};

export const releaseReferenceRefusal =
  'Catalog Entry is not in the catalog; keep existing selections or choose another entry';

const recordedKinds = [
  'race',
  'racialTrait',
  'archetype',
  'classFeature',
  'feat',
  'trait',
  'spellEffect',
  'condition',
  'item',
  'spell',
  'manual',
] as const;

/**
 * The stored row fields the check reads, as `<entry kind> <path>`, where
 * `[]` marks an array's items. `sheetWriteReleaseCheck.integration.test.ts`
 * walks `characterSheetEntryValidator`, record keys included, and fails on a
 * `v.id('catalogEntry')` field in neither this list nor
 * `notReferenceFields`, and on a listed field `listSheetReferences` does not
 * read in its stored shape.
 */
export const sheetReferenceFields: readonly string[] = [
  ...recordedKinds.map((kind) => `${kind} catalogEntryId`),
  'attackRoutine state.options[]',
  'racialTrait state.replaces[]',
  'archetype state.classEntryId',
  'archetype state.replaces[].catalogEntryId',
  'spell state.castingClassId',
  'classLevel state.classEntryId',
  'classLevel state.castingAdvances[].classEntryId',
  // Read by presence, as every field is: an added use of a definition the
  // sheet already references is not new (release-check-fields).
  'base state.favoredClassIds[]',
  'item state.abilities[].catalogEntryId',
  'item state.otherEnd.abilities[].catalogEntryId',
  'item state.bash.abilities[].catalogEntryId',
];

/** Stored fields with Catalog Entry IDs the check does not read, and why. */
export const notReferenceFields: Readonly<Record<string, string>> = {
  'base catalogEntryId': "the sheet's own base definition, written with it",
};

const pathsByKind = new Map<string, string[][]>();
for (const field of sheetReferenceFields) {
  const [kind = '', path = ''] = field.split(' ');
  pathsByKind.set(kind, [...(pathsByKind.get(kind) ?? []), path.split('.')]);
}

/** The strings at a path in a stored value; `[]` reads every item. */
function readPath(value: unknown, segments: readonly string[]): string[] {
  const [head, ...rest] = segments;
  if (head === undefined) return typeof value === 'string' ? [value] : [];
  if (!value || typeof value !== 'object') return [];
  const isArray = head.endsWith('[]');
  const field: unknown = Reflect.get(value, isArray ? head.slice(0, -2) : head);
  if (!isArray) return readPath(field, rest);
  return Array.isArray(field)
    ? field.flatMap((item: unknown) => readPath(item, rest))
    : [];
}

/** An item row's Item Ability fields: its own part, other end and bash. */
const itemAbilityPaths = (pathsByKind.get('item') ?? []).filter(
  ([head]) => head === 'state',
);

/**
 * The Item Abilities the items the sheet's Grants give carry: an automatic
 * Grant's item holds its definition's default abilities, as a selected one
 * does.
 */
function listGrantedItemAbilities(grantTargets: readonly ResolvedSheetEntry[]) {
  return grantTargets.flatMap(({ entry, origin }) =>
    origin === 'grant' && entry.kind === 'item'
      ? itemAbilityPaths.flatMap((path) => readPath(entry, path))
      : [],
  );
}

/**
 * The references a sheet's rows hold in `sheetReferenceFields`, as sorted,
 * distinct `catalog:<id>` keys. With `grantTargets`, the definitions the
 * sheet's Grants name and the Item Abilities their items carry join them, so
 * a Grant row recording its own target is not new.
 */
export function listSheetReferences(
  entries: readonly Doc<'characterSheetEntry'>[],
  grantTargets: readonly ResolvedSheetEntry[] = [],
) {
  const ids = new Set<string>();
  for (const entry of entries)
    for (const path of pathsByKind.get(entry.kind) ?? [])
      for (const id of readPath(entry, path)) ids.add(id);
  for (const { entry, origin } of grantTargets)
    if (origin === 'grant' && 'catalogEntryId' in entry)
      ids.add(entry.catalogEntryId);
  for (const id of listGrantedItemAbilities(grantTargets)) ids.add(id);
  return [...ids].sort().map((id) => `catalog:${id}`);
}

/**
 * The references a write's sheet holds as the write ends: its stored rows'
 * and, when a loaded item definition has default Item Abilities, those the
 * items its Grants give carry, resolved as the read resolves them. A Grant's
 * target itself is left to the write that records it.
 */
export function listWrittenReferences(sheet: SheetRows) {
  const stored = listSheetReferences(sheet.entries);
  const catalogEntries = projectCampaignCopies(sheet.catalogEntries);
  const hasDefaultAbilities = catalogEntries.some(
    ({ detail }) =>
      detail.kind === 'item' &&
      [detail.magic, detail.magic?.otherEnd, detail.magic?.bash].some(
        (part) => part?.abilities?.length,
      ),
  );
  if (!hasDefaultAbilities) return stored;
  const granted = resolveCharacterSheetGrants(
    buildCharacterSheetInput({ ...sheet, catalogEntries }),
  ).entries;
  return [
    ...new Set([
      ...stored,
      ...listGrantedItemAbilities(granted).map((id) => `catalog:${id}`),
    ]),
  ].sort();
}

/**
 * Whether the check lets a sheet newly reference this stored definition. A
 * Spell (its kind or an imported Spell) is accepted in any state, preferred
 * copy or not. Any other definition is refused when its state is
 * `outside`; a global definition that is not a Catalog Copy is refused when
 * the campaign has a preferred copy of it, whether its state is `offered`
 * or `held`; everything else is accepted, so a `held` definition is left
 * to the retirement checks the write itself makes (#411).
 */
async function isAcceptedReference(
  ctx: ReadCtx,
  character: Doc<'character'>,
  {
    definition,
    state,
  }: { definition: Doc<'catalogEntry'>; state: SelectedChoiceState },
) {
  if (definition.detail.kind === 'spell' || definition.importedSpell)
    return true;
  if (state === 'outside') return false;
  if (definition.scope !== 'global' || definition.copiedFrom) return true;
  return !(await findPreferredCampaignCopy(ctx, {
    campaignId: character.campaignId,
    originalId: definition._id,
  }));
}

/** The stored definitions behind these Catalog Entry IDs, where they exist. */
async function readStoredDefinitions(ctx: ReadCtx, ids: readonly string[]) {
  const rows = await Promise.all(
    ids.map(async (id) => {
      const normalized = ctx.db.normalizeId('catalogEntry', id);
      return normalized ? await ctx.db.get('catalogEntry', normalized) : null;
    }),
  );
  return rows.filter((row): row is Doc<'catalogEntry'> => row !== null);
}

/**
 * The end-of-write check: the keys `listWrittenReferences` finds in the
 * sheet now and not in `before` must each pass
 * `isAcceptedReference`, or the write is refused. Nothing new reads nothing.
 */
export async function requireAcceptedNewReferences(
  ctx: ReadCtx,
  sheet: SheetRows,
  before: readonly string[],
) {
  const known = new Set(before);
  const added = listWrittenReferences(sheet).filter((key) => !known.has(key));
  if (!added.length) return;
  const boundary = await readSelectedCatalogBoundary(ctx);
  const states = await readSelectedChoiceStates(
    ctx,
    await readStoredDefinitions(
      ctx,
      added.map((key) => key.slice('catalog:'.length)),
    ),
    boundary,
  );
  for (const choice of states)
    if (!(await isAcceptedReference(ctx, sheet.character, choice)))
      throw new ConvexError(releaseReferenceRefusal);
}
