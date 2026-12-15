import {
  projectSelectedCatalogDefinition,
  readSelectedCatalogBoundary,
  isSelectedCatalogDefinitionSelectable,
} from './catalogReleaseBoundary';
import { releaseFingerprint } from '../../src/lib/catalog/release-schema';
import { storedRuleValuesSchema } from '../../src/lib/character-sheet';
import { validate } from 'convex-helpers/validators';
import {
  catalogEntryValidator,
  type catalogModifierValidator,
} from '../schema';
import type { MutationCtx } from '../_generated/server';
import {
  ConvexError,
  compareValues,
  type Infer,
  type Value,
} from 'convex/values';
import type { Doc, Id } from '../_generated/dataModel';
import type { ReadCtx } from '../types';
import {
  listCatalogReferences,
  type CatalogReference,
  projectCampaignCopies,
  projectHeldCatalog,
} from '../../src/lib/catalog-copy-references';

export async function findPreferredCampaignCopy(
  ctx: ReadCtx,
  {
    campaignId,
    originalId,
    candidates,
  }: {
    campaignId?: Id<'campaign'>;
    originalId: Id<'catalogEntry'>;
    candidates?: readonly Doc<'catalogEntry'>[];
  },
) {
  if (!campaignId) return null;
  if (candidates)
    return (
      candidates.find(
        (row) =>
          row.scope === 'campaign' &&
          row.campaignId === campaignId &&
          row.campaignPreference &&
          row.copiedFrom === originalId,
      ) ?? null
    );
  const copies = await ctx.db
    .query('catalogEntry')
    .withIndex(
      'by_campaignId_and_scope_and_copiedFrom_and_campaignPreference',
      (q) =>
        q
          .eq('campaignId', campaignId)
          .eq('scope', 'campaign')
          .eq('copiedFrom', originalId)
          .eq('campaignPreference', true),
    )
    .unique();
  return copies;
}

export function requireCatalogDefinitionScope(
  definition: Pick<Doc<'catalogEntry'>, 'scope' | 'characterId' | 'campaignId'>,
) {
  if (
    (definition.scope === 'global' &&
      (definition.characterId || definition.campaignId)) ||
    (definition.scope === 'character' &&
      (!definition.characterId || definition.campaignId)) ||
    (definition.scope === 'campaign' &&
      (!definition.campaignId || definition.characterId))
  )
    throw new ConvexError('Catalog Entry scope is invalid');
}

export function requireEditableCharacterDefinition(
  definition: Doc<'catalogEntry'>,
  characterId: Id<'character'>,
  changesDefinition: boolean,
) {
  if (
    changesDefinition &&
    (definition.scope !== 'character' || definition.characterId !== characterId)
  )
    throw new ConvexError(
      'Shared definitions are read-only here; customize or detach the definition to edit it',
    );
}

export { projectCampaignCopies };

export type CatalogLoadReference = CatalogReference & {
  refusalMessage?: string;
  /** A definition that may be gone, such as one a stale spell-index row names. */
  optional?: true;
};

export function catalogDefinitionBelongsToCharacter(
  definition: Doc<'catalogEntry'>,
  character: Doc<'character'>,
) {
  return (
    definition.scope === 'global' ||
    (definition.scope === 'campaign' &&
      character.campaignId !== undefined &&
      definition.campaignId === character.campaignId) ||
    (definition.scope === 'character' &&
      definition.characterId === character._id)
  );
}

/** Load the authorized dependency graph, never unrelated shared catalog rows. */
export async function readReferencedCatalogDefinitions(
  ctx: ReadCtx,
  character: Doc<'character'>,
  initialDefinitions: readonly Doc<'catalogEntry'>[],
  references: CatalogLoadReference[],
  readBudget?: {
    accountRead(value: unknown): void;
    accountReference(id: string): void;
    canProbeEmptyRanges?: boolean;
  },
  selectedBoundary?: Awaited<ReturnType<typeof readSelectedCatalogBoundary>>,
) {
  const boundary =
    selectedBoundary ?? (await readSelectedCatalogBoundary(ctx, readBudget));
  const definitions = new Map<string, Doc<'catalogEntry'>>();
  const visited = new Set<string>();
  const pending: CatalogLoadReference[] = [...references];
  const refusalMessages = new Map(
    references.flatMap((reference) =>
      reference.refusalMessage
        ? [[reference.id, reference.refusalMessage] as const]
        : [],
    ),
  );
  const isRequired = (reference: CatalogLoadReference) =>
    reference.kind === 'definition' && !reference.optional;
  function refuseReference(reference: CatalogLoadReference): never {
    throw new ConvexError(
      refusalMessages.get(reference.id) ??
        (reference.kind === 'class'
          ? 'Class counterpart does not belong to this Character'
          : 'Catalog dependency does not belong to this Character'),
    );
  }
  const carriedDefinitions = await Promise.all(
    [...new Set(Object.values(character.carriedCatalogReferences ?? {}))].map(
      (id) => ctx.db.get('catalogEntry', id),
    ),
  );
  for (const row of carriedDefinitions) {
    readBudget?.accountRead(row);
    if (
      !row ||
      !(
        (row.scope === 'character' && row.characterId === character._id) ||
        (row.scope === 'campaign' &&
          row.campaignId === character.campaignId &&
          character.campaignId)
      )
    )
      throw new ConvexError(
        'Carried catalog dependency does not belong to this Character',
      );
  }
  const roots = [
    ...initialDefinitions,
    ...carriedDefinitions.filter((row) => row !== null),
  ];
  // Most campaigns have no copies. One reactive index read then replaces
  // a separate unsuccessful lookup for every global in the class graph.
  const campaignId = character.campaignId;
  let hasCopies = true;
  if (campaignId && readBudget?.canProbeEmptyRanges) {
    const copy = await ctx.db
      .query('catalogEntry')
      .withIndex(
        'by_campaignId_and_scope_and_copiedFrom_and_campaignPreference',
        (q) =>
          q
            .eq('campaignId', campaignId)
            .eq('scope', 'campaign')
            .gt('copiedFrom', undefined),
      )
      .first();
    hasCopies = copy !== null;
  }
  const seed = new Map(roots.map((row) => [row._id, row]));
  pending.push(
    ...roots.map((row) => ({
      id: row._id,
      kind: 'definition' as const,
    })),
  );
  for (let reference = pending.pop(); reference; reference = pending.pop()) {
    if (visited.has(reference.id)) {
      if (isRequired(reference) && !definitions.has(reference.id))
        refuseReference(reference);
      continue;
    }
    visited.add(reference.id);
    if (visited.size > 8192)
      throw new ConvexError('Character has too many catalog dependencies');
    const id = ctx.db.normalizeId('catalogEntry', reference.id);
    if (!id) refuseReference(reference);
    let definition = seed.get(id);
    if (!definition) {
      readBudget?.accountReference(id);
      const stored = await ctx.db.get('catalogEntry', id);
      readBudget?.accountRead(stored);
      definition = stored ?? undefined;
    }
    if (!definition) {
      if (isRequired(reference)) refuseReference(reference);
      continue;
    }
    if (!catalogDefinitionBelongsToCharacter(definition, character))
      refuseReference(reference);
    if (
      !definition.copiedFrom &&
      (definition.scope === 'global' || definition.importedSpell)
    )
      definition = await projectSelectedCatalogDefinition(
        ctx,
        definition,
        boundary,
        readBudget,
      );
    definitions.set(id, definition);
    pending.push(...listCatalogReferences(definition));
    if (hasCopies && definition.scope === 'global') {
      const preferred = await findPreferredCampaignCopy(ctx, {
        campaignId: character.campaignId,
        originalId: id,
      });
      readBudget?.accountRead(preferred);
      if (preferred) {
        if (!seed.has(preferred._id))
          readBudget?.accountReference(preferred._id);
        seed.set(preferred._id, preferred);
        pending.push({ id: preferred._id, kind: 'definition' });
      }
    }
  }
  return projectHeldCatalog(
    [...definitions.values()],
    character.carriedCatalogReferences,
  );
}

export async function readCampaignSpellMembershipStamp(
  ctx: ReadCtx,
  campaignId?: Id<'campaign'>,
) {
  if (!campaignId) return 0;
  const stamp = await ctx.db
    .query('campaignSpellMembership')
    .withIndex('by_campaignId', (q) => q.eq('campaignId', campaignId))
    .unique();
  return stamp?.revision ?? 0;
}

function campaignSpellMembership(
  definition: Infer<typeof catalogEntryValidator> | null,
) {
  return definition?.scope === 'campaign' &&
    definition.campaignId &&
    definition.detail.kind === 'spell'
    ? {
        campaignId: definition.campaignId,
        keys: Object.keys(definition.detail.levels ?? {}).sort(),
      }
    : null;
}

/** Validate atomic insert/patch; null deletes an existing definition. */
export async function writeCatalogDefinition(
  ctx: MutationCtx,
  definition: unknown,
  id?: Id<'catalogEntry'>,
) {
  if (
    definition !== null &&
    !validate(catalogEntryValidator, definition, { db: ctx.db })
  )
    throw new ConvexError('Catalog definition is invalid');
  // The derived validator keeps rule values' types, not their limits.
  if (
    definition?.ruleValues !== undefined &&
    !storedRuleValuesSchema.safeParse(definition.ruleValues).success
  )
    throw new ConvexError('Catalog definition is invalid');
  if (definition === null && !id)
    throw new ConvexError('Choose a Catalog Entry to delete');
  if (definition !== null) requireCatalogDefinitionScope(definition);
  const previous = id ? await ctx.db.get('catalogEntry', id) : null;
  const before = campaignSpellMembership(previous);
  const after = campaignSpellMembership(definition);
  if (compareValues(before, after) !== 0) {
    const campaigns = new Set(
      [before?.campaignId, after?.campaignId].filter(
        (campaignId) => campaignId !== undefined,
      ),
    );
    for (const campaignId of campaigns) {
      const stamp = await ctx.db
        .query('campaignSpellMembership')
        .withIndex('by_campaignId', (q) => q.eq('campaignId', campaignId))
        .unique();
      if (stamp)
        await ctx.db.patch('campaignSpellMembership', stamp._id, {
          revision: stamp.revision + 1,
        });
      else
        await ctx.db.insert('campaignSpellMembership', {
          campaignId,
          revision: 1,
        });
    }
  }
  if (definition === null) {
    if (!id) throw new ConvexError('Choose a Catalog Entry to delete');
    await ctx.db.delete('catalogEntry', id);
    return id;
  }
  const writtenId = id ?? (await ctx.db.insert('catalogEntry', definition));
  if (id) await ctx.db.patch('catalogEntry', id, definition);
  return writtenId;
}

export async function calculateDefinitionFingerprint(
  definition: Doc<'catalogEntry'>,
) {
  const {
    _id,
    _creationTime,
    scope: _scope,
    characterId: _characterId,
    campaignId: _campaignId,
    copiedFrom: _copiedFrom,
    copiedFromFingerprint: _copiedFromFingerprint,
    campaignPreference: _campaignPreference,
    racialStatisticsCopy: _racialStatisticsCopy,
    // #227 slice 4: a relabelled original is the same content.
    verification: _verification,
    ...body
  } = definition;
  return releaseFingerprint(body);
}
export async function copyCatalogDefinition(
  ctx: MutationCtx,
  definition: Doc<'catalogEntry'>,
  destination:
    | { scope: 'character'; characterId: Id<'character'> }
    | { scope: 'campaign'; campaignId: Id<'campaign'> },
  changes: Partial<
    Pick<Doc<'catalogEntry'>, 'detail' | 'racialStatisticsCopy'>
  > = {},
) {
  const storedOriginal = await ctx.db.get('catalogEntry', definition._id);
  const original =
    storedOriginal &&
    (await projectSelectedCatalogDefinition(ctx, storedOriginal));
  if (!original) throw new ConvexError('Catalog Entry is unavailable');
  if (!(await isSelectedCatalogDefinitionSelectable(ctx, original)))
    throw new ConvexError(
      'This content is kept for existing Characters; choose another option for new additions.',
    );
  const {
    _id,
    _creationTime,
    scope: _scope,
    characterId: _characterId,
    campaignId: _campaignId,
    campaignPreference: _campaignPreference,
    racialStatisticsCopy: _racialStatisticsCopy,
    // #227 slice 4: a Catalog Copy carries no label; it shows as unverified.
    verification: _verification,
    ...body
  } = original;
  return writeCatalogDefinition(ctx, {
    ...body,
    ...destination,
    ...changes,
    ...(destination.scope === 'campaign'
      ? { campaignPreference: true as const }
      : {}),
    copiedFrom: definition._id,
    copiedFromFingerprint: await calculateDefinitionFingerprint(original),
    ruleIdentity: definition.ruleIdentity,
    sourceKey: definition.sourceKey ?? definition.ruleIdentity,
  });
}

type CatalogModifier = Infer<typeof catalogModifierValidator>;

/**
 * edit-definition-stored-reference: `sent`, a value the definition editor
 * sends back after opening on `shown`, the load's projection of `stored`
 * (`projectHeldCatalog`), which differs from it only in the references it
 * names. Each part of `sent` equal to its part of `shown` is kept as
 * `stored` holds it; any other part is the player's edit, kept as sent. An
 * object is compared key by key. In arrays, reserve unchanged rows before
 * restoring references on edited rows, so a reorder cannot consume them.
 */
export function keepStoredReferences<Sent extends Value>(
  sent: Sent,
  shown: Value | undefined,
  stored: Value | undefined,
): Sent {
  // Safe cast: a part of `stored` replaces only a part of `sent` equal to
  // its part of `shown`, which has that part's shape, references aside.
  return keptPart(sent, shown, stored) as Sent;
}

function keptPart(
  sent: Value,
  shown: Value | undefined,
  stored: Value | undefined,
): Value {
  if (stored === undefined) return sent;
  if (compareValues(sent, shown) === 0) return stored;
  if (Array.isArray(sent) && Array.isArray(shown) && Array.isArray(stored)) {
    if (shown.length !== stored.length) return sent;
    const matches = pairDisplayedRows({ sent, shown, stored });
    return sent.map((element, position) => {
      const index = matches[position];
      return index === undefined
        ? element
        : keptPart(element, shown[index], stored[index]);
    });
  }
  if (isValueObject(sent) && isValueObject(shown) && isValueObject(stored))
    return Object.fromEntries(
      Object.entries(sent).map(([key, part]) => [
        key,
        part === undefined ? part : keptPart(part, shown[key], stored[key]),
      ]),
    );
  return sent;
}

function isValueObject(
  value: Value | undefined,
): value is Record<string, Value | undefined> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof ArrayBuffer)
  );
}

// Projection changes only reference IDs. Look for an unchanged displayed
// ID in the same field, independently of edits to sibling fields.
function sharesProjectedReference(
  sent: Value | undefined,
  shown: Value | undefined,
  stored: Value | undefined,
): boolean {
  if (typeof shown === 'string') return sent === shown && shown !== stored;
  if (!isValueObject(sent) || !isValueObject(shown) || !isValueObject(stored))
    return false;
  return Object.keys(sent).some((key) =>
    sharesProjectedReference(sent[key], shown[key], stored[key]),
  );
}

// Two rows can display the same ID even when only one stores the original.
// Prefer a single field edit over pairing by that ID alone.
function differsInOneField(left: Value, right: Value) {
  if (!isValueObject(left) || !isValueObject(right)) return false;
  let changes = 0;
  for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
    if (compareValues(left[key], right[key]) !== 0) changes++;
    if (changes > 1) return false;
  }
  return changes === 1;
}

function pairDisplayedRows<Row extends Value>({
  sent,
  shown,
  stored,
  sameIdentity,
}: {
  sent: readonly Row[];
  shown: readonly Row[];
  stored: readonly Row[];
  sameIdentity?: (left: Row, right: Row) => boolean;
}) {
  const remaining = new Set(shown.keys());
  const take = (matches: (row: Row, index: number) => boolean) => {
    for (const index of remaining) {
      const row = shown[index];
      if (row !== undefined && matches(row, index)) {
        remaining.delete(index);
        return index;
      }
    }
    return undefined;
  };
  const exact = sent.map((row) =>
    take((candidate) => compareValues(row, candidate) === 0),
  );
  // A changed type can look like a value edit of a different Modifier.
  // Match single-field edits with only one possible partner first. Removing
  // a partner can make another edit unambiguous, in either display order.
  const edits = [...exact];
  const candidates = sent.map((row, position) => {
    if (exact[position] !== undefined) return [];
    const references = sameIdentity ? undefined : listCatalogReferences(row);
    if (references?.length === 0) return [];
    return [...remaining].filter((index) => {
      const candidate = shown[index];
      return (
        candidate !== undefined &&
        differsInOneField(row, candidate) &&
        (!references ||
          compareValues(references, listCatalogReferences(candidate)) === 0)
      );
    });
  });
  let progress;
  do {
    progress = false;
    for (const [position, options] of candidates.entries()) {
      if (edits[position] !== undefined) continue;
      const possible = options.filter((index) => remaining.has(index));
      const [only] = possible;
      if (only === undefined || possible.length !== 1) continue;
      edits[position] = only;
      remaining.delete(only);
      progress = true;
    }
  } while (progress);
  const matches = sent.map(
    (row, position) =>
      edits[position] ??
      (sameIdentity && take((candidate) => sameIdentity(row, candidate))),
  );
  return sent.map(
    (row, position) =>
      matches[position] ??
      take((candidate, index) =>
        sharesProjectedReference(row, candidate, stored[index]),
      ),
  );
}

// Only an unchanged Modifier or a value edit retains its curated stacking
// exception. Other edits may still retain the original behind a displayed ID.
export function preserveCuratedModifierFields<
  Modifier extends Omit<CatalogModifier, 'stacksWithinEntry'>,
>(
  modifiers: Modifier[],
  previous: CatalogModifier[],
  shown: CatalogModifier[] = previous,
): (Modifier & Pick<CatalogModifier, 'stacksWithinEntry'>)[] {
  const editableFields = ({
    stacksWithinEntry: _exception,
    ...editable
  }: CatalogModifier) => editable;
  const modifierIdentity = ({ value: _value, ...identity }: CatalogModifier) =>
    identity;
  const compared = (shown.length === previous.length ? shown : previous).map(
    editableFields,
  );
  const sameIdentity = (left: CatalogModifier, right: CatalogModifier) =>
    compareValues(modifierIdentity(left), modifierIdentity(right)) === 0;
  const matches = pairDisplayedRows<CatalogModifier>({
    sent: modifiers,
    shown: compared,
    stored: previous,
    sameIdentity,
  });
  return modifiers.map((modifier, position) => {
    const index = matches[position];
    const row = index === undefined ? undefined : compared[index];
    const matching = index === undefined ? undefined : previous[index];
    if (!row || !matching) return modifier;
    const kept = keepStoredReferences(modifier, row, editableFields(matching));
    return matching.stacksWithinEntry && sameIdentity(modifier, row)
      ? { ...kept, stacksWithinEntry: true as const }
      : kept;
  });
}
