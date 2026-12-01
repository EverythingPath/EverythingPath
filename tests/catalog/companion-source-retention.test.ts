// @vitest-environment node
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { importCatalog } from '../../scripts/catalog/import';
import { collectDescriptionInputs } from '../../scripts/catalog/curation';
import {
  sourceDescription,
  sourceBody,
  type LoadedRecord,
  type SourceRecord,
  upstreamRecord,
} from '../../scripts/catalog/records';
import { mapEntry } from '../../scripts/catalog/map';
import { buildAssessmentBinding } from '../../scripts/catalog/admission';
import { z } from 'zod';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sanitizeDescription } from '../../scripts/catalog/sanitize';
import remaps from '../../scripts/catalog/reviewed-remaps.json';
import {
  materializePinnedTree,
  pinnedRecordFile,
  readPinned,
} from './pinned-sources';
import { releasedRecordFiles } from './released-entries';

// pbl-importer-tests (PRD #251): the companions, and the records their import
// reads, come from the pinned store (tests/fixtures/pinned) by key, not from
// the pf-companions-508 batch's legal inventory (its pinned files and their
// digests, and companion-source.ts's reader): the three companions of
// bodyHashes, and as references the feats their embedded Animal Companion
// Feats table links (COMPANION_REFERENCES).
const WOLF = 'pf1-content/9gMnOdTPE6GA1DGi';
const bodyHashes = new Map([
  [WOLF, 'd58c63ab7514162a29333bf046605aeef7c29967a257ddca5704d2f287fb9d39'],
  [
    'pf1-content/069F47e2x4CbT6s9',
    'fa3a5a0497e31eb45138584fc8b434c62e22f52fc7eb18dc53ede3f14d4762cf',
  ],
  [
    'pf1-content/0dheEWrsMf3PmJx7',
    '1dcf7fd6d6a3c9b95d7d3f81ebdcee899f17b72bb562dc7fc947b39232115c0b',
  ],
]);
/**
 * The records the three companions' import resolves against: the feats the
 * embedded Animal Companion Feats table links (the pf-companions-508
 * inventory's `embeddedLinkedRecords`).
 */
const COMPANION_REFERENCES = [
  'pf1/jCxcObXJfdDrx4WS', // Acrobatic
  'pf1/lxDJhpqwtR3J4UXx', // Agile Maneuvers
  'pf1/FszchlqR39lnNduC', // Armor Proficiency, Light
  'pf1/qQCgBVieojhmMuHL', // Armor Proficiency, Medium
  'pf1/3MqcLuZfUJB8xMby', // Armor Proficiency, Heavy
  'pf1/rMR6ahXEfYqASE7D', // Athletic
  'pf1/pmAO1Sni8xx71pLF', // Blind-Fight
  'pf1/h9nHYLxXvIXBTmup', // Combat Reflexes
  'pf1-content/g4dygpwC8Fk6l8fe', // Devotion against the Unnatural
  'pf1/O0e0UCim27GPKFuW', // Diehard
  'pf1-content/XhsoIZjhnrDrsg8w', // Disruptive Companion
  'pf1/JreaiTHdyWFNj3Tb', // Dodge
  'pf1/ehqx8txNRGMaNOPt', // Endurance
  'pf1-content/l4JNljLZfIr5QnVs', // Feral Grace
  'pf1-content/qD2lU6ciACn98LPI', // Ferocious Beast
  'pf1-content/RQWKXq6vKsqGDJMK', // Ferocious Feint
  'pf1-content/jqJMif3EA3f5CwK5', // Friendly Face
  'pf1/fVRnBIHR4Jq6btvm', // Great Fortitude
  'pf1-content/1F0dlShIZp8SrIhJ', // Greater Tenacious Hunter
  'pf1-content/O6bLhILylLxX0EPX', // Hefty Brute
  'pf1/dn2KgHFQRbuoNRx0', // Improved Bull Rush
  'pf1/Uuiu3p982omhMEPj', // Improved Initiative
  'pf1-content/QrZnS8x7kNPoocJ0', // Improved Intercept Blow
  'pf1/go4xOiSUP8R1QJ5N', // Improved Overrun
  'pf1-content/T30vZ3jWRPmkwoRm', // Intercept Blow
  'pf1/O0jbkTJcIji9BNiF', // Intimidating Prowess
  'pf1/iAbIGhm7T2OK9Brt', // Iron Will
  'pf1/0bZf3SDkvVOe2ujH', // Lightning Reflexes
  'pf1-content/Z3UeOfVAM9syxe4D', // Linnorm Hunter Style
  'pf1-content/wnRO71UYXPCsWlB7', // Linnorm Hunter Retreat
  'pf1/R7L4SlGRlnThqFrP', // Mobility
  'pf1/FUW5mIXHNBBIQ1Sq', // Power Attack
  'pf1-content/hNqrulLkwvifCykO', // Reflexive Interception
  'pf1/bXeW4kLCErPBFpNB', // Run
  'pf1-content/mDwTQyjuSM0mhTu7', // Share Feature
  'pf1/7zJTztNW7hdaqjKc', // Skill Focus
  'pf1/ugQyUpqPBDsqLyra', // Spring Attack
  'pf1/f5FPqAYWlKj3zCIY', // Stealthy
  'pf1-content/RyVxVGbRmdwBgXCU', // Tenacious Hunter
  'pf1/8snLqsJN4LLL00Nq', // Toughness
  'pf1/n250dFlbykAIAg5Z', // Weapon Focus
];
/** The store files of the three companions and their references. */
const companionFiles = () =>
  releasedRecordFiles([...bodyHashes.keys(), ...COMPANION_REFERENCES]);

/** A companion's store record, as the importer loads it from its pack. */
async function readCompanionSource(key: string): Promise<LoadedRecord> {
  const path = (await pinnedRecordFile(key)).slice('pf1-content/'.length);
  return {
    repo: 'pf1-content',
    pack: 'pf-companions',
    path,
    record: upstreamRecord.parse(parse(await readPinned('pf1-content', path))),
  };
}

/** Read the real pinned field directly, independently of the importer policy. */
function pinnedCompanionBody(record: SourceRecord): string {
  const field = z.object({ value: z.string() });
  const details = z
    .object({ notes: field.optional(), biography: field.optional() })
    .parse(record.system.details);
  const body = details.notes?.value ?? details.biography?.value;
  if (body === undefined)
    throw new Error(`Missing pinned body for ${record.name}`);
  return body;
}

function mapCompanion(source: LoadedRecord) {
  return mapEntry({
    source,
    kind: 'companion',
    resolveKey: (key) => key,
    lookup: new Map(),
    spellClassTags: new Set(),
  });
}

it('retains complete pinned companion bodies and binds description curation to the same source', async () => {
  const tree = await materializePinnedTree(await companionFiles());
  try {
    const artifact = await importCatalog({
      ...tree,
      remaps,
      candidateKeys: [...bodyHashes.keys()],
      wholeCorpus: false,
    });
    for (const [key, bodyHash] of bodyHashes) {
      const source = await readCompanionSource(key);
      const body = pinnedCompanionBody(source.record);
      expect(createHash('sha256').update(body).digest('hex')).toBe(bodyHash);
      const resource = artifact.catalog.resources.find(
        (entry) => entry.externalKey === key,
      );
      if (!resource) throw new Error(`Missing imported companion ${key}`);
      expect(resource.description, source.record.name).toBe(
        sanitizeDescription({ html: body, link: () => undefined }),
      );
      expect(resource.description).toContain('Base Stats');
      expect(resource.description).toContain('Advancement');
      expect(resource.modifiers).toEqual([]);
      expect(resource.situationalNotes ?? []).toEqual([]);
      const [input] = collectDescriptionInputs({
        source,
        externalKey: key,
        kind: 'companion',
        explicitlyReviewed: true,
      });
      expect(input?.text).toBe(body);
    }
  } finally {
    await tree.dispose();
  }
});

it('preserves existing fallbacks, appends distinct notes once and ignores malformed notes', async () => {
  const source = await readCompanionSource(WOLF);
  const record = source.record;
  record.system.description = {
    value: '<p>Game content</p>',
    unidentified: '<p>Unidentified</p>',
  };
  record.system.details = {
    biography: { value: '<p>Aberrant description</p>' },
    notes: { value: '<p>Notice</p>' },
    xp: { value: 400 },
  };
  expect(sourceBody({ source })).toBe('<p>Game content</p>\n<p>Notice</p>');
  record.system.description = { unidentified: '<p>Unidentified</p>' };
  expect(sourceBody({ source })).toBe('<p>Unidentified</p>\n<p>Notice</p>');
  record.system.description = {};
  expect(sourceBody({ source })).toBe(
    '<p>Aberrant description</p>\n<p>Notice</p>',
  );
  for (const notes of [
    { value: '<p>Aberrant description</p>' },
    '<p>Aberrant description</p>',
    '',
    '   ',
    {},
    { value: 400 },
    [],
    null,
  ]) {
    record.system.details = { biography: '<p>Aberrant description</p>', notes };
    expect(sourceBody({ source })).toBe('<p>Aberrant description</p>');
  }
  record.system.details = { notes: '<p>Notice</p>' };
  expect(sourceBody({ source })).toBe('<p>Notice</p>');
  for (const notes of ['', '   ', {}, { value: 400 }, [], null]) {
    record.system.details = { notes };
    expect(sourceBody({ source })).toBe('');
  }
});

it('keeps generic readers and nonselected resource packs notes-blind', async () => {
  const source = await readCompanionSource(WOLF);
  source.record.system.details = {
    biography: '<p>Game content</p>',
    notes: { value: '<p>Notice</p>' },
  };
  expect(sourceDescription(source.record)).toBe('<p>Game content</p>');
  const contexts: Pick<LoadedRecord, 'repo' | 'pack'>[] = [
    { repo: 'pf1-content', pack: 'pf-familiars' },
    { repo: 'pf1-content', pack: 'pf-eidolon-forms' },
    { repo: 'pf1-content', pack: 'pf-monsters' },
    { repo: 'pf1', pack: 'pf-companions' },
  ];
  for (const context of contexts) {
    expect(sourceBody({ source: { ...source, ...context } })).toBe(
      '<p>Game content</p>',
    );
    const mapped = mapCompanion({ ...source, ...context });
    expect(mapped.description).toBe('<p>Game content</p>');
    expect(
      collectDescriptionInputs({
        source: { ...source, ...context },
        externalKey: WOLF,
        kind: 'companion',
        explicitlyReviewed: true,
      })[0]?.text,
    ).toBe('<p>Game content</p>');
  }
});

it('sanitizes retained notes and diagnoses links without importing actor bookkeeping', async () => {
  const source = await readCompanionSource(WOLF);
  // The same unsafe user-authored HTML exercised by the existing importer fixtures.
  source.record.system.details = {
    notes: {
      value:
        '<p onclick="evil()">Safe <strong>rules</strong><script>evil()</script><img src="x" onerror="evil()"><a href="javascript:evil()">bad</a> @UUID[Compendium.pf1.macros.Item.missing]{Unknown}</p>',
    },
    xp: { value: 'runtime-sentinel' },
    scriptCalls: [{ command: 'runtime-sentinel' }],
  };
  const resource = mapCompanion(source);
  expect(resource.description).toBe(
    '<p>Safe <strong>rules</strong>bad Unknown</p>',
  );
  expect(resource.unsupported).toContainEqual(
    expect.objectContaining({
      field: 'description.link',
      value: 'Compendium.pf1.macros.Item.missing',
    }),
  );
  expect(JSON.stringify(resource)).not.toContain('runtime-sentinel');
  expect(resource.modifiers).toEqual([]);
});

it('invalidates empty-body curation and changes the real content closure when retained notes change', async () => {
  const source = await readCompanionSource(WOLF);
  const tree = await materializePinnedTree(await companionFiles());
  try {
    const empty = {
      externalKey: WOLF,
      kind: 'description',
      target: 'description',
      text: '',
      textSha256: createHash('sha256').update('').digest('hex'),
      status: 'drafted',
      outputs: [],
      rationale: 'Historical empty body',
    };
    const options = {
      ...tree,
      remaps,
      candidateKeys: [WOLF],
      curation: { records: [empty] },
      wholeCorpus: false,
    };
    const before = await importCatalog(options);
    expect(before.curation.stale).toContainEqual(
      expect.objectContaining({ externalKey: WOLF, text: '' }),
    );
    expect(before.curation.applied).toEqual([]);
    expect(before.curation.summary.descriptions).toEqual({
      candidates: 1,
      drafted: 0,
      checked: 0,
    });
    const binding = (artifact: typeof before) => {
      const [entry] = artifact.catalog.resources;
      if (!entry) throw new Error('Missing imported wolf');
      return buildAssessmentBinding({
        artifact,
        entry,
        evidence: {},
        registry: {},
        evidenceIds: [],
        requiredNotices: [],
      }).contentFingerprint;
    };
    const path = join(tree.contentPath, source.path);
    const record = upstreamRecord.parse(parse(await readFile(path, 'utf8')));
    const details = z
      .record(z.string(), z.unknown())
      .parse(record.system.details);
    record.system.details = { ...details, notes: '<p>Game content</p>' };
    await writeFile(path, stringify(record));
    const after = await importCatalog(options);
    expect(after.catalog.resources[0]?.description).toBe('<p>Game content</p>');
    expect(binding(after)).not.toBe(binding(before));
  } finally {
    await tree.dispose();
  }
});
