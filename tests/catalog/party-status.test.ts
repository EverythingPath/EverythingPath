// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  assessCatalogAdmission,
  computeFingerprint,
} from '../../scripts/catalog/admission';
import { classifyGate } from '../../scripts/catalog/launch-verification';
import type { PreviewEntry } from '../../scripts/catalog/map';
import {
  parsePartyBuilds,
  readPartyBuilds,
  type PartyBuilds,
} from '../../scripts/catalog/party/party-builds';
import {
  readPartyExceptions,
  type PartyException,
} from '../../scripts/catalog/party/party-exceptions';
import {
  qualifyPartyScope,
  type PartyBuildState,
} from '../../scripts/catalog/party/party-qualification';
import {
  buildPartyScope,
  decodePartyScope,
  partyScopePath,
  type PartyCatalogEntry,
  type PartyScope,
} from '../../scripts/catalog/party/party-scope';
import {
  holdReasons,
  partyStatus,
  partyStatusLines,
  type PartyGate,
  type PartyStatus,
} from '../../scripts/catalog/party/party-status';

const entry = (
  [externalKey, name, kind]: [string, string, string],
  refs: string[] = [],
) =>
  ({
    externalKey,
    name,
    description: '',
    detail: { kind, features: refs.map((key) => ({ externalKey: key })) },
  }) as unknown as PartyCatalogEntry;

const builds = parsePartyBuilds({
  schemaVersion: 1,
  scopeVersion: 'campaign-party-v1',
  note: 'Fixture.',
  characters: [
    {
      id: '1',
      kind: 'character',
      race: { kind: 'open', note: 'The sheet writes no race.' },
      levels: {
        kind: 'written',
        build: {
          now: [{ class: 'Witch', level: 6 }],
          next: { kind: 'known', classes: [{ class: 'Witch', level: 7 }] },
        },
      },
      keys: {
        classes: [{ kind: 'matched', key: 'pf1/witch', name: 'Witch' }],
        spells: [{ kind: 'matched', key: 'pf1/bleed', name: 'Bleed' }],
      },
    },
    {
      id: '2',
      kind: 'character',
      race: { kind: 'matched', key: 'pf1/human', name: 'Human' },
      levels: {
        kind: 'written',
        build: {
          now: [{ class: 'Fighter', level: 3 }],
          next: { kind: 'known', classes: [{ class: 'Fighter', level: 4 }] },
        },
      },
      keys: {
        classes: [{ kind: 'matched', key: 'pf1/fighter', name: 'Fighter' }],
        equipment: [
          { kind: 'matched', key: 'pf1/acid', name: 'Acid' },
          { kind: 'matched', key: 'pf1/bow', name: 'Longbow' },
        ],
        feats: [
          { kind: 'unmatched', name: 'Lethal Stance', note: 'No record.' },
        ],
      },
    },
    {
      id: '3',
      kind: 'character',
      race: { kind: 'matched', key: 'pf1/human', name: 'Human' },
      levels: {
        kind: 'written',
        build: {
          now: [{ class: 'Fighter', level: 3 }],
          next: { kind: 'known', classes: [{ class: 'Fighter', level: 4 }] },
        },
      },
      keys: {
        classes: [{ kind: 'matched', key: 'pf1/fighter', name: 'Fighter' }],
      },
    },
  ],
});
const scope = buildPartyScope({
  builds,
  buildsBytes: '{}',
  catalog: {
    upstream: [],
    entries: [
      entry(['pf1/witch', 'Witch', 'class'], ['pf1/grand-hex', 'pf1/bleed']),
      entry(['pf1/grand-hex', 'Grand Hex', 'classFeature']),
      entry(['pf1/bleed', 'Bleed', 'spell']),
      entry(['pf1/human', 'Human', 'race']),
      entry(['pf1/fighter', 'Fighter', 'class'], ['pf1/training']),
      entry(
        ['pf1/training', 'Weapon Training', 'classFeature'],
        ['pf1/training-2'],
      ),
      entry(['pf1/training-2', 'Weapon Training 2', 'classFeature']),
      entry(['pf1/acid', 'Acid', 'item']),
      entry(['pf1/bow', 'Longbow', 'item']),
    ],
  },
});
const scripted =
  'Held under #227: scripted match held: no PCGen match or stored assessment; only its class association names a book: Witch (PZO1115).';
const admittedRow = (externalKey: string) => ({
  externalKey,
  reason: 'Admitted.',
});
const gate: PartyGate = {
  admitted: [
    'pf1/bleed',
    'pf1/human',
    'pf1/bow',
    'pf1/fighter',
    'pf1/training',
    'pf1/training-2',
  ].map(admittedRow),
  held: [
    { externalKey: 'pf1/grand-hex', reason: scripted },
    {
      externalKey: 'pf1/acid',
      reason:
        'Held under #227: declared book PZO1110, PZO9445 lacks reviewed notices: PZO9445.',
    },
  ],
  dependentOmissions: [
    { externalKey: 'pf1/witch', reason: 'Dependent omission: pf1/grand-hex.' },
  ],
  retainedExceptions: [],
  failures: [],
};
const labels = new Map([
  ['pf1/bleed', 'verified' as const],
  ['pf1/human', 'unverified' as const],
]);

describe('the party status', () => {
  const status = partyStatus({
    builds,
    scope,
    gate,
    labels,
    remaps: [],
    exceptions: [],
  });

  it('counts each character’s rows by the gate’s result and its unmatched entries and open race', () => {
    expect(
      status.characters.map(
        ({
          id,
          needed,
          admitted,
          held,
          omitted,
          failed,
          unmatched,
          verified,
          unverified,
        }) => ({
          id,
          needed,
          admitted,
          held,
          omitted,
          failed,
          unmatched,
          verified,
          unverified,
        }),
      ),
    ).toEqual([
      {
        id: '1',
        needed: 4,
        admitted: 1,
        held: 1,
        omitted: 1,
        failed: 0,
        unmatched: 1,
        verified: 1,
        unverified: 0,
      },
      {
        id: '2',
        needed: 7,
        admitted: 5,
        held: 1,
        omitted: 0,
        failed: 0,
        unmatched: 1,
        verified: 0,
        unverified: 5,
      },
      {
        id: '3',
        needed: 4,
        admitted: 4,
        held: 0,
        omitted: 0,
        failed: 0,
        unmatched: 0,
        verified: 0,
        unverified: 4,
      },
    ]);
    expect(status.total).toMatchObject({
      needed: 11,
      admitted: 6,
      held: 2,
      omitted: 1,
      unmatched: 2,
    });
  });

  it('never counts a held row as admitted, even when the gate lists it twice', () => {
    const twice = partyStatus({
      builds,
      scope,
      gate: {
        ...gate,
        admitted: [...gate.admitted, admittedRow('pf1/acid')],
      },
      labels,
      remaps: [],
      exceptions: [],
    });
    expect(twice.total).toMatchObject({ admitted: 6, held: 2 });
    // A scope row the gate says nothing of is not admitted either.
    const silent = partyStatus({
      builds,
      scope,
      gate: { ...gate, admitted: gate.admitted.slice(1) },
      labels,
      remaps: [],
      exceptions: [],
    });
    expect(silent.total).toMatchObject({ admitted: 5, absent: 1 });
    expect(silent.characters[0]?.ready).toBe(false);
  });

  it('groups held rows by reason with the notice code or record that would clear them', () => {
    expect(status.total.heldBy).toEqual([
      {
        reason: '#227 scripted match held',
        rows: 1,
        clearedBy:
          'a stored assessment or a reviewed #227 exception for each: Grand Hex',
      },
      { reason: 'notice not reviewed', rows: 1, clearedBy: 'notice PZO9445' },
    ]);
  });

  it('names the omitted classes and what they are omitted on', () => {
    expect(status.omitted).toEqual([
      {
        key: 'pf1/witch',
        kind: 'class',
        name: 'Witch',
        characters: ['1'],
        state: 'omitted',
        on: [
          'Grand Hex is held (#227 scripted match held: needs a stored assessment or a reviewed #227 exception)',
        ],
      },
    ]);
  });

  it('says per character whether it is ready, or the first thing that stops it', () => {
    expect(
      status.characters.map(({ id, firstStop }) => [id, firstStop]),
    ).toEqual([
      ['1', 'race not written (The sheet writes no race.)'],
      ['2', 'Lethal Stance has no catalog entry (No record.)'],
      ['3', null],
    ]);
    const lines = partyStatusLines(status);
    expect(lines.slice(-4)).toEqual([
      'Ready (every row admitted or excepted):',
      '  1: not ready: race not written (The sheet writes no race.)',
      '  2: not ready: Lethal Stance has no catalog entry (No record.)',
      '  3: ready',
    ]);
  });
});

const exception = (
  subject: PartyException['subject'],
  reason = `${subject.kind === 'key' ? subject.key : subject.name} is entered by hand.`,
): PartyException => ({
  subject,
  reason,
  decidedBy: 'orchestrator',
  decidedOn: '2026-11-12',
});
const lethalStance = exception({ kind: 'unmatched', name: 'Lethal Stance' });
const acid = exception({ kind: 'key', key: 'pf1/acid' });
const withExceptions = (exceptions: PartyException[]) =>
  partyStatus({ builds, scope, gate, labels, remaps: [], exceptions });
/** The fixture's counts with no exception: the total, then characters 1 to 3. */
const withoutExceptions = [
  {
    admitted: 6,
    held: 2,
    omitted: 1,
    failed: 0,
    retained: 0,
    absent: 0,
    unmatched: 2,
    excepted: 0,
  },
  {
    admitted: 1,
    held: 1,
    omitted: 1,
    failed: 0,
    retained: 0,
    absent: 0,
    unmatched: 1,
    excepted: 0,
  },
  {
    admitted: 5,
    held: 1,
    omitted: 0,
    failed: 0,
    retained: 0,
    absent: 0,
    unmatched: 1,
    excepted: 0,
  },
  {
    admitted: 4,
    held: 0,
    omitted: 0,
    failed: 0,
    retained: 0,
    absent: 0,
    unmatched: 0,
    excepted: 0,
  },
];
const countsOf = (report: ReturnType<typeof partyStatus>) =>
  [report.total, ...report.characters].map(
    ({
      admitted,
      held,
      omitted,
      failed,
      retained,
      absent,
      unmatched,
      excepted,
    }) => ({
      admitted,
      held,
      omitted,
      failed,
      retained,
      absent,
      unmatched,
      excepted,
    }),
  );

describe('the party status reads the recorded exceptions', () => {
  it('counts an excepted unmatched name as excepted, lists it, and it no longer stops its character', () => {
    const report = withExceptions([lethalStance]);
    expect(report.characters[1]).toMatchObject({
      id: '2',
      needed: 7,
      unmatched: 0,
      excepted: 1,
      ready: false,
      firstStop: 'Acid is held (notice not reviewed: notice PZO9445)',
    });
    expect(report.total).toMatchObject({
      needed: 11,
      unmatched: 1,
      excepted: 1,
    });
    expect(report.excepted).toEqual([
      {
        kind: 'gap',
        group: 'feats',
        subject: 'unmatched Lethal Stance',
        name: 'Lethal Stance',
        reason: 'Lethal Stance is entered by hand.',
        characters: ['2'],
      },
    ]);
    expect(report.stale).toEqual([]);
    const lines = partyStatusLines(report);
    expect(lines.slice(0, 5)).toEqual([
      'Total (each row once): 11 needed, 6 admitted (1 verified, 5 unverified), 2 held, 1 omitted, 0 failed, 1 unmatched, 1 excepted',
      '  held, #227 scripted match held: 1; cleared by a stored assessment or a reviewed #227 exception for each: Grand Hex',
      '  held, notice not reviewed: 1; cleared by notice PZO9445',
      '  excepted, Lethal Stance: Lethal Stance is entered by hand.',
      'Stale exceptions (they cover nothing): none',
    ]);
    expect(lines).toContain(
      '  2: 7 needed, 5 admitted (0 verified, 5 unverified), 1 held, 0 omitted, 0 failed, 0 unmatched, 1 excepted',
    );
    expect(lines).toContain(
      '  2: not ready: Acid is held (notice not reviewed: notice PZO9445)',
    );
  });

  it('never excepts an open race, and calls an exception naming one stale', () => {
    const report = withExceptions([
      exception({ kind: 'unmatched', name: 'race not written' }),
    ]);
    expect(report.characters[0]).toMatchObject({
      id: '1',
      unmatched: 1,
      excepted: 0,
      ready: false,
      firstStop: 'race not written (The sheet writes no race.)',
    });
    expect(report.excepted).toEqual([]);
    expect(report.stale).toEqual([
      {
        code: 'exception-stale',
        key: 'unmatched race not written',
        reason:
          "No character's builds leave race not written unmatched; remove its exception.",
      },
    ]);
  });

  it('counts a held row a key exception covers as excepted, and a character with nothing else open is ready', () => {
    const report = withExceptions([acid, lethalStance]);
    expect(report.characters[1]).toMatchObject({
      id: '2',
      admitted: 5,
      held: 0,
      unmatched: 0,
      excepted: 2,
      heldBy: [],
      ready: true,
      firstStop: null,
    });
    expect(report.total).toMatchObject({ held: 1, excepted: 2 });
    expect(report.excepted.map(({ subject }) => subject)).toEqual([
      'key pf1/acid',
      'unmatched Lethal Stance',
    ]);
    const lines = partyStatusLines(report);
    expect(lines).toContain(
      '  excepted, Acid (pf1/acid): pf1/acid is entered by hand.',
    );
    expect(lines).toContain('  2: ready');
    expect(lines).toContain('Ready (every row admitted or excepted):');
  });

  it('counts a row the gate admits as admitted whatever an exception says, and calls the exception stale', () => {
    const report = withExceptions([exception({ kind: 'key', key: 'pf1/bow' })]);
    expect(countsOf(report)).toEqual(withoutExceptions);
    expect(report.excepted).toEqual([]);
    expect(report.stale).toEqual([
      {
        code: 'exception-stale',
        key: 'key pf1/bow',
        reason: 'The gate admits pf1/bow; remove its exception.',
      },
    ]);
    expect(partyStatusLines(report).slice(3, 5)).toEqual([
      'Stale exceptions (they cover nothing):',
      '  key pf1/bow: The gate admits pf1/bow; remove its exception.',
    ]);
  });

  it('counts nothing for an unmatched exception whose name the builds match, and calls it stale', () => {
    const report = withExceptions([
      exception({ kind: 'unmatched', name: 'Longbow' }),
    ]);
    expect(countsOf(report)).toEqual(withoutExceptions);
    expect(report.excepted).toEqual([]);
    expect(report.stale).toEqual([
      {
        code: 'exception-stale',
        key: 'unmatched Longbow',
        reason:
          "No character's builds leave Longbow unmatched; remove its exception.",
      },
    ]);
  });

  it('changes no count for a form exception', () => {
    const report = withExceptions([
      exception({ kind: 'form', name: 'Spell-in-item consumables' }),
    ]);
    expect(countsOf(report)).toEqual(withoutExceptions);
    expect(report.excepted).toEqual([]);
    expect(report.stale).toEqual([]);
  });

  it('carries the excepted count in total and per character, the excepted list and the stale list in --json', () => {
    const json = JSON.parse(
      JSON.stringify(
        withExceptions([
          acid,
          lethalStance,
          exception({ kind: 'key', key: 'pf1/nowhere' }),
        ]),
      ),
    ) as {
      total: { excepted: number };
      characters: { id: string; excepted: number }[];
      excepted: unknown[];
      stale: unknown[];
    };
    expect(Object.keys(json)).toEqual([
      'scopeVersion',
      'total',
      'characters',
      'omitted',
      'excepted',
      'stale',
    ]);
    expect(json.total.excepted).toBe(2);
    expect(json.characters.map(({ id, excepted }) => [id, excepted])).toEqual([
      ['1', 0],
      ['2', 2],
      ['3', 0],
    ]);
    expect(json.excepted[0]).toEqual({
      kind: 'row',
      key: 'pf1/acid',
      subject: 'key pf1/acid',
      name: 'Acid',
      reason: 'pf1/acid is entered by hand.',
      characters: ['2'],
    });
    expect(json.stale).toEqual([
      {
        code: 'exception-stale',
        key: 'key pf1/nowhere',
        reason: 'pf1/nowhere is no row of campaign-party-v1.',
      },
    ]);
  });
});

/** A written level line for a fixture character. */
const fighterLevels = {
  kind: 'written' as const,
  build: {
    now: [{ class: 'Fighter', level: 3 }],
    next: {
      kind: 'known' as const,
      classes: [{ class: 'Fighter', level: 4 }],
    },
  },
};
/** A matched builds entry: a feat or the class reference. */
const matchedEntry = (key: string, name: string) => ({
  kind: 'matched' as const,
  key: `pf1/${key}`,
  name,
});
const sharedFeat = {
  kind: 'unmatched' as const,
  name: 'Shared Feat',
  note: 'No record.',
};
/**
 * The parity fixture: a row in each gate state, two rows an applied remap
 * renames (to an admitted and to a held release key), an admitted row
 * qualification may read without reviewed notices, a name two characters
 * leave unmatched, one only character 2 leaves, and an open race.
 */
const parityBuilds = parsePartyBuilds({
  schemaVersion: 1,
  scopeVersion: 'campaign-party-v1',
  note: 'Fixture.',
  characters: [
    {
      id: '1',
      kind: 'character',
      race: { kind: 'open', note: 'The sheet writes no race.' },
      levels: fighterLevels,
      keys: {
        classes: [matchedEntry('fighter', 'Fighter')],
        feats: [
          matchedEntry('admitted', 'Admitted Feat'),
          matchedEntry('held', 'Held Feat'),
          matchedEntry('renamed-a', 'Renamed Admitted'),
          sharedFeat,
        ],
      },
    },
    {
      id: '2',
      kind: 'character',
      race: { kind: 'matched', key: 'pf1/human', name: 'Human' },
      levels: fighterLevels,
      keys: {
        classes: [matchedEntry('fighter', 'Fighter')],
        feats: [
          matchedEntry('omitted', 'Omitted Feat'),
          matchedEntry('failed', 'Failed Feat'),
          matchedEntry('absent', 'Absent Feat'),
          matchedEntry('renamed-h', 'Renamed Held'),
          matchedEntry('unnoticed', 'Unnoticed Feat'),
          matchedEntry('retained', 'Retained Feat'),
          sharedFeat,
        ],
        traits: [{ kind: 'unmatched', name: 'Lone Trait', note: 'No record.' }],
      },
    },
  ],
});
const parityCatalog = {
  upstream: [],
  entries: [
    entry(['pf1/fighter', 'Fighter', 'class']),
    entry(['pf1/human', 'Human', 'race']),
    ...(
      [
        ['admitted', 'Admitted Feat'],
        ['held', 'Held Feat'],
        ['renamed-a', 'Renamed Admitted'],
        ['omitted', 'Omitted Feat'],
        ['failed', 'Failed Feat'],
        ['absent', 'Absent Feat'],
        ['renamed-h', 'Renamed Held'],
        ['unnoticed', 'Unnoticed Feat'],
        ['retained', 'Retained Feat'],
      ] as const
    ).map(([key, name]) => entry([`pf1/${key}`, name, 'feat'])),
  ],
};
const parityScope = buildPartyScope({
  builds: parityBuilds,
  buildsBytes: '{}',
  catalog: parityCatalog,
});
/**
 * The gate's result at release keys; pf1/absent has none, and pf1/retained
 * is admitted and retained, as a revised definition is beside a retained use
 * of its prior one, so `classifyGate` classes it retained.
 */
const parityGate: PartyGate = {
  admitted: [
    'fighter',
    'human',
    'admitted',
    'new-a',
    'unnoticed',
    'retained',
  ].map((key) => admittedRow(`pf1/${key}`)),
  retainedExceptions: [
    { externalKey: 'pf1/retained', reason: 'Existing copy preserved.' },
  ],
  held: ['held', 'new-h'].map((key) => ({
    externalKey: `pf1/${key}`,
    reason: 'Held for review.',
  })),
  dependentOmissions: [
    { externalKey: 'pf1/omitted', reason: 'Dependent omission.' },
  ],
  failures: [{ externalKey: 'pf1/failed', reason: 'Broken reference.' }],
};
const parityRemaps = [
  { from: 'pf1/renamed-a', to: 'pf1/new-a' },
  { from: 'pf1/renamed-h', to: 'pf1/new-h' },
];
/** The scope rows whose release key the parity gate admits. */
const parityAdmitted = new Set(
  ['fighter', 'human', 'admitted', 'renamed-a', 'unnoticed'].map(
    (key) => `pf1/${key}`,
  ),
);
const keyException = (name: string) =>
  exception({ kind: 'key', key: `pf1/${name}` });
const unmatchedException = (name: string) =>
  exception({ kind: 'unmatched', name });
const formException = exception({
  kind: 'form',
  name: 'Spell-in-item consumables',
});
const everyKind = [
  formException,
  ...[
    'absent',
    'admitted',
    'failed',
    'held',
    'nowhere',
    'omitted',
    'renamed-a',
    'renamed-h',
    'retained',
    'unnoticed',
  ].map(keyException),
  ...['Admitted Feat', 'Lone Trait', 'race not written', 'Shared Feat'].map(
    unmatchedException,
  ),
];

type Stage = 'built' | 'refused' | 'inputs-refused';
/**
 * The gate as qualification reads it, at the stage the case asks for: its
 * classes from `classifyGate`, as the release build's view takes them; the
 * applied remaps; the admitted rows without reviewed notices the case names.
 */
function qualificationBuild(
  gate: PartyGate,
  {
    stage,
    remaps = [],
    unreviewed = [],
    imported = [],
  }: {
    stage: Stage;
    remaps?: readonly { from: string; to: string }[];
    unreviewed?: readonly string[];
    imported?: readonly string[];
  },
): PartyBuildState {
  if (stage === 'inputs-refused')
    return { stage, reason: 'The release inputs were refused.' };
  const classes = classifyGate(gate);
  const view = {
    classes,
    missingNotices: new Map(unreviewed.map((key) => [key, ['PZO9445']])),
    imported: new Set([...classes.keys(), ...imported]),
    remapped: new Map(remaps.map(({ from, to }) => [from, to])),
  };
  return stage === 'built'
    ? { stage, gate: view }
    : { stage, reason: 'Release refused: an unrelated failure.', gate: view };
}

/**
 * Amendment 2's parity, P1 to P4, for one input both read a gate result of:
 * the stale lists are equal (order included); a gap is excepted in the
 * status exactly when qualification excepts it (by group and name); a row
 * the gate does not admit is excepted in the status exactly when
 * qualification excepts it (by key); the status's excepted counts are those
 * sets' sizes, in total and per character.
 */
function expectParity(
  label: string,
  {
    builds,
    scope,
    gate,
    remaps,
    exceptions,
    admitted,
    stage,
    unreviewed,
    labels = new Map(),
  }: {
    builds: PartyBuilds;
    scope: PartyScope;
    gate: PartyGate;
    labels?: ReadonlyMap<string, 'verified' | 'unverified'>;
    remaps: readonly { from: string; to: string }[];
    exceptions: readonly PartyException[];
    admitted: ReadonlySet<string>;
    stage: Exclude<Stage, 'inputs-refused'>;
    unreviewed?: readonly string[];
  },
) {
  const status = partyStatus({
    builds,
    scope,
    gate,
    labels,
    remaps,
    exceptions,
  });
  const { rows, qualification } = qualifyPartyScope({
    builds,
    scope,
    exceptions,
    build: qualificationBuild(gate, {
      stage,
      remaps,
      ...(unreviewed ? { unreviewed } : {}),
    }),
  });
  const gapId = ({ group, name }: { group: string; name: string }) =>
    `${group} ${name}`;
  const sorted = (items: string[]) => [...items].sort();
  // P1
  expect(status.stale, `${label}: P1`).toEqual(
    qualification.findings.filter(({ code }) => code === 'exception-stale'),
  );
  // P2 and P3: what qualification excepts, rows the gate admits aside.
  const gaps = rows.flatMap((row) =>
    row.subject === 'gap' && row.outcome === 'excepted' ? [row] : [],
  );
  const scopeRows = rows.flatMap((row) =>
    row.subject === 'row' &&
    row.outcome === 'excepted' &&
    !admitted.has(row.key)
      ? [row]
      : [],
  );
  expect(
    sorted(
      status.excepted.flatMap((item) =>
        item.kind === 'gap' ? [gapId(item)] : [],
      ),
    ),
    `${label}: P2`,
  ).toEqual(sorted(gaps.map(gapId)));
  expect(
    sorted(
      status.excepted.flatMap((item) =>
        item.kind === 'row' ? [item.key] : [],
      ),
    ),
    `${label}: P3`,
  ).toEqual(sorted(scopeRows.map(({ key }) => key)));
  // P4, as numbers.
  expect(status.total.excepted, `${label}: P4 total`).toBe(
    gaps.length + scopeRows.length,
  );
  for (const { id, excepted } of status.characters)
    expect(excepted, `${label}: P4 character ${id}`).toBe(
      [...gaps, ...scopeRows].filter(({ characters }) =>
        characters.includes(id),
      ).length,
    );
  return status;
}

// Amendment 2: P1 to P4 hold for every input both read a gate result of
// (qualification's build `built` or `refused`). They differ only on the class
// of §3, a row the gate admits that qualification fails for a cause of its
// own (`unreviewed-notice`, `unreleased`), which P3 leaves aside and the
// cases after this one decide.
describe('the status and qualification apply one exception rule', () => {
  it('agree on P1 to P4 over every exception kind, gate state, remap and build stage', () => {
    const parity = {
      builds: parityBuilds,
      scope: parityScope,
      gate: parityGate,
      remaps: parityRemaps,
      admitted: parityAdmitted,
      // The renamed admitted row's label is under its release key alone.
      labels: new Map([['pf1/new-a', 'verified' as const]]),
    };
    const inputs = [
      [
        'every kind, built, with Unnoticed Feat unreviewed',
        everyKind,
        'built',
        ['pf1/unnoticed'],
      ],
      ['every kind, refused', everyKind, 'refused', []],
      ['no exception, built', [], 'built', []],
      [
        'the shared name and a form, refused',
        [formException, unmatchedException('Shared Feat')],
        'refused',
        [],
      ],
      [
        'the renamed rows alone, refused',
        [keyException('renamed-a'), keyException('renamed-h')],
        'refused',
        [],
      ],
      [
        'the held and absent rows, built',
        [keyException('held'), keyException('absent')],
        'built',
        [],
      ],
    ] as const;
    for (const [label, exceptions, stage, unreviewed] of inputs)
      expectParity(label, {
        ...parity,
        exceptions,
        stage,
        unreviewed,
      });
    // The inputs reach what they are meant to: every kind excepts the absent,
    // failed, held, omitted, renamed-held and retained rows and both
    // unmatched names.
    const status = expectParity('every kind, literals', {
      ...parity,
      exceptions: everyKind,
      stage: 'built',
    });
    expect(status.total.excepted).toBe(8);
    expect(status.characters.map(({ excepted }) => excepted)).toEqual([2, 7]);
    // With no exception, the row renamed to an admitted key is admitted and
    // verified at its release key, and the retained row is retained.
    const none = expectParity('no exception, literals', {
      ...parity,
      exceptions: [],
      stage: 'built',
    });
    expect(none.characters[0]).toMatchObject({
      id: '1',
      admitted: 3,
      verified: 1,
      unverified: 2,
    });
    expect(none.characters[1]).toMatchObject({
      id: '2',
      admitted: 3,
      retained: 1,
      retainedBy: [
        { reason: 'Existing copy preserved.', rows: ['Retained Feat'] },
      ],
    });
  });

  it('reads a renamed row at its release key: its gate result, its label and its exception', () => {
    const exceptions = [keyException('renamed-a'), keyException('renamed-h')];
    const status = partyStatus({
      builds: parityBuilds,
      scope: parityScope,
      gate: parityGate,
      labels: new Map([['pf1/new-a', 'verified' as const]]),
      remaps: parityRemaps,
      exceptions,
    });
    expect(countsOf(status)).toEqual([
      {
        admitted: 5,
        held: 1,
        omitted: 1,
        failed: 1,
        retained: 1,
        absent: 1,
        unmatched: 3,
        excepted: 1,
      },
      {
        admitted: 3,
        held: 1,
        omitted: 0,
        failed: 0,
        retained: 0,
        absent: 0,
        unmatched: 2,
        excepted: 0,
      },
      {
        admitted: 3,
        held: 0,
        omitted: 1,
        failed: 1,
        retained: 1,
        absent: 1,
        unmatched: 2,
        excepted: 1,
      },
    ]);
    expect(status.characters[0]).toMatchObject({ verified: 1, unverified: 2 });
    expect(status.excepted.map(({ subject }) => subject)).toEqual([
      'key pf1/renamed-h',
    ]);
    const stale = [
      {
        code: 'exception-stale',
        key: 'key pf1/renamed-a',
        reason: 'The gate admits pf1/renamed-a; remove its exception.',
      },
    ];
    expect(status.stale).toEqual(stale);
    const { rows, qualification } = qualifyPartyScope({
      builds: parityBuilds,
      scope: parityScope,
      exceptions,
      build: qualificationBuild(parityGate, {
        stage: 'built',
        remaps: parityRemaps,
      }),
    });
    expect(
      rows.filter(
        (row) => row.subject === 'row' && row.key.startsWith('pf1/renamed-'),
      ),
    ).toEqual([
      {
        subject: 'row',
        key: 'pf1/renamed-a',
        name: 'Renamed Admitted',
        characters: ['1'],
        outcome: 'included',
        releaseKey: 'pf1/new-a',
      },
      {
        subject: 'row',
        key: 'pf1/renamed-h',
        name: 'Renamed Held',
        characters: ['2'],
        outcome: 'excepted',
        exception: 'pf1/renamed-h is entered by hand.',
      },
    ]);
    expect(
      qualification.findings.filter(({ code }) => code === 'exception-stale'),
    ).toEqual(stale);
  });

  // The committed exceptions name no scope row, so what they cover and
  // whether they are stale does not depend on the gate: a gate that admits
  // every row and one that holds every row bound it.
  it.each(['admitted', 'held'] as const)(
    'agree on the committed builds, scope and exceptions, every row %s',
    async (state) => {
      const [{ builds }, scope, exceptions] = await Promise.all([
        readPartyBuilds(),
        readFile(partyScopePath, 'utf8').then((text) =>
          decodePartyScope(JSON.parse(text)),
        ),
        readPartyExceptions(),
      ]);
      const keys = scope.rows.map(({ key }) => admittedRow(key));
      const status = expectParity(`committed, every row ${state}`, {
        builds,
        scope,
        gate: {
          admitted: state === 'admitted' ? keys : [],
          held:
            state === 'held'
              ? keys.map((row) => ({ ...row, reason: 'Held for review.' }))
              : [],
          dependentOmissions: [],
          retainedExceptions: [],
          failures: [],
        },
        remaps: [],
        exceptions,
        admitted: new Set(
          state === 'admitted' ? scope.rows.map(({ key }) => key) : [],
        ),
        stage: 'built',
      });
      expect(status.excepted.map(({ subject }) => subject)).toEqual([
        'unmatched Carefully Hidden (Human; Keleshite)',
        'unmatched Lethal Stance',
      ]);
      expect(status.stale).toEqual([]);
      expect(status.total.excepted).toBe(2);
      expect(
        status.characters.map(({ id, excepted }) => [id, excepted]),
      ).toEqual([
        ['1', 0],
        ['2', 0],
        ['3', 0],
        ['4', 1],
        ['4c', 0],
        ['5', 0],
        ['6', 0],
        ['7', 0],
        ['8', 0],
        ['9', 0],
        ['10', 1],
        ['11', 0],
        ['12', 1],
        ['13', 0],
      ]);
    },
  );
});

// Amendment 2 §3, decided as a class: a row the gate admits that
// qualification fails for a cause of its own, named by a key exception.
// Qualification excepts it, and reports the exception stale when its gate
// result admits the row; the status counts it admitted, never excepted, and
// reports the exception stale. One case per member.
describe('where the two differ: a row the gate admits that qualification fails', () => {
  const bow = exception({ kind: 'key', key: 'pf1/bow' });
  const stale = [
    {
      code: 'exception-stale',
      key: 'key pf1/bow',
      reason: 'The gate admits pf1/bow; remove its exception.',
    },
  ];
  const excepted = {
    subject: 'row',
    key: 'pf1/bow',
    name: 'Longbow',
    characters: ['2'],
    outcome: 'excepted',
    exception: 'pf1/bow is entered by hand.',
  };

  it.each([
    {
      member: 'unreviewed-notice',
      stage: 'built',
      unreviewed: ['pf1/bow'],
      qualificationStale: stale,
    },
    {
      member: 'unreleased, its notices reviewed',
      stage: 'refused',
      unreviewed: [],
      qualificationStale: stale,
    },
    {
      member: 'unreleased, the inputs refused',
      stage: 'inputs-refused',
      unreviewed: [],
      qualificationStale: [],
    },
  ] as const)(
    '$member: qualification excepts it, the status counts it admitted',
    ({ stage, unreviewed, qualificationStale }) => {
      const status = partyStatus({
        builds,
        scope,
        gate,
        labels,
        remaps: [],
        exceptions: [bow],
      });
      expect(status.characters[1]).toMatchObject({
        id: '2',
        admitted: 5,
        excepted: 0,
      });
      expect(status.total).toMatchObject({ admitted: 6, excepted: 0 });
      expect(status.excepted).toEqual([]);
      expect(status.stale).toEqual(stale);
      const { rows, qualification } = qualifyPartyScope({
        builds,
        scope,
        exceptions: [bow],
        build: qualificationBuild(gate, {
          stage,
          unreviewed,
          imported: scope.rows.map(({ key }) => key),
        }),
      });
      expect(
        rows.find((row) => row.subject === 'row' && row.key === 'pf1/bow'),
      ).toEqual(excepted);
      expect(
        qualification.findings.filter(({ code }) => code === 'exception-stale'),
      ).toEqual(qualificationStale);
    },
  );
});

/** A gate input of one reviewed feat, for `assessCatalogAdmission` itself. */
function admissionInput(entries: PreviewEntry[]) {
  const summary = {
    upstreamRecords: entries.length,
    admitted: entries.length,
    excluded: 0,
    unassigned: 0,
    byKind: {},
  };
  return {
    artifact: {
      curation: {
        passed: true,
        missing: [],
        applied: [],
        stale: [],
        unused: [],
        unresolvedMechanics: [],
        unresolvedDescriptions: [],
        summary: {
          required: 0,
          drafted: 0,
          checked: 0,
          missing: 0,
          descriptions: { candidates: 0, drafted: 0, checked: 0 },
        },
      },
      catalog: {
        purpose: 'preview' as const,
        releaseAdmission: 'not-evaluated' as const,
        remaps: [],
        inputs: [],
        summary,
        entries,
        resources: [] as PreviewEntry[],
      },
      unsupported: {
        purpose: 'preview' as const,
        summary: { entries: 0, issues: 0 },
        entries: [],
      },
      comparison: {
        coverageComplete: true,
        summary,
        packs: [],
        records: entries.map((item) => ({
          repo: 'pf1' as const,
          pack: item.pack,
          path: `${item.externalKey}.yaml`,
          externalKey: item.upstreamKey,
          name: item.name,
          status: 'admitted' as const,
          reason: 'In scope',
        })),
      },
    },
    registry: {
      BOOK: {
        title: 'Fixture book',
        notice: 'Fixture copyright notice.',
        checkedAgainst: 'printed' as const,
        checkedOn: '2026-10-02',
        aliases: [] as string[],
        reviewStatus: 'reviewed' as const,
        provenance: ['Fixture printed book'],
      },
    },
  };
}

// Amendment 4: the gate can admit a revised definition and report a retained
// use of its prior one under the same key. `classifyGate` classes the key
// retained, for the status as for qualification.
describe('a key the gate admits and retains', () => {
  const revised: PreviewEntry = {
    externalKey: 'pf1/admitted',
    upstreamKey: 'pf1/admitted',
    pack: 'feats',
    name: 'Admitted Feat',
    description: '<p>The revised definition.</p>',
    detail: { kind: 'feat', featTypes: [], repeatable: 'unreviewed' },
    sources: [{ book: 'BOOK' }],
    modifiers: [],
    unsupported: [],
  };
  const retainedUse = {
    useId: 'earlier-copy',
    externalKey: 'pf1/admitted',
    definitionFingerprint: computeFingerprint({
      ...revised,
      description: '<p>The prior definition.</p>',
    }),
    requiredNotices: ['BOOK'],
  };
  const realGate = assessCatalogAdmission({
    ...admissionInput([revised]),
    retainedUses: [
      {
        ...retainedUse,
        characterId: '1',
        name: 'Admitted Feat',
        admittedRelease: 1,
      },
    ],
    retainedExceptions: [
      { ...retainedUse, reason: 'Existing copy preserved.' },
    ],
  });
  // Character 1 of the parity fixture and a companion that needs only this row.
  const companionBuilds = parsePartyBuilds({
    ...parityBuilds,
    characters: [
      ...parityBuilds.characters,
      {
        id: '1c',
        kind: 'companion',
        companionOf: '1',
        hitDice: 3,
        keys: { feats: [matchedEntry('admitted', 'Admitted Feat')] },
      },
    ],
  });
  const companionScope = buildPartyScope({
    builds: companionBuilds,
    buildsBytes: '{}',
    catalog: parityCatalog,
  });
  const statusOf = (exceptions: PartyException[]) =>
    partyStatus({
      builds: companionBuilds,
      scope: companionScope,
      gate: realGate,
      labels: new Map(),
      remaps: [],
      exceptions,
    });
  const companion = (status: PartyStatus) =>
    status.characters.find(({ id }) => id === '1c');

  it('is in admitted and in retainedExceptions, and classed retained', () => {
    expect(realGate.passed).toBe(true);
    expect(realGate.admitted.map(({ externalKey }) => externalKey)).toEqual([
      'pf1/admitted',
    ]);
    expect(
      realGate.retainedExceptions.map(({ externalKey }) => externalKey),
    ).toEqual(['pf1/admitted']);
    expect(classifyGate(realGate).get('pf1/admitted')).toEqual({
      gate: 'retained',
      reason: 'Existing copy preserved.',
    });
  });

  it('is excepted by a key exception in both, and neither calls it stale', () => {
    const exceptions = [keyException('admitted')];
    const status = statusOf(exceptions);
    expect(companion(status)).toMatchObject({
      needed: 1,
      admitted: 0,
      retained: 0,
      excepted: 1,
      ready: true,
      firstStop: null,
    });
    expect(status.excepted.map(({ subject }) => subject)).toEqual([
      'key pf1/admitted',
    ]);
    expect(status.stale).toEqual([]);
    const { rows, qualification } = qualifyPartyScope({
      builds: companionBuilds,
      scope: companionScope,
      exceptions,
      build: {
        stage: 'built',
        gate: {
          classes: classifyGate(realGate),
          missingNotices: new Map(),
          imported: new Set(['pf1/admitted']),
          remapped: new Map(),
        },
      },
    });
    expect(
      rows.find((row) => row.subject === 'row' && row.key === 'pf1/admitted'),
    ).toEqual({
      subject: 'row',
      key: 'pf1/admitted',
      name: 'Admitted Feat',
      characters: ['1', '1c'],
      outcome: 'excepted',
      exception: 'pf1/admitted is entered by hand.',
    });
    expect(
      qualification.findings.filter(({ code }) => code === 'exception-stale'),
    ).toEqual([]);
  });

  it('without an exception, is counted retained and stops its character', () => {
    const status = statusOf([]);
    expect(companion(status)).toMatchObject({
      needed: 1,
      admitted: 0,
      retained: 1,
      excepted: 0,
      ready: false,
      firstStop: 'Admitted Feat is retained (Existing copy preserved.)',
    });
    const lines = partyStatusLines(status);
    expect(lines).toContain(
      '  1c: 1 needed, 0 admitted (0 verified, 0 unverified), 0 held, 0 omitted, 0 failed, 0 unmatched, 0 excepted, 1 retained',
    );
    expect(lines).toContain(
      '    retained, Existing copy preserved.: Admitted Feat',
    );
  });
});

// Where `classifyGate` reads the gate otherwise than the status's own list
// did: several failures of one key are joined; a key listed twice in one
// list keeps its last reason; a key only retained is retained, not without a
// gate result.
describe('the status reads the gate as classifyGate classes it', () => {
  it('joins a key’s failures, keeps a twice-held key’s last reason, and counts a retained key retained', () => {
    const status = partyStatus({
      builds,
      scope,
      gate: {
        ...gate,
        admitted: gate.admitted.filter(
          ({ externalKey }) => externalKey !== 'pf1/bleed',
        ),
        held: [
          ...gate.held,
          {
            externalKey: 'pf1/acid',
            reason: 'Product Identity: DESCISPI (a.lst:3)',
          },
        ],
        retainedExceptions: [
          { externalKey: 'pf1/bleed', reason: 'Kept for an earlier copy.' },
        ],
        failures: [
          { externalKey: 'pf1/bow', reason: 'First failure.' },
          { externalKey: 'pf1/bow', reason: 'Second failure.' },
        ],
      },
      labels,
      remaps: [],
      exceptions: [],
    });
    expect(partyStatusLines(status).slice(0, 5)).toEqual([
      'Total (each row once): 11 needed, 4 admitted (0 verified, 4 unverified), 2 held, 1 omitted, 1 failed, 2 unmatched, 0 excepted, 1 retained',
      '  held, #227 scripted match held: 1; cleared by a stored assessment or a reviewed #227 exception for each: Grand Hex',
      '  held, Product Identity: 1; cleared by a reviewed Product Identity decision for each: Acid',
      '  failed, First failure. Second failure.: Longbow',
      '  retained, Kept for an earlier copy.: Bleed',
    ]);
  });
});

// Amendment 6's matrix: for each way one key can be in the gate's result,
// the class `classifyGate` gives it, the status's text for it and the text
// of a row that depends on it. Each line but one is a result
// `assessCatalogAdmission` returns; a key held twice the gate cannot
// produce, so that line is built by hand. An omitted row is omitted on the
// dependencies whose own candidate is held or failed (`classifyGate`
// without the retained uses), as at the base: a retained use is never a
// cause, and a retained candidate is not named (the fallback).
/** A feat of the matrix, linking each of `links` from its description. */
const matrixFeat = (
  key: string,
  name: string,
  {
    links = [],
    sources = [{ book: 'BOOK' }],
  }: { links?: string[]; sources?: { book: string }[] } = {},
): PreviewEntry => ({
  externalKey: `pf1/${key}`,
  upstreamKey: `pf1/${key}`,
  pack: 'feats',
  name,
  description: `<p>${name}.</p>${links.map((link) => `<a href="catalog:pf1/${link}">${link}</a>`).join('')}`,
  detail: { kind: 'feat', featTypes: [], repeatable: 'unreviewed' },
  sources,
  modifiers: [],
  unsupported: [],
});
/** Held: it names no book. */
const heldFeat = matrixFeat('held', 'Held Feat', { sources: [] });
const rowFeat = matrixFeat('row', 'Row Feat');
const dependentOn = (...links: string[]) =>
  matrixFeat('dependent', 'Dependent Feat', { links });
/**
 * A retained use of `row` and the exception declared for it: of a prior
 * definition, or of the row's own body (`ownBody`: a retained candidate);
 * `refused`, an exception the gate refuses (its fingerprint is not the use's).
 */
function retention(
  row: PreviewEntry,
  {
    useId,
    reason,
    ownBody = false,
    refused = false,
  }: { useId: string; reason: string; ownBody?: boolean; refused?: boolean },
) {
  const definitionFingerprint = computeFingerprint(
    ownBody ? row : { ...row, description: '<p>A prior definition.</p>' },
  );
  const identity = {
    useId,
    externalKey: row.externalKey,
    definitionFingerprint,
    requiredNotices: ['BOOK'],
  };
  return {
    use: { ...identity, characterId: '1', name: row.name, admittedRelease: 1 },
    exception: {
      ...identity,
      reason,
      ...(refused && { definitionFingerprint: 'not-the-use' }),
    },
  };
}
type MatrixLine = {
  line: string;
  row: PreviewEntry;
  dependent: PreviewEntry;
  retentions?: ReturnType<typeof retention>[];
  /** Refused rule-value records for the row (failures beside its candidate). */
  refusedRuleValues?: string[];
  /** The row's candidate fails: the import inventory lacks it. */
  uninventoried?: boolean;
  /** The gate gets no candidate for the row; the scope still has it. */
  noCandidate?: boolean;
  /** A result the gate cannot produce, by hand. */
  byHand?: PartyGate;
  /** The gate's lists the row's key is in, once per row of each. */
  lists: string[];
  gateClass: string;
  rowText: string;
  /** The class `classifyGate` gives the dependent. */
  dependentClass: string;
  /**
   * The first stop of the companion that needs the dependent (and, through
   * its link, the row): the dependent's text, or the row's when the gate
   * admits the dependent.
   */
  dependentText: string;
};
function matrixGate({
  row,
  dependent,
  retentions = [],
  refusedRuleValues = [],
  uninventoried = false,
  noCandidate = false,
  byHand,
}: MatrixLine): PartyGate {
  if (byHand) return byHand;
  const input = admissionInput([
    heldFeat,
    ...(noCandidate ? [] : [row]),
    dependent,
  ]);
  const { curation, comparison } = input.artifact;
  return assessCatalogAdmission({
    ...input,
    artifact: {
      ...input.artifact,
      curation: {
        ...curation,
        ruleValues: refusedRuleValues.map((reason) => ({
          externalKey: row.externalKey,
          status: 'refused' as const,
          reason,
        })),
      },
      comparison: {
        ...comparison,
        records: comparison.records.filter(
          ({ externalKey }) =>
            !uninventoried || externalKey !== row.upstreamKey,
        ),
      },
    },
    retainedUses: retentions.map(({ use }) => use),
    retainedExceptions: retentions.map(({ exception }) => exception),
  });
}
/** Character 1's companion needs only the row, character 2's only the dependent. */
const matrixBuilds = parsePartyBuilds({
  schemaVersion: 1,
  scopeVersion: 'campaign-party-v1',
  note: 'Fixture.',
  characters: [
    ...['1', '2'].map((id) => ({
      id,
      kind: 'character',
      race: { kind: 'open', note: 'The sheet writes no race.' },
      levels: fighterLevels,
      keys: { classes: [matchedEntry('fighter', 'Fighter')] },
    })),
    ...(
      [
        ['1', 'row', 'Row Feat'],
        ['2', 'dependent', 'Dependent Feat'],
      ] as const
    ).map(([id, key, name]) => ({
      id: `${id}c`,
      kind: 'companion',
      companionOf: id,
      hitDice: 3,
      keys: { feats: [matchedEntry(key, name)] },
    })),
  ],
});
const gateLists = [
  'admitted',
  'held',
  'dependentOmissions',
  'retainedExceptions',
  'failures',
] as const;
const reviewRefused =
  'Unreported, duplicate or invalid retained exception; preserve the last usable definition and its notice obligations.';
const matrix: MatrixLine[] = [
  {
    line: '(a) candidate admitted, one retained use',
    row: rowFeat,
    dependent: dependentOn('row', 'held'),
    retentions: [
      retention(rowFeat, { useId: 'first', reason: 'First use kept.' }),
    ],
    lists: ['admitted', 'retainedExceptions'],
    gateClass: 'retained',
    rowText: 'Row Feat is retained (First use kept.)',
    dependentClass: 'dependent-omitted',
    dependentText: 'Dependent Feat is omitted on Held Feat',
  },
  {
    line: '(b) candidate omitted, two retained uses',
    row: matrixFeat('row', 'Row Feat', { links: ['held'] }),
    dependent: dependentOn('row'),
    retentions: [
      retention(rowFeat, { useId: 'first', reason: 'First use kept.' }),
      retention(rowFeat, { useId: 'second', reason: 'Second use kept.' }),
    ],
    lists: ['dependentOmissions', 'retainedExceptions', 'retainedExceptions'],
    gateClass: 'retained',
    rowText: 'Row Feat is retained (Second use kept.)',
    dependentClass: 'dependent-omitted',
    dependentText: 'Dependent Feat is omitted on Held Feat',
  },
  {
    line: '(c) candidate held, one retained use',
    row: matrixFeat('row', 'Row Feat', { sources: [] }),
    dependent: dependentOn('row'),
    retentions: [
      retention(rowFeat, { useId: 'first', reason: 'First use kept.' }),
    ],
    lists: ['held', 'retainedExceptions'],
    gateClass: 'held',
    rowText:
      'Row Feat is held (no source book known: needs a declared book or a scripted match)',
    dependentClass: 'dependent-omitted',
    dependentText: 'Dependent Feat is omitted on Row Feat',
  },
  {
    line: '(d) candidate failed, one retained use',
    row: rowFeat,
    dependent: dependentOn('row'),
    uninventoried: true,
    retentions: [
      retention(rowFeat, { useId: 'first', reason: 'First use kept.' }),
    ],
    lists: ['retainedExceptions', 'failures'],
    gateClass: 'failed',
    rowText:
      'Row Feat fails (Unaccounted candidate: absent from import inventory.)',
    dependentClass: 'dependent-omitted',
    dependentText: 'Dependent Feat is omitted on Row Feat',
  },
  {
    line: '(e) a retained candidate',
    row: rowFeat,
    dependent: dependentOn('row'),
    retentions: [
      retention(rowFeat, {
        useId: 'first',
        reason: 'First use kept.',
        ownBody: true,
      }),
    ],
    lists: ['retainedExceptions'],
    gateClass: 'retained',
    rowText: 'Row Feat is retained (First use kept.)',
    dependentClass: 'dependent-omitted',
    dependentText: 'Dependent Feat is omitted on no held row in the scope',
  },
  {
    line: '(f) candidate admitted, a retained use the gate refuses',
    row: rowFeat,
    dependent: dependentOn('row'),
    retentions: [
      retention(rowFeat, {
        useId: 'first',
        reason: 'First use kept.',
        refused: true,
      }),
    ],
    lists: ['admitted', 'failures'],
    gateClass: 'failed',
    rowText: `Row Feat fails (${reviewRefused})`,
    dependentClass: 'admitted',
    dependentText: `Row Feat fails (${reviewRefused})`,
  },
  {
    line: '(g) candidate admitted, two failures beside it',
    row: rowFeat,
    dependent: dependentOn('row'),
    refusedRuleValues: ['First refusal.', 'Second refusal.'],
    lists: ['admitted', 'failures', 'failures'],
    gateClass: 'failed',
    rowText:
      'Row Feat fails (Refused rule-value record: First refusal. Refused rule-value record: Second refusal.)',
    dependentClass: 'dependent-omitted',
    dependentText: 'Dependent Feat is omitted on Row Feat',
  },
  {
    line: '(g) candidate held, a failure beside it',
    row: matrixFeat('row', 'Row Feat', { sources: [] }),
    dependent: dependentOn('row'),
    refusedRuleValues: ['A refusal.'],
    lists: ['held', 'failures'],
    gateClass: 'failed',
    rowText: 'Row Feat fails (Refused rule-value record: A refusal.)',
    dependentClass: 'dependent-omitted',
    dependentText: 'Dependent Feat is omitted on Row Feat',
  },
  {
    line: '(g) held twice, by hand',
    row: rowFeat,
    dependent: dependentOn('row'),
    byHand: {
      admitted: [],
      held: [
        { externalKey: 'pf1/row', reason: 'Held for review.' },
        {
          externalKey: 'pf1/row',
          reason: 'Product Identity: DESCISPI (a.lst:3)',
        },
      ],
      dependentOmissions: [
        {
          externalKey: 'pf1/dependent',
          reason: 'Dependent omission: pf1/row.',
        },
      ],
      retainedExceptions: [],
      failures: [],
    },
    lists: ['held', 'held'],
    gateClass: 'held',
    rowText:
      'Row Feat is held (Product Identity: needs a reviewed Product Identity decision)',
    dependentClass: 'dependent-omitted',
    dependentText: 'Dependent Feat is omitted on Row Feat',
  },
  {
    line: '(h) no candidate, one retained use',
    row: rowFeat,
    dependent: dependentOn('row'),
    noCandidate: true,
    retentions: [
      retention(rowFeat, { useId: 'first', reason: 'First use kept.' }),
    ],
    lists: ['retainedExceptions'],
    gateClass: 'retained',
    rowText: 'Row Feat is retained (First use kept.)',
    dependentClass: 'failed',
    dependentText:
      'Dependent Feat fails (Broken structure or reference: pf1/row.)',
  },
  {
    line: '(i) candidate omitted, a retained use the gate refuses',
    row: matrixFeat('row', 'Row Feat', { links: ['held'] }),
    dependent: dependentOn('row'),
    retentions: [
      retention(rowFeat, {
        useId: 'first',
        reason: 'First use kept.',
        refused: true,
      }),
    ],
    lists: ['dependentOmissions', 'failures'],
    gateClass: 'failed',
    rowText: `Row Feat fails (${reviewRefused})`,
    dependentClass: 'dependent-omitted',
    dependentText: 'Dependent Feat is omitted on Row Feat',
  },
];
/** The status of one matrix line, with the gate's result it reads. */
function matrixStatus(line: MatrixLine) {
  const gate = matrixGate(line);
  const scope = buildPartyScope({
    builds: matrixBuilds,
    buildsBytes: '{}',
    catalog: {
      upstream: [],
      entries: [
        entry(['pf1/fighter', 'Fighter', 'class']),
        heldFeat,
        line.row,
        line.dependent,
      ],
    },
  });
  const status = partyStatus({
    builds: matrixBuilds,
    scope,
    gate,
    labels: new Map(),
    remaps: [],
    exceptions: [],
  });
  return { gate, scope, status };
}
const firstStop = (status: PartyStatus, id: string) =>
  status.characters.find((character) => character.id === id)?.firstStop;

describe('the matrix of what the gate can say of one key (amendment 6)', () => {
  it.each(matrix)('$line', (line) => {
    const { gate, status } = matrixStatus(line);
    expect({
      lists: gateLists.flatMap((list) =>
        gate[list]
          .filter(({ externalKey }) => externalKey === 'pf1/row')
          .map(() => list),
      ),
      gateClass: classifyGate(gate).get('pf1/row')?.gate,
      rowText: firstStop(status, '1c'),
      dependentClass: classifyGate(gate).get('pf1/dependent')?.gate,
      dependentText: firstStop(status, '2c'),
    }).toEqual({
      lists: line.lists,
      gateClass: line.gateClass,
      rowText: line.rowText,
      dependentClass: line.dependentClass,
      dependentText: line.dependentText,
    });
  });

  it('(a) without an exception: qualification’s cause for the row is retained, as the status’s class', () => {
    const [lineA] = matrix;
    if (!lineA) throw new Error('The matrix has no line (a).');
    const { gate, scope, status } = matrixStatus(lineA);
    expect(status.characters.find(({ id }) => id === '1c')).toMatchObject({
      retained: 1,
      ready: false,
    });
    const { rows } = qualifyPartyScope({
      builds: matrixBuilds,
      scope,
      exceptions: [],
      build: {
        stage: 'built',
        gate: {
          classes: classifyGate(gate),
          missingNotices: new Map(),
          imported: new Set(['pf1/row', 'pf1/dependent', 'pf1/held']),
          remapped: new Map(),
        },
      },
    });
    expect(
      rows.find((row) => row.subject === 'row' && row.key === 'pf1/row'),
    ).toMatchObject({
      outcome: 'failed',
      cause: 'retained',
      reason: 'First use kept.',
    });
  });
});

describe('hold reasons', () => {
  it.each([
    [
      'Held under #227: named holds kept: class-abilities-625-owner-owed-PZO9491, class-abilities-625-owner-owed-PZO9493 (scripts/catalog/legal/class-abilities-625.json).',
      [
        {
          kind: 'named',
          reason: 'named hold',
          clears: [
            'class-abilities-625-owner-owed-PZO9491',
            'class-abilities-625-owner-owed-PZO9493',
          ],
        },
      ],
    ],
    [
      'Missing or unreviewed required notices: PZO9413.',
      [
        {
          kind: 'named',
          reason: 'notice not reviewed',
          clears: ['notice PZO9413'],
        },
      ],
    ],
    [
      'Structure hand review (#716 plan §6): owned feature pcgen:a.lst#X. Product Identity: DESCISPI (a.lst:3)',
      [
        {
          kind: 'per-row',
          reason: 'structure hand review (#716)',
          record: 'a structure curation record',
        },
        {
          kind: 'per-row',
          reason: 'Product Identity',
          record: 'a reviewed Product Identity decision',
        },
      ],
    ],
    [
      'Held under #227: its reviewed PCGen record (reviewed-pcgen-records.json) is stale: pf1/mrJ61WiA6PuZgPTJ is drafted; without it, no PCGen match or stored assessment; only its class association names a book: Cavalier (PZO1115).',
      [
        {
          kind: 'per-row',
          reason: '#227 reviewed PCGen record stale',
          record:
            'its reviewed PCGen record checked again on its current Foundry record',
        },
      ],
    ],
    ['Something new.', [{ kind: 'unclassified', reason: 'Something new.' }]],
  ])('classifies %s', (text, expected) => {
    expect(holdReasons(text)).toEqual(expected);
  });
});
