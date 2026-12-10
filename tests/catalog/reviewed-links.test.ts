// @vitest-environment node
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { assessCatalogAdmission } from '../../scripts/catalog/admission';
import { importCatalog } from '../../scripts/catalog/import';
import { mapEntry } from '../../scripts/catalog/map';
import {
  isReviewedNonCatalogLink,
  isRulesJournalLink,
  upstreamRecord,
  uuidKey,
  type LoadedRecord,
} from '../../scripts/catalog/records';
import { sanitizeDescription } from '../../scripts/catalog/sanitize';
import { section15Registry } from '../../src/lib/catalog/section15-registry-data';
import { materializePinnedTree, readPinned } from './pinned-sources';

/**
 * mvp-required-links (PRD #251): the three required rows of campaign-mvp-v1
 * that the gate failed as `Broken structure or reference` resolve by reviewed
 * link records, imported from the pinned store through the real importer.
 * - The two Multiattacks (an eidolon evolution, a companion feature) write
 *   `@Compendium[pf-content.pf-feats.RmhtvELGu73iR8yh]{Multiattack}`; no
 *   pf1-content record has that `_id`, and the feat is the system's
 *   `packs/feats/multiattack.RmhtvELGu73iR8yh.yaml`: a reviewed wrong-pack
 *   link (`reviewedWrongPackLinks`).
 * - Frightful Presence (3 EP) writes
 *   `@Compendium[pf-content.pf-universal-monster-rules.tbYOVRDBl2uywz2o]{Frightful Presence (Ex)}`;
 *   the record is the system's monster ability
 *   `packs/monster-abilities/frightful-presence.tbYOVRDBl2uywz2o.yaml`, which
 *   no catalog kind holds: a reviewed non-catalog link
 *   (`reviewedNonCatalogLinks`), imported as its label.
 */
const EVOLUTION = 'pf1-content/KIUb7L9aIqLANp75';
const FEATURE = 'pf1-content/fZ8uC8TAnvzYp9YQ';
const FRIGHTFUL = 'pf1-content/EDoSy9O3XWva5SjL';
const MULTIATTACK = 'pf1/RmhtvELGu73iR8yh';
const MONSTER_ABILITY = 'pf1/tbYOVRDBl2uywz2o';
const frightfulFile =
  'src/pf-eidolon-evolutions/Frightful_Presence__3_EP__EDoSy9O3XWva5SjL.yaml';
const monsterAbilityFile =
  'packs/monster-abilities/frightful-presence.tbYOVRDBl2uywz2o.yaml';
const files = [
  'pf1-content/src/pf-eidolon-evolutions/Multiattack_KIUb7L9aIqLANp75.yaml',
  'pf1-content/src/pf-companion-features/Multiattack_fZ8uC8TAnvzYp9YQ.yaml',
  `pf1-content/${frightfulFile}`,
  'pf1/packs/feats/multiattack.RmhtvELGu73iR8yh.yaml',
  // The record the Frightful Presence link names: pinned, but excluded
  // (from monster-abilities only the 12 generic natural attacks and Unarmed
  // Strike are admitted).
  `pf1/${monsterAbilityFile}`,
];

let tree: Awaited<ReturnType<typeof materializePinnedTree>>;
let imported: Awaited<ReturnType<typeof importCatalog>>;
let gate: ReturnType<typeof assessCatalogAdmission>;
beforeAll(async () => {
  tree = await materializePinnedTree(files);
  imported = await importCatalog({
    systemPath: tree.systemPath,
    contentPath: tree.contentPath,
    remaps: [],
    wholeCorpus: false,
  });
  gate = assessCatalogAdmission({
    artifact: imported,
    registry: section15Registry,
  });
}, 120_000);
afterAll(() => tree?.dispose());

function importedEntry(key: string) {
  const entry = [
    ...imported.catalog.entries,
    ...(imported.catalog.resources ?? []),
  ].find(({ externalKey }) => externalKey === key);
  if (!entry) throw new Error(`Missing imported entry ${key}`);
  return entry;
}
const unsupportedLinks = (key: string) =>
  importedEntry(key).unsupported.filter(
    ({ field }) => field === 'description.link',
  );
const brokenReference = (key: string) =>
  gate.failures.filter(
    ({ externalKey, reason }) =>
      externalKey === key && reason.startsWith('Broken structure or reference'),
  );

describe('Multiattack: the reviewed wrong-pack link', () => {
  it('the link the two records write resolves to the system feat', () => {
    expect(uuidKey('Compendium.pf-content.pf-feats.RmhtvELGu73iR8yh')).toBe(
      MULTIATTACK,
    );
    // Only the spelling the records hold: the `Item.` form is not listed.
    expect(
      uuidKey('Compendium.pf-content.pf-feats.Item.RmhtvELGu73iR8yh'),
    ).toBe('pf1-content/RmhtvELGu73iR8yh');
  });

  it.each([
    [
      EVOLUTION,
      '<p>An eidolon gains <a href="catalog:pf1/RmhtvELGu73iR8yh">Multiattack</a> as a bonus feat if it has three or more natural attacks',
    ],
    [
      FEATURE,
      '<p>An animal companion gains <a href="catalog:pf1/RmhtvELGu73iR8yh">Multiattack</a> as a bonus feat if it has three or more natural attacks',
    ],
  ])(
    '%s links the feat, records nothing unsupported for it and is no broken reference',
    (key, span) => {
      expect(importedEntry(key).description).toContain(span);
      expect(unsupportedLinks(key)).toEqual([]);
      expect(brokenReference(key)).toEqual([]);
    },
  );
});

describe('Frightful Presence: the reviewed non-catalog link', () => {
  it('imports its label as plain text, records nothing unsupported and is no broken reference', () => {
    const { description } = importedEntry(FRIGHTFUL);
    expect(description).toContain(
      '<p>An eidolon becomes unsettling to its foes, gaining the Frightful Presence (Ex) ability. The eidolon can activate this ability',
    );
    expect(description).not.toContain('<a ');
    expect(unsupportedLinks(FRIGHTFUL)).toEqual([]);
    expect(brokenReference(FRIGHTFUL)).toEqual([]);
  });

  it('the monster ability the link names is no catalog kind', () => {
    expect(
      [...imported.catalog.entries, ...(imported.catalog.resources ?? [])].map(
        ({ externalKey }) => externalKey,
      ),
    ).not.toContain(MONSTER_ABILITY);
  });

  const uuid =
    'Compendium.pf-content.pf-universal-monster-rules.tbYOVRDBl2uywz2o';
  it('lists only the exact UUID', () => {
    const none = () => false;
    expect(isReviewedNonCatalogLink(uuid, { imported: none })).toBe(true);
    for (const other of [
      'Compendium.pf-content.pf-universal-monster-rules.Item.tbYOVRDBl2uywz2o',
      'Compendium.pf1.monster-abilities.Item.tbYOVRDBl2uywz2o',
      'Compendium.pf-content.pf-universal-monster-rules.p2ZbD5K5moOT6sda',
    ])
      expect(isReviewedNonCatalogLink(other, { imported: none })).toBe(false);
  });

  it.each([
    ['the key its UUID names', 'pf1-content/tbYOVRDBl2uywz2o'],
    ['the record it names', MONSTER_ABILITY],
  ])('a listed UUID whose %s is imported is refused', (_, key) => {
    expect(() =>
      isReviewedNonCatalogLink(uuid, {
        imported: (candidate) => candidate === key,
      }),
    ).toThrow(
      `Stale reviewed non-catalog link ${uuid}: ${key} is an imported record.`,
    );
  });

  /**
   * The pinned Frightful Presence, mapped with a lookup that imports the
   * pinned monster ability it names under `key`.
   */
  async function mapWithImported(key: string) {
    const loaded = (repo: 'pf1' | 'pf1-content', pack: string, path: string) =>
      readPinned(repo, path).then(
        (text): LoadedRecord => ({
          repo,
          pack,
          path,
          record: upstreamRecord.parse({
            ...(parse(text) as object),
            _key: '',
          }),
        }),
      );
    const source = await loaded(
      'pf1-content',
      'pf-eidolon-evolutions',
      frightfulFile,
    );
    const target = await loaded(
      'pf1',
      'monster-abilities',
      monsterAbilityFile,
    );
    const lookup = new Map([[key, target]]);
    return () =>
      mapEntry({
        source,
        kind: 'eidolonEvolution',
        resolveKey: (candidate) =>
          lookup.has(candidate) ? candidate : undefined,
        lookup,
        spellClassTags: new Set(),
      });
  }

  it('the importer refuses the listed link when the record it names is imported (fixture)', async () => {
    const map = await mapWithImported(MONSTER_ABILITY);
    expect(map).toThrow(
      `Stale reviewed non-catalog link ${uuid}: ${MONSTER_ABILITY} is an imported record.`,
    );
  });

  it('the importer refuses the listed link when the key its UUID names is imported (fixture)', async () => {
    const map = await mapWithImported('pf1-content/tbYOVRDBl2uywz2o');
    expect(map).toThrow(
      `Stale reviewed non-catalog link ${uuid}: pf1-content/tbYOVRDBl2uywz2o is an imported record.`,
    );
  });

  /**
   * The pinned evolution with only the brace label removed from its link,
   * imported through `importCatalog`; with `importTarget`, the tree also holds
   * a feat under the key the UUID names (the pinned monster ability, a feat
   * record, in pf1-content's feats pack), so the link's target is imported.
   */
  async function importUnlabelled({ importTarget }: { importTarget: boolean }) {
    const labelled = parse(await readPinned('pf1-content', frightfulFile)) as {
      system: { description: { value: string } };
    };
    const value = labelled.system.description.value;
    const link = `@Compendium[pf-content.pf-universal-monster-rules.tbYOVRDBl2uywz2o]`;
    expect(value).toContain(`${link}{Frightful Presence (Ex)}`);
    labelled.system.description.value = value.replace(
      `${link}{Frightful Presence (Ex)}`,
      link,
    );
    const unlabelledTree = await materializePinnedTree(files);
    try {
      await writeFile(
        join(unlabelledTree.contentPath, frightfulFile),
        stringify(labelled),
      );
      if (importTarget) {
        const feats = join(unlabelledTree.contentPath, 'src/pf-feats');
        await mkdir(feats, { recursive: true });
        await writeFile(
          join(feats, 'Frightful_Presence_tbYOVRDBl2uywz2o.yaml'),
          await readPinned('pf1', monsterAbilityFile),
        );
      }
      return await importCatalog({
        systemPath: unlabelledTree.systemPath,
        contentPath: unlabelledTree.contentPath,
        remaps: [],
        wholeCorpus: false,
      });
    } finally {
      await unlabelledTree.dispose();
    }
  }

  it('the importer refuses the listed link without its label when its target is imported (fixture)', async () => {
    const refusal = await importUnlabelled({ importTarget: true }).then(
      () => undefined,
      (error: unknown) => error,
    );
    expect(refusal).toBeInstanceOf(Error);
    expect((refusal as Error).message).toBe(
      `Cannot map ${FRIGHTFUL} (${frightfulFile})`,
    );
    expect(((refusal as Error).cause as Error).message).toBe(
      `Stale reviewed non-catalog link ${uuid}: pf1-content/tbYOVRDBl2uywz2o is an imported record.`,
    );
  });

  it('the listed link without its label and with no imported target is stripped and recorded unsupported, as at the base (fixture)', async () => {
    const artifact = await importUnlabelled({ importTarget: false });
    const entry = [
      ...artifact.catalog.entries,
      ...(artifact.catalog.resources ?? []),
    ].find(({ externalKey }) => externalKey === FRIGHTFUL);
    expect(entry?.description).toContain(
      'gaining the Reference unavailable ability.',
    );
    expect(
      entry?.unsupported.filter(({ field }) => field === 'description.link'),
    ).toEqual([
      {
        field: 'description.link',
        reason: 'Unresolved catalog link stripped.',
        value: uuid,
      },
    ]);
    const unlabelledGate = assessCatalogAdmission({
      artifact,
      registry: section15Registry,
    });
    expect(
      unlabelledGate.failures.filter(
        ({ externalKey }) => externalKey === FRIGHTFUL,
      ),
    ).toEqual([
      {
        externalKey: FRIGHTFUL,
        reason:
          'Broken structure or reference: unresolved imported reference.',
      },
    ]);
  });
});

describe('a rules journal link, labelled or not, as at the base', () => {
  const journal =
    'Compendium.pf1.pf1e-rules.nBnUY0koBzXqoEft.JournalEntryPage.8zivKFrhTVkbtjm3';
  const render = (html: string) => {
    const asked: string[] = [];
    const text = sanitizeDescription({
      html,
      isTextReference: isRulesJournalLink,
      link: (linked) => {
        asked.push(linked);
        return undefined;
      },
    });
    return { text, asked };
  };

  it('keeps a labelled one as its label', () => {
    expect(isRulesJournalLink(journal)).toBe(true);
    expect(render(`<p>see @UUID[${journal}]{Natural Attacks}</p>`)).toEqual({
      text: '<p>see Natural Attacks</p>',
      asked: [],
    });
  });

  it('asks link for an unlabelled one and, unresolved, shows Reference unavailable', () => {
    expect(render(`<p>see @UUID[${journal}]</p>`)).toEqual({
      text: '<p>see Reference unavailable</p>',
      asked: [journal],
    });
  });
});
