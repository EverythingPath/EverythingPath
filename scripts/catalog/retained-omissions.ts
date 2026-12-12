import { readFile, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { assessCatalogAdmission } from './admission.ts';
import { importCatalog } from './import.ts';
import { reviewedRemapSchema } from '../../src/lib/catalog/imported-entry-schema.ts';
import { verifyInputs } from './operator.ts';
import { readCommittedRegisterAdmission } from './register-admission.ts';
import {
  readReleaseScope,
  retainedOmissionEligibility,
  retainedOmissionRefusals,
  retainedOmissionsPath,
  retainedOmissionsSchema,
  serializeRetainedOmissions,
  type ReleaseScope,
  type RetainedOmissions,
} from './release-scope.ts';

/**
 * The retained omissions of campaign-mvp-v1
 * (`scopes/campaign-mvp-v1.retained-omissions.json`), derived from the pinned
 * checkouts by `catalog:launch-inventory --omissions --write | --check`.
 *
 * A retained row is one the scope imports only through citation edges,
 * outside the closure (`collectImportKeys` in `release-scope.ts`). Starting
 * from the import set without any omission, each pass imports the set and
 * runs the gate as a scoped release build does (`importCatalog` over the
 * scope's keys at the verified pins, then `assessCatalogAdmission` on the
 * committed register). A failing row whose every reason is `Broken
 * structure or reference` is left out when the scope's rule
 * (`retainedOmissionEligibility`) accepts it beside the rows left out so
 * far, and the next pass re-imports the smaller set until none is left out,
 * since a retained row may link one just left out. A row with another
 * reason beside stays imported, a failure. A row the rule refuses (closure,
 * required, reached by a non-citation edge from a row that stays, or no
 * manifest row) is never left out: when a pass gives it a reason the first
 * did not, the derivation refuses, naming it, each added reason and the rows
 * left out in the pass before. A failure under the target of any reviewed
 * remap (naming every origin that maps to it), or under a key the pass did
 * not import, refuses too.
 *
 * Inputs: the scope document (bound by its identity), the pinned upstream
 * checkouts (bound by their commits), and the importer and gate with their
 * reviewed data, which `--check` re-runs instead of binding.
 */
const scopeVersion = 'campaign-mvp-v1';
const brokenReference = 'Broken structure or reference';

type GateFailure = { externalKey: string; reason: string };

/** One gate pass over an import set: the gate's failures, any number per key. */
export type GatePass = (importKeys: readonly string[]) => Promise<{
  failures: readonly GateFailure[];
}>;

/** The scope a derivation runs on: its manifest, closure and import set. */
type DerivationScope = {
  manifest: {
    rows: readonly Pick<
      ReleaseScope['manifest']['rows'][number],
      'key' | 'name' | 'requirement'
    >[];
    edges: readonly Pick<
      ReleaseScope['manifest']['edges'][number],
      'from' | 'to' | 'kind'
    >[];
  };
  closure: readonly string[];
};

/**
 * The fixpoint over `pass`, a gate run on an import set: the rows left out,
 * each with the failure text that left it out and the rows whose citation
 * edges retained it, sorted by key; the failures of the last pass that stay
 * (`remaining`), each with all its reasons; and the number of passes. A
 * failing row is left out only when every one of its reasons is a broken
 * reference and the scope's rule (`retainedOmissionEligibility`) accepts it
 * beside the rows left out so far and the others leaving in the same pass.
 * `remaps` are the reviewed remaps the import reads: a failure under the
 * target of any of them refuses. Pure but for `pass`,
 * so tests give it a stand-in gate.
 */
export async function deriveRetainedOmissions({
  scope,
  pass,
  remaps = [],
}: {
  scope: DerivationScope;
  pass: GatePass;
  remaps?: readonly { from: string; to: string }[];
}) {
  const eligibility = (listed: Iterable<string>) =>
    retainedOmissionEligibility({
      manifest: scope.manifest,
      closure: scope.closure,
      listed,
    });
  const imported = eligibility([]).importKeys;
  const omitted = new Map<string, string>();
  let first: Failed | undefined;
  let before: string[] = [];
  let passes = 0;
  for (;;) {
    const keys = imported.filter((key) => !omitted.has(key));
    const failed = reasonsByKey((await pass(keys)).failures, {
      imported: new Set(keys),
      remaps,
    });
    passes++;
    first ??= failed;
    const leaving = leavingRows({ failed, omitted, eligibility });
    refuseAddedReasons({
      scope,
      failed,
      first,
      before,
      canLeaveOut: (key) =>
        eligibility([...omitted.keys(), ...leaving, key]).leftOut.has(key),
    });
    if (!leaving.size) {
      const omissions = omissionEntries(scope, imported, omitted);
      const remaining = [...failed].map(([key, reasons]) => ({ key, reasons }));
      return { omissions, remaining, passes };
    }
    for (const key of leaving)
      omitted.set(key, (failed.get(key) ?? []).join(' '));
    before = [...leaving].sort(compare);
  }
}

/** A pass's failing rows, sorted by key, each with its sorted reasons. */
type Failed = Map<string, string[]>;

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The gate's failures by key, every reason of a key kept once. A failure
 * under the target of any reviewed remap refuses, naming every origin that
 * maps to it, and so does one under a key the pass did not import: the
 * derivation does not follow renamed rows.
 */
function reasonsByKey(
  failures: readonly GateFailure[],
  {
    imported,
    remaps,
  }: {
    imported: ReadonlySet<string>;
    remaps: readonly { from: string; to: string }[];
  },
): Failed {
  const reasons = new Map<string, Set<string>>();
  for (const { externalKey, reason } of failures) {
    const origins = remaps
      .filter(({ to }) => to === externalKey)
      .map(({ from }) => from)
      .sort(compare);
    if (origins.length)
      throw new Error(
        `The gate failed ${externalKey}, the target of the reviewed remaps from ${origins.join(', ')}: the derivation does not follow renamed rows.`,
      );
    if (!imported.has(externalKey))
      throw new Error(
        `The gate failed ${externalKey}, which is not a manifest row of the import set: the derivation does not follow renamed rows.`,
      );
    reasons.set(
      externalKey,
      (reasons.get(externalKey) ?? new Set()).add(reason),
    );
  }
  return new Map(
    [...reasons.keys()]
      .sort(compare)
      .map((key) => [key, [...(reasons.get(key) ?? [])].sort(compare)]),
  );
}

/**
 * One pass's rows to leave out: each whose every reason is a broken
 * reference and that the scope's rule accepts beside the rows left out so
 * far and the others leaving now.
 */
function leavingRows({
  failed,
  omitted,
  eligibility,
}: {
  failed: Failed;
  omitted: Map<string, string>;
  eligibility: (listed: Iterable<string>) => { leftOut: Set<string> };
}) {
  const broken = [...failed.keys()].filter((key) =>
    (failed.get(key) ?? []).every((reason) =>
      reason.startsWith(`${brokenReference}:`),
    ),
  );
  const { leftOut } = eligibility([...omitted.keys(), ...broken]);
  return new Set(broken.filter((key) => leftOut.has(key)));
}

/**
 * Refuses the derivation when a row that can never be left out (one the
 * scope's rule refuses even beside the rows leaving: `canLeaveOut` is
 * false) has a reason the first pass did not give it, whether or not it
 * failed then. A reason the first pass gave and this one no longer gives is
 * no refusal. The refusal names the row, each added reason and every row
 * left out in the pass before (`before`), sorted: a reason first seen in a
 * pass can only come from those.
 */
function refuseAddedReasons({
  scope,
  failed,
  first,
  before,
  canLeaveOut,
}: {
  scope: DerivationScope;
  failed: Failed;
  first: Failed;
  before: readonly string[];
  canLeaveOut: (key: string) => boolean;
}) {
  for (const [key, reasons] of failed) {
    const added = reasons.filter((reason) => !first.get(key)?.includes(reason));
    if (!added.length || canLeaveOut(key)) continue;
    throw new Error(
      `Leaving out ${before.join(', ')} fails ${scope.closure.includes(key) ? 'the closure row' : 'the row'} ${key}, which is never left out, for ${added.length === 1 ? 'a reason' : 'reasons'} the first pass did not give: ${added.join(' ')}`,
    );
  }
}

/** The list's entries: each row left out, its name, reason and retainers. */
function omissionEntries(
  scope: DerivationScope,
  imported: readonly string[],
  omitted: Map<string, string>,
) {
  const rows = new Map(scope.manifest.rows.map((row) => [row.key, row]));
  const retainers = retainersOf(scope, imported, omitted);
  return [...omitted]
    .sort(([a], [b]) => compare(a, b))
    .map(([key, reason]) => ({
      key,
      name: rows.get(key)?.name ?? key,
      reason,
      retainedBy: [...(retainers.get(key) ?? [])].sort(),
    }));
}

/** Each omission's retainers: the imported rows with a citation edge to it. */
function retainersOf(
  scope: DerivationScope,
  imported: readonly string[],
  omitted: Map<string, string>,
) {
  const importing = new Set(imported);
  const retainers = new Map<string, Set<string>>();
  for (const { from, to, kind } of scope.manifest.edges)
    if (kind === 'citation' && omitted.has(to) && importing.has(from))
      retainers.set(to, new Set([...(retainers.get(to) ?? []), from]));
  return retainers;
}

type OmissionEntry = RetainedOmissions['omissions'][number];

/**
 * Every difference between the committed list and the derived one, each
 * naming its key: an entry the derivation adds (missing), one it no longer
 * gives (stale: the row now passes or is no longer retained), a changed
 * name, reason or retainers, and a changed binding.
 */
export function retainedOmissionsDifferences(
  committed: RetainedOmissions,
  derived: RetainedOmissions,
) {
  const differences: string[] = [];
  if (json(committed.binding) !== json(derived.binding))
    differences.push(
      `binding: committed ${json(committed.binding)}, derived ${json(derived.binding)}.`,
    );
  const before = new Map(
    committed.omissions.map((entry) => [entry.key, entry]),
  );
  const after = new Map(derived.omissions.map((entry) => [entry.key, entry]));
  for (const key of [...new Set([...before.keys(), ...after.keys()])].sort())
    differences.push(...entryDifferences(key, before.get(key), after.get(key)));
  return differences;
}

const json = (value: unknown) => JSON.stringify(value);

/** One key's differences between its committed and derived entries. */
function entryDifferences(
  key: string,
  was: OmissionEntry | undefined,
  now: OmissionEntry | undefined,
) {
  if (!was)
    return now
      ? [`missing ${key}: the gate leaves it out (${now.reason})`]
      : [];
  if (!now)
    return [
      `stale ${key}: the derivation no longer leaves it out (listed for ${was.reason})`,
    ];
  return (['name', 'reason', 'retainedBy'] as const)
    .filter((field) => json(was[field]) !== json(now[field]))
    .map(
      (field) =>
        `changed ${key}: ${field} ${json(was[field])} is now ${json(now[field])}.`,
    );
}

/**
 * The list derived now from the pinned checkouts at `systemPath` and
 * `contentPath`, which must be verified at their pins.
 */
export async function buildRetainedOmissions({
  repoRoot,
  systemPath,
  contentPath,
}: {
  repoRoot: string;
  systemPath: string;
  contentPath: string;
}): Promise<Derived> {
  const system = await realpath(systemPath).catch(() => systemPath);
  const content = await realpath(contentPath).catch(() => contentPath);
  const verification = await verifyInputs({
    system,
    content,
    allowUnverified: false,
  }).catch((error: unknown) => {
    throw new Error(
      `The retained omissions need the pinned upstream checkouts: ${error instanceof Error ? error.message : String(error)}`,
    );
  });
  if (verification.status !== 'verified')
    throw new Error(
      'The retained omissions need the pinned upstream checkouts.',
    );
  const read = async (path: string): Promise<unknown> =>
    JSON.parse(await readFile(join(repoRoot, path), 'utf8'));
  const scope = await readReleaseScope({
    version: scopeVersion,
    omissions: 'none',
  });
  const remaps = await read('scripts/catalog/reviewed-remaps.json');
  const curation = await read('scripts/catalog/reviewed-curation.json');
  const register = await readCommittedRegisterAdmission();
  const { omissions, remaining, passes } = await deriveRetainedOmissions({
    scope,
    remaps: z
      .array(reviewedRemapSchema.pick({ from: true, to: true }))
      .parse(remaps),
    pass: async (importKeys) => {
      const artifact = await importCatalog({
        systemPath: system,
        contentPath: content,
        remaps,
        curation,
        scopeKeys: [...importKeys],
        wholeCorpus: true,
      });
      return assessCatalogAdmission({ artifact, ...register });
    },
  });
  return {
    list: retainedOmissionsSchema.parse({
      version: 1,
      scopeVersion,
      binding: {
        launchScopeIdentity: scope.binding.launchScopeIdentity,
        upstream: verification.repositories.map(({ repository, commit }) => ({
          repository,
          commit,
        })),
      },
      omissions,
    }),
    remaining,
    passes,
  };
}

/**
 * A derived list, the rows still failing in its last pass, each with all
 * its reasons, and its passes.
 */
type Derived = {
  list: RetainedOmissions;
  remaining: readonly { key: string; reasons: readonly string[] }[];
  passes: number;
};

/**
 * `catalog:launch-inventory --omissions --write | --check`: resolves the
 * derived list by the scope (`refusals`), which refuses it on any finding;
 * then writes it, or fails naming every difference between the committed
 * list and the derived one; then prints its summary.
 */
export async function runRetainedOmissions({
  write,
  build,
  refusals = retainedOmissionRefusals,
  path = retainedOmissionsPath(scopeVersion),
  print = (text) => process.stdout.write(text),
}: {
  write: boolean;
  build: () => Promise<Derived>;
  refusals?: (list: RetainedOmissions) => Promise<readonly string[]>;
  path?: string;
  print?: (text: string) => void;
}) {
  const { list, remaining, passes } = await build();
  const refused = await refusals(list);
  if (refused.length)
    throw new Error(
      `The scope refuses the retained omissions:\n${refused.map((item) => `- ${item}`).join('\n')}`,
    );
  const bytes = serializeRetainedOmissions(list);
  if (write) await writeFile(path, bytes);
  else {
    const text = await readFile(path, 'utf8').catch(() => undefined);
    if (text === undefined)
      throw new Error(
        `${path} is missing: run pnpm -s catalog:launch-inventory --omissions --write.`,
      );
    const committed = retainedOmissionsSchema.parse(JSON.parse(text));
    const differences = retainedOmissionsDifferences(committed, list);
    if (differences.length || text !== bytes)
      throw new Error(
        `The retained omissions are stale: run pnpm -s catalog:launch-inventory --omissions --write.\n${(differences.length ? differences : ['the committed bytes are not canonical']).map((item) => `- ${item}`).join('\n')}`,
      );
  }
  print(
    `${JSON.stringify({ version: list.scopeVersion, identity: list.binding.launchScopeIdentity, omitted: list.omissions.length, remaining, passes }, null, 2)}\n`,
  );
}
