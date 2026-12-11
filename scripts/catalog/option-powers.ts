import { createHash } from 'node:crypto';
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import { z } from 'zod';
import { catalogKeySchema } from '../../src/lib/catalog/imported-entry-schema.ts';
import type { PreviewEntry } from './map.ts';
import {
  hashReviewPayload,
  readReviewState,
  reviewStateShapes,
  type CheckedReview,
  type ReviewedRecord,
} from './review-receipts.ts';
import reviewedOptionPowersData from './reviewed-option-powers.json';

/**
 * option-power-rows (PRD #251; root's decision 2026-12-05 on power grants,
 * points 1 and 3): the reviewed map of the powers a chosen option gives,
 * such as a Cleric's domain. Foundry's option records carry no powers with
 * their levels (their `links.supplements` names at most the first, without
 * a level), so a row holds them by stable key, each with the class level of
 * the option's class at which it is gained, drafted from the PCGen line it
 * names and reviewed against the option's imported description. Each row is
 * bound to the SHA-256 of the description the import emits for the option,
 * after any reviewed description correction and before its catalog links are
 * rendered (`optionDescriptionSha256`), and names the class feature whose
 * option it is (`optionOf`).
 *
 * The import writes a row whatever its review state: the option gains its
 * powers as `grants` rows by key with their class levels, and `optionOf`;
 * a drafted row also labels the option unverified (`curation.unreviewed`,
 * as drafted structure records do). A row bound to another description,
 * whether the upstream body or a reviewed correction changed it, writes
 * neither field and reports an `unsupported` issue instead, as does a row
 * whose description holds a catalog reference without a label
 * (`unlabelledReferences`).
 */
const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/);
const rowShape = {
  /** The option, such as Fire Domain. */
  optionKey: catalogKeySchema,
  /** The SHA-256 of the option's description as reviewed. */
  bodySha256: sha256Schema,
  /** The class feature whose option it is, such as the Cleric's Domains. */
  optionOf: catalogKeySchema,
  /** Each power, by key, with the class level at which it is gained. */
  powers: z
    .array(
      z.strictObject({
        classLevel: z.number().int().min(1).max(20),
        key: catalogKeySchema,
      }),
    )
    .min(1)
    .refine(
      (powers) => new Set(powers.map(({ key }) => key)).size === powers.length,
      'An option-power row lists one power twice.',
    ),
  /** The PCGen line the row was drafted from: its file under the pinned data folder and line. */
  pcgen: z.strictObject({
    file: z.string().regex(/^[\w/-]+\.lst$/),
    line: z.number().int().min(1),
  }),
};
const rowSchema = z.union([
  z.strictObject({ ...rowShape, ...reviewStateShapes.drafted }),
  z.strictObject({ ...rowShape, ...reviewStateShapes.checked }),
]);
export type OptionPowerRow = z.infer<typeof rowSchema>;

/** The map file's schema (`reviewed-option-powers.json`). */
export const optionPowerMapSchema = z.strictObject({
  version: z.literal(1),
  options: z.array(rowSchema),
});

/** The map's rows, refused whole when a row is malformed or an option is listed twice. */
export function parseOptionPowerMap(value: unknown) {
  const map = optionPowerMapSchema.parse(value);
  const seen = new Set<string>();
  for (const { optionKey } of map.options) {
    if (seen.has(optionKey))
      throw new Error(`Two option-power rows list ${optionKey}.`);
    seen.add(optionKey);
  }
  return map.options;
}

/**
 * Lists the map's rows as a review receipt covers them (#757): by option and
 * description hash, with their payload (the parent, the powers with their
 * levels and the PCGen locator). `check` marks the row itself checked.
 */
export function listOptionPowerReviews(
  rows: readonly OptionPowerRow[],
): ReviewedRecord[] {
  return rows.map((row) => {
    const { optionOf, powers, pcgen } = row;
    return {
      id: `option-powers ${row.optionKey} sha256:${row.bodySha256}`,
      sources: [{ subject: row.optionKey, sourceSha256: row.bodySha256 }],
      payloadSha256: hashReviewPayload({ optionOf, powers, pcgen }),
      review: readReviewState(row),
      check: (review: CheckedReview) => Object.assign(row, review),
    };
  });
}

/** The committed map (`reviewed-option-powers.json`). */
export const reviewedOptionPowers = parseOptionPowerMap(
  reviewedOptionPowersData,
);

/**
 * The SHA-256 a row binds: of the option's description as the import emits
 * it, after any reviewed description correction (`corrected.body` in
 * `mapEntry`). It is taken before the catalog links are rendered, as a
 * link's markup depends on which records an import loads.
 */
export function optionDescriptionSha256(body: string) {
  return createHash('sha256').update(body).digest('hex');
}

/**
 * A catalog reference in a description's text, as `sanitizeDescription`
 * reads it (`sanitize.ts`): `@UUID[…]` or `@Compendium[…]`, with its label in
 * braces when it has one.
 */
const referencePattern = /@(?:UUID|Compendium)\[[^\]]+\](\{[^}]*\})?/g;
type HtmlNode =
  | DefaultTreeAdapterMap['childNode']
  | DefaultTreeAdapterMap['documentFragment'];

/**
 * The catalog references in a description's text nodes that carry no label.
 * The sanitizer shows a labelled reference as its label whatever the import
 * loads, but an unlabelled one as its loaded target's name, or "Reference
 * unavailable" when the target is not loaded; so a row applies only when
 * this is empty, and the words its bound text shows are the same on every
 * tree.
 */
export function unlabelledReferences(body: string) {
  const found: string[] = [];
  const visit = (node: HtmlNode) => {
    if (node.nodeName === '#text' && 'value' in node)
      for (const [reference, label] of node.value.matchAll(referencePattern))
        if (label === undefined) found.push(reference);
    if ('content' in node) visit(node.content);
    if ('childNodes' in node) for (const child of node.childNodes) visit(child);
  };
  visit(parseFragment(body));
  return found;
}

/**
 * The entry with its row's powers written, when it is a class feature the
 * map lists: `grants` (each power's key, resolved through the import's
 * remaps, with its class level, in the row's order) and `detail.optionOf`
 * (the parent's key). A drafted row adds the entry's key to `unreviewed`.
 * A row bound to another description than `body` (the corrected description,
 * `optionDescriptionSha256`) writes neither and adds an `unsupported` issue
 * naming the hash it was reviewed against; a row whose `body` holds an
 * unlabelled reference writes neither and adds an `unsupported` issue
 * naming those references. Every other entry is returned unchanged.
 */
export function withOptionPowers({
  entry,
  body,
  resolveKey,
  unreviewed,
  rows = reviewedOptionPowers,
}: {
  entry: PreviewEntry;
  /** The option's description after any reviewed correction, before its links are rendered. */
  body: string;
  resolveKey: (key: string) => string | undefined;
  unreviewed?: Set<string>;
  rows?: readonly OptionPowerRow[];
}): PreviewEntry {
  if (entry.detail.kind !== 'classFeature') return entry;
  const row = rows.find(({ optionKey }) => optionKey === entry.upstreamKey);
  if (!row) return entry;
  if (row.bodySha256 !== optionDescriptionSha256(body))
    return {
      ...entry,
      unsupported: [
        ...entry.unsupported,
        {
          field: 'grants',
          reason: 'The option-power row was reviewed against another body.',
          value: row.bodySha256,
        },
      ],
    };
  const unlabelled = unlabelledReferences(body);
  if (unlabelled.length)
    return {
      ...entry,
      unsupported: [
        ...entry.unsupported,
        {
          field: 'grants',
          reason:
            "The option-power row's description holds a catalog reference without a label, whose shown words depend on the records an import loads.",
          value: unlabelled,
        },
      ],
    };
  if (row.status === 'drafted') unreviewed?.add(entry.externalKey);
  return {
    ...entry,
    detail: {
      ...entry.detail,
      optionOf: [resolveKey(row.optionOf) ?? row.optionOf],
    },
    grants: row.powers.map(({ classLevel, key }) => ({
      externalKey: resolveKey(key) ?? key,
      classLevel,
    })),
  };
}
