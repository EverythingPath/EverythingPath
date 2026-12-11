// pbl-released-spells-2 (PRD #251): the admission gate's result for named
// entries imported from the pinned store, as a release decides it under
// per-book licensing (owner decision of 2026-11-25): the gate a build runs
// (`assessCatalogAdmission`) with the committed notice register
// (`readCommittedRegisterAdmission`), as `pnpm -s catalog:party-scope
// --status` runs it, never an Attribution Assessment's status. It gives each
// key's reason whole and its gate row's missing notices; a test pins the
// class and, for a row not admitted, what it is held on: the missing notices
// compared whole, or the one identifier its reason names (a hold's id, with
// `toContain`), not the reason's text, which cites records the plan deletes
// and changes by design (decision file, addendum 3).
import { readFile } from 'node:fs/promises';
import { assessCatalogAdmission } from '../../scripts/catalog/admission';
import { importCatalog } from '../../scripts/catalog/import';
import {
  readCommittedRegisterAdmission,
  registerOnly,
} from '../../scripts/catalog/register-admission';
import { reviewedCuration } from '../../scripts/catalog/reviewed-curation-data';
import { committedStoredNotices } from '../../scripts/catalog/stored-required-notices';
import { section15Registry } from '../../src/lib/catalog/section15-registry-data';
import { materializePinnedTree } from './pinned-sources';
import { releasedRecordFiles } from './released-entries';

/**
 * pbl-attribution-readers: the committed notice register and frozen stored
 * notices, the gate input a release gives it, as `readCommittedRegisterAdmission`
 * gives it, but built from the modules that hold them (the Registry as
 * `section15-registry-data.ts` checks it, the stored notices as
 * `stored-required-notices.ts` parses them) instead of read by file URL, so a
 * test in Vitest's jsdom environment, whose `import.meta.url` is no file URL,
 * reads it too.
 */
export function committedRegisterAdmission() {
  return registerOnly({
    registry: section15Registry,
    storedNotices: committedStoredNotices,
  });
}

/**
 * The gate's class of one key, with the name it gave the row, its reason and
 * its gate row's `missingNotices` (the required notices without a reviewed
 * notice, as the gate gives them; a failure has no gate row, so none: fix
 * r6, a union by class, the failure's list typed empty).
 */
export type GateResult =
  | {
      name: string;
      class: 'admitted' | 'held' | 'omitted';
      reason: string;
      missingNotices: readonly string[];
    }
  | {
      name: string;
      class: 'failed';
      reason: string;
      missingNotices: readonly [];
    };

/**
 * The gate's four lists, each with the row type `assessCatalogAdmission`
 * gives it (fix r5): the admission lists' rows carry a name and missing
 * notices, a failure row a key and a reason only.
 */
type GateRun = Pick<
  ReturnType<typeof assessCatalogAdmission>,
  'admitted' | 'held' | 'dependentOmissions' | 'failures'
>;

/**
 * Each key's result from the gate's four lists, a failure named by the
 * entry's name in `names`. pbl-released-feats-4 (fix r4): a key with several
 * rows on the same list has that list's class, its reasons joined by
 * newlines in the gate's order; their missing notices must be equal. A key
 * on two different lists is refused, naming both.
 */
export function gateResultsOf(
  gate: GateRun,
  names: ReadonlyMap<string, string>,
) {
  const results = new Map<string, GateResult>();
  const add = (externalKey: string, result: GateResult) => {
    const earlier = results.get(externalKey);
    if (!earlier) {
      results.set(externalKey, result);
      return;
    }
    if (earlier.class !== result.class)
      throw new Error(
        `The gate classed ${externalKey} on two lists: ${earlier.class} and ${result.class}.`,
      );
    if (
      JSON.stringify(earlier.missingNotices) !==
      JSON.stringify(result.missingNotices)
    )
      throw new Error(
        `The gate's ${result.class} rows for ${externalKey} give different missing notices.`,
      );
    results.set(externalKey, {
      ...earlier,
      reason: `${earlier.reason}\n${result.reason}`,
    });
  };
  for (const [state, rows] of [
    ['admitted', gate.admitted],
    ['held', gate.held],
    ['omitted', gate.dependentOmissions],
  ] as const)
    for (const { externalKey, name, reason, missingNotices } of rows)
      add(externalKey, { name, class: state, reason, missingNotices });
  for (const { externalKey, reason } of gate.failures)
    add(externalKey, {
      name: names.get(externalKey) ?? '',
      class: 'failed',
      reason,
      missingNotices: [],
    });
  return results;
}

/**
 * pbl-attribution-readers part 2: each emitted key's class on an import as a
 * release decides it, on the committed notice register
 * (`committedRegisterAdmission`): the parts of a gate result a test pins as a
 * literal (decision file, addendum 3): the class; the missing notices a row
 * that is not admitted is held on; for a dependent omission the keys its
 * reason says it depends on (`Dependent omission: <key>, <key>.`); and for a
 * row held on named holds (fix r1, r2) every id its reason names (`named
 * holds kept: <id>, <id> (<batch>).`), only when it names one. A failure is named by
 * the entry's name, as `gateResultsOf` names it.
 */
export function registerClassesOf(
  artifact: Parameters<typeof assessCatalogAdmission>[0]['artifact'],
): ReadonlyMap<string, RegisterClass> {
  const results = gateResultsOf(
    assessCatalogAdmission({ artifact, ...committedRegisterAdmission() }),
    new Map(
      [...artifact.catalog.entries, ...(artifact.catalog.resources ?? [])].map(
        (entry) => [entry.externalKey, entry.name],
      ),
    ),
  );
  return new Map(
    [...results].map(([key, result]): [string, RegisterClass] => {
      const lines = result.reason.split('\n');
      if (result.class === 'omitted')
        return [
          key,
          {
            class: result.class,
            missingNotices: result.missingNotices,
            dependsOn: lines.flatMap(
              (line) =>
                /^Dependent omission: (.+)\.$/.exec(line)?.[1]?.split(', ') ??
                [],
            ),
          },
        ];
      // The gate lists a retained hold's ids, comma-separated, before the one
      // batch they come from (`attribution-227.ts`,
      // `describeAttribution227Decision`): every id, in its order.
      const heldOn = lines.flatMap(
        (line) =>
          /named holds kept: (.+) \([^()]*\)\.$/.exec(line)?.[1]?.split(', ') ??
          [],
      );
      return [
        key,
        heldOn.length > 0
          ? {
              class: result.class,
              missingNotices: result.missingNotices,
              heldOn,
            }
          : { class: result.class, missingNotices: result.missingNotices },
      ];
    }),
  );
}

/** The parts of a key's gate result a test pins (`registerClassesOf`). */
export type RegisterClass =
  | {
      class: 'admitted' | 'held' | 'failed';
      missingNotices: readonly string[];
      /** The named holds a held row's reason names, when it names any. */
      heldOn?: readonly string[];
    }
  | {
      class: 'omitted';
      missingNotices: readonly string[];
      dependsOn: readonly string[];
    };

/**
 * Imports the named Foundry keys' store records as a release scope
 * (`scopeKeys`: every key is selected, and a reference resolves only to a
 * named key) with the committed remaps and the reviewed curation, runs the
 * gate on the artifact with the committed register, and gives each named
 * key's result. Name every key a result depends on: a reference to a record
 * not named fails its entry as a broken reference. It refuses an empty list
 * and a key the gate gives no result for, naming it. The tree it imports is
 * removed however the import ends.
 */
export async function releasedAdmission(
  keys: readonly string[],
): Promise<ReadonlyMap<string, GateResult>> {
  if (keys.length === 0) throw new Error('Name at least one entry key.');
  const named = [...new Set(keys)];
  const remaps: unknown = JSON.parse(
    await readFile('scripts/catalog/reviewed-remaps.json', 'utf8'),
  );
  const tree = await materializePinnedTree(await releasedRecordFiles(named));
  let artifact: Awaited<ReturnType<typeof importCatalog>>;
  try {
    artifact = await importCatalog({
      systemPath: tree.systemPath,
      contentPath: tree.contentPath,
      remaps,
      curation: reviewedCuration,
      scopeKeys: named,
      wholeCorpus: false,
    });
  } finally {
    await tree.dispose();
  }
  const gate = assessCatalogAdmission({
    artifact,
    ...(await readCommittedRegisterAdmission()),
  });
  const results = gateResultsOf(
    gate,
    new Map(
      artifact.catalog.entries.map((entry) => [entry.externalKey, entry.name]),
    ),
  );
  const missing = named.filter((key) => !results.has(key));
  if (missing.length > 0)
    throw new Error(`The gate gives no result for ${missing.join(', ')}.`);
  return new Map(
    named.map((key) => {
      const result = results.get(key);
      if (!result) throw new Error(`The gate gives no result for ${key}.`);
      return [key, result];
    }),
  );
}

/** The gate's four lists, each with the row type `assessCatalogAdmission` gives it. */
export type GateLists = GateRun;

/** One of the gate's four lists, by its property name. */
export type GateList = keyof GateLists;

/**
 * monk-bonus-feat-slots: the gate outcome of
 * `everythingpath/monk-bonus-feat-10` in a narrowed artifact. Its own slot
 * names the seventeen feats of the monk's 10th-level list and its
 * acquisition's slot (Bonus Feat (MNK), `pf1/VjHjPja5QABBgRvR`) the seven of
 * the 1st-level list (CRB monk.html:402), each by its feats-pack key; each
 * the artifact does not carry is a broken reference, and the increment keeps
 * its acquisition's differing reason beside its own (`admission.ts`,
 * `inheritOwnerFailures`). Before the slots it had one row, the generic
 * "unresolved imported reference" both shared.
 */
const monkListAt1 = [
  'pf1/2AfSIVge3bg8r6wr', // Scorpion Style
  'pf1/ACEQfonKVqh0fwkK', // Deflect Arrows
  'pf1/JreaiTHdyWFNj3Tb', // Dodge
  'pf1/ZmQkRk93nbHxsQSt', // Improved Grapple
  'pf1/bZ1YdzkT8NtRIEJ4', // Catch Off-Guard
  'pf1/gGfXQq0IZrxdcZDx', // Throw Anything
  'pf1/h9nHYLxXvIXBTmup', // Combat Reflexes
];
const monkListAt10 = [
  ...monkListAt1,
  'pf1/711B9WNFgpdDKKf2', // Improved Disarm
  'pf1/R7L4SlGRlnThqFrP', // Mobility
  'pf1/TbOPtIL8Fv8obXtP', // Improved Critical
  'pf1/bHcqTC4Lf3aVl3VO', // Snatch Arrows
  'pf1/dn2KgHFQRbuoNRx0', // Improved Bull Rush
  'pf1/gTrGPxzN054GfpkM', // Improved Trip
  'pf1/nhUawPP4jfED3CYV', // Gorgon's Fist
  'pf1/sOCyCmNxe2MBbEaI', // Medusa's Wrath
  'pf1/tocde3sKG1O3GKgd', // Improved Feint
  'pf1/ugQyUpqPBDsqLyra', // Spring Attack
].sort();
export function monkTenthFailures(artifact: {
  catalog: { entries: readonly { externalKey: string }[] };
}) {
  const carried = new Set(
    artifact.catalog.entries.map(({ externalKey }) => externalKey),
  );
  return [monkListAt10, monkListAt1].map((keys) => ({
    list: 'failures' as const,
    row: {
      externalKey: 'everythingpath/monk-bonus-feat-10',
      reason: `Broken structure or reference: ${keys.filter((key) => !carried.has(key)).join(', ')}.`,
    },
  }));
}

/** One row the gate has for a key, with the list it stands on. */
export type KeyRow = {
  [List in GateList]: { list: List; row: GateLists[List][number] };
}[GateList];

/**
 * gate-outcome-cases: every row the admission gate has for one key, the
 * reader the cases gate-outcome-cases appends use: the key's rows on
 * `admitted`, `held`, `dependentOmissions` and `failures`, in that order, each
 * list's rows in the gate's order, each with the list it stands on; a key
 * without a row gives `[]`. It reads the gate and nothing else, refuses nothing and
 * names nothing. The other readings of gate results in the tests do not go
 * through it.
 */
export function gateOutcomeOf(gate: GateLists, key: string): readonly KeyRow[] {
  const ofKey = ({ externalKey }: { externalKey: string }) =>
    externalKey === key;
  return [
    ...gate.admitted
      .filter(ofKey)
      .map((row) => ({ list: 'admitted' as const, row })),
    ...gate.held.filter(ofKey).map((row) => ({ list: 'held' as const, row })),
    ...gate.dependentOmissions
      .filter(ofKey)
      .map((row) => ({ list: 'dependentOmissions' as const, row })),
    ...gate.failures
      .filter(ofKey)
      .map((row) => ({ list: 'failures' as const, row })),
  ];
}
