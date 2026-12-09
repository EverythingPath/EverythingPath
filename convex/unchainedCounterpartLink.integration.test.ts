/// <reference types="vite/client" />
// @vitest-environment node
import type { WithoutSystemFields } from 'convex/server';
import { afterAll, expect, test } from 'vitest';
import { importCatalog } from '../scripts/catalog/import';
import type { PreviewEntry } from '../scripts/catalog/map';
import {
  createCatalogRelease,
  serializeCatalogRelease,
} from '../scripts/catalog/release';
import { reviewedCuration } from '../scripts/catalog/reviewed-curation-data';
import reviewedRemaps from '../scripts/catalog/reviewed-remaps.json';
import { reviewedAdmissionSchema } from '../src/lib/catalog/admission-schema';
import section15Registry from '../src/lib/catalog/data/section15-registry.json';
import { legalResources } from '../src/lib/catalog/legal-resources-data';
import { validateCatalogReleaseArtifact } from '../src/lib/catalog/release-schema';
import { catalogRuntimeCompatibility } from '../src/lib/catalog/runtime-compatibility';
import { materializePinnedTree } from '../tests/catalog/pinned-sources';
import {
  linkedFiles,
  monkFiles,
} from '../tests/fixtures/pcgen-file-lists/dragon-disciple-sheet-files';
import { prepare, releaseFixture } from '../tests/catalog-release-fixture';
import { installReleasedBodies } from '../tests/released-catalog-entries';
import type { AllocationBatch } from '../src/lib/catalog/identity-allocation';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';

// unchained-link (PRD #251): the Monk and Monk (Unchained) as the pinned
// tree imports them, released, and installed through the app's candidate
// conversion: the stored Unchained Monk names the stored Monk. Without the
// Monk, admission refuses the Unchained Monk, naming the reference.

const modules = import.meta.glob('./**/*.ts');

const monk = 'pf1/W8dxwZ1CZiwLKsqr';
const unchainedMonk = 'pf1/5mQIOIw4hDhlREPo';
const monkFile = 'pf1/packs/classes/monk.W8dxwZ1CZiwLKsqr.yaml';
/**
 * Monk (Unchained), the class features it links that the Monk does not, the
 * Monk's class features and the records their descriptions link
 * (`dragon-disciple-sheet-files.ts`), so the gate admits both classes whole.
 */
const otherFiles = [
  ...monkFiles.filter((file) => file !== monkFile),
  ...linkedFiles,
  ...[
    'classes/monk-unchained.5mQIOIw4hDhlREPo',
    'class-abilities/flawless-mind.TXGAg84E7T6MFA8v',
    'class-abilities/flurry-of-blows-uc.TaBxJdJQp5SFDPyn',
    'class-abilities/ki-pool-uc.7BfYNNkYjjBevun8',
    'class-abilities/ki-powers-uc.NsP31IshAuY4gv0s',
    'class-abilities/perfect-self-uc.hp7tP0bRAj8eNqN9',
    'class-abilities/still-mind-umk.TTn7hey3SfqaTsLr',
    'class-abilities/style-strikes-uc.0eJ9MA8iVuOG8VJi',
    'class-abilities/tongue-of-the-sun-and-moon-uc.TX1sNG0DXRxr9Tlx',
  ].map((path) => `pf1/packs/${path}.yaml`),
];
const withMonk = await materializePinnedTree([monkFile, ...otherFiles]);
const withoutMonk = await materializePinnedTree(otherFiles);
afterAll(async () => {
  await withMonk.dispose();
  await withoutMonk.dispose();
});

const importTree = (tree: typeof withMonk) =>
  importCatalog({
    systemPath: tree.systemPath,
    contentPath: tree.contentPath,
    remaps: reviewedRemaps,
    curation: reviewedCuration,
    wholeCorpus: false,
  });
const release = async (artifact: Awaited<ReturnType<typeof importTree>>) =>
  validateCatalogReleaseArtifact(
    JSON.parse(
      serializeCatalogRelease(
        await createCatalogRelease({
          artifact,
          attribution: {
            registry:
              reviewedAdmissionSchema.shape.registry.parse(section15Registry),
          },
          legalResources,
          releaseNumber: 1,
          compatibility: catalogRuntimeCompatibility,
          inputValues: {
            remaps: reviewedRemaps,
            curation: reviewedCuration,
            localData: [],
            parsers: 'unchained-link',
            sanitizers: 'unchained-link',
            ruleResources: [],
            upstreamVerification: { status: 'unverified' },
          },
        }),
      ),
    ),
  );

type StoredIdentity = WithoutSystemFields<Doc<'catalogEntry'>>;
/** A stored identity of the body's kind, with placeholder detail its release body replaces. */
function stubOf({ externalKey, name, detail }: PreviewEntry): StoredIdentity {
  const identity = {
    scope: 'global' as const,
    name,
    ruleIdentity: externalKey,
    modifiers: [],
    sources: [],
    stacksWithItself: false,
  };
  if (detail.kind === 'class')
    return {
      ...identity,
      detail: {
        kind: 'class',
        classKind: 'base',
        hitDie: 8,
        bab: 'threeQuarters',
        saves: { fort: 'good', ref: 'good', will: 'good' },
        skillRanksPerLevel: 4,
        classSkills: [],
        featuresByLevel: [],
        picksByLevel: [],
      },
    };
  if (detail.kind === 'classFeature')
    return { ...identity, detail: { kind: 'classFeature' } };
  if (detail.kind === 'feat') return { ...identity, detail: { kind: 'feat' } };
  if (detail.kind === 'spell')
    return { ...identity, detail: { kind: 'spell' } };
  throw new Error(`No stored identity shape for ${detail.kind}`);
}

test('a release of the imported Monk and Monk (Unchained) stores the Monk’s id as the Unchained Monk’s original', async () => {
  const released = await release(await importTree(withMonk));
  const bodies = released.batches
    .flat()
    .flatMap((row) =>
      row.kind === 'definition' ? [row.payload as PreviewEntry] : [],
    );
  expect(bodies.map(({ externalKey }) => externalKey)).toEqual(
    expect.arrayContaining([monk, unchainedMonk]),
  );
  const { t } = await releaseFixture(modules);
  const ids = new Map<string, Id<'catalogEntry'>>();
  await t.run(async (ctx) => {
    for (const body of bodies)
      ids.set(
        body.externalKey,
        await ctx.db.insert('catalogEntry', stubOf(body)),
      );
  });
  const id = (key: string) => {
    const found = ids.get(key);
    if (!found) throw new Error(`Missing ${key}`);
    return found;
  };
  await installReleasedBodies(t, bodies, id);
  const stored = await t.run((ctx) =>
    Promise.all(
      [unchainedMonk, monk].map((key) => ctx.db.get('catalogEntry', id(key))),
    ),
  );
  expect(
    stored.map((row) =>
      row?.detail.kind === 'class' && 'counterpartOf' in row.detail
        ? (row.detail.counterpartOf ?? 'none')
        : 'none',
    ),
  ).toEqual([id(monk), 'none']);
});

test('without the Monk, admission refuses the Unchained Monk and names the Monk as its broken reference', async () => {
  await expect(release(await importTree(withoutMonk))).rejects.toThrow(
    '{"externalKey":"pf1/5mQIOIw4hDhlREPo","reason":"Broken structure or reference: pf1/W8dxwZ1CZiwLKsqr."}',
  );
});

test('a Monk (Unchained) body whose link is empty is refused when the release stages it (its catalog-key check on `detail.counterpartOf`), never read as a body without a link', async () => {
  const released = await release(await importTree(withMonk));
  const bodies = released.batches.flat().flatMap((row) => {
    if (row.kind !== 'definition') return [];
    const body = row.payload as PreviewEntry;
    return [
      body.externalKey === unchainedMonk
        ? { ...body, detail: { ...body.detail, counterpartOf: '' } }
        : body,
    ];
  });
  const { t } = await releaseFixture(modules);
  const ids = new Map<string, Id<'catalogEntry'>>();
  await t.run(async (ctx) => {
    for (const body of bodies)
      ids.set(
        body.externalKey,
        await ctx.db.insert('catalogEntry', stubOf(body)),
      );
  });
  await expect(
    installReleasedBodies(t, bodies, (key) => {
      const found = ids.get(key);
      if (!found) throw new Error(`Missing ${key}`);
      return found;
    }),
  ).rejects.toThrow(
    /"code": "invalid_format",[\s\S]*"path": \[\s*"detail",\s*"counterpartOf"\s*\]/,
  );
});

test('the release as imported, with no identity stored, allocates every definition: the Monk and the Monk (Unchained) among them, with no conflict', async () => {
  // Fix round 2 (row 4's control): the unmodified imported bodies, staged
  // as the release holds them, through the allocation function alone. A
  // reader that refused a link whose original is in the same release would
  // report a conflict here.
  const released = await release(await importTree(withMonk));
  const rows = released.batches
    .flat()
    .filter((row) => row.kind === 'definition');
  const { t } = await releaseFixture(modules);
  await prepare(t, rows);
  const batches: AllocationBatch[] = [];
  let cursor: string | null = null;
  for (;;) {
    const batch: AllocationBatch = await t.mutation(
      internal.catalogIdentityAllocation.allocate,
      { releaseNumber: 1, cursor },
    );
    batches.push(batch);
    if (batch.isDone) break;
    cursor = batch.continueCursor;
  }
  expect(batches.flatMap(({ conflicts }) => conflicts)).toEqual([]);
  const keys = rows.map(({ key }) => key);
  const stored = await t.run(async (ctx) => {
    const found: string[] = [];
    for (const key of keys)
      if (
        await ctx.db
          .query('catalogEntry')
          .withIndex('by_scope_and_ruleIdentity', (q) =>
            q.eq('scope', 'global').eq('ruleIdentity', key),
          )
          .first()
      )
        found.push(key);
    return found;
  });
  expect(stored).toEqual(keys);
  expect(stored).toHaveLength(131);
  expect(stored).toEqual(expect.arrayContaining([unchainedMonk, monk]));
});
