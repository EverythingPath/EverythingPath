// @vitest-environment node
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import {
  launchInventoryDocuments,
  parseLaunchInventoryDocument,
  parseLaunchInventory,
  serializeLaunchInventoryDocument,
} from '../../scripts/catalog/launch-inventory-document';
import { z } from 'zod';
import { launchManifestCopies } from './launch-manifest';

const checkpoints = parseLaunchInventoryDocument(
  JSON.parse(
    readFileSync(
      new URL(
        '../../scripts/catalog/scopes/campaign-mvp-v1.checkpoints.json',
        import.meta.url,
      ),
      'utf8',
    ),
  ),
);

function table(records: unknown[]) {
  return {
    encoding: 'campaign-inventory-records-v3',
    records,
    sha256: createHash('sha256').update(JSON.stringify(records)).digest('hex'),
  };
}

it('preserves printed checkpoint values and order through shared document storage', () => {
  const { documents, records } = launchInventoryDocuments([
    ['checkpoints', checkpoints],
    ['independent-expectations', checkpoints],
  ]);
  expect(parseLaunchInventoryDocument(documents.checkpoints, records)).toEqual(
    checkpoints,
  );
  expect(
    parseLaunchInventoryDocument(
      documents['independent-expectations'],
      records,
    ),
  ).toEqual(checkpoints);
});

it('refuses an absent document body instead of treating it as empty data', () => {
  const records = table([]);
  expect(() =>
    parseLaunchInventoryDocument(
      {
        encoding: records.encoding,
        records: 'campaign-mvp-v1.records.json',
        recordsSha256: records.sha256,
      },
      records,
    ),
  ).toThrow();
});

it('rejects missing and changed shared checkpoint expectations', () => {
  const { documents, records } = launchInventoryDocuments([
    ['checkpoints', checkpoints],
    ['independent-expectations', checkpoints],
  ]);
  expect(() =>
    parseLaunchInventoryDocument(documents.checkpoints, table([])),
  ).toThrow(/Changed inventory records/);
  expect(() =>
    parseLaunchInventoryDocument(documents.checkpoints, {
      ...records,
      records: records.records.map(() => null),
    }),
  ).toThrow(/Changed inventory records/);
});

it('rejects malformed, dangling and cyclic references even in a correctly hashed dictionary', () => {
  const records = table([{ $record: 0 }]);
  const document = {
    encoding: records.encoding,
    records: 'campaign-mvp-v1.records.json',
    recordsSha256: records.sha256,
  };
  for (const reference of ['not-a-record', -1, 1.5, 1])
    expect(() =>
      parseLaunchInventoryDocument(
        { ...document, value: { $record: reference } },
        records,
      ),
    ).toThrow();
  expect(() =>
    parseLaunchInventoryDocument(
      { ...document, value: { $record: 0 } },
      records,
    ),
  ).toThrow(/Cyclic inventory record/);
});

it('returns independently editable projections without sharing mutable decoded records', () => {
  const { documents, records } = launchInventoryDocuments([
    ['checkpoints', checkpoints],
    ['independent-expectations', checkpoints],
  ]);
  const submitted = parseLaunchInventoryDocument(
    documents.checkpoints,
    records,
  );
  if (!Array.isArray(submitted))
    throw new Error('Expected printed checkpoints.');
  submitted.length = 0;
  expect(
    parseLaunchInventoryDocument(
      documents['independent-expectations'],
      records,
    ),
  ).toEqual(checkpoints);
});

it('reparses edited documents and keeps committed records independent from returned manifests', () => {
  const document = z
    .object({ value: z.record(z.string(), z.unknown()) })
    .passthrough()
    .parse(
      JSON.parse(
        readFileSync(
          new URL(
            '../../scripts/catalog/scopes/campaign-mvp-v1.json',
            import.meta.url,
          ),
          'utf8',
        ),
      ),
    );
  const first = parseLaunchInventory(document);
  const row = first.rows[0];
  if (!row) throw new Error('Missing published inventory row.');
  const originalName = row.name;
  row.name = 'Changed source label';
  expect(parseLaunchInventory(document).rows[0]?.name).toBe(originalName);
  document.value.schemaVersion = 2;
  expect(() => parseLaunchInventory(document)).toThrow();
});

it('gives every launch test case a complete manifest that shares no object with another case', () => {
  const document: unknown = JSON.parse(
    readFileSync(
      new URL(
        '../../scripts/catalog/scopes/campaign-mvp-v1.json',
        import.meta.url,
      ),
      'utf8',
    ),
  );
  const freshManifest = launchManifestCopies(document);
  const first = freshManifest();
  expect(JSON.stringify(first)).toBe(
    JSON.stringify(parseLaunchInventory(document)),
  );
  const objects = new Set<object>();
  const collect = (value: unknown) => {
    if (value === null || typeof value !== 'object') return;
    objects.add(value);
    Object.values(value).forEach(collect);
  };
  collect(first);
  let shared = 0;
  const check = (value: unknown) => {
    if (value === null || typeof value !== 'object') return;
    if (objects.has(value)) shared++;
    Object.values(value).forEach(check);
  };
  const second = freshManifest();
  check(second);
  expect(shared).toBe(0);
  const row = first.rows[0];
  if (!row) throw new Error('Missing published inventory row.');
  const originalName = row.name;
  row.name = 'Changed source label';
  first.edges = [];
  expect(second.rows[0]?.name).toBe(originalName);
  expect(freshManifest().rows[0]?.name).toBe(originalName);
  expect(freshManifest().edges).toHaveLength(second.edges.length);
});

it('round-trips actual source contracts and their published inventory rows deterministically', () => {
  const read = (name: string) =>
    JSON.parse(
      readFileSync(
        new URL(`../../scripts/catalog/scopes/${name}`, import.meta.url),
        'utf8',
      ),
    );
  const audit = z
    .object({ contracts: z.array(z.object({ id: z.string() }).passthrough()) })
    .parse(parseLaunchInventoryDocument(read('campaign-mvp-v1.core.json')));
  const ids = [
    'rule/core/general-feat/pf1-content/0DCgS5nYM9tY097b',
    'rule/core/selection/pf1/WLqBCT5DqmGAx8Wd/bonus combat feats/0',
  ];
  const contracts = audit.contracts.filter((entry) => ids.includes(entry.id));
  const rows = parseLaunchInventory(read('campaign-mvp-v1.json')).rows.filter(
    (entry) => ids.includes(entry.key),
  );
  expect(contracts).toHaveLength(2);
  expect(rows.map(({ name }) => name).sort()).toEqual([
    'Elemental Fist',
    'Razortusk',
  ]);
  const source = {
    contracts,
    accounting: [],
    edges: [],
    citations: [],
  };
  const manifest = { rows, edges: [] };
  const inputs: [string, unknown][] = [
    ['campaign-mvp-v1.core.json', source],
    ['campaign-mvp-v1.json', manifest],
  ];
  const first = launchInventoryDocuments(inputs);
  const second = launchInventoryDocuments(inputs);
  expect(
    parseLaunchInventoryDocument(
      first.documents['campaign-mvp-v1.json'],
      first.records,
    ),
  ).toEqual(manifest);
  expect(serializeLaunchInventoryDocument(first)).toBe(
    serializeLaunchInventoryDocument(second),
  );
});

it('keeps the complete committed inventory representation within its compact size budget', () => {
  const output = execFileSync(
    process.execPath,
    [
      fileURLToPath(
        new URL('../../scripts/check-artifacts.mjs', import.meta.url),
      ),
    ],
    { encoding: 'utf8' },
  );
  expect(output).toContain('campaign-mvp-inventory:');
  expect(output).toContain('Artifact budgets passed');
});

// Owner decision (2026-10-30): 30 s, as the canonical CLI's module load plus one full inspection takes ~9.6 s idle and a projected 14–23 s on Boat-class VMs.
it('exposes the preserved inventory identity and qualification through the CLI', () => {
  const output = execFileSync(
    process.execPath,
    [
      '--import',
      'tsx',
      fileURLToPath(
        new URL('../../scripts/catalog-launch-inventory.ts', import.meta.url),
      ),
    ],
    {
      encoding: 'utf8',
    },
  );
  // #772's reviewed Inquisitor and Magus schedules add 18 required increment
  // rows (judgment 6, teamwork feats 5, magus arcana 5, bonus feats 2), each
  // with its admission, structure, content and notice observations (72), and
  // make the two classes' Spells rows required (5 each, 10), while their
  // outstanding-schedule holds clear (2): 99256 + 72 + 10 - 2.
  // #771A's reviewed Cleric and Sorcerer schedules add 23 required increment
  // rows (channel energy 9, bloodline powers 4, bloodline spells 8, bloodline
  // feats 2; 92) and make six rows required (5 each, 30: the cleric's spells,
  // the sorcerer's bloodline, spells, bloodline spells, exchange spell and
  // bloodline feat, whose bonus-feat formula is a second implementation
  // obligation, 1), while their outstanding-schedule holds clear (2):
  // 99336 + 92 + 30 + 1 - 2.
  // #771B's reviewed Oracle and Witch schedules add 24 required increment
  // rows (mystery spells 9, revelations 5, hexes 10; 96) and make the witch's
  // spells row required (5), while their outstanding-schedule holds clear
  // (2): 99457 + 96 + 5 - 2.
  // The notice-hold clearance (owner, 2026-10-30) makes the 67 required
  // notice rows observe their notices instead of six failures each: 6 with a
  // reviewed identity and 22 with a usable PCGen block are verified (-36,
  // -132), 15 drafted PRD records stay unreviewed without a hold (-15), and
  // 24 without an identity stay held: 99556 - 183.
  // Their review recorded (2026-10-30), the 15 PRD rows are verified too:
  // 99373 - 15 * 5.
  // #596 run A's inventories (2026-10-31) make PZO9455 and PZO9481 required
  // rows (+2) and PZO9491 required; the two owner-owed ones fail six checks
  // each, and Weapon Training's five named holds surface: 99298 + 12 + 5.
  // The drafted PCGen confirmations of the books with their own Section 15
  // line (owner, 2026-10-31) move only the Registry and confirmation hashes
  // the inventory binds; no row changes until their review is recorded.
  // The current Paizo Community Use notice (compliance C1, 2026-10-31) moves
  // only the legal resources hash the inventory binds; no row changes.
  // Their review recorded (2026-10-31), the 10 required book rows the PCGen
  // confirmations cover (PZO9280, 9404, 9407, 9410, 9411, 9412, 9418, 9420,
  // 9423, 9481) are verified and stop failing their six checks:
  // 99315 - 10 * 6.
  // #596 run B (2026-11-01) drops Weapon Training's PZO9410 and PZO9481
  // holds on those reviewed confirmations; its other three holds stay:
  // 99255 - 2.
  // #328 S4-A (2026-11-01) admits Human, Dwarf and Half-Orc and their 21
  // standard traits: the required rows among them drop their whole-content
  // and notice-chain holds (each race keeps #740's launch hold), 99253 - 47.
  // Fix round 1 keeps Languages (Human) held: its three holds return, + 3.
  // #328 S4-B (2026-11-01) confirms 31 Half-Elf, Elf, Gnome and Halfling
  // traits and Gnome and Halfling: the 21 required trait rows drop their
  // whole-content and notice-chain holds and the two races their #328
  // whole-content hold (each keeps #740's launch hold), 99209 - 69. Elf and
  // Half-Elf stay held on the male base weight.
  // The clearance projection (2026-11-03) drops the notice holds the committed
  // clearances name from the content rows that copied them from their legal
  // records: 2,357 holds on required rows, 99138 - 2357.
  // #536 whole-content wave 1 (2026-11-03) confirms 38 of the batch's 41
  // required spell rows; each drops its whole-content hold, 96781 - 38.
  // Alter Winds, Geas, Lesser and Permanency keep a named hold.
  // #544 whole-content wave 2 (2026-11-03) confirms 40 of its 43 required
  // spell rows (spells-544's 42 and Silent Image), 96743 - 40; Make Whole,
  // Transmute Potion to Poison and Monstrous Physique II keep a named hold.
  // #631 wave A (2026-11-04) assesses ten increment parents: their rows cite
  // their inventories and their notice edges the inventories' notices, so
  // the identity moves; no row's failures change (96703).
  // #617 wave B (2026-11-04) assesses eleven more the same way (96703).
  // #516 whole-content wave 3 (2026-11-04, with its fix rounds) frees 38 of
  // its 39 required spell rows (spells-516's 38 and Scrying), 96703 - 38;
  // Absorbing Inhalation keeps a named hold.
  // #615 wave D (2026-11-05) assesses nine more; held Mercy records its
  // Healer's Handbook mercies, so PZO9475 becomes a required notice row
  // (#737's), 19267 + 1 rows and 96665 + 1.
  // The waves 1-2 correction (2026-11-06) bounds 29 rows' bloodline, domain
  // and subdomain mappings: their books' notices become required, four new
  // notice rows (PZO9283, PZO9424, PZO9431, PZO9441; 19268 + 4) and three
  // optional ones turn required (PZO9443, PZO9448, PZO9460). Eight rows are
  // held at the gate, Clashing Rocks on a named hold and Cat's Grace, Mass
  // dependently omitted (96666 + 13).
  // #619 wave E (2026-11-06) assesses three parents with contextNotes: their
  // notice edges cite their inventories, so the identity moves; no row's
  // failures change (96679).
  // #631 wave F1 (2026-11-07) re-assesses ten linked feats and Spells (each
  // loses its whole-content hold, 96679 - 10) and admits five parents; Whip
  // and Sap swap their hold for a named one.
  // #628 wave F2 (2026-11-07) re-assesses 26 linked feats and Spells (each
  // loses its whole-content hold, 96669 - 26) and admits Bonus Feat (MNK) and
  // Wild Shape.
  // Wave CL1 (#527 and #542, 2026-11-08) re-assesses 60 class-list Spells and
  // the Spells their closures reach (each loses its whole-content hold,
  // 96643 - 60).
  // #780 (2026-11-08) re-binds 36 batch inventories after the caster-level
  // parse, and its fix round stores their history once: the notice authority
  // hashes them, so the identity moves; no row's failures change (96583).
  // Wave CL2 (#525 and #537, 2026-11-08) re-assesses 48: 46 lose their
  // whole-content hold, and Heroic Fortune and Unshakable Zeal swap it for a
  // named hold (96583 - 46).
  // Feat wave FW1 (#330-#332, 2026-11-09) re-assesses 39 Source-prerequisites
  // feats: 26 lose their whole-content hold and 13 swap it for a named hold
  // (96537 - 26); its skill-pair records move the notice authority.
  // Wave CL3 (#543 and #523, 2026-11-09) re-assesses 42 class-list Spells and
  // the Spells their closures reach (each loses its whole-content hold,
  // 96511 - 42).
  // Wave CL4 (#529, #531 and #540, 2026-11-09) re-assesses 41 class-list
  // Spells and the Spell their closures reach (each loses its whole-content
  // hold, 96469 - 41).
  // Feat wave FW2a (2026-11-09) re-assesses 17 Source-prerequisites feats:
  // 14 lose their whole-content hold and 3 swap it for a named hold
  // (96428 - 14).
  // Wave CL5 (#526, #535 and #546, 2026-11-09) re-assesses 40 class-list
  // Spells and the Spells their closures reach: 39 lose their whole-content
  // hold and Detect Evil swaps it for a named hold (96414 - 39).
  // Wave CL6 (#517, #519 and #520, 2026-11-09) re-assesses 53 class-list
  // Spells and the Spells their closures reach: 50 lose their whole-content
  // hold and Stone Shield, Severed Fate and Fester swap it for a named hold
  // (96375 - 50).
  // Racial-trait wave RT2 (#389-#401, 2026-11-10) re-assesses 25 Racial
  // Traits: 16 lose their whole-content hold and the nine Tiefling Skilled
  // traits swap it for a named hold (96325 - 16).
  // Wave CL7 (#521, #528 and #541, and the Harrow keys, 2026-11-10)
  // re-assesses 47 class-list Spells and the Spells their closures reach: 46
  // lose their whole-content hold and Unravel Destiny swaps it for a named
  // hold (96309 - 46).
  // readings-fix (2026-11-10) rewords the readings of nine re-assessed
  // records, so their evidence fingerprints and notice edges move the
  // identity; no row's failures change (96263).
  // party-admission-a (2026-11-12) aliases PZO9452, PZO9413, PZO9443, PZO9268
  // and PZO9491 to their reviewed pf1-content lines, so their five required
  // notice rows are verified and stop failing their six checks (96263 - 30),
  // and the Registry hash the inventory binds moves.
  // companion-e3 (#716 E3, 2026-11-13) maps the companions' wrong-pack
  // Improved Natural Armor link to the system feat, so 14 companion rows in
  // scope stop failing as broken references (96233 - 14), and rebinds the
  // companion rule resource's hash for the Mad Dog's war beast (again
  // in its fix r1, whose type change moves the rules file's hash).
  // shield-bash (2026-11-13) records the mapped shield bashes in #424's legal
  // inventory, whose bytes the notice authority hashes, so the identity
  // moves; no row's failures change (96219).
  // party-227-holds (2026-11-14) records confirmed assessments for four class
  // features in the #608, #618, #629 and #631 legal inventories, whose bytes
  // the notice authority hashes, so the identity moves; no row's failures
  // change (96219).
  // party-data-2 (2026-11-14) retires Weapon Training's stale PZO9491 hold,
  // so its row keeps two holds (96219 - 1); it records Arcane Pool's
  // assessment in #640's inventory and adds the PZO9067 confirmation and its
  // pcgen: record, checked and reviewed by the record step on a captured
  // review, which move the notice authority and the Registry hash, so the
  // identity moves.
  // monk-ac-607 (#607 S1, 2026-11-14) gives AC Bonus (MNK) its Note and
  // re-binds its assessment in #607's legal inventory, whose bytes the notice
  // authority hashes, so the identity moves; no row's failures change
  // (96218). rotation-1 gives its Modifiers the `unarmored` condition and
  // rewrites the Note, re-binding it again, and drops #608's two Armor
  // Training outstanding calculations, now computed in code: the identity
  // moves, failures stay. Its fix round gives #607's record copy the curation
  // review's reviewer and date, moving the bytes again, and its third fix
  // round names that reviewer as the repository does (`Sol (AI review) for
  // the owner`), moving them once more.
  // notice-alias-1 (2026-11-16) aliases 37 books to their reviewed
  // pf1-content lines, so the required notice rows of PZO1139, PZO9210,
  // PZO9283, PZO9293 and PZO9408 are verified and stop failing their six
  // checks (96218 - 30; three optional rows verify too), and the Registry
  // hash the inventory binds moves.
  // notice-ownline-1 (2026-11-17) adds ten books with their own Section 15
  // line to the PCGen notice books, their confirmations checked by the record
  // step and their pcgen: records reviewed, which move the notice authority
  // and the Registry hash, so the identity moves; the optional notice rows of
  // PZO1137 and PZO9055 are verified, and no row's failures change (96188).
  // records-backlog-1 (2026-11-17) checks 23 drafted records by the record
  // step, four Section 15 confirmations among them, and re-binds six trait
  // assessments in their batch inventories, which move the notice authority,
  // so the identity moves; no row's failures change (96188).
  // stats-d1 (2026-11-18) checks three rule-value records by the record
  // step, which give Channel Energy, Channel Positive Energy and Lay on Hands
  // their dice, and re-binds eight assessments whose content they change, six
  // of them also in their batch inventories, which move the notice authority,
  // so the identity moves; no row's failures change (96188).
  // stats-d2 (2026-11-17) gives every race its land speed and re-binds the
  // assessments whose content closure that moves, in 23 batch inventories,
  // which move the notice authority, so the identity moves; no row changes
  // and no row's failures change (96188). Its fix r3 checks Fleet's row and
  // re-binds two assessments, one in #389's inventory, so the identity moves
  // again; no row changes.
  // stats-dr (2026-11-19) checks the Damage Reduction's rule-value record by
  // the record step, which gives it its damage reduction, and re-binds its
  // assessment in #624's inventory, which moves the notice authority, so the
  // identity moves; no row's failures change (96188).
  // stats-d3 (2026-11-19) checks nine per-day rule-value records by the
  // record step and re-binds the five assessments whose content they change,
  // four also in their batch inventories, which move the notice authority, so
  // the identity moves; no row changes and no row's failures change (96188).
  // maxima-promote-1 (2026-11-23) checks the Magus's Arcane Pool and Extra
  // Arcane Pool per-day records by the record step and re-binds their two
  // assessments, Arcane Pool's also in #640's inventory, which moves the
  // notice authority, so the identity moves; no row changes and no row's
  // failures change (96188).
  // domain-power-reward-terms (2026-11-25) checks the four domain powers'
  // per-day records by the record step and re-binds the three assessments
  // whose fixture closures hold Fire Bolt (Balanced Offensive, Sunsoul,
  // Lavasoul), each also in its batch inventory (#371, #396, #400), which
  // moves the notice authority, so the identity moves; no row changes and no
  // row's failures change (96188).
  // pbl-notice-rows (2026-11-27) removes the inventory's notice side: the 99
  // notice rows (19272 - 99), their edges and every row's notice observation,
  // so the identity moves and the failures of those rows and observations go
  // (96188 - 16714).
  // pbl-inventory-slim (2026-11-27): content rows read no legal record, so
  // every row's contentEvidence observation and every hold a legal record
  // gave go, and the identity moves (79474 - 16666 - 1248).
  // Its fix r2 drops Magical Lineage's two citations of traits-382.json, so
  // that row's evidence and the identity move; no count changes.
  // pbl-delete-holds (2026-12-02): the #736 and #737 owners cite their issues
  // in place of two deleted files, so those rows' evidence and the identity
  // move; no count changes.
  // rule-rows-met (2026-12-05): the builder stops writing the three holds
  // whose only reason is an outstanding mechanism and public proof, on 11097
  // required rows (each held once), so the identity moves and those failures
  // go (61560 - 11097).
  // race-hold-740 (2026-12-06): the builder stops writing the #740
  // reassessment hold on the eight MVP races and their five generated
  // ability score traits, so the identity moves and those 13 failures go.
  // discrepancies-736 (2026-12-07): 110 contracts become `accepted
  // discrepancy`, which writes no #736 hold, so the identity moves and those
  // 110 required rows' hold failures go (61560 - 11097 - 13 - 110).
  // weapon-base-items (2026-12-07) adds the requirement edges of thirteen
  // specific magic weapons to their Base Items, so the identity moves; no row
  // changes and no row's failures change.
  // versatile-performance-choice (2026-12-08): nine optional rows, the types
  // of Perform the option selection emits from PCGen, each requiring
  // Versatile Performance, so the identity moves and the rows go to 19182;
  // no requirement is added.
  expect(JSON.parse(output)).toEqual({
    version: 'campaign-mvp-v1',
    identity:
      'sha256:4792e4ab25e4f3d7b2b05eb2f4944fb1c2b1ad0545731de2945b2c73f8ddb631',
    roots: 31,
    checkpoints: 420,
    rows: 19182,
    pools: 384,
    inventoryErrors: 0,
    outstandingRequirements: 61560 - 11097 - 13 - 110,
    genericComplete: true,
    launchQualified: false,
    party: 'pending',
  });
}, 70_000);
