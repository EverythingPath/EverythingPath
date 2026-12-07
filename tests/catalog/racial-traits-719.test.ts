// @vitest-environment node
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { reviewedCuration as curation } from '../../scripts/catalog/reviewed-curation-data';
import {
  draftCatalogCurationWithReport,
  importCatalog,
} from '../../scripts/catalog/import';
import { parseCuration } from '../../scripts/catalog/curation';
import { materializePinnedTree } from './pinned-sources';
import { releasedRecordFiles } from './released-entries';
import { racialTraits719 } from './released-racial-trait-keys';

// Pinned Foundry PF1 v11.11 and pf1-content 11.4.0 records: the seven Core
// Rulebook races and the Orc (Advanced Race Guide p. 139, per PCGen), their
// standard Racial Traits and ten published alternates; the races whose reviewed
// description outputs move onto a trait, Drow's shared note and Lashunta
// (Female).
//
// pbl-importer-tests (PRD #251): every case imports them from the pinned store
// (tests/fixtures/pinned), not from the racial-traits-719 fixture tree: the
// records that tree held (racialTraits719) and its "Lashunta" race folder,
// which holds none of them, materialised as one tree (releasedRecordFiles,
// materializePinnedTree); a case that edits records edits a copy of that tree.
/** The tree's "Lashunta" race folder: it holds none of the tree's records. */
const LASHUNTA_FOLDER = 'pf1-content/AdTesmy8kKMUm2wL';
const inputsOf = (tree: { systemPath: string; contentPath: string }) => ({
  systemPath: tree.systemPath,
  contentPath: tree.contentPath,
  remaps: [],
  curation,
  wholeCorpus: false,
});
let storeTree: Awaited<ReturnType<typeof materializePinnedTree>> | undefined;
let inputs: ReturnType<typeof inputsOf>;
/** A copy of the store tree under `root`, for a case that edits its records. */
async function copyStoreTree(root: string) {
  if (!storeTree) throw new Error('The store tree is not materialised.');
  await cp(dirname(storeTree.systemPath), root, {
    recursive: true,
    dereference: true,
  });
}
const race = {
  human: 'pf1/e6IaBxKgMxy1yKlr',
  elf: 'pf1/NgIhxRI0axrf3fcO',
  dwarf: 'pf1/nEltI9y37rKJTeWo',
  gnome: 'pf1/efwHEwjvL9Z94MJI',
  halfElf: 'pf1/cCepRrfH5SalFfT4',
  halfOrc: 'pf1/dCAXgdA6Db1Z3ccz',
  halfling: 'pf1/Hf31mrYb3uucNyLO',
  orc: 'pf1/JOuAdPAOTat7d5v6',
} as const;
// Pinned races whose reviewed #328 outputs move onto a standard trait.
const otherRace = {
  kitsune: 'pf1/GAoJIy6ycj3OovQT',
  wayang: 'pf1/Vaf5bV3wpk24pVt2',
} as const;
const trait = (id: string) => `pf1-content/${id}`;
const t = {
  bonusFeat: trait('uAJ9hLZYdH2JX7J8'),
  keenSensesElf: trait('WOF6A7695wxFO2ie'),
  hardy: trait('AO5nhhUfI1b4M37H'),
  gnomeMagic: trait('MiPbhGqPRX7H4C7a'),
  dualTalent: trait('SRBfqkzIldwETAHB'),
  stubborn: trait('eew9hWENxwAiLP8S'),
  shadowMagic: trait('XixpDZG7W0XELNni'),
};
// #388 checked Stonecunning (Dwarf)'s own skill.per note record with the
// Dwarf race note's outputs, so a full import reports that race record stale.
const supersededRecords = [
  ['pf1-content/gwRHgXExczYgcJOA', 'skill.ste'],
  ['pf1/nEltI9y37rKJTeWo', 'skill.per'],
];
const staleKeys = (records: { externalKey: string; target?: string }[]) =>
  records.map((record) => [record.externalKey, record.target]);

type Artifact = Awaited<ReturnType<typeof importCatalog>>;
let artifact: Artifact;
beforeAll(async () => {
  storeTree = await materializePinnedTree(
    await releasedRecordFiles([...racialTraits719, LASHUNTA_FOLDER]),
  );
  inputs = inputsOf(storeTree);
  artifact = await importCatalog(inputs);
});
afterAll(() => storeTree?.dispose());

function entry(key: string) {
  const found = artifact.catalog.entries.find((row) => row.externalKey === key);
  if (!found) throw new Error(`Missing fixture entry ${key}`);
  return found;
}

describe('relocated Modifiers', () => {
  it('keeps the Human ability trait when a changed Dual Talent record no longer supplies both choices', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dual-source-drift-'));
    try {
      await copyStoreTree(root);
      const path = join(
        root,
        'pf1-content/src/pf-racial-traits/Dual_Talent_SRBfqkzIldwETAHB.yaml',
      );
      const raw = parse(await readFile(path, 'utf8'));
      raw.system.changes.pop();
      await writeFile(path, JSON.stringify(raw));
      const changed = await importCatalog({
        ...inputs,
        systemPath: join(root, 'pf1'),
        contentPath: join(root, 'pf1-content'),
        wholeCorpus: false,
      });
      expect(
        changed.catalog.entries.find(
          (entry) => entry.externalKey === t.dualTalent,
        )?.detail,
      ).toMatchObject({
        replaces: [],
        unresolvedReplacements: [
          '+2 to One Ability Score',
          'Bonus Feat',
          'Skilled',
        ],
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('reports a re-homed output whose trait is outside the extraction', async () => {
    const bounded = await importCatalog({
      ...inputs,
      candidateKeys: [race.dwarf],
      wholeCorpus: false,
    });
    const dwarf = bounded.catalog.entries.find(
      (row) => row.externalKey === race.dwarf,
    );
    // Every output of the Dwarf's reviewed notes, which all re-home.
    const sorted = (values: unknown[] = []) =>
      values.map((value) => JSON.stringify(value)).sort();
    expect(
      sorted(
        dwarf?.unsupported.flatMap((issue) =>
          issue.field === 'curation.home' ? [issue.value] : [],
        ),
      ),
    ).toEqual(
      sorted(
        parseCuration(curation).records.flatMap((record) =>
          record.externalKey === race.dwarf &&
          record.kind === 'note' &&
          // #388: superseded by Stonecunning (Dwarf)'s own checked record.
          record.target !== 'skill.per'
            ? record.outputs
            : [],
        ),
      ),
    );
    expect(dwarf?.modifiers.some((row) => row.target === 'saves')).toBe(false);
  });
});

describe('re-import identities and reviewed bindings', () => {
  const remap = {
    kind: 'racialTrait',
    reason: 'Identity mechanics check: a reviewed move of the pinned trait.',
    evidence: 'tests/catalog/racial-traits-719.test.ts',
    reviewedBy: 'test',
    reviewedOn: '2026-10-08',
  };

  it('re-imports deterministically', async () => {
    const again = await importCatalog(inputs);
    expect(JSON.stringify(again.catalog)).toBe(
      JSON.stringify(artifact.catalog),
    );
  });

  it('keeps retained trait identities through a reviewed remap: Grants, replacements and re-homed notes follow', async () => {
    const retained = 'pf1-content/retainedHardy0719';
    const moved = await importCatalog({
      ...inputs,
      remaps: [{ ...remap, from: t.hardy, to: retained }],
      wholeCorpus: false,
    });
    const dwarf = moved.catalog.entries.find(
      (row) => row.externalKey === race.dwarf,
    );
    expect(dwarf?.detail).toMatchObject({ kind: 'race' });
    const traits =
      dwarf?.detail.kind === 'race' ? (dwarf.detail.racialTraits ?? []) : [];
    expect(traits).toContain(retained);
    expect(traits).not.toContain(t.hardy);
    expect(
      moved.catalog.entries.find((row) => row.externalKey === t.stubborn)
        ?.detail,
    ).toMatchObject({ replaces: [retained] });
    // The reviewed Dwarf note still binds to the race and lands on Hardy. The
    // only stale record is the Dwarf's skill.per note, which Stonecunning
    // (Dwarf)'s own checked record supersedes (#388).
    expect(staleKeys(moved.curation.stale)).toEqual(supersededRecords);
    expect(
      moved.catalog.entries
        .find((row) => row.externalKey === retained)
        ?.modifiers.filter((modifier) => modifier.target === 'saves'),
    ).toHaveLength(3);
  });

  it('keeps the checked race notes binding through a full drafter run, which drafts no trait note they cover', async () => {
    const { draft, report } = await draftCatalogCurationWithReport(inputs);
    expect(staleKeys(report.stale)).toEqual(supersededRecords);
    expect(
      draft.added.filter(
        (record) =>
          record.externalKey === t.hardy && record.target === 'allSavingThrows',
      ),
    ).toEqual([]);
    const drafted = await importCatalog({
      ...inputs,
      curation: draft,
      wholeCorpus: false,
    });
    expect(staleKeys(drafted.curation.stale)).toEqual(supersededRecords);
    expect(
      drafted.catalog.entries
        .find((row) => row.externalKey === t.hardy)
        ?.modifiers.filter((modifier) => modifier.target === 'saves'),
    ).toHaveLength(3);
  });

  it('keeps a trait note required when it states other numbers than the race note that re-homes onto it', async () => {
    // Stonecunning (Dwarf) notes +2 and 10 ft; the Dwarf's checked race note
    // states only +2. #388 checked Stonecunning's own note record, so the case
    // is rebuilt here without it.
    const stonecunning = trait('6JCG0ei0s0ossrtx');
    const data = parseCuration(curation);
    const rebuilt = await importCatalog({
      ...inputs,
      curation: {
        ...data,
        records: data.records.filter(
          (record) =>
            !(record.externalKey === stonecunning && record.kind === 'note'),
        ),
      },
      wholeCorpus: false,
    });
    const row = rebuilt.catalog.racialTraits?.races.find(
      (candidate) => candidate.externalKey === race.dwarf,
    );
    expect(row?.rehomedNotes).toContainEqual({
      target: 'skill.per',
      trait: stonecunning,
    });
    expect(row?.uncoveredTraitNotes).toEqual([
      expect.objectContaining({ trait: stonecunning, target: 'skill.per' }),
    ]);
    expect(
      row?.coveredTraitNotes.some((note) => note.trait === stonecunning),
    ).toBe(false);
    expect(rebuilt.curation.missing).toContainEqual(
      expect.objectContaining({
        externalKey: stonecunning,
        kind: 'note',
        target: 'skill.per',
      }),
    );
    // With the trait's own checked record (the race note's outputs) the note
    // is covered, the race record is superseded and the bonus counts once.
    expect(artifact.curation.missing).not.toContainEqual(
      expect.objectContaining({ externalKey: stonecunning, kind: 'note' }),
    );
    expect(
      entry(stonecunning).modifiers.filter(
        (modifier) => modifier.target === 'skill.per',
      ),
    ).toHaveLength(1);
    expect(
      entry(race.dwarf).modifiers.some(
        (modifier) => modifier.target === 'skill.per',
      ),
    ).toBe(false);
  });

  it('lets only a checked race record stand in for its trait notes', async () => {
    const data = parseCuration(curation);
    const drafted = await importCatalog({
      ...inputs,
      curation: {
        ...data,
        records: data.records.map((record) =>
          record.externalKey === race.dwarf &&
          record.kind === 'note' &&
          record.target === 'allSavingThrows'
            ? { ...record, status: 'drafted' as const }
            : record,
        ),
      },
      wholeCorpus: false,
    });
    // Hardy's own note is required again; the draft does not cover it.
    expect(drafted.curation.missing).toContainEqual(
      expect.objectContaining({
        externalKey: t.hardy,
        kind: 'note',
        target: 'allSavingThrows',
      }),
    );
    expect(
      drafted.catalog.racialTraits?.races
        .find((row) => row.externalKey === race.dwarf)
        ?.coveredTraitNotes.filter((note) => note.trait === t.hardy),
    ).toEqual([]);
    // The checked record covers it.
    expect(artifact.curation.missing).not.toContainEqual(
      expect.objectContaining({ externalKey: t.hardy, kind: 'note' }),
    );
  });

  it('retires a re-homed race note once its trait has its own checked record, so it counts once', async () => {
    const text =
      '+[[2]] Racial bonus vs. poison, spells, and spell-like abilities.';
    const own = {
      externalKey: t.hardy,
      kind: 'note',
      target: 'allSavingThrows',
      text,
      textSha256: createHash('sha256').update(text).digest('hex'),
      status: 'checked',
      outputs: ['poison', 'spells', 'spellLike'].map((situation) => ({
        kind: 'modifier',
        target: 'saves',
        bonusType: 'racial',
        value: 2,
        condition: { situation },
      })),
      rationale: 'Mechanics check: Hardy (CRB p. 21) curated on its trait.',
      diagnostics: [],
      reviewedBy: 'test',
      reviewedOn: '2026-10-08',
      seedBindings: [],
    };
    const data = parseCuration(curation);
    const superseded = await importCatalog({
      ...inputs,
      curation: { ...data, records: [...data.records, own] },
      wholeCorpus: false,
    });
    expect(
      superseded.curation.stale.map((record) => [
        record.externalKey,
        record.target,
      ]),
    ).toEqual([[race.dwarf, 'allSavingThrows'], ...supersededRecords].sort());
    expect(
      superseded.catalog.racialTraits?.races.find(
        (row) => row.externalKey === race.dwarf,
      )?.staleNotes,
    ).toEqual([
      {
        target: 'allSavingThrows',
        reason: `Superseded by ${t.hardy}'s own checked allSavingThrows note record.`,
      },
      // #388: Stonecunning (Dwarf)'s checked record.
      {
        target: 'skill.per',
        reason: `Superseded by ${trait('6JCG0ei0s0ossrtx')}'s own checked skill.per note record.`,
      },
    ]);
    expect(
      superseded.catalog.entries
        .find((row) => row.externalKey === t.hardy)
        ?.modifiers.filter((modifier) => modifier.target === 'saves'),
    ).toHaveLength(3);
    // An unchecked trait record does not supersede the checked race record:
    // the race record still applies and the draft is reported stale.
    const drafted = await importCatalog({
      ...inputs,
      curation: {
        ...data,
        records: [...data.records, { ...own, status: 'drafted' }],
      },
      wholeCorpus: false,
    });
    expect(
      drafted.curation.stale.map((record) => [
        record.externalKey,
        record.target,
      ]),
    ).toEqual([...supersededRecords, [t.hardy, 'allSavingThrows']]);
    expect(
      drafted.catalog.entries
        .find((row) => row.externalKey === t.hardy)
        ?.modifiers.filter((modifier) => modifier.target === 'saves'),
    ).toHaveLength(3);
  });
});

describe('changed pinned records', () => {
  // A copy of the store tree with three upstream edits, as a later pin could
  // make.
  const work = resolve('.scratch/racial-traits-719/test-work');
  let root = '';
  let changed: Artifact;
  beforeAll(async () => {
    await mkdir(work, { recursive: true });
    root = await mkdtemp(join(work, 'changed-'));
    await copyStoreTree(root);
    const edit = async (path: string, from: string, to: string) => {
      const file = join(root, path);
      const text = await readFile(file, 'utf8');
      expect(text).toContain(from);
      await writeFile(file, text.replace(from, to));
    };
    const traits = 'pf1-content/src/pf-racial-traits';
    // Keen Senses (Elf) carries its change in a type the importer cannot map.
    await edit(
      `${traits}/Keen_Senses__Elf__WOF6A7695wxFO2ie.yaml`,
      'type: racial',
      'type: untypedPerm',
    );
    // Bonus Feat (Human) no longer carries the reviewed change.
    await edit(
      `${traits}/Bonus_Feat__Human__uAJ9hLZYdH2JX7J8.yaml`,
      "formula: '1'",
      "formula: '2'",
    );
    // Two Halfling traits carry Perception, and neither version maps.
    await edit(
      `${traits}/Keen_Senses__Halfling__XVo4DApULZaETYcz.yaml`,
      'type: racial',
      'type: untypedPerm',
    );
    await edit(
      `${traits}/Sure_Footed_sSs0BK09PLxjbkAa.yaml`,
      'target: skill.acr\n      type: racial',
      'target: skill.per\n      type: untypedPerm',
    );
    // The Gnome description changes after review.
    await edit(
      'pf1/packs/races/gnome.efwHEwjvL9Z94MJI.yaml',
      '<strong>Gnome Magic</strong>',
      '<strong>Gnome Magic.</strong>',
    );
    // Kitsune Magic's school DC change and Shadow Magic (Wayang)'s school DC
    // note no longer match their reviewed description re-homes.
    await edit(
      `${traits}/Kitsune_Magic_YLr7f3djG85wvbAT.yaml`,
      'target: dc.school.enc\n      type: untyped',
      'target: dc.school.enc\n      type: untypedPerm',
    );
    await edit(
      `${traits}/Shadow_Magic__Wayang__XixpDZG7W0XELNni.yaml`,
      '+[[1]] to the DC of spells',
      '+[[1]] to the save DC of spells',
    );
    changed = await importCatalog({
      ...inputs,
      systemPath: join(root, 'pf1'),
      contentPath: join(root, 'pf1-content'),
      wholeCorpus: false,
    });
  });
  afterAll(async () => {
    await rm(work, { recursive: true, force: true });
  });
  const changedEntry = (key: string) =>
    changed.catalog.entries.find((row) => row.externalKey === key);

  it("moves the race's counted change onto the trait when the trait's own version does not map", () => {
    expect(changedEntry(t.keenSensesElf)?.modifiers).toEqual([
      { target: 'skill.per', bonusType: 'racial', value: 2 },
    ]);
    expect(
      changedEntry(race.elf)?.modifiers.some(
        (modifier) => modifier.target === 'skill.per',
      ),
    ).toBe(false);
    expect(
      changed.catalog.racialTraits?.races.find(
        (row) => row.externalKey === race.elf,
      ),
    ).toMatchObject({ lostModifiers: [], addedModifiers: [] });
  });

  it('keeps a race change on the race when several traits carry it and none of their versions maps', () => {
    expect(
      changedEntry(race.halfling)?.modifiers.filter(
        (modifier) => modifier.target === 'skill.per',
      ),
    ).toEqual([{ target: 'skill.per', bonusType: 'racial', value: 2 }]);
    const row = changed.catalog.racialTraits?.races.find(
      (candidate) => candidate.externalKey === race.halfling,
    );
    expect(row).toMatchObject({ lostModifiers: [], addedModifiers: [] });
    expect(row?.ownerlessModifiers).toContainEqual({
      target: 'skill.per',
      bonusType: 'racial',
      value: 2,
    });
  });

  it('reports a reviewed trait rule whose record changed and imports without it', () => {
    expect(changedEntry(t.bonusFeat)?.grantsSlots).toBeUndefined();
    expect(changedEntry(t.bonusFeat)?.unsupported).toContainEqual(
      expect.objectContaining({ field: 'racialTraitRule' }),
    );
  });

  it('reports a description re-home stale when the race description changes', () => {
    expect(changed.catalog.racialTraits?.descriptionRehomes).toContainEqual(
      expect.objectContaining({
        race: race.gnome,
        status: 'stale',
        reason: 'The race description changed since review.',
      }),
    );
    expect(
      changedEntry(t.gnomeMagic)?.modifiers.some(
        (modifier) => modifier.target === 'spellDC',
      ),
    ).toBe(false);
    expect(changedEntry(t.gnomeMagic)?.unsupported).toContainEqual(
      expect.objectContaining({
        field: 'changes',
        value: { target: 'dc.school.ill', formula: '1', type: 'untyped' },
      }),
    );
  });

  it("reports a race's reviewed school DC as a latent overlap with its trait's raw DC change or note", () => {
    const row = (key: string) =>
      changed.catalog.racialTraits?.races.find(
        (row) => row.externalKey === key,
      );
    for (const [raceKey, traitKey, reason] of [
      [
        otherRace.kitsune,
        trait('YLr7f3djG85wvbAT'),
        'The trait no longer carries the superseded change.',
      ],
      [
        otherRace.wayang,
        t.shadowMagic,
        'The trait no longer carries the superseded note.',
      ],
    ] as const) {
      expect(changed.catalog.racialTraits?.descriptionRehomes).toContainEqual(
        expect.objectContaining({ race: raceKey, status: 'stale', reason }),
      );
      // The race keeps its reviewed output; the trait's raw DC still covers it.
      expect(
        changedEntry(raceKey)?.modifiers.some(
          (modifier) => modifier.target === 'spellDC',
        ),
      ).toBe(true);
      expect(row(raceKey)?.latentOverlaps).toContainEqual({
        target: 'spellDC',
        trait: traitKey,
      });
    }
  });
});
