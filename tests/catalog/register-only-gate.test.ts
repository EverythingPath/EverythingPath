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
// match-key-domain-rules re-captured campaign-mvp-v1's and the whole
// corpus's admitted, held and omitted sets after its class-key and
// domain-list lines (ep-orch/mvp-20261023/match-key-domain-rules/register-only-capture.mts).
// match-masterpiece-rule re-captured campaign-mvp-v1's admitted and held sets
// and required notices and the whole corpus's admitted and held sets after
// its masterpiece-key lines
// (ep-orch/mvp-20261023/match-masterpiece-rule/register-only-capture.mts).
// mvp-required-links re-captured campaign-mvp-v1's and the whole corpus's held
// and failed sets after its reviewed links: the two Multiattacks and
// Frightful Presence (3 EP) no longer fail as broken references and are held
// (ep-orch/mvp-20261023/mvp-required-links/register-only-capture.mts).
// retained-import-omissions re-captured campaign-mvp-v1's failures by that
// script after its rebase: the scope's import set leaves out the 96 retained
// rows the gate failed as broken references
// (scopes/campaign-mvp-v1.retained-omissions.json), so no row fails; its
// admitted, held, omitted and notice sets did not move.
// versatile-performance-choice re-captured campaign-party-v1's admitted set
// and the whole corpus's admitted and held sets after the reviewed option
// selection emits the nine types of Perform of Versatile Performance from
// PCGen: the party scope names them, for character 13, and admits them
// (934 + 9); the whole corpus admits the eight new options and Sing, whose
// drafted structure record settles the Dragon Yapper's owned-feature hold
// (19967 + 9, 7832 - 1). Its other sets did not move.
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
    counts: { admitted: 943, held: 13, dependentOmissions: 8, failures: 0 },
    sets: {
      admitted: {
        keys: 943,
        sha256:
          'e8a86cda2915991e81110b473ea46b4584544eb3b78734503eb9b905c79c500a',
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
    counts: { admitted: 5833, held: 564, dependentOmissions: 24, failures: 0 },
    sets: {
      admitted: {
        keys: 5833,
        sha256:
          'f1f1d0212f98a734f6c6217a2a94f34893a9c28bc9c6df10c64561bc88d35a40',
      },
      held: {
        keys: 564,
        sha256:
          'f1019b738302fff370d7da7c155a33cf397fa4a10ab3d402e0c61f52e535f2f8',
      },
      dependentOmissions: {
        keys: 24,
        sha256:
          '580853b7f55858c483b60a305778df23bd2286d1c69a6945a2e34e65cc522382',
      },
      failures: {
        keys: 0,
        sha256:
          'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      },
    },
    requiredNotices: {
      keys: 172,
      sha256:
        '1ad21d5219fa22992d654c09164ff4d113ee63a01c190eedc6ccfecc7d6a1b7f',
    },
  },
  {
    version: 'whole-corpus',
    counts: {
      admitted: 19976,
      held: 7831,
      dependentOmissions: 337,
      failures: 781,
    },
    sets: {
      admitted: {
        keys: 19976,
        sha256:
          '03713ad7d82c8e23f64a0d09b172d42aaafa6de5007a9c474dddd7fd487727ed',
      },
      held: {
        keys: 7831,
        sha256:
          'ad230c8d99028851828b38cd0221a7ad9334a0cb84f7e3871e5b0b3596cd5af2',
      },
      dependentOmissions: {
        keys: 337,
        sha256:
          'b055512b69fab96934dd2b4c7dcc0a15ffd1a51110e6c1824af510a4db1c84c5',
      },
      failures: {
        keys: 781,
        sha256:
          '26ccb0e00447e5cf864787e7f6efd0ee1a0723510fcd387439a3f7b84656b9fb',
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
          rows: 964,
          included: 943,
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
