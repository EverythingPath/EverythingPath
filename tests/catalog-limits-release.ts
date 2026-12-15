import { computeFingerprint } from '../scripts/catalog/fingerprint';
import { storedIdentity } from '../convex/catalogIdentityAllocation';
import { importedCatalogEntrySchema } from '../src/lib/catalog/imported-entry-schema';
import {
  canonicalReleaseJson,
  parseReleaseJson,
  type ReleaseRow,
} from '../src/lib/catalog/release-schema';
import { catalogRuntimeCompatibility } from '../src/lib/catalog/runtime-compatibility';
import { prepare, type releaseFixture } from './catalog-release-fixture';

/**
 * picker-read-ranges (PRD #251, LA7): the synthetic releases of the catalog
 * limits checks (convex/catalogChoicesLimits.integration.test.ts), shared
 * with the per-kind reads' checks (convex/catalogChoices.integration.test.ts).
 * The release is prepared through the operator's batches; each identity is
 * the allocator's (`storedIdentity`), inserted directly, and the selection
 * is seeded as catalogReleaseSpellBrowser.integration.test.ts seeds it: the
 * allocator and activation have their own tests, and running them over
 * 7,100 rows would take minutes.
 */

/** A description of `length` characters: a body of about the MVP's size. */
export const text = (length: number) => 'x'.repeat(length);

export function releasedDefinition({
  key,
  name,
  detail,
  descriptionLength,
}: {
  key: string;
  name: string;
  detail: Record<string, unknown> & { kind: string };
  descriptionLength: number;
}): ReleaseRow {
  return {
    kind: 'definition',
    key,
    payload: {
      externalKey: key,
      upstreamKey: key,
      pack: 'test',
      name,
      detail,
      description: text(descriptionLength),
      sources: [{ book: 'Test' }],
      modifiers: [],
      unsupported: [],
    },
  } as ReleaseRow;
}

export const padded = (index: number) => String(index).padStart(4, '0');
export const featKey = (index: number) => `test/limits-feat-${padded(index)}`;
export const traitKey = (index: number) => `test/limits-trait-${padded(index)}`;
export const spellKey = (index: number) => `test/limits-spell-${padded(index)}`;

/** Released Feats `from` to `to` (exclusive): the one Feat builder. */
export function featRows(from: number, to: number, descriptionLength = 16) {
  return Array.from({ length: to - from }, (_, index) =>
    releasedDefinition({
      key: featKey(from + index),
      name: `Limits Feat ${padded(from + index)}`,
      detail: { kind: 'feat', featTypes: [], repeatable: 'no' },
      descriptionLength,
    }),
  );
}

/** Feats sort before Spells by kind, traits after them. */
export function releaseRows({
  feats,
  traits,
  spells,
  descriptionLength,
}: {
  feats: number;
  traits: number;
  spells: number;
  descriptionLength: number;
}) {
  return [
    ...featRows(0, feats, descriptionLength),
    ...Array.from({ length: traits }, (_, index) =>
      releasedDefinition({
        key: traitKey(index),
        name: `Limits Trait ${padded(index)}`,
        detail: { kind: 'trait', traitType: 'combat' },
        descriptionLength,
      }),
    ),
    ...Array.from({ length: spells }, (_, index) =>
      releasedDefinition({
        key: spellKey(index),
        name: `Limits Spell ${padded(index)}`,
        detail: {
          kind: 'spell',
          levels: { wizard: index % 10 },
          grantedLevels: {},
          school: 'evo',
          subschools: [],
          descriptors: [],
        },
        descriptionLength,
      }),
    ),
  ];
}

/** #411: the release holds `definition` (retires its identity). */
export function releasedRetirement(definition: ReleaseRow): ReleaseRow {
  return {
    kind: 'report',
    key: `retirement:${definition.key}`,
    payload: parseReleaseJson(
      JSON.parse(
        canonicalReleaseJson({
          externalKey: definition.key,
          kind: 'definition',
          state: 'held',
          lastUsableDefinition: definition.payload,
          definitionFingerprint: computeFingerprint(definition.payload),
        }),
      ),
    ),
  } as ReleaseRow;
}

export type Fixture = Awaited<ReturnType<typeof releaseFixture>>;

/**
 * Prepares release 1 of `rows`, inserts a stored identity for each of
 * `identities` (by default the release's definitions) and selects the
 * release.
 */
export async function selectRelease(
  { t }: Fixture,
  rows: readonly ReleaseRow[],
  identities = rows.filter((row) => row.kind === 'definition'),
) {
  await prepare(t, [...rows]);
  for (let offset = 0; offset < identities.length; offset += 1_000)
    await t.run(async (ctx) => {
      for (const row of identities.slice(offset, offset + 1_000)) {
        const stored = storedIdentity(
          importedCatalogEntrySchema.parse(row.payload),
        );
        if (stored.kind !== 'stored') throw new Error(stored.reason);
        await ctx.db.insert('catalogEntry', stored.identity);
      }
    });
  await t.run(async (ctx) => {
    const release = await ctx.db
      .query('catalogRelease')
      .withIndex('by_releaseNumber', (q) => q.eq('releaseNumber', 1))
      .unique();
    if (!release) throw new Error('Missing release');
    await ctx.db.insert('catalogReleaseControl', {
      key: 'global',
      releaseNumber: 1,
      releaseId: release._id,
      schemaIdentity: catalogRuntimeCompatibility.schema,
      calculationIdentity: catalogRuntimeCompatibility.calculation,
      isFixtureOnly: true,
    });
  });
}
