// @vitest-environment node
// pbl-seed-helper (PRD #251): importReleasedEntries. Its comparisons of a fixed
// sample with the batch directories' committed previews went with the batch
// snapshots (pbl-delete-snapshots); the catalog digest holds those of them in
// a release scope.
// No batch preview held a PCGen-emitted archetype, so the Ecclesitheurge is
// compared with the entry the rule-value tests' PCGen import emits
// (rule-value-sheets.ts).
import { describe, expect, it, vi } from 'vitest';
import { importReleasedEntries } from './released-entries';
import type * as Importer from '../../scripts/catalog/import';
import type { Artifact } from './rule-value-sheets';
import { archetypes, ruleValueImports } from './rule-value-sheets';

/**
 * Deep Tradition (Heroes from the Fringe p. 6), a Dwarf racial trait, imported
 * with the Dwarf and the two racial traits it replaces.
 */
const deepTradition = 'pf1-content/0732ZhCzO00426kM';
const deepTraditionContext = [
  'pf1/nEltI9y37rKJTeWo',
  'pf1-content/JtJKg8vV58UJ6m1m',
  'pf1-content/iBCPIWFExt679Zhh',
];

/** An entry as JSON holds it. */
const parsed = (entry: unknown): unknown => JSON.parse(JSON.stringify(entry));

describe('importReleasedEntries on the sample', () => {
  it('imports the Ecclesitheurge, a PCGen owner, as the rule-value tests’ PCGen import emits it', async () => {
    const [{ entries }, { without }] = await Promise.all([
      importReleasedEntries([archetypes.ecclesitheurge]),
      ruleValueImports([], 'released-entries.test.ts'),
    ]);
    const expected = without.catalog.entries.find(
      ({ externalKey }) => externalKey === archetypes.ecclesitheurge,
    );
    expect(expected?.detail.kind).toBe('archetype');
    expect(parsed(entries.get(archetypes.ecclesitheurge))).toEqual(
      parsed(expected),
    );
    // Five PCGen tree imports, about 6 s here.
  }, 30_000);
});

// Lashunta (Female) and the "Lashunta" race folder, which holds none of its
// traits: the folder changes only the reason the race report gives.
const lashuntaFemale = 'pf1/7aDvyO68K8hm58Qm';
const lashuntaFolder = 'pf1-content/AdTesmy8kKMUm2wL';

describe('importReleasedEntries hands back the artifact and takes context', () => {
  it("hands back the import's artifact: its entries and its race report are those of the named records", async () => {
    const { artifact } = await importReleasedEntries([
      deepTradition,
      ...deepTraditionContext,
    ]);
    expect(
      artifact.catalog.entries.map(({ externalKey }) => externalKey).sort(),
    ).toEqual([
      'local/race-ability-scores/pf1/nEltI9y37rKJTeWo',
      'pf1-content/0732ZhCzO00426kM',
      'pf1-content/JtJKg8vV58UJ6m1m',
      'pf1-content/iBCPIWFExt679Zhh',
      'pf1/nEltI9y37rKJTeWo',
    ]);
    expect(artifact.catalog.racialTraits?.summary).toMatchObject({
      races: 1,
      linkedTraits: 3,
      alternates: 1,
      alternatesFullyResolved: 1,
    });
    expect(artifact.catalog.racialTraits?.unresolvedAlternates).toEqual([]);
  });

  it('materialises a context record for reference and expects no entry from it', async () => {
    const reason = async (context: string[]) => {
      const { entries, artifact } = await importReleasedEntries(
        [lashuntaFemale],
        { context },
      );
      expect([...entries.keys()].sort()).toEqual([
        'local/race-ability-scores/pf1/7aDvyO68K8hm58Qm',
        'pf1/7aDvyO68K8hm58Qm',
      ]);
      return artifact.catalog.racialTraits?.races.find(
        ({ externalKey }) => externalKey === lashuntaFemale,
      )?.unlinkedReason;
    };
    expect(await reason([])).toBe(
      'No race folder is named "Lashunta (Female)".',
    );
    expect(await reason([lashuntaFolder])).toBe(
      'No race folder is named "Lashunta (Female)"; the "Lashunta" folder binds only a race of exactly that name.',
    );
  });
});

// A companion (the wolf, pf-companions), an animal companion feature
// (Devotion, pf-companion-features) and a familiar feature (Share Spells, the
// system's familiar abilities), which the importer emits as resources, beside
// a feat it emits as an entry.
const wolf = 'pf1-content/9gMnOdTPE6GA1DGi';
const devotion = 'pf1-content/5uKoaeTitZUnfnQ1';
const familiarShareSpells = 'pf1/B4tsrPOAtyEOmwAr';
const lightningReflexesFeat = 'pf1/0bZf3SDkvVOe2ujH';

describe('importReleasedEntries hands back resources', () => {
  it('gives a named resource key in resources with its kind, and an entry key in entries, each not in the other map', async () => {
    const { entries, resources } = await importReleasedEntries([
      wolf,
      devotion,
      familiarShareSpells,
      lightningReflexesFeat,
    ]);
    expect(
      [...resources.values()].map(({ externalKey, name, detail }) => [
        externalKey,
        name,
        detail.kind,
      ]),
    ).toEqual([
      ['pf1-content/5uKoaeTitZUnfnQ1', 'Devotion', 'companionFeature'],
      ['pf1-content/9gMnOdTPE6GA1DGi', 'Wolf', 'companion'],
      ['pf1/B4tsrPOAtyEOmwAr', 'Share Spells', 'companionFeature'],
    ]);
    expect([...entries.keys()]).toEqual(['pf1/0bZf3SDkvVOe2ujH']);
    expect(entries.get(lightningReflexesFeat)?.detail.kind).toBe('feat');
    for (const key of [wolf, devotion, familiarShareSpells])
      expect(entries.has(key), key).toBe(false);
    expect(resources.has(lightningReflexesFeat)).toBe(false);
  });

  it('refuses a key emitted as neither beside an emitted resource, naming only that key', async () => {
    // Celestial (Bestiary p. 294), a monster template: the importer leaves
    // the monster-templates pack unassigned.
    await expect(
      importReleasedEntries([wolf, 'pf1/8kHcvgFNoGObDhQ8']),
    ).rejects.toThrow(
      "The import of the pinned store's records emits no entry or resource for pf1/8kHcvgFNoGObDhQ8.",
    );
  });
});

describe('importReleasedEntries refuses', () => {
  const lightningReflexes = 'pf1/0bZf3SDkvVOe2ujH';

  it('an empty key list', async () => {
    await expect(importReleasedEntries([])).rejects.toThrow(
      'Name at least one entry key.',
    );
  });

  it('a key the store does not hold, naming it', async () => {
    await expect(
      importReleasedEntries([lightningReflexes, 'pf1/0000000000000000']),
    ).rejects.toThrow(
      'The pinned store holds no record for pf1/0000000000000000.',
    );
  });

  it('a context key the store does not hold, naming it', async () => {
    await expect(
      importReleasedEntries([lightningReflexes], {
        context: ['pf1-content/0000000000000000'],
      }),
    ).rejects.toThrow(
      'The pinned store holds no record for pf1-content/0000000000000000.',
    );
  });

  it('a context key that is also a named key, naming it', async () => {
    await expect(
      importReleasedEntries([lightningReflexes], {
        context: [lightningReflexes],
      }),
    ).rejects.toThrow(
      'pf1/0bZf3SDkvVOe2ujH is named both as an entry and as context.',
    );
  });

  it('a key the importer does not emit, naming it', async () => {
    // Celestial (Bestiary p. 294), a monster template: the importer leaves
    // the monster-templates pack unassigned.
    await expect(
      importReleasedEntries([lightningReflexes, 'pf1/8kHcvgFNoGObDhQ8']),
    ).rejects.toThrow(
      "The import of the pinned store's records emits no entry or resource for pf1/8kHcvgFNoGObDhQ8.",
    );
  });
});

describe('importReleasedEntries refuses a key emitted twice or as both an entry and a resource', () => {
  /**
   * The helper's import with one emitted row repeated. The importer emits
   * each key once from the store, so no store input stages a repeat: the
   * case wraps the real importer (the module mocked for this import only)
   * and changes the artifact it returns. It resolves to nothing.
   */
  async function importRepeated(
    keys: readonly string[],
    repeat: (artifact: Artifact) => Artifact,
  ): Promise<void> {
    vi.resetModules();
    vi.doMock('../../scripts/catalog/import', async (importOriginal) => {
      const actual = await importOriginal<typeof Importer>();
      return {
        ...actual,
        importCatalog: async (
          ...args: Parameters<typeof actual.importCatalog>
        ) => repeat(await actual.importCatalog(...args)),
      };
    });
    try {
      const staged = await import('./released-entries');
      // Nothing is handed back: a refusal that does not happen fails the
      // case with a short message, not the whole import printed.
      await staged.importReleasedEntries(keys);
    } finally {
      vi.doUnmock('../../scripts/catalog/import');
      vi.resetModules();
    }
  }
  const twice = <Row extends { externalKey: string }>(
    rows: readonly Row[],
    key: string,
  ) => [...rows, ...rows.filter((row) => row.externalKey === key)];

  it('an entry key emitted twice, naming it', async () => {
    await expect(
      importRepeated([lightningReflexesFeat], (artifact) => ({
        ...artifact,
        catalog: {
          ...artifact.catalog,
          entries: twice(artifact.catalog.entries, lightningReflexesFeat),
        },
      })),
    ).rejects.toThrow(
      "The import of the pinned store's records emits an entry more than once: pf1/0bZf3SDkvVOe2ujH (2 times).",
    );
  });

  it('a resource key emitted twice, naming it', async () => {
    await expect(
      importRepeated([familiarShareSpells], (artifact) => ({
        ...artifact,
        catalog: {
          ...artifact.catalog,
          resources: twice(artifact.catalog.resources, familiarShareSpells),
        },
      })),
    ).rejects.toThrow(
      "The import of the pinned store's records emits a resource more than once: pf1/B4tsrPOAtyEOmwAr (2 times).",
    );
  });

  it('a key emitted as both an entry and a resource, naming it', async () => {
    await expect(
      importRepeated([wolf], (artifact) => ({
        ...artifact,
        catalog: {
          ...artifact.catalog,
          entries: [
            ...artifact.catalog.entries,
            ...artifact.catalog.resources.filter(
              (row) => row.externalKey === wolf,
            ),
          ],
        },
      })),
    ).rejects.toThrow(
      "The import of the pinned store's records emits pf1-content/9gMnOdTPE6GA1DGi as both an entry and a resource.",
    );
  });
});
