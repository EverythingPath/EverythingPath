import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { parse } from 'yaml';

const read = (name: string) =>
  readFileSync(join(process.cwd(), '.github', 'workflows', name), 'utf8');
const workflow = read('e2e-runner.yaml');

it("derives the runner's deadline from the job's budget, which each caller sets for its suite", () => {
  // The budget starts with the job, before checkout and installation.
  expect(workflow).toContain(
    'echo "E2E_DEADLINE=$(( $(date +%s) + BUDGET_SECONDS ))" >> "$GITHUB_ENV"',
  );
  expect(workflow).toContain('BUDGET_SECONDS: ${{ inputs.budget_seconds }}');
  expect(workflow).toContain('timeout-minutes: ${{ inputs.timeout_minutes }}');
  // The runner ends its run, reaps and finalizes before this interrupt.
  expect(workflow).toMatch(
    /timeout --signal=INT --kill-after=5s "\$\{remaining\}s" pnpm test:e2e --resources e2e\/resources\.ci\.json --outer-deadline-epoch "\$E2E_DEADLINE" "\$\{args\[@\]\}"/,
  );
  expect(workflow).toContain('args=(--suite "$SUITE")');
});

it('never compares an actor with the repository owner, which is the organization', () => {
  const actor = String.raw`github\.(?:actor|triggering_actor|event\.pull_request\.user\.login)`;
  const owner = String.raw`github\.repository_owner`;
  const comparison = new RegExp(
    `${actor}\\s*[!=]=\\s*${owner}|${owner}\\s*[!=]=\\s*${actor}`,
  );
  const files = readdirSync(join(process.cwd(), '.github', 'workflows')).filter(
    (name) => /\.ya?ml$/.test(name),
  );
  expect(files).toContain('e2e.yaml');
  expect(files.filter((name) => comparison.test(read(name)))).toEqual([]);
});

it.each([
  // D-17: provisional until the new mandatory suite is measured on GitHub.
  ['e2e.yaml', 'mandatory', 1050, 20],
  // D-12: the nightly full regression and compatibility projects.
  ['e2e-nightly.yaml', 'nightly', 2700, 48],
] as const)(
  '%s runs the %s suite with a %i-second budget and at least 2.5 minutes more for the job',
  (file, suite, budget, minutes) => {
    const caller = read(file);
    expect(caller).toContain(`suite: ${suite}`);
    expect(caller).toContain(`budget_seconds: ${budget}`);
    expect(caller).toContain(`timeout_minutes: ${minutes}`);
    expect(minutes * 60 - budget).toBeGreaterThanOrEqual(150);
  },
);

type Step = { name?: string; id?: string; run?: string; if?: string };
const workflows = () =>
  readdirSync(join(process.cwd(), '.github', 'workflows'))
    .filter((name) => /\.ya?ml$/.test(name))
    .flatMap((file) =>
      Object.entries(
        (parse(read(file)) as { jobs: Record<string, { steps?: Step[] }> })
          .jobs,
      ).map(([job, { steps = [] }]) => ({ file, job, steps })),
    );
// A step that runs the Vitest suite, which holds real-Chromium support tests
// (control-geometry.test.ts, #774): `pnpm test`, the rules coverage
// collection, the gate's remote heavy checks (each suite shard; the
// assemble job's merge reads blob reports and runs no test) and WIP CI's
// shards. `pnpm test:e2e` is Playwright's own runner, in its pinned container.
const runsVitest = (run: string) =>
  /\bpnpm(?: -s)? test(?![:\w-])|\brules:check\b|(?:remote|wip)_ci\.py (?:--label|shard)\b/.test(
    run,
  );
const installsChromium = (run: string) =>
  /\bplaywright(?:@\S+)? install --with-deps --only-shell chromium\b/.test(run);

it('installs Chromium before every CI step that runs the Vitest suite, so its browser tests run instead of failing or skipping', () => {
  const found = workflows().flatMap(({ file, job, steps }) =>
    steps.flatMap((step, index) =>
      step.run && runsVitest(step.run)
        ? [
            {
              at: `${file} ${job}: ${step.name ?? step.run.split('\n')[0]}`,
              installed: steps
                .slice(0, index)
                .some((earlier) => installsChromium(earlier.run ?? '')),
            },
          ]
        : [],
    ),
  );
  // The scan finds every job that runs the suite today.
  expect(found.map(({ at }) => at.split(':')[0])).toEqual([
    'ci.yaml checks',
    'rules-coverage.yml catalog',
  ]);
  expect(found.filter(({ installed }) => !installed)).toEqual([]);
});

it('keeps application checks read-only on every branch', () => {
  const ci = parse(read('ci.yaml')) as {jobs:Record<string,{if?:string}>};
  expect(ci.jobs.checks?.if).toBeUndefined();
  const grants = readdirSync(join(process.cwd(), '.github', 'workflows'))
    .filter((name) => /\.ya?ml$/.test(name))
    .flatMap((file) => {
      const value = parse(read(file)) as {
        permissions?: Record<string, string>;
        jobs: Record<string, {permissions?: Record<string, string>}>;
      };
      return [
        [file, value.permissions] as const,
        ...Object.entries(value.jobs).map(
          ([name, item]) => [`${file} ${name}`, item.permissions] as const,
        ),
      ].flatMap(([at, permissions]) =>
        permissions?.contents === 'write' ? [at] : [],
      );
    });
  expect(grants).toEqual([]);
});
