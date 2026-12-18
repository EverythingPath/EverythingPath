# Party scope

Launch is measured on the numbered campaign characters and companion 4c.
The private `everythingpath-catalog` repository owns the builds and exceptions
in `scripts/catalog/party/`, the generated scope, admission checks and detailed
authoring guide in `docs/catalog-import/party-scope.md`. Run
`pnpm catalog:party-scope --status` there for the current breakdown.

## Release build and qualification

The installer and upgrade check accept `campaign-party-v1`, `campaign-party-v2`,
`campaign-party-v3` and `campaign-party-v4`. Each version requires all 14 builds
(1 through 13 and 4c) exactly once. The [release pair](releases.md) must be
QUALIFIED, with a matching report and no unresolved requirements.
An agreed exception is a choice to enter manually or skip. It does not grant
permission to publish the excluded material. [Check the party](../owner-trial.md#check-the-campaign-party)
in a fresh trial, including save, edit, reload and level-up.

For the December 12 trial the owner chose Human for 1, 2, 6 and 12. The
inferred Paladin 4 for 12 fits the written base attack bonus and Lay on
Hands. Use Sorcerer 9 and Bard 4 as trial levels for 5 and 13. The original
evidence still allows the lower levels. The players decide the next classes
for 6 and 7 during play.

**4c paper discrepancy.** Use the animal companion table per the owner's
13 December decision. Effective levels 8 and 9 give 7 and 8 Hit Dice
respectively. Keep the handwritten 6 only as a comparison.

The printed Section 15 notices on page 32 of Alchemy Manual (PZO9445) and
Martial Arts Handbook (PZO9493) were checked independently. The registry
records their full text and hashes. The corresponding PCGen checks still
report a missing block and a block for other books. The party uses the
printed notices. For 6 and 7 the two flagged descriptions contain a deity
name or a setting location. Keep both descriptions out of the release and
enter the affected options on the character. The separately sourced
Scaled Fist feature records do not release the
archetype.

The report (`release.scope.json` and the `content:scope` rows) lists each
row's outcome and, per character number, the rows and names that fail it and
why, how many fail only because no release was built, and whether the release
serves the character. A production activation reads its status as for any
scope: QUALIFIED activates, FAILED and an unreported scope are refused, a
fixture activation ignores it
(`convex/catalogReleaseActivation.integration.test.ts`).
