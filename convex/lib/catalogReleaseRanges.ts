import type { Doc, Id } from '../_generated/dataModel';
import type { ReadCtx } from '../types';
import {
  globalDefinition,
  readRetiredDefinition,
  releaseRow,
  retirementKeyEnd,
  retirementKeyPrefix,
  singleGlobalDefinition,
} from './catalogCandidateDefinition';

/**
 * picker-read-ranges: the selected release's definition and retirement rows,
 * each read by one range on `by_releaseId_and_kind_and_key`, and the global
 * definitions a whole-list read already holds. `rangedCandidateDefinition`
 * and `readRangedChoiceStates` answer their per-key lookups from it, so a
 * read of the whole catalog list costs two index ranges, not one per
 * definition. `readCatalogChoices` builds it once per read and passes it down
 * the call as an argument; it is never shared between requests. A caller of
 * a handful of definitions uses none and keeps the per-key lookups.
 */
export type ReleaseRanges = {
  ctx: ReadCtx;
  release: Doc<'catalogRelease'>;
  /** The release's definition row of a rule identity, or null. */
  definitionRow(ruleIdentity: string): Promise<Doc<'catalogReleaseRow'> | null>;
  /** The release's retirement row of a rule identity, or null. */
  retirementRow(ruleIdentity: string): Promise<Doc<'catalogReleaseRow'> | null>;
  /** A rule identity's global definition, as `globalDefinition` reads it. */
  globalDefinition(ruleIdentity: string): Promise<Doc<'catalogEntry'> | null>;
};

/**
 * Rows one range reads. A release with more definition or retirement rows
 * than this answers from the rows read and reads the rest per key, so no
 * miss is answered from a partial range. At the MVP release's row sizes
 * (about 1.6 kB each) Convex's 16 MiB read limit comes first.
 */
export const releaseRangeRows = 16_384;

type RangeRows = {
  rows: Map<string, Doc<'catalogReleaseRow'>>;
  isComplete: boolean;
};

function rangeRows(
  rows: readonly Doc<'catalogReleaseRow'>[],
  bound: number,
): RangeRows {
  return {
    rows: new Map(rows.map((row) => [row.key, row])),
    isComplete: rows.length <= bound,
  };
}

function readRetirementRows(
  ctx: ReadCtx,
  releaseId: Id<'catalogRelease'>,
  bound: number,
) {
  return ctx.db
    .query('catalogReleaseRow')
    .withIndex('by_releaseId_and_kind_and_key', (q) =>
      q
        .eq('releaseId', releaseId)
        .eq('kind', 'report')
        .gte('key', retirementKeyPrefix)
        .lt('key', retirementKeyEnd),
    )
    .take(bound + 1);
}

/** The selected release's definition and retirement rows, one range each. */
export async function readReleaseRangeRows(
  ctx: ReadCtx,
  releaseId: Id<'catalogRelease'>,
  bound = releaseRangeRows,
) {
  const [definitions, retirements] = await Promise.all([
    ctx.db
      .query('catalogReleaseRow')
      .withIndex('by_releaseId_and_kind_and_key', (q) =>
        q.eq('releaseId', releaseId).eq('kind', 'definition'),
      )
      .take(bound + 1),
    readRetirementRows(ctx, releaseId, bound),
  ]);
  return {
    releaseId,
    definitions: rangeRows(definitions, bound),
    retirements: rangeRows(retirements, bound),
  };
}

/**
 * The selected release's retirement rows alone, for a read that projects no
 * release body (a campaign's own rows) or few of them (a Character's own
 * recorded Spells): no definition row is held, so each one asked for is read
 * by its key.
 */
export async function readRetirementRangeRows(
  ctx: ReadCtx,
  releaseId: Id<'catalogRelease'>,
  bound = releaseRangeRows,
): ReturnType<typeof readReleaseRangeRows> {
  return {
    releaseId,
    definitions: { rows: new Map(), isComplete: false },
    retirements: rangeRows(
      await readRetirementRows(ctx, releaseId, bound),
      bound,
    ),
  };
}

/** Discovery holds only one page. Other keys still need an indexed lookup. */
export function releaseDefinitionPage(
  ctx: ReadCtx,
  release: Doc<'catalogRelease'>,
  page: readonly Doc<'catalogReleaseRow'>[],
) {
  return createReleaseRanges({
    ctx,
    release,
    globals: [],
    rangeRows: {
      releaseId: release._id,
      definitions: {
        // The second pass pages the base. Its bodies never serve the candidate.
        rows: new Map(
          page
            .filter((row) => row.releaseId === release._id)
            .map((row) => [row.key, row]),
        ),
        isComplete: false,
      },
      retirements: { rows: new Map(), isComplete: false },
    },
  });
}

/**
 * The reader over a release's ranged rows and the global definitions (scope
 * `global`) a read holds. A row the range was cut before, or a global
 * identity the read does not hold, is read per key.
 */
export function createReleaseRanges({
  ctx,
  release,
  rangeRows: { releaseId, definitions, retirements },
  globals,
}: {
  ctx: ReadCtx;
  release: Doc<'catalogRelease'>;
  rangeRows: Awaited<ReturnType<typeof readReleaseRangeRows>>;
  globals: readonly Doc<'catalogEntry'>[];
}): ReleaseRanges {
  const globalsByIdentity = new Map<string, Doc<'catalogEntry'>[]>();
  for (const row of globals) {
    const known = globalsByIdentity.get(row.ruleIdentity);
    if (known) known.push(row);
    else globalsByIdentity.set(row.ruleIdentity, [row]);
  }
  const answer = (range: RangeRows, key: string) =>
    range.rows.get(key) ?? (range.isComplete ? null : undefined);
  return {
    ctx,
    release,
    async definitionRow(ruleIdentity) {
      const known = answer(definitions, ruleIdentity);
      return known === undefined
        ? releaseRow(ctx, releaseId, 'definition', ruleIdentity)
        : known;
    },
    async retirementRow(ruleIdentity) {
      const known = answer(
        retirements,
        `${retirementKeyPrefix}${ruleIdentity}`,
      );
      return known === undefined
        ? readRetiredDefinition(ctx, releaseId, ruleIdentity)
        : known;
    },
    async globalDefinition(ruleIdentity) {
      const held = globalsByIdentity.get(ruleIdentity);
      return held
        ? singleGlobalDefinition(held, ruleIdentity)
        : globalDefinition(ctx, ruleIdentity);
    },
  };
}
