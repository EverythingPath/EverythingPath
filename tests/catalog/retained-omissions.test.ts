// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  readReleaseScope,
  retainedOmissionsPath,
  serializeRetainedOmissions,
  type RetainedOmissions,
} from '../../scripts/catalog/release-scope';
import {
  deriveRetainedOmissions,
  retainedOmissionsDifferences,
  runRetainedOmissions,
  type GatePass,
} from '../../scripts/catalog/retained-omissions';

// The derivation over a stand-in gate: a scope whose closure is one root, and
// whose retained rows its citation edges import. The real derivation runs
// over the pinned checkouts (`catalog:launch-inventory --omissions --check`).
const root = 'pf1/Root';
const closed = 'pf1/Closed';
const [linksOutside, linksLeftOut, otherFailure, passing] = [
  'pf1/LinksOutside',
  'pf1/LinksLeftOut',
  'pf1/OtherFailure',
  'pf1/Passing',
];
const citation = (from: string, to: string) => ({
  from,
  to,
  kind: 'citation' as const,
});
const row = (key: string, requirement: 'optional' | 'required') => ({
  key,
  name: `Row ${key.slice(4)}`,
  requirement,
});
const scope = {
  manifest: {
    rows: [
      row(root, 'required'),
      row(closed, 'required'),
      ...[linksOutside, linksLeftOut, otherFailure, passing].map((key) =>
        row(key, 'optional'),
      ),
    ],
    edges: [
      { from: root, to: closed, kind: 'grant' as const },
      citation(root, linksOutside),
      citation(root, linksLeftOut),
      citation(closed, linksLeftOut),
      citation(root, otherFailure),
      citation(linksOutside, passing),
    ],
  },
  closure: [closed, root],
};
const importKeys = [
  closed,
  linksLeftOut,
  linksOutside,
  otherFailure,
  passing,
  root,
];

/**
 * A gate that fails each row whose rule says so for the keys imported, for
 * one reason or several.
 */
function standInGate(
  rules: Record<
    string,
    (keys: ReadonlySet<string>) => string | string[] | undefined
  >,
) {
  const seen: string[][] = [];
  const pass: GatePass = (importKeys) => {
    seen.push([...importKeys]);
    const keys = new Set(importKeys);
    return Promise.resolve({
      failures: Object.entries(rules).flatMap(([externalKey, rule]) =>
        [keys.has(externalKey) ? (rule(keys) ?? []) : []]
          .flat()
          .map((reason) => ({ externalKey, reason })),
      ),
    });
  };
  return { pass, seen };
}

const broken = (key: string) => `Broken structure or reference: ${key}.`;

describe('the retained omissions derivation', () => {
  it('leaves out each retained row failing as a broken reference, to a fixpoint, and never a closure row or another failure', async () => {
    const { pass, seen } = standInGate({
      [linksOutside]: () => broken('pf1/NotImported'),
      // Links linksOutside: it fails once that row is left out.
      [linksLeftOut]: (keys) =>
        keys.has(linksOutside) ? undefined : broken(linksOutside),
      [otherFailure]: () => 'Unknown casting ability code: X.',
      // A closure row failing from the first pass stays a failure.
      [root]: () => broken('pf1/Elsewhere'),
    });
    const { omissions, passes } = await deriveRetainedOmissions({
      scope,
      pass,
    });
    expect(omissions).toEqual([
      {
        key: linksLeftOut,
        name: 'Row LinksLeftOut',
        reason: broken(linksOutside),
        retainedBy: [closed, root],
      },
      {
        key: linksOutside,
        name: 'Row LinksOutside',
        reason: broken('pf1/NotImported'),
        retainedBy: [root],
      },
    ]);
    expect(passes).toBe(3);
    expect(seen).toEqual([
      importKeys,
      [closed, linksLeftOut, otherFailure, passing, root],
      [closed, otherFailure, passing, root],
    ]);
  });

  it('leaves nothing out when no retained row fails', async () => {
    const { pass, seen } = standInGate({ [root]: () => broken('pf1/X') });
    expect(await deriveRetainedOmissions({ scope, pass })).toEqual({
      omissions: [],
      remaining: [{ key: root, reasons: [broken('pf1/X')] }],
      passes: 1,
    });
    expect(seen).toHaveLength(1);
  });

  it('keeps every reason of a row: left out only when each is a broken reference, a failure with another beside', async () => {
    const refusal = 'Refused rule-value record: no such value.';
    const { pass } = standInGate({
      [linksOutside]: () => [broken('pf1/NotImported'), broken('pf1/Other')],
      [otherFailure]: () => [broken('pf1/NotImported'), refusal],
      // A reason the first pass gave and a later one no longer gives.
      [root]: (keys) =>
        keys.has(linksOutside)
          ? [broken('pf1/Elsewhere'), 'Unknown casting ability code: X.']
          : broken('pf1/Elsewhere'),
    });
    expect(await deriveRetainedOmissions({ scope, pass })).toEqual({
      omissions: [
        {
          key: linksOutside,
          name: 'Row LinksOutside',
          reason: `${broken('pf1/NotImported')} ${broken('pf1/Other')}`,
          retainedBy: [root],
        },
      ],
      remaining: [
        { key: otherFailure, reasons: [broken('pf1/NotImported'), refusal] },
        { key: root, reasons: [broken('pf1/Elsewhere')] },
      ],
      passes: 2,
    });
  });
});

// The derivation does not follow renamed rows: a failure under a release
// key that is not a manifest row of the import set refuses it.
describe("the derivation's renamed rows", () => {
  it('refuses a remapped retained row failing under its release key, and nothing is written', async () => {
    const pass: GatePass = () =>
      Promise.resolve({
        failures: [
          { externalKey: 'pf1/Renamed', reason: broken('pf1/NotImported') },
        ],
      });
    const message =
      'The gate failed pf1/Renamed, which is not a manifest row of the import set: the derivation does not follow renamed rows.';
    await expect(deriveRetainedOmissions({ scope, pass })).rejects.toThrow(
      message,
    );
    const directory = await mkdtemp(join(tmpdir(), 'retained-omissions-'));
    try {
      const path = join(directory, 'list.json');
      await expect(
        runRetainedOmissions({
          write: true,
          build: async () => {
            const derived = await deriveRetainedOmissions({ scope, pass });
            return {
              list: { ...list, omissions: derived.omissions },
              remaining: [],
              passes: derived.passes,
            };
          },
          refusals: () => Promise.resolve([]),
          path,
          print: () => undefined,
        }),
      ).rejects.toThrow(message);
      await expect(readFile(path, 'utf8')).rejects.toThrow('ENOENT');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('refuses a failure under the target of a reviewed remap, a row of the import set, naming its origin, and nothing is written', async () => {
    // pf1/LinksOutside is renamed to pf1/Closed, a closure row of the
    // import set: a failure under pf1/Closed may be either row's.
    const remaps = [{ from: linksOutside, to: closed }];
    const pass: GatePass = (importKeys) =>
      Promise.resolve({
        failures: importKeys.includes(linksOutside)
          ? [{ externalKey: closed, reason: broken('pf1/NotImported') }]
          : [],
      });
    const message =
      'The gate failed pf1/Closed, the target of the reviewed remaps from pf1/LinksOutside: the derivation does not follow renamed rows.';
    await expect(
      deriveRetainedOmissions({ scope, pass, remaps }),
    ).rejects.toThrow(message);
    const directory = await mkdtemp(join(tmpdir(), 'retained-omissions-'));
    try {
      const path = join(directory, 'list.json');
      await expect(
        runRetainedOmissions({
          write: true,
          build: async () => {
            const derived = await deriveRetainedOmissions({
              scope,
              pass,
              remaps,
            });
            return {
              list: { ...list, omissions: derived.omissions },
              remaining: [],
              passes: derived.passes,
            };
          },
          refusals: () => Promise.resolve([]),
          path,
          print: () => undefined,
        }),
      ).rejects.toThrow(message);
      await expect(readFile(path, 'utf8')).rejects.toThrow('ENOENT');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('refuses a failure under a target two reviewed remaps share, naming both origins, sorted', async () => {
    const { pass } = standInGate({
      [passing]: () => broken('pf1/Elsewhere'),
    });
    await expect(
      deriveRetainedOmissions({
        scope,
        pass,
        remaps: [
          { from: otherFailure, to: passing },
          { from: linksLeftOut, to: passing },
        ],
      }),
    ).rejects.toThrow(
      'The gate failed pf1/Passing, the target of the reviewed remaps from pf1/LinksLeftOut, pf1/OtherFailure: the derivation does not follow renamed rows.',
    );
  });

  it('refuses a failure under a remap target whose only origin is not imported, naming that origin', async () => {
    const { pass } = standInGate({
      [passing]: () => broken('pf1/Elsewhere'),
    });
    await expect(
      deriveRetainedOmissions({
        scope,
        pass,
        remaps: [{ from: 'pf1/NotImported', to: passing }],
      }),
    ).rejects.toThrow(
      'The gate failed pf1/Passing, the target of the reviewed remaps from pf1/NotImported: the derivation does not follow renamed rows.',
    );
  });
});

// A row the scope's rule refuses refuses the derivation when a pass gives it
// a reason the first did not, naming each added reason and every row left
// out in the pass before.
describe('what refuses the derivation', () => {
  it('a closure row failing only after an omission: one added reason', async () => {
    const { pass } = standInGate({
      [linksOutside]: () => broken('pf1/NotImported'),
      [closed]: (keys) =>
        keys.has(linksOutside) ? undefined : broken(linksOutside),
    });
    await expect(deriveRetainedOmissions({ scope, pass })).rejects.toThrow(
      'Leaving out pf1/LinksOutside fails the closure row pf1/Closed, which is never left out, for a reason the first pass did not give: Broken structure or reference: pf1/LinksOutside.',
    );
  });

  it('a closure row that already failed and gains two reasons, both named', async () => {
    const { pass } = standInGate({
      [linksOutside]: () => broken('pf1/NotImported'),
      [root]: (keys) =>
        keys.has(linksOutside)
          ? broken('pf1/Elsewhere')
          : [
              broken('pf1/Elsewhere'),
              broken(linksOutside),
              'Invalid attribution owner: not the race that grants this reviewed ability score trait.',
            ],
    });
    await expect(deriveRetainedOmissions({ scope, pass })).rejects.toThrow(
      'Leaving out pf1/LinksOutside fails the closure row pf1/Root, which is never left out, for reasons the first pass did not give: Broken structure or reference: pf1/LinksOutside. Invalid attribution owner: not the race that grants this reviewed ability score trait.',
    );
  });

  it('every row left out in the pass before, sorted, whatever the reason names', async () => {
    const { pass } = standInGate({
      [passing]: () => broken('pf1/NotImported'),
      [linksLeftOut]: () => broken('pf1/NotImported'),
      [closed]: (keys) =>
        keys.has(linksLeftOut)
          ? undefined
          : 'Invalid attribution owner: not the reviewed schedule feature this increment is a row of.',
    });
    await expect(deriveRetainedOmissions({ scope, pass })).rejects.toThrow(
      'Leaving out pf1/LinksLeftOut, pf1/Passing fails the closure row pf1/Closed, which is never left out, for a reason the first pass did not give: Invalid attribution owner: not the reviewed schedule feature this increment is a row of.',
    );
  });

  it('an eligible retained row that also fails for another reason stays imported and is reported with both reasons, though it gains a broken reference', async () => {
    const casting = 'Unknown casting ability code: X.';
    const { pass } = standInGate({
      [linksOutside]: () => broken('pf1/NotImported'),
      [otherFailure]: (keys) =>
        keys.has(linksOutside) ? casting : [casting, broken(linksOutside)],
    });
    expect(await deriveRetainedOmissions({ scope, pass })).toEqual({
      omissions: [
        {
          key: linksOutside,
          name: 'Row LinksOutside',
          reason: broken('pf1/NotImported'),
          retainedBy: [root],
        },
      ],
      remaining: [
        { key: otherFailure, reasons: [broken(linksOutside), casting] },
      ],
      passes: 2,
    });
  });
});

// The scope's rule decides what the derivation may leave out
// (`retainedOmissionEligibility`), not closure membership alone.
describe("the derivation's eligibility", () => {
  const [source, target, required] = [
    'pf1/Source',
    'pf1/Target',
    'pf1/Required',
  ];
  const probe = {
    manifest: {
      rows: [
        row(root, 'required'),
        row(source, 'optional'),
        row(target, 'optional'),
        row(required, 'required'),
      ],
      edges: [
        citation(root, source),
        citation(root, target),
        { from: source, to: target, kind: 'requirement' as const },
        citation(root, required),
      ],
    },
    closure: [root],
  };

  it('leaves out no cited row a requirement edge reaches from a row that stays, and names it as a remaining failure', async () => {
    const { pass } = standInGate({
      [source]: () => 'Unknown casting ability code: X.',
      [target]: () => broken('pf1/NotImported'),
    });
    expect(await deriveRetainedOmissions({ scope: probe, pass })).toEqual({
      omissions: [],
      remaining: [
        { key: source, reasons: ['Unknown casting ability code: X.'] },
        { key: target, reasons: [broken('pf1/NotImported')] },
      ],
      passes: 1,
    });
  });

  it('leaves out no required row reached only by citation', async () => {
    const { pass } = standInGate({
      [required]: () => broken('pf1/NotImported'),
    });
    expect(await deriveRetainedOmissions({ scope: probe, pass })).toEqual({
      omissions: [],
      remaining: [{ key: required, reasons: [broken('pf1/NotImported')] }],
      passes: 1,
    });
  });
});

const list: RetainedOmissions = {
  version: 1,
  scopeVersion: 'campaign-mvp-v1',
  binding: {
    launchScopeIdentity: 'sha256:identity',
    upstream: [{ repository: 'pf1', commit: 'abc' }],
  },
  omissions: [
    {
      key: linksLeftOut,
      name: 'Row LinksLeftOut',
      reason: broken(linksOutside),
      retainedBy: [root],
    },
    {
      key: linksOutside,
      name: 'Row LinksOutside',
      reason: broken('pf1/NotImported'),
      retainedBy: [root],
    },
  ],
};
const [first, second] = list.omissions as [
  RetainedOmissions['omissions'][number],
  RetainedOmissions['omissions'][number],
];

describe('the retained omissions check', () => {
  it('names each difference by its key: a missing, a stale and a changed entry, and the binding', () => {
    expect(retainedOmissionsDifferences(list, list)).toEqual([]);
    expect(
      retainedOmissionsDifferences({ ...list, omissions: [second] }, list),
    ).toEqual([
      `missing ${linksLeftOut}: the gate leaves it out (${broken(linksOutside)})`,
    ]);
    const passingEntry = { ...first, key: passing, name: 'Row Passing' };
    expect(
      retainedOmissionsDifferences(
        { ...list, omissions: [first, second, passingEntry] },
        list,
      ),
    ).toEqual([
      `stale ${passing}: the derivation no longer leaves it out (listed for ${broken(linksOutside)})`,
    ]);
    expect(
      retainedOmissionsDifferences(
        { ...list, omissions: [{ ...first, reason: broken('pf1/Y') }, second] },
        list,
      ),
    ).toEqual([
      `changed ${linksLeftOut}: reason "${broken('pf1/Y')}" is now "${broken(linksOutside)}".`,
    ]);
    expect(
      retainedOmissionsDifferences(
        {
          ...list,
          binding: { ...list.binding, launchScopeIdentity: 'sha256:other' },
        },
        list,
      ),
    ).toEqual([
      `binding: committed ${JSON.stringify({ ...list.binding, launchScopeIdentity: 'sha256:other' })}, derived ${JSON.stringify(list.binding)}.`,
    ]);
  });

  it('writes the derived list, passes its check, and fails a mutated or missing list naming the key', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'retained-omissions-'));
    try {
      const path = join(directory, 'list.json');
      const build = () => Promise.resolve({ list, remaining: [], passes: 2 });
      const refusals = () => Promise.resolve([]);
      const printed: string[] = [];
      const print = (text: string) => printed.push(text);
      await expect(
        runRetainedOmissions({ write: false, build, refusals, path, print }),
      ).rejects.toThrow(`${path} is missing`);
      await runRetainedOmissions({ write: true, build, refusals, path, print });
      expect(await readFile(path, 'utf8')).toBe(
        serializeRetainedOmissions(list),
      );
      await runRetainedOmissions({
        write: false,
        build,
        refusals,
        path,
        print,
      });
      expect(JSON.parse(printed.at(-1) ?? '')).toEqual({
        version: 'campaign-mvp-v1',
        identity: 'sha256:identity',
        omitted: 2,
        remaining: [],
        passes: 2,
      });
      await writeFile(
        path,
        serializeRetainedOmissions({ ...list, omissions: [second] }),
      );
      await expect(
        runRetainedOmissions({ write: false, build, refusals, path, print }),
      ).rejects.toThrow(`- missing ${linksLeftOut}`);
      await writeFile(
        path,
        serializeRetainedOmissions(list).replace('\n}\n', '}\n'),
      );
      await expect(
        runRetainedOmissions({ write: false, build, refusals, path, print }),
      ).rejects.toThrow('the committed bytes are not canonical');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("refuses, before writing or passing, a list the scope's rule refuses, naming the key and the finding", async () => {
    const committed: RetainedOmissions = JSON.parse(
      await readFile(retainedOmissionsPath('campaign-mvp-v1'), 'utf8'),
    );
    const { closure, manifest } = await readReleaseScope({
      version: 'campaign-mvp-v1',
    });
    const closed = new Set(closure);
    // A required upstream row of the closure.
    const inClosure =
      manifest.rows.find(
        ({ key, requirement }) =>
          requirement === 'required' &&
          closed.has(key) &&
          key.startsWith('pf1/'),
      )?.key ?? '';
    const handMade: RetainedOmissions = {
      ...committed,
      omissions: [
        ...committed.omissions,
        { ...committed.omissions[0]!, key: inClosure, name: inClosure },
      ],
    };
    const directory = await mkdtemp(join(tmpdir(), 'retained-omissions-'));
    try {
      const path = join(directory, 'list.json');
      await writeFile(path, serializeRetainedOmissions(handMade));
      for (const write of [false, true])
        await expect(
          runRetainedOmissions({
            write,
            build: () =>
              Promise.resolve({
                list: handMade,
                remaining: [],
                passes: 2,
              }),
            path,
            print: () => undefined,
          }),
        ).rejects.toThrow(
          `The scope refuses the retained omissions:\n- omission-in-closure ${inClosure}: A listed retained omission is in the closure.\n- omission-required ${inClosure}: A listed retained omission is not optional.`,
        );
      expect(await readFile(path, 'utf8')).toBe(
        serializeRetainedOmissions(handMade),
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 60_000);

  it('prints each remaining row with all its reasons, in --write and --check', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'retained-omissions-'));
    try {
      const path = join(directory, 'list.json');
      const printed: string[] = [];
      const build = () =>
        Promise.resolve({
          list,
          remaining: [
            {
              key: otherFailure,
              reasons: [
                broken(linksOutside),
                'Unknown casting ability code: X.',
              ],
            },
          ],
          passes: 2,
        });
      for (const write of [true, false])
        await runRetainedOmissions({
          write,
          build,
          refusals: () => Promise.resolve([]),
          path,
          print: (text) => printed.push(text),
        });
      const text = `{
  "version": "campaign-mvp-v1",
  "identity": "sha256:identity",
  "omitted": 2,
  "remaining": [
    {
      "key": "pf1/OtherFailure",
      "reasons": [
        "Broken structure or reference: pf1/LinksOutside.",
        "Unknown casting ability code: X."
      ]
    }
  ],
  "passes": 2
}
`;
      expect(printed).toEqual([text, text]);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
