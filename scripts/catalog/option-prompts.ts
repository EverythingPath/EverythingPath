import { createHash } from 'node:crypto';
import { z } from 'zod';
import { catalogKeySchema } from '../../src/lib/catalog/imported-entry-schema.ts';
import type { PreviewEntry } from './map.ts';
import reviewedOptionPromptsData from './reviewed-option-prompts.json' with { type: 'json' };

/**
 * versatile-performance-choice (PRD #251; root's amendments 1 and 2 of
 * 2026-12-08): the reviewed map of the pool prompts a Foundry class feature
 * offers, beside the option-power map (`option-powers.ts`). A Foundry class
 * feature such as the Bard's Versatile Performance carries no prompt, and a
 * structure record reaches only PCGen-emitted entries, so a row gives the
 * feature its `detail.picksByLevel`: one pool prompt per class level, each of
 * `count` picks from the same members, by stable key, as the Exploiter's
 * exploit carries them. The candidate conversion and the pick's validation
 * read that detail whatever wrote it.
 *
 * A row is bound to the SHA-256 of the feature's description as the import
 * emits it (`optionPromptDescriptionSha256`), as a rule-value record is. A
 * row is drafted (#757): the import writes it and labels the feature
 * unverified (`curation.unreviewed`), as a drafted option-power row does; any
 * other status is refused until versatile-performance-choice-promotion
 * registers the map with the record step.
 *
 * A row applies only when the import emits its feature's options (the
 * feature's option selector is on, `pcgen-owners.ts`): the feature must then
 * be in the same import, a class feature without a prompt and with the
 * reviewed description, and every member emitted; anything else refuses the
 * import, partial inputs included. With the selector off, as in an import
 * that narrows the PCGen owners or emits no PCGen data (no `--pcgen`), the
 * feature is imported as it is, unprompted, even beside an option another
 * owner grants on its own (the Dragon Yapper's Sing).
 */
const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/);
const rowShape = {
  /** The Foundry class feature, such as Versatile Performance. */
  featureKey: catalogKeySchema,
  /** The SHA-256 of the feature's description as reviewed. */
  descriptionSha256: sha256Schema,
  /** The prompt's list name, which a pick names. */
  list: z.string().min(1),
  /** The class levels of the feature's class at which it prompts, ascending. */
  classLevels: z
    .array(z.number().int().min(1).max(20))
    .min(1)
    .refine(
      (levels) => levels.every((level, index) => index === 0 || level > (levels[index - 1] ?? 0)),
      'A row lists its class levels ascending, each once.',
    ),
  /** The picks each prompt allows. */
  count: z.number().int().min(1),
  /** The options, by stable key, each once. */
  members: z
    .array(catalogKeySchema)
    .min(1)
    .refine(
      (members) => new Set(members).size === members.length,
      'A row names each member once.',
    ),
  /** The book and page that print the choice, and why the row reads as it does. */
  rationale: z.string().min(1),
};
const rowSchema = z.strictObject({
  ...rowShape,
  status: z.literal('drafted', {
    error:
      'An option-prompt row is drafted: the record step lists no prompt record until versatile-performance-choice-promotion registers the map (#757).',
  }),
});
export type OptionPromptRow = z.infer<typeof rowSchema>;

/** The map file's schema (`reviewed-option-prompts.json`). */
export const optionPromptMapSchema = z.strictObject({
  version: z.literal(1),
  features: z.array(rowSchema),
});

/** The map's rows, refused whole when a row is malformed or a feature is listed twice. */
export function parseOptionPromptMap(value: unknown) {
  const map = optionPromptMapSchema.parse(value);
  const seen = new Set<string>();
  for (const { featureKey } of map.features) {
    if (seen.has(featureKey))
      throw new Error(`Two option-prompt rows list ${featureKey}.`);
    seen.add(featureKey);
  }
  return map.features;
}

/** The committed map (`reviewed-option-prompts.json`). */
export const reviewedOptionPrompts = parseOptionPromptMap(
  reviewedOptionPromptsData,
);

/** The SHA-256 a row binds: of the feature's description as the import emits it. */
export function optionPromptDescriptionSha256(description: string) {
  return createHash('sha256').update(description).digest('hex');
}

/** A row's pool prompts, one per class level, as the imported detail holds them. */
export function optionPromptsOf(row: OptionPromptRow) {
  const [first, ...rest] = row.members;
  if (first === undefined) throw new Error('A row names its members.');
  const members: [string, ...string[]] = [first, ...rest];
  return row.classLevels.map((classLevel) => ({
    kind: 'pool' as const,
    classLevel,
    list: row.list,
    count: row.count,
    members,
  }));
}

/** Refuses a row whose options are not emitted, or whose feature is not the one reviewed. */
function refuseEntry(
  row: OptionPromptRow,
  entry: PreviewEntry,
  emittedKeys: ReadonlySet<string>,
) {
  const missing = row.members.filter((key) => !emittedKeys.has(key));
  if (missing.length)
    throw new Error(
      `The option-prompt row of ${row.featureKey} names options the import does not emit: ${missing.join(', ')}.`,
    );
  if (entry.detail.kind !== 'classFeature')
    throw new Error(
      `The option-prompt row of ${row.featureKey} names a ${entry.detail.kind}, not a class feature.`,
    );
  if (entry.detail.picksByLevel?.length)
    throw new Error(
      `The option-prompt row of ${row.featureKey} names a feature that already has a prompt.`,
    );
  const current = optionPromptDescriptionSha256(entry.description);
  if (current !== row.descriptionSha256)
    throw new Error(
      `The option-prompt row of ${row.featureKey} was reviewed against another description (sha256:${row.descriptionSha256}; the entry's is sha256:${current}).`,
    );
}

/**
 * The PCGen import's option emission: its entries and the features whose
 * options it emitted (`emittedOptions`).
 */
export type EmittedOptions = {
  entries: readonly PreviewEntry[];
  features: readonly string[];
};

/** Refuses emitted options whose feature the import does not load as a class feature. */
function refuseOrphans(
  entries: readonly PreviewEntry[],
  features: readonly string[],
) {
  const orphaned = features.filter(
    (feature) =>
      !entries.some(
        ({ externalKey, detail }) =>
          externalKey === feature && detail.kind === 'classFeature',
      ),
  );
  if (orphaned.length)
    throw new Error(
      `The import emits the PCGen options of ${orphaned.join(', ')} but has no class feature of that key: import the feature with its options, or narrow the PCGen owners.`,
    );
}

/**
 * The entries with each row's prompts written onto its feature (see the
 * module comment). `emitted` is the PCGen import's option emission,
 * undefined when the import emits no PCGen data.
 */
export function withOptionPrompts({
  entries,
  emitted,
  unreviewed,
  rows = reviewedOptionPrompts,
}: {
  entries: readonly PreviewEntry[];
  emitted: EmittedOptions | undefined;
  unreviewed?: Set<string>;
  rows?: readonly OptionPromptRow[];
}): PreviewEntry[] {
  if (emitted === undefined) return [...entries];
  refuseOrphans(entries, emitted.features);
  const emittedKeys = new Set(
    emitted.entries.map(({ externalKey }) => externalKey),
  );
  const prompted = new Map<string, OptionPromptRow>();
  for (const row of rows) {
    if (!emitted.features.includes(row.featureKey)) continue;
    const entry = entries.find(
      ({ externalKey }) => externalKey === row.featureKey,
    );
    if (!entry) continue;
    refuseEntry(row, entry, emittedKeys);
    prompted.set(row.featureKey, row);
  }
  return entries.map((entry) => {
    const row = prompted.get(entry.externalKey);
    if (!row || entry.detail.kind !== 'classFeature') return entry;
    unreviewed?.add(entry.externalKey);
    return {
      ...entry,
      detail: { ...entry.detail, picksByLevel: optionPromptsOf(row) },
    };
  });
}
