# Party scope (`campaign-party-v1`)

Launch content is measured on the party's characters, not on the 16,745-row
launch inventory (owner decision, 2026-11-10). The party's builds are a
committed input; the party scope and its status are generated from them. A
release is built and qualified on the party scope
([Release](#release-build-and-qualification)); nothing here changes admission
or the sheet.

## The builds

[`scripts/catalog/party/party-builds.json`](../../scripts/catalog/party/party-builds.json)
is hand-kept from the owner's paper sheets of 2026-11-12, as the party-scope
research matched them to the catalog. Each character is a number (1 to 13; `4c`
is character 4's animal companion), never a player or character name. A
character has its race, its classes and levels now and at the next level, and
its catalog keys grouped by kind: `racialTraits`, `classes`, `archetypes`,
`bloodlinesAndDomains`, `classFeatures` (with hexes, rage powers and other
chosen options), `feats`, `traits`, `spells`, `equipment` and `companion`.

- An entry is `matched` (a catalog key and its name) or `unmatched` (a name
  and the research's note), so a row nobody could match is still counted.
- A fact the sheet doesn't settle is stated, never guessed: a race is `open`
  when the sheet writes none; levels are `written`, `inferred` (with the
  evidence) or `open` with every build the sheet allows; a next level is
  `open` when the sheet doesn't say which class takes it.
- Languages, deities, materials and spell consumables are not catalog rows and
  are left out.

`parsePartyBuilds` (`party-builds.ts`) refuses a name where a number belongs,
an unknown field, a key under two groups or named twice by one character, a
level in a class the character doesn't name, a next level that isn't one
more, and a companion of no character (`tests/catalog/party-builds.test.ts`).

To add something a player takes: add its key under the character and group,
then run `pnpm -s catalog:party-scope --write`. Only that character's
closure changes.

## The scope

`pnpm -s catalog:party-scope --write` imports the full catalog at the pinned
checkouts, with the chosen PCGen owners (`--pcgen`, `pcgen-owners.ts`), and
writes [`scripts/catalog/scopes/campaign-party-v1.json`](../../scripts/catalog/scopes/campaign-party-v1.json):

- **roots**: each builds key with its group and the characters naming it;
- **rows**: every entry a root needs to reconcile, each with its catalog
  kind, name and the characters that need it. The closure follows two lists:
  the admission gate's reference edges (`collectReferences`, the edges
  dependent omission follows, description links included), and the stable
  keys reconciliation's candidate adapter requires to be stored definitions
  (`candidateStableReferences` in `convex/lib/catalogCandidateDefinition.ts`:
  a pool prompt's members, a duplicate upgrade, a racial trait's races, an
  archetype's class and features, among others), read from a body the
  adapter parses (`importedCatalogEntrySchema`). The scope calls the
  adapter's own function, so the two cannot disagree; a body the adapter
  can't parse adds no adapter edges, as the adapter refuses that row itself.
  A row so reached that the gate doesn't admit is reported like any needed
  row (`tests/catalog/party-scope.test.ts`, "the candidate adapter's
  references");
- **edges**: `reference` (either list, outside description links) or
  `description` (reached only by a description link);
- **binding**: the builds file's SHA-256, the upstream commits and the
  SHA-256 of the closure's rows and edges.

It has no `rule/` rows and no checkpoints. The generator refuses a builds key
the catalog doesn't carry or whose catalog kind its group doesn't allow
(`tests/catalog/party-scope.test.ts`), and the committed builds keep each key
under its group's kind (`party-builds.test.ts`).

The file is stored as `campaign-party-records-v4`: the launch inventory's v4
stable-key rule in one self-contained file. Each row is a record under its
content key (the first 64 bits of SHA-256 over its JSON, base64url), `rows`
lists the references in key order, and every list and record is one line, so a
changed row changes only its own lines. A record that doesn't hash to its key,
a missing reference or an unused record is refused on reading.

`--check` regenerates the scope and fails, naming why, when the builds file,
the catalog's closure or the scope file itself differs; two runs give
identical bytes (`party-scope.test.ts`). The file is outside the
`campaign-mvp-inventory` budget family, under the new-file cap.

## The status

```sh
pnpm -s catalog:party-scope --status [--json]
```

The status computes admission itself, from the inputs as they are when it
runs (root, 2026-11-20): it imports the whole catalog at the pinned checkouts,
as `catalog:preview --pcgen` does, and runs the gate a build runs on it with
the committed reviewed admission. It reads no saved preview and takes no
`--preview` (the option is gone: a saved preview's admissions are not trusted,
so a status of one would be a status of another time), so whatever preview is
on disk it reports exactly the admissions a fresh preview reports now
(`reviewed-line-unverified-status-*.test.ts`,
"catalog:party-scope --status"). It
prints on stderr what it is doing and takes about five minutes, the import's
time. It refuses, with its error on stderr and no status printed (stdout
stays empty):

- before it imports, so before the progress line: a committed verification
  projection that is missing or stale, naming why (a missing one reads as
  stale, "no committed verification projection"), since its labels come from
  that projection; restore the stale input or regenerate, then run the status
  again;
- after the import, its progress line already on stderr: an import whose
  closure isn't the committed scope's (its upstream commits among it), or
  committed builds the scope isn't of; run `--write`.

If the pinned store lacks a list a reviewed-record line reads, a projection
that binds the list is refused first, as stale, its error giving how many
bound inputs changed and the paths of the first three, which name the list
only when it is among them; only a run whose
projection does not bind the list reaches the gate, which stops on its named
error ([curation](curation.md#the-227-admission-rule)). Labels
come from the current projection, as a release labels its definitions
(`labelDefinitions`).

Per character and in total it prints rows needed (the scope rows the character
reaches, its unmatched entries and its open race), admitted with their labels
(verified, unverified), held by hold reason with the notice code or record
that clears each, omitted, failed, unmatched and excepted, and, when there are
any, retained (rows `classifyGate` classes retained) with the gate's reason;
then each excepted row and name with its exception's reason, and the stale
exceptions with the reason qualification gives; then each class and race not
admitted and what it is omitted on; then one line per character: ready when
every row it needs is admitted or excepted, otherwise the first thing that
stops it, among what is neither, in group order (race first). It applies the
recorded exceptions by the rule qualification applies (`partyExceptionRule` in
`party/party-exceptions.ts`; see recorded exceptions below): a row the gate
admits is never excepted, an open race never is, and a stale exception covers
nothing. A row the gate lists as failed, held or omitted is never counted
admitted (`tests/catalog/party-status.test.ts`).
`pnpm -s mvp:status` prints in its first line that this status is the launch
measure.

## Release build and qualification

`catalog:release build --scope campaign-party-v1` builds a release for the
party scope, as `--scope campaign-mvp-v1` does for the launch inventory
([releases](releases.md#scoped-builds)). `release-scopes.ts` opens both;
the party scope is read with its builds file and its exceptions
(`party/party-release-scope.ts`).

- **Binding** (the `localData` input, as for the other scope): the version, an
  identity (`sha256:` over the decoded scope, independent of its encoding),
  the document's SHA-256, the sorted roots and a closure fingerprint (SHA-256
  of the rows' `[key, kind]`). A `--scope-manifest PATH` copy with another
  identity, a builds file that isn't the one the scope was generated from, or
  a `--previous` release binding the version with another identity is a
  finding (`tests/catalog/party-release-scope.test.ts`).
- **Import set:** the scope's `pf1/` and `pf1-content/` rows. Everything else
  is emitted from them (a class's later rows, a race's ability scores) or by
  PCGen.
- **`--pcgen`:** with the party scope, only the selected PCGen owners
  (`pcgen-owners.ts`) whose key the scope names are emitted, and every row
  they emit must be a scope row, or the import is refused. A scope row the
  pinned checkout doesn't emit, or any PCGen row of a build without `--pcgen`,
  has no candidate and fails qualification. `--pcgen` is refused for a scope
  with no PCGen rows (`campaign-mvp-v1`) and for curation candidate keys
  (`tests/catalog/pcgen-owner-emission.test.ts`,
  `tests/catalog/release-scope-build.test.ts`).

**What the build holds** (party-gates; root decision 2026-11-13): the
build's record coverage is judged over its import set, with the corpus's
reported beside it ([releases](releases.md#scoped-builds)), and it holds what
reconciliation would refuse: every imported resource discovery refuses (a
creature type or an eidolon kind; it accepts the companion, familiar and
companion feature resources, which the build releases, #784) and every
definition the stored candidate adapter refuses, with the adapter's reason,
and the gate omits what depends on them. So an artifact the build
writes reconciles; its scope can still be FAILED, and a fixture-only
activation of it is the local trial's (G3). These rows fail qualification as
`held`, with the cause the status reads from the reason: discovery refusing
its kind for a resource; for a definition, what its refusal needs (an item ability's
curated stored shape, #764; a shield's canonical weapon profile, slice
shield-bash; otherwise a body the adapter converts)
(`tests/catalog/reconciliation-holds.test.ts`).

**Qualified** (`party/party-qualification.ts`,
`tests/catalog/party-qualification.test.ts`) means every scope row, every
name the builds leave unmatched and every character's race passes, and there
is no finding. A scope row passes when the gate admits it, the import produced
it, its required notices are reviewed and the release was built; or when a
recorded exception covers it. Mechanisms, curation records and the
verified/unverified label never fail a row. A row fails with one cause:
`held` (with what clears the hold, as the status reads it), `failed`,
`dependent-omitted`, `retained`, `no-candidate`, `unreviewed-notice` or
`unreleased` (admitted, but no release was built); an unmatched name fails as
`unmatched` and an open race as `race-open`.

**Recorded exceptions**
([`party/party-exceptions.json`](../../scripts/catalog/party/party-exceptions.json)):
what the party enters as one-off entries until the catalog has it, each with
its subject (a scope row's `key`, an `unmatched` name, or a `form` the catalog
has none for), the reason, who decided and when, sorted by subject. A held row
is not an exception unless one is decided and recorded here. An exception
passes the row or name it covers only while it would fail; one whose row the
gate admits, whose key is no scope row, or whose name the builds no longer
leave unmatched is an `exception-stale` finding, so the scope fails until it
is removed.

The report (`release.scope.json` and the `content:scope` rows) lists each
row's outcome and, per character number, the rows and names that fail it and
why, how many fail only because no release was built, and whether the release
serves the character. A production activation reads its status as for any
scope: QUALIFIED activates, FAILED and an unreported scope are refused, a
fixture activation ignores it
(`convex/catalogReleaseActivation.integration.test.ts`).
