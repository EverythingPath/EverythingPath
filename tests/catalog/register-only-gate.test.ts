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
// book-line-records-check re-captured campaign-mvp-v1's and the whole
// corpus's admitted and held sets after the record step checked 61 reviewed
// book lines: exactly those 61 keys move from held to admitted in both
// (5833 + 61, 564 - 61; 19976 + 61, 7831 - 61). Its other sets did not move.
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
    // claws-blo-admit: the Sorcerer's Claws leaves, Abyssal and Draconic
    // Claws (BLO) join, both admitted: 943 -> 944 admitted. abyssal-blo-row:
    // the Abyssal Bloodrager Bloodline's four powers from 8th level join,
    // admitted: 944 -> 948.
    counts: { admitted: 948, held: 13, dependentOmissions: 8, failures: 0 },
    sets: {
      admitted: {
        keys: 948,
        sha256:
          'daa51a7d6e5860634ee5aeb0aff3e37a7b4cd7e62315ee98de13ecc2415ded78',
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
    // claws-blo-admit: 7's and 10's Claws are the bloodrager's (PZO1129)
    // instead of the Sorcerer's pf1-content record, so the two notices only
    // that record required, pcgen:PZO9495 and its pf1-content notice, leave.
    requiredNotices: {
      keys: 95,
      sha256:
        '99e106e3ce29fa737766e88093fb415bab4f3abce1119d51652d04f5fcdb136c',
    },
  },
  {
    version: 'campaign-mvp-v1',
    counts: { admitted: 5894, held: 503, dependentOmissions: 24, failures: 0 },
    sets: {
      admitted: {
        keys: 5894,
        sha256:
          'e9fb97328ae838902ac50a418febfcaacfcdabb2d44db9d3cdbca58a2333f4fb',
      },
      held: {
        keys: 503,
        sha256:
          '7ec1dfff39bb17ffaaa4e6cc53ff93c1ab0db5303f699bed255edc73d2079d88',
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
      admitted: 20037,
      held: 7770,
      dependentOmissions: 337,
      failures: 781,
    },
    sets: {
      admitted: {
        keys: 20037,
        sha256:
          '472eef113678d5a1894ea4e1b293aa661b1b3e5939fbe7a366e1ec6181d3c833',
      },
      held: {
        keys: 7770,
        sha256:
          '75b3cbb205dfb0ab588f2636b57dca1de234207b6bdd6125253d116ee76b4826',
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
          rows: 969,
          included: 948,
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
