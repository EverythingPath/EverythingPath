// @vitest-environment node
// option-power-rows (PRD #251): the reviewed map of the powers a chosen
// option gives (scripts/catalog/reviewed-option-powers.json), checked
// against the pinned store, and what the import writes from it (root's
// decision 2026-12-05 on power grants, points 1 and 3).
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { afterAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { importCatalog } from '../../scripts/catalog/import';
import { pcgenPin, pins } from '../../scripts/catalog/inventory';
import {
  mapEntry,
  upstreamRecord,
  type PreviewEntry,
} from '../../scripts/catalog/map';
import {
  listOptionPowerReviews,
  optionDescriptionSha256,
  optionPowerMapSchema,
  parseOptionPowerMap,
  reviewedOptionPowers,
  withOptionPowers,
  type OptionPowerRow,
} from '../../scripts/catalog/option-powers';
import {
  sourceBody,
  sourceDescription,
  type LoadedRecord,
  type SourceRecord,
} from '../../scripts/catalog/records';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import {
  applyReviewedDescriptionCorrections,
  reviewedDescriptionCorrections,
} from '../../scripts/catalog/reviewed-description-corrections';
import reviewedOptionPowersData from '../../scripts/catalog/reviewed-option-powers.json';
import { importedCatalogEntrySchema } from '../../src/lib/catalog/imported-entry-schema';
import {
  materializePinnedTree,
  pinnedRecordFile,
  pinnedStore,
  readPinned,
} from './pinned-sources';

const fireDomain = 'pf1/KbcnBk7n4tctvnI9';
const healingDomain = 'pf1/lqCm6Fy7JVezprqU';
const domains = 'pf1/zrUJt7YpAJkf2NC6';
const fireBolt = 'pf1/V57hEfKt1MroRI91';
const fireResistance = 'pf1/VFejQ7mOCxSp26xk';
const rebukeDeath = 'pf1/8iWGEKKdoKTHsDy5';
const healersBlessing = 'pf1/a7yviTyteK4X7A0c';
/** Burning Hands, a Spell the Fire Domain's description links. */
const burningHands = 'pf1/lndeaqm2j2nvgm6p';

/**
 * The two rows as reviewed, stated here apart from the production map: the
 * Fire Domain's Fire Bolt at 1 and Fire Resistance at 6 (PCGen
 * cr_abilities_class.lst:590), the Healing Domain's Rebuke Death at 1 and
 * Healer's Blessing at 6 (:593), both options of the Cleric's Domains.
 */
const expectedRows = [
  {
    optionKey: fireDomain,
    optionOf: domains,
    powers: [
      { classLevel: 1, key: fireBolt },
      { classLevel: 6, key: fireResistance },
    ],
    pcgen: {
      file: 'roleplaying_game/core_rulebook/cr_abilities_class.lst',
      line: 590,
    },
    status: 'drafted',
  },
  {
    optionKey: healingDomain,
    optionOf: domains,
    powers: [
      { classLevel: 1, key: rebukeDeath },
      { classLevel: 6, key: healersBlessing },
    ],
    pcgen: {
      file: 'roleplaying_game/core_rulebook/cr_abilities_class.lst',
      line: 593,
    },
    status: 'drafted',
  },
];
/** The KEY each row's PCGen line carries at the pin. */
const expectedPcgenKeys = {
  [fireDomain]: 'KEY:Core Domain ~ Fire Domain',
  [healingDomain]: 'KEY:Core Domain ~ Healing Domain',
};

/** The pinned record of a key, or undefined when the store has none. */
async function pinnedRecord(key: string) {
  const file = await pinnedRecordFile(key).catch(() => undefined);
  return file
    ? (parse(await readFile(`${pinnedStore}/${file}`, 'utf8')) as SourceRecord)
    : undefined;
}
/** Whether the key is a class feature at the pin: a record of pf1's class-abilities pack, which the import maps as class features. */
async function isClassFeature(key: string) {
  const file = await pinnedRecordFile(key).catch(() => undefined);
  return (
    file?.startsWith(`pf1/${pins.pf1.directory}/class-abilities/`) ?? false
  );
}

/** A pinned record's description after the committed reviewed corrections, as the import hashes it for a row. */
const correctedDescription = (key: string, record: SourceRecord) =>
  applyReviewedDescriptionCorrections({
    upstreamKey: key,
    body: sourceDescription(record),
    rows: reviewedDescriptionCorrections,
  }).body;

/**
 * The refusals of rows against the pinned store: an option, a parent or a
 * power that is not a class feature at the pin, and an option whose
 * description, after the committed reviewed corrections, has another
 * SHA-256 than the row's, each naming the row and the key.
 */
async function rowRefusals(rows: readonly OptionPowerRow[]) {
  const refusals: string[] = [];
  for (const row of rows) {
    for (const key of [
      row.optionKey,
      row.optionOf,
      ...row.powers.map(({ key }) => key),
    ])
      if (!(await isClassFeature(key)))
        refusals.push(
          `${row.optionKey}: ${key} is not a class feature at the pin`,
        );
    const record = await pinnedRecord(row.optionKey);
    if (
      record &&
      optionDescriptionSha256(correctedDescription(row.optionKey, record)) !==
        row.bodySha256
    )
      refusals.push(`${row.optionKey}: the description has another SHA-256`);
  }
  return refusals;
}

const [fireRow, healingRow] = reviewedOptionPowers;
if (!fireRow || !healingRow) throw new Error('The map has two rows.');

describe('the reviewed map', () => {
  it('holds the two rows as reviewed, drafted, each key a class feature at the pin and each description hash current', async () => {
    expect(
      reviewedOptionPowers.map(({ bodySha256: _hash, ...row }) => row),
    ).toEqual(expectedRows);
    expect(await rowRefusals(reviewedOptionPowers)).toEqual([]);
  });

  it('names for each row a PCGen line that, at the pin, is the option’s', async () => {
    for (const row of reviewedOptionPowers) {
      const lines = (
        await readPinned('pcgen', `${pcgenPin.directory}/${row.pcgen.file}`)
      ).split('\n');
      expect(lines[row.pcgen.line - 1]?.split('\t'), row.optionKey).toContain(
        expectedPcgenKeys[row.optionKey as keyof typeof expectedPcgenKeys],
      );
    }
  });

  it('refuses a row whose power is a Spell, one whose parent the pin lacks, and one whose description hash is stale', async () => {
    expect(
      await rowRefusals([
        {
          ...fireRow,
          powers: [{ classLevel: 1, key: burningHands }],
        },
        { ...healingRow, optionOf: 'pf1/0000000000000000' },
        { ...healingRow, bodySha256: '0'.repeat(64) },
      ]),
    ).toEqual([
      `${fireDomain}: ${burningHands} is not a class feature at the pin`,
      `${healingDomain}: pf1/0000000000000000 is not a class feature at the pin`,
      `${healingDomain}: the description has another SHA-256`,
    ]);
  });

  /** The committed map with `rows` as its rows. */
  const mapWith = (rows: unknown[]) => ({
    ...reviewedOptionPowersData,
    options: rows,
  });

  it('refuses an option listed twice', () => {
    expect(() => parseOptionPowerMap(mapWith([fireRow, fireRow]))).toThrow(
      `Two option-power rows list ${fireDomain}.`,
    );
  });

  it('refuses a row that lists one power twice', () => {
    expect(() =>
      parseOptionPowerMap(
        mapWith([
          {
            ...fireRow,
            powers: [
              { classLevel: 1, key: fireBolt },
              { classLevel: 6, key: fireBolt },
            ],
          },
        ]),
      ),
    ).toThrow('An option-power row lists one power twice.');
  });

  it('refuses a power at level 0 and one at level 21, and accepts 1 and 20', () => {
    const atLevel = (classLevel: number) =>
      mapWith([{ ...fireRow, powers: [{ classLevel, key: fireBolt }] }]);
    expect(optionPowerMapSchema.safeParse(atLevel(0)).success).toBe(false);
    expect(optionPowerMapSchema.safeParse(atLevel(21)).success).toBe(false);
    expect(parseOptionPowerMap(atLevel(1))).toHaveLength(1);
    expect(parseOptionPowerMap(atLevel(20))).toHaveLength(1);
  });

  it('refuses a checked row without a receipt and a drafted row with one', () => {
    expect(
      optionPowerMapSchema.safeParse(
        mapWith([{ ...fireRow, status: 'checked' }]),
      ).success,
    ).toBe(false);
    expect(
      optionPowerMapSchema.safeParse(mapWith([{ ...fireRow, receipt: 'run' }]))
        .success,
    ).toBe(false);
  });

  it('lists each row for a review receipt by option and description hash, drafted', () => {
    expect(
      listOptionPowerReviews(reviewedOptionPowers).map(
        ({ id, sources, review }) => ({ id, sources, review }),
      ),
    ).toEqual(
      reviewedOptionPowers.map(({ optionKey, bodySha256 }) => ({
        id: `option-powers ${optionKey} sha256:${bodySha256}`,
        sources: [{ subject: optionKey, sourceSha256: bodySha256 }],
        review: { status: 'drafted' },
      })),
    );
  });
});

/** Every record of pf1's class-abilities pack in the store. */
const classAbilityFiles = (
  await readdir(`${pinnedStore}/pf1/${pins.pf1.directory}/class-abilities`)
).map((name) => `pf1/${pins.pf1.directory}/class-abilities/${name}`);
const tree = await materializePinnedTree(classAbilityFiles);
afterAll(() => tree.dispose());
const artifact = await importCatalog({
  systemPath: tree.systemPath,
  contentPath: tree.contentPath,
  remaps: JSON.parse(
    await readFile('scripts/catalog/reviewed-remaps.json', 'utf8'),
  ) as unknown,
  curation: reviewedCuration,
  wholeCorpus: false,
});
const imported = (key: string) => {
  const entry = artifact.catalog.entries.find(
    ({ externalKey }) => externalKey === key,
  );
  if (!entry) throw new Error(`The import emits no ${key}`);
  return entry;
};

describe('the import, of every class feature in the store', () => {
  it('writes the Fire Domain Fire Bolt at 1 and Fire Resistance at 6, and the Healing Domain Rebuke Death at 1 and Healer’s Blessing at 6, each an option of the Cleric’s Domains', () => {
    expect(
      [fireDomain, healingDomain].map((key) => {
        const { grants, detail } = imported(key);
        return { grants, optionOf: 'optionOf' in detail && detail.optionOf };
      }),
    ).toEqual([
      {
        grants: [
          { externalKey: fireBolt, classLevel: 1 },
          { externalKey: fireResistance, classLevel: 6 },
        ],
        optionOf: [domains],
      },
      {
        grants: [
          { externalKey: rebukeDeath, classLevel: 1 },
          { externalKey: healersBlessing, classLevel: 6 },
        ],
        optionOf: [domains],
      },
    ]);
  });

  it('gives no other entry of the 2,646 records grants or optionOf', () => {
    expect(classAbilityFiles).toHaveLength(2646);
    expect(
      artifact.catalog.entries
        .filter(
          (entry) =>
            'grants' in entry ||
            ('optionOf' in entry.detail && entry.detail.optionOf !== undefined),
        )
        .map(({ externalKey }) => externalKey),
    ).toEqual([fireDomain, healingDomain]);
  });

  it('labels both domains unreviewed, as their rows are drafted', () => {
    expect(artifact.curation.unreviewed).toEqual(
      expect.arrayContaining([fireDomain, healingDomain]),
    );
  });

  it('parses each domain’s body with the imported entry schema, which refuses a grant at level 0 or with a key that is not a catalog key', () => {
    const body = imported(fireDomain);
    expect(importedCatalogEntrySchema.parse(body).grants).toEqual(body.grants);
    for (const grants of [
      [{ externalKey: fireBolt, classLevel: 0 }],
      [{ externalKey: 'Fire Bolt', classLevel: 1 }],
      [],
    ])
      expect(
        importedCatalogEntrySchema.safeParse({ ...body, grants }).success,
        JSON.stringify(grants),
      ).toBe(false);
  });
});

describe('a row bound to another description', () => {
  it('writes neither field and reports the hash it was reviewed against', async () => {
    const record = await pinnedRecord(fireDomain);
    if (!record) throw new Error('The store has no Fire Domain');
    const { grants: _grants, ...entry } = imported(fireDomain);
    const { optionOf: _optionOf, ...detail } = entry.detail as Record<
      string,
      unknown
    >;
    const unreviewed = new Set<string>();
    const stale = withOptionPowers({
      entry: { ...entry, detail: detail as PreviewEntry['detail'] },
      body: sourceDescription(record),
      resolveKey: (key) => key,
      unreviewed,
      rows: [{ ...fireRow, bodySha256: '0'.repeat(64) }],
    });
    expect('grants' in stale).toBe(false);
    expect(stale.detail).not.toHaveProperty('optionOf');
    expect(stale.unsupported.at(-1)).toEqual({
      field: 'grants',
      reason: 'The option-power row was reviewed against another body.',
      value: '0'.repeat(64),
    });
    expect([...unreviewed]).toEqual([]);
  });
});

describe('a row whose description holds an unlabelled reference', () => {
  /** A fixture body: Fire Bolt's reference labelled, Burning Hands' (in `burningHandsReference`) given or not a label. */
  const fixtureBody = (burningHandsReference: string) =>
    `<p>@UUID[Compendium.pf1.class-abilities.Item.V57hEfKt1MroRI91]{Fire Bolt (Sp)}</p><ul><li>1st—${burningHandsReference}</li></ul>`;
  /** The Fire Domain's imported entry without its powers, its row bound to `body`. */
  const applied = (body: string) => {
    const { grants: _grants, ...entry } = imported(fireDomain);
    const { optionOf: _optionOf, ...detail } = entry.detail as Record<
      string,
      unknown
    >;
    return withOptionPowers({
      entry: { ...entry, detail: detail as PreviewEntry['detail'] },
      body,
      resolveKey: (key) => key,
      rows: [{ ...fireRow, bodySha256: optionDescriptionSha256(body) }],
    });
  };

  it('writes neither field and reports the reference, as its shown words depend on the records an import loads', () => {
    const refused = applied(
      fixtureBody('@UUID[Compendium.pf1.spells.lndeaqm2j2nvgm6p]'),
    );
    expect('grants' in refused).toBe(false);
    expect(refused.detail).not.toHaveProperty('optionOf');
    expect(refused.unsupported.at(-1)).toEqual({
      field: 'grants',
      reason:
        "The option-power row's description holds a catalog reference without a label, whose shown words depend on the records an import loads.",
      value: ['@UUID[Compendium.pf1.spells.lndeaqm2j2nvgm6p]'],
    });
  });

  it('applies once the reference has a label', () => {
    expect(
      applied(
        fixtureBody(
          '@UUID[Compendium.pf1.spells.lndeaqm2j2nvgm6p]{Burning Hands}',
        ),
      ).grants,
    ).toEqual([
      { externalKey: fireBolt, classLevel: 1 },
      { externalKey: fireResistance, classLevel: 6 },
    ]);
  });
});

describe('a reviewed correction to the Fire Domain’s description', () => {
  it('makes its row stale: the import writes neither field and reports the hash the row was reviewed against', async () => {
    const file = await pinnedRecordFile(fireDomain);
    const source: LoadedRecord = {
      repo: 'pf1',
      pack: 'class-abilities',
      path: file.slice('pf1/'.length),
      record: upstreamRecord.parse(
        parse(await readFile(`${pinnedStore}/${file}`, 'utf8')),
      ),
    };
    /** The Fire Domain mapped with `descriptionCorrections` as the reviewed corrections. */
    const mapped = (
      descriptionCorrections: Parameters<
        typeof mapEntry
      >[0]['descriptionCorrections'],
    ) =>
      mapEntry({
        source,
        kind: 'classFeature',
        resolveKey: (key) => key,
        lookup: new Map(),
        spellClassTags: new Set(),
        descriptionCorrections,
      });
    // Without a correction the row applies.
    expect(mapped([]).grants).toHaveLength(2);
    const corrected = mapped([
      {
        externalKey: fireDomain,
        descriptionSha256: createHash('sha256')
          .update(sourceBody({ source }))
          .digest('hex'),
        from: 'Arson, Ash, Smoke',
        to: 'Arson, Ash',
        evidence: 'Test-only row.',
        reviewedBy: 'Test',
        reviewedOn: '2026-12-06',
      },
    ]);
    expect(corrected.description).toContain('Arson, Ash</p>');
    expect('grants' in corrected).toBe(false);
    expect(corrected.detail).not.toHaveProperty('optionOf');
    expect(corrected.unsupported).toContainEqual({
      field: 'grants',
      reason: 'The option-power row was reviewed against another body.',
      value: fireRow.bodySha256,
    });
  });
});
