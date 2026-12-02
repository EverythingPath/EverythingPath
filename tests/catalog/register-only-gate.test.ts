// @vitest-environment node
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assessCatalogAdmission } from '../../scripts/catalog/admission';
import {
  attribution227PinnedCheckouts,
  freshComparisonRun,
  isRemoteCi,
} from '../../scripts/catalog/attribution-227-generation';
import { importCatalog } from '../../scripts/catalog/import';
import { pcgenDataPath } from '../../scripts/catalog/operator';
import { pinnedCatalogCheckouts } from '../../scripts/catalog/party/pinned-catalog-checkouts';
import { importPinnedCatalog } from '../../scripts/catalog/pinned-import';
import { readCommittedRegisterAdmission } from '../../scripts/catalog/register-admission';
import { runCatalogReleaseOperator } from '../../scripts/catalog/release-operator';
import { openReleaseScope } from '../../scripts/catalog/release-scopes';
import { currentCalculationIdentity } from '../../src/lib/catalog/calculation-identities';
import {
  validateCatalogReleaseArtifact,
  type ReleaseRow,
} from '../../src/lib/catalog/release-schema';

// Per-book licensing (owner decision of 2026-11-25; pbl-register-only): the
// release step and the catalog commands feed the gate the notice register
// and the frozen stored notices (`stored-required-notices.json`), no
// Attribution Assessment and no evidence. For both committed scopes and the
// whole-corpus preview at the pinned checkouts, it admits, holds, omits and
// fails the keys, and requires the notices, captured at eaf61ab6
// (ep-orch/mvp-20261023/pbl-delete-attribution/register-only-capture.mts):
// each set's size and the sha256 of its sorted keys joined by newlines.
// Remote CI has no pinned checkouts and skips, saying so.
const run = freshComparisonRun({
  checkouts: attribution227PinnedCheckouts,
  remoteCi: isRemoteCi(process.env),
});
if (run.kind === 'skip') process.stdout.write(`${run.note}\n`);

const starknife = 'pf1/tjuTlbdI85ClQhf6';
type Captured = { keys: number; sha256: string };
// Each import's classes and required notices on the register.
const imports: {
  version: string;
  counts: Record<
    'admitted' | 'held' | 'dependentOmissions' | 'failures',
    number
  >;
  sets: Record<
    'admitted' | 'held' | 'dependentOmissions' | 'failures',
    Captured
  >;
  requiredNotices: Captured;
}[] = [
  {
    version: 'campaign-party-v1',
    counts: { admitted: 934, held: 13, dependentOmissions: 8, failures: 0 },
    sets: {
      admitted: {
        keys: 934,
        sha256:
          '4270449fe4de8baea8cd47aa5ffa637248584233a1506727f77e91dab5493db3',
      },
      held: {
        keys: 13,
        sha256:
          '2a9b72c9c858466d2317ca5abb7593596964175ca54262a9ae8601995dfc6f7b',
      },
      dependentOmissions: {
        keys: 8,
        sha256:
          '475b1c07a8a9b10814ababd23bf6f360324c1539fa4e2f93c66efca851348c8e',
      },
      failures: {
        keys: 0,
        sha256:
          'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      },
    },
    requiredNotices: {
      keys: 97,
      sha256:
        'acc400ab545d88f848bd87e436f10db79fa1bf9bcedc6cb135bdbeca86d70d26',
    },
  },
  {
    version: 'campaign-mvp-v1',
    counts: { admitted: 5737, held: 642, dependentOmissions: 39, failures: 99 },
    sets: {
      admitted: {
        keys: 5737,
        sha256:
          'ddc3997c921000772c7ed5e520ee0c36573a6cbecca1d7bedae16ca729403b53',
      },
      held: {
        keys: 642,
        sha256:
          '10d1568af21a6d2fbf3dabdef3222fb0eefedf0a985e6cee8a60b313e9814b52',
      },
      dependentOmissions: {
        keys: 39,
        sha256:
          '354e81b7a00840cecbd5a5e842ca39e30b4f39e11a4d404eaf506d3967b94002',
      },
      failures: {
        keys: 99,
        sha256:
          '864cbf6a0995ad001f7ae6984a7a7f07a85955602ace9fbc5f51ba3dcd45ba84',
      },
    },
    requiredNotices: {
      keys: 170,
      sha256:
        '8efbff5b7dd3224d4914b59037a8021eb545017bd3bb9d8d45b5cbca57643aa5',
    },
  },
  {
    version: 'whole-corpus',
    counts: {
      admitted: 19859,
      held: 7918,
      dependentOmissions: 356,
      failures: 784,
    },
    sets: {
      admitted: {
        keys: 19859,
        sha256:
          '25a139abdcb78ee152951c777e2d9e37339c7a3280000875ac0ae83523b4c27f',
      },
      held: {
        keys: 7918,
        sha256:
          'f33479ec63f4c7a8d4446fa20ab1418c6610bdf104c6843bf8a8bdc4a8e85a6f',
      },
      dependentOmissions: {
        keys: 356,
        sha256:
          '9e3b9bdec663cc1af264b148b7d027c80559a3de7e716241ad18f785a915214b',
      },
      failures: {
        keys: 784,
        sha256:
          '981f27d559a2529bbcd613fa28d974dcba0069b178e29201aa819d6e7cc4b302',
      },
    },
    requiredNotices: {
      keys: 277,
      sha256:
        'ba3cf221fdd3bf6e79749159343426c4d4923b4210d978cac883b1b65b910020',
    },
  },
];

async function scopedImport(version: string) {
  const read = async (path: string): Promise<unknown> =>
    JSON.parse(await readFile(path, 'utf8'));
  const checkouts = await pinnedCatalogCheckouts();
  if (version === 'whole-corpus')
    return (await importPinnedCatalog({ checkouts })).artifact;
  const scope = await openReleaseScope({ version });
  return importCatalog({
    systemPath: checkouts.system,
    contentPath: checkouts.content,
    remaps: await read('scripts/catalog/reviewed-remaps.json'),
    curation: await read('scripts/catalog/reviewed-curation.json'),
    scopeKeys: scope.importKeys,
    ...(scope.pcgenKeys &&
      checkouts.pcgen && {
        pcgen: {
          path: pcgenDataPath(checkouts.pcgen),
          scopeKeys: scope.pcgenKeys,
        },
      }),
    wholeCorpus: true,
  });
}

const keys = (rows: readonly { externalKey: string }[]) =>
  [...new Set(rows.map(({ externalKey }) => externalKey))].sort();
const captured = (list: readonly string[]): Captured => ({
  keys: list.length,
  sha256: createHash('sha256').update(list.join('\n')).digest('hex'),
});

async function check({
  version,
  counts,
  sets,
  requiredNotices,
}: (typeof imports)[number]) {
  if (run.kind === 'refuse') throw new Error(run.reason);
  const artifact = await scopedImport(version);
  const register = assessCatalogAdmission({
    artifact,
    ...(await readCommittedRegisterAdmission()),
  });
  // Each class holds exactly the keys captured at the base.
  expect({
    admitted: captured(keys(register.admitted)),
    held: captured(keys(register.held)),
    dependentOmissions: captured(keys(register.dependentOmissions)),
    failures: captured(keys(register.failures)),
  }).toEqual(sets);
  expect({
    admitted: register.admitted.length,
    held: register.held.length,
    dependentOmissions: register.dependentOmissions.length,
    failures: register.failures.length,
  }).toEqual(counts);
  // The notices captured at the base.
  expect(captured(register.requiredNotices)).toEqual(requiredNotices);
  // Starknife stays held on its stored notice PZO9000-2S, which the register lacks.
  if (version !== 'campaign-party-v1')
    expect(
      register.held.find(({ externalKey }) => externalKey === starknife),
    ).toMatchObject({ missingNotices: ['PZO9000-2S'] });
}

describe('the gate on the register and stored notices only', () => {
  it.skipIf(run.kind === 'skip')(
    'campaign-party-v1: admits, holds, omits and fails the captured keys and requires the captured notices',
    () => check(imports[0]!),
    900_000,
  );
  it.skipIf(run.kind === 'skip')(
    'campaign-mvp-v1: admits, holds, omits and fails the captured keys and requires the captured notices',
    () => check(imports[1]!),
    900_000,
  );
  it.skipIf(run.kind === 'skip')(
    'the whole-corpus preview: admits, holds, omits and fails the captured keys and requires the captured notices',
    () => check(imports[2]!),
    900_000,
  );
});

describe('a from-scratch build of the party scope', () => {
  it.skipIf(run.kind === 'skip')(
    'qualifies as before and requires the notices the register gate requires',
    async () => {
      if (run.kind === 'refuse') throw new Error(run.reason);
      const checkouts = await pinnedCatalogCheckouts();
      const directory = await mkdtemp(join(tmpdir(), 'register-only-party-'));
      try {
        const artifactPath = join(directory, 'release.json');
        const failure = await runCatalogReleaseOperator({
          args: [
            'build',
            '--number',
            '1',
            '--schema',
            'character-sheet-v1',
            '--calculation',
            currentCalculationIdentity,
            '--system',
            checkouts.system,
            '--content',
            checkouts.content,
            '--pcgen',
            checkouts.pcgen ?? '',
            '--artifact',
            artifactPath,
            '--scope',
            'campaign-party-v1',
          ],
        }).then(
          () => undefined,
          (error: unknown) => String(error),
        );
        // The party's 25 failing rows (unmatched names, open races, held and
        // omitted rows) leave it unqualified, as before; the artifact is written.
        expect(failure).toContain(
          'Scoped qualification FAILED for campaign-party-v1; artifact',
        );
        const report = JSON.parse(
          await readFile(join(directory, 'release.scope.json'), 'utf8'),
        ) as {
          qualification: {
            counts: Record<string, unknown>;
            characters: { id: string; served: boolean }[];
          };
        };
        expect(report.qualification.counts).toMatchObject({
          rows: 955,
          included: 934,
          excepted: 2,
          failed: 25,
          failedByCause: {
            'dependent-omitted': 8,
            held: 13,
            'race-open': 1,
            unmatched: 3,
            'unreviewed-notice': 0,
          },
        });
        expect(
          report.qualification.characters
            .filter(({ served }) => served)
            .map(({ id }) => id),
        ).toEqual(['3', '4c', '10', '13']);
        const release = await validateCatalogReleaseArtifact(
          JSON.parse(await readFile(artifactPath, 'utf8')),
        );
        const requiredNotices = release.batches
          .flat()
          .find(
            (row: ReleaseRow) =>
              row.kind === 'legal' && row.key === 'requiredNotices',
          )?.payload as string[];
        expect(captured(requiredNotices)).toEqual(imports[0]!.requiredNotices);
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
    900_000,
  );
});
