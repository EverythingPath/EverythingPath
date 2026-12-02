// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { assessCatalogAdmission } from '../../scripts/catalog/admission';
import type { PreviewEntry } from '../../scripts/catalog/map';
import { reviewedAdmissionSchema } from '../../src/lib/catalog/admission-schema';
import {
  fighter,
  fighterFeatures as features,
  importPinnedFighter,
} from './pinned-fighter';

/**
 * S3: a schedule increment takes its parent's attribution
 * (`attributionFrom`, #721), so the gate admits, holds or fails it exactly
 * with its parent, on its parent's declared books. The pinned Fighter (`pinned-fighter.ts`) imports with the
 * committed curation; the real Section 15 Registry decides notices. Assertions compare
 * each increment with its parent, never with a notice outcome, so they hold
 * whatever the Registry's records say.
 */
type Artifact = Awaited<ReturnType<typeof importPinnedFighter>>;
type Gate = ReturnType<typeof assessCatalogAdmission>;
let artifact: Artifact;
let registry: ReturnType<typeof reviewedAdmissionSchema.shape.registry.parse>;
beforeAll(async () => {
  artifact = await importPinnedFighter();
  registry = reviewedAdmissionSchema.shape.registry.parse(
    JSON.parse(
      await readFile(
        new URL(
          '../../src/lib/catalog/data/section15-registry.json',
          import.meta.url,
        ),
        'utf8',
      ),
    ),
  );
}, 60_000);

function entryOf(key: string, from: Artifact = artifact) {
  const found = from.catalog.entries.find((row) => row.externalKey === key);
  if (!found) throw new Error(`Missing entry ${key}`);
  return found;
}
function increments(from: Artifact = artifact) {
  return from.catalog.entries.filter(
    (entry) => entry.pack === 'everythingpath-schedules',
  );
}
function parentOf(entry: PreviewEntry) {
  if (entry.detail.kind !== 'classFeature' || !entry.detail.parentFeature)
    throw new Error(`${entry.externalKey} has no parent.`);
  return entry.detail.parentFeature;
}
function withEntries(
  edit: (entry: PreviewEntry) => PreviewEntry,
  from: Artifact = artifact,
): Artifact {
  return {
    ...from,
    catalog: { ...from.catalog, entries: from.catalog.entries.map(edit) },
  };
}

/** Each key's gate outcome: its list and reason (an admitted row has none). */
function outcomes(gate: Gate) {
  const result = new Map<string, { outcome: string; reason?: string }>();
  for (const row of gate.admitted)
    result.set(row.externalKey, { outcome: 'admitted' });
  for (const row of gate.held)
    result.set(row.externalKey, { outcome: 'held', reason: row.reason });
  for (const row of gate.dependentOmissions)
    result.set(row.externalKey, {
      outcome: 'dependent-omitted',
      reason: row.reason,
    });
  for (const row of gate.failures)
    result.set(row.externalKey, { outcome: 'failed', reason: row.reason });
  return result;
}

/** A key's failure reasons, in the gate's order. */
const failuresOf = (gate: Gate, key: string) =>
  gate.failures
    .filter(({ externalKey }) => externalKey === key)
    .map(({ reason }) => reason);

/**
 * Every increment's outcome and reason equal its parent's: admitted, held
 * (on its books, an explicit or a notice hold) or failed, with every one
 * of the parent's failure reasons.
 */
function expectIncrementsFollowParents(gate: Gate, from: Artifact = artifact) {
  const byKey = outcomes(gate);
  const rows = increments(from);
  expect(rows).toHaveLength(20);
  for (const increment of rows) {
    const parent = parentOf(increment);
    expect(byKey.get(increment.externalKey), increment.externalKey).toEqual(
      byKey.get(parent),
    );
    expect(
      failuresOf(gate, increment.externalKey),
      increment.externalKey,
    ).toEqual(failuresOf(gate, parent));
  }
}

/** Increment failures that are not their parent's. */
const ownIncrementFailures = (gate: Gate, from: Artifact = artifact) =>
  increments(from).flatMap((increment) => {
    const parent = failuresOf(gate, parentOf(increment));
    return failuresOf(gate, increment.externalKey).filter(
      (reason) => !parent.includes(reason),
    );
  });

/** The artifact with one parent's body edited. */
const withParent = (key: string, edit: (entry: PreviewEntry) => PreviewEntry) =>
  withEntries((entry) => (entry.externalKey === key ? edit(entry) : entry));

describe('schedule increments at the admission gate', () => {
  it('imports the Fighter with its 27 rows and 20 increments, each taking its parent’s attribution', () => {
    const detail = entryOf(fighter).detail;
    expect(detail.kind === 'class' && detail.featuresByLevel).toHaveLength(27);
    expect(
      increments().map((entry) => [
        entry.externalKey,
        entry.attributionFrom,
        entry.upstreamKey,
      ]),
    ).toEqual(
      increments().map((entry) => [
        entry.externalKey,
        parentOf(entry),
        parentOf(entry),
      ]),
    );
  });

  it('admits or holds each increment with its parent on its declared book (#227)', () => {
    const gate = assessCatalogAdmission({ artifact, registry });
    expect(ownIncrementFailures(gate)).toEqual([]);
    expectIncrementsFollowParents(gate);
    const rows = new Map(
      [...gate.admitted, ...gate.held].map((row) => [row.externalKey, row]),
    );
    for (const increment of increments()) {
      const parentRow = rows.get(parentOf(increment));
      if (!parentRow) throw new Error(`${parentOf(increment)} has no row.`);
      const { externalKey: _key, name: _name, ...parent } = parentRow;
      expect(parent.reason).toMatch(/^(Admitted|Held) under #227: /);
      // Its whole row is the parent's: notices and evidence included.
      expect(rows.get(increment.externalKey)).toEqual({
        externalKey: increment.externalKey,
        name: increment.name,
        ...parent,
      });
    }
  });

  it('holds Weapon Training with its increments on its committed exception, and omits the Fighter', () => {
    const gate = assessCatalogAdmission({ artifact, registry });
    expect(ownIncrementFailures(gate)).toEqual([]);
    expectIncrementsFollowParents(gate);
    const detail = entryOf(fighter).detail;
    const rows =
      detail.kind === 'class'
        ? detail.featuresByLevel.map(({ externalKey }) => externalKey)
        : [];
    expect(rows).toHaveLength(27);
    // #227: Weapon Training's committed exception (its owner-owed notice
    // holds) holds it and its increments.
    const ruledByKey = outcomes(gate);
    expect(ruledByKey.get(features.weaponTraining)).toEqual({
      outcome: 'held',
      reason:
        'Held under #227: named holds kept: class-abilities-625-owner-owed-PZO9493 (scripts/catalog/legal/class-abilities-625.json).',
    });
    expect(ruledByKey.get(fighter)?.outcome).toBe('dependent-omitted');
  });

  it('holds an increment with its parent’s explicit hold', () => {
    const reason = 'Test hold on Armor Training (S3).';
    const held = withEntries((entry) =>
      entry.externalKey === features.armorTraining
        ? {
            ...entry,
            unsupported: [
              ...entry.unsupported,
              { field: 'attribution', reason },
            ],
          }
        : entry,
    );
    const gate = assessCatalogAdmission({ artifact: held, registry });
    expectIncrementsFollowParents(gate, held);
    const byKey = outcomes(gate);
    for (const level of [7, 11, 15])
      expect(
        byKey.get(`everythingpath/fighter-armor-training-${level}`),
      ).toEqual({ outcome: 'held', reason });
    // The Fighter's omission names exactly its held rows: Armor Training and
    // the three increments held with it, and Weapon Training and its three
    // increments, held on its committed #227 exception.
    expect(byKey.get(fighter)).toEqual({
      outcome: 'dependent-omitted',
      reason: `Dependent omission: ${[
        features.armorTraining,
        ...[7, 11, 15].map(
          (level) => `everythingpath/fighter-armor-training-${level}`,
        ),
        features.weaponTraining,
        ...[9, 13, 17].map(
          (level) => `everythingpath/fighter-weapon-training-${level}`,
        ),
      ]
        .sort()
        .join(', ')}.`,
    });
  });

  it('fails each increment with its parent’s own failure and reason: a broken reference', () => {
    const armorTrainingIncrements = [7, 11, 15].map(
      (level) => `everythingpath/fighter-armor-training-${level}`,
    );
    // A broken description link on the parent alone (its increments' bodies
    // are intact).
    const broken = withParent(features.armorTraining, (entry) => ({
      ...entry,
      unsupported: [
        ...entry.unsupported,
        { field: 'description.link', reason: 'Test broken link (S3).' },
      ],
    }));
    for (const [label, from, reason] of [
      [
        'broken reference',
        broken,
        'Broken structure or reference: unresolved imported reference.',
      ],
    ] as const) {
      const gate = assessCatalogAdmission({ artifact: from, registry });
      expectIncrementsFollowParents(gate, from);
      for (const key of [features.armorTraining, ...armorTrainingIncrements])
        expect(failuresOf(gate, key), `${label} ${key}`).toEqual([reason]);
      // The other increments are untouched.
      expect(ownIncrementFailures(gate, from), label).toEqual([]);
      expect(
        failuresOf(gate, 'everythingpath/fighter-bravery-6'),
        label,
      ).toEqual([]);
    }
  });

  it('labels each increment with its parent’s missing curation record and holds neither (#227 slices 1 and 4)', () => {
    // A curation record the parent alone misses.
    const uncurated: Artifact = {
      ...artifact,
      curation: {
        ...artifact.curation,
        missing: [
          ...artifact.curation.missing,
          {
            externalKey: features.armorTraining,
            kind: 'note',
            target: 'ac',
            text: 'Test note (S3).',
            textSha256: 'f'.repeat(64),
          },
        ],
      },
    };
    {
      const gate = assessCatalogAdmission({ artifact: uncurated, registry });
      expectIncrementsFollowParents(gate, uncurated);
      expect(gate.failures).toEqual([]);
      expect(
        gate.held.filter(({ reason }) => reason.includes('curation')),
      ).toEqual([]);
      const labelOf = (key: string) =>
        gate.admitted.find((row) => row.externalKey === key)?.unverified;
      for (const level of [7, 11, 15])
        expect(
          labelOf(`everythingpath/fighter-armor-training-${level}`),
        ).toEqual(['no curation record']);
      expect(
        gate.admitted.some(
          (row) => row.externalKey === 'everythingpath/fighter-bravery-6',
        ),
      ).toBe(true);
      expect(labelOf('everythingpath/fighter-bravery-6')).toBeUndefined();
    }
  });

  it('fails an increment with its parent when the parent is absent from the import inventory', () => {
    const unaccounted: Artifact = {
      ...artifact,
      comparison: {
        ...artifact.comparison,
        records: artifact.comparison.records.filter(
          (record) => record.externalKey !== features.bravery,
        ),
      },
    };
    const gate = assessCatalogAdmission({ artifact: unaccounted, registry });
    const reason = 'Unaccounted candidate: absent from import inventory.';
    for (const key of [
      features.bravery,
      ...[6, 10, 14, 18].map(
        (level) => `everythingpath/fighter-bravery-${level}`,
      ),
    ])
      expect(gate.failures, key).toContainEqual({ externalKey: key, reason });
  });

  it('refuses an attribution owner that is not the increment’s own parent feature', () => {
    const increment = 'everythingpath/fighter-bravery-6';
    const edited = (edit: (entry: PreviewEntry) => PreviewEntry) =>
      withEntries((entry) =>
        entry.externalKey === increment ? edit(entry) : entry,
      );
    for (const [label, candidate] of [
      // Another Fighter feature, not the row's parent.
      [
        'non-parent',
        edited((entry) => ({ ...entry, attributionFrom: features.bonusFeats })),
      ],
      // The parent, but under another upstream key (the class's).
      ['upstream key', edited((entry) => ({ ...entry, upstreamKey: fighter }))],
      // The parent, from a pack other than the reviewed schedules'.
      ['pack', edited((entry) => ({ ...entry, pack: 'class-abilities' }))],
      // No such entry.
      [
        'missing owner',
        edited((entry) => ({ ...entry, attributionFrom: 'pf1/noSuchFeature' })),
      ],
    ] as const) {
      const gate = assessCatalogAdmission({ artifact: candidate, registry });
      expect(
        gate.failures.find(({ externalKey }) => externalKey === increment),
        label,
      ).toEqual({
        externalKey: increment,
        reason: expect.stringMatching(/^Invalid attribution owner: /),
      });
      expect(
        [...gate.admitted, ...gate.held].some(
          ({ externalKey }) => externalKey === increment,
        ),
        label,
      ).toBe(false);
    }
  });
});
