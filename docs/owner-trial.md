# Trying the builder with the party's content (`pnpm dev:trial`)

`pnpm dev:trial` runs the character builder in your browser, on your own
machine, with the party's content. It is a trial: what you create in it stays
on its own local instance, and one command removes it again.

## What you get

- The web app against a local Convex backend of its own, under Character Sheet
  authority, with the party's Catalog Release active. You sign in with your
  Clerk development accounts, create a campaign and build characters.
- A list of the party’s characters by number. Check it in the terminal or
  `.local-convex/owner-trial/characters.txt`. A complete entry includes any
  agreed manual exceptions.

## Get the catalog

Run `pnpm install` in the application checkout. [catalog.lock.json](../catalog.lock.json)
identifies the exact prebuilt release and scope report. You can run the
application without the catalog repository or any upstream checkouts.

On first use, get the approved pair from your release operator. Keep
`release.json` and `release.scope.json` together. Numbered pairs such as
`release-1.json` and `release-1.scope.json` work too.

```bash
pnpm catalog:fetch /path/to/release.json
```

Alternatively, set `EP_CATALOG_SOURCE` in your shell to a private directory
or HTTPS base URL. Put `release.json` and `release.scope.json` together under
`<base>/<artifactFingerprint>/<artifact.sha256>/<report.sha256>/` using
the three hashes in `catalog.lock.json`. If needed, use
`EP_CATALOG_TOKEN` for bearer authentication. Redirects are rejected.
Keep the token private and out of Git. Run `pnpm catalog:fetch` to verify
the files or let your first trial fetch them. Ordinary `pnpm dev` also
prefetches when a source is configured. It leaves the development database
and its current catalog unchanged.

The cache lives in `~/.cache/everythingpath/releases`. Override the parent
directory with `EP_CATALOG_CACHE`. The app checks both files against the
lock, verifies all batches and checks the scope report against the embedded
qualification and rows. Once cached, the release works offline. Clerk still
requires a connection. To replace a damaged cache entry, run
`pnpm catalog:fetch /path/to/release.json` with the original files.

### Adopt a different release

A maintainer can run `pnpm catalog:update /path/to/release.json` with an
approved local pair. This validates and caches the files and updates only
the application’s lock file. Review its diff and test a fresh trial before
committing it. This command never deploys or activates content.

A fresh instance needs a standalone release built without `--previous`.
A release built against an active comparison base is for an existing
deployment. Use the separate release procedure for production.

## Before you start

The command checks each of these and stops with a message when one is missing.

- **Docker**, with the daemon running. The command pulls the pinned Convex
  backend image from ghcr.io only if your machine does not have it yet;
  ordinary `pnpm dev` uses the same image, so you may have it already.
  Missing Docker prints `Local development failed:
  Docker is not reachable; start the Docker daemon and retry`; an image it
  cannot pull prints `Local development failed: The pinned local Convex
  backend image is missing and could not be pulled; check Docker and network
  access to ghcr.io`.
- **Clerk development keys**, the same ones `pnpm dev` uses:
  `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_…` and `CLERK_SECRET_KEY=sk_test_…`
  in `.env` or `.env.local` (see the [README](../README.md)). Missing or
  non-development keys print `Local development failed. Check Docker, Clerk
  development keys, and the local backend.`; keys from two different
  applications print `… Clerk secret and publishable keys belong to different
  applications`. Sign-in also needs the network.
- **The locked catalog** from the [setup above](#get-the-catalog).

## Run it

```bash
pnpm dev:trial
```

It prints, in order:

1. `Target: local owner-trial Convex (ep-dev-…); persistent Docker data.` It
   starts the trial's own backend container, then deploys the functions
   (Convex's own output follows).
2. `Party scope QUALIFIED for release <n>.` and one line per character.
   An incompatible, incomplete or unqualified pair stops the installation.
3. Lines such as `start: …`, `backfill: …`, `activate: …`, `publish: …`,
   `smoke: …` and `reopen: …`. It prepares the release on the trial backend,
   then moves the empty instance to Character Sheet authority with that
   release active, checks it and reopens it for editing.
4. `Local Convex ready at http://127.0.0.1:…; synchronized N development
   identities.` It copies your Clerk development users into the trial
   backend, then starts the web app; Next.js prints its `Local:` address.

Ctrl+C stops it (`Stopping the owner trial, please wait.`). The container
stops; its data stays for the next run.

**A rerun resumes.** The trial verifies the recorded release against the
lock before continuing an interrupted migration or serving an open trial.
If the lock changes, preserve the original trial or
[start a fresh one](#refresh-after-pulling-new-code-or-content).

## Sign in and build a character

1. Open the `Local:` address Next.js printed.
2. Sign in with a user of your Clerk development application.
3. On **Campaigns**, choose **New campaign** and name it.
4. Open the campaign's **Characters** page and choose **New character**.

## Check the campaign party

Use a fresh trial after a catalog change. Check that the release report
names the same [party scope](catalog-import/party-scope.md#release-build-and-qualification)
as `catalog.lock.json`, says `QUALIFIED` and lists 1 through 13 and 4c.
A complete line counts agreed exceptions. The sibling catalog repository
holds `../everythingpath-catalog/scripts/catalog/party/party-exceptions.json`
and `../everythingpath-catalog/scripts/catalog/party/party-builds.json`.
It does not tell you which choices have been made on a saved sheet.

Use the numbered builds in that repository for the
race, current levels, features, feats, traits, gear and spell names. For each
row below, create a separate character in the same campaign. Check the
class grants before adding chosen features. Put weapons in **Attacks** so
they have attack routines. Check a statistic’s breakdown and reload the page.
Change a base score by two, confirm the change in another member’s browser,
then use **Level up**, check the new class and reload both browsers. A
nonmember opening either sheet URL should see “This character isn’t available.”
After creating the whole party and the alternate builds, reload the campaign
character list in both member sessions. Check the names and levels and open
a character from the list. An outsider should see no rows.

| Sheet | Levels to try | What to check |
| --- | --- | --- |
| 8 | Magus 4 → 5 | Choose Bladebound. Check Black Blade and a single counting Arcane Pool. Give the warhammer +1 and record Shocking Grasp. Look for Bonus Feats at 5. Keep Knowledge Pool in the notes until [Magus 7](https://legacy.aonprd.com/ultimateMagic/spellcasters/magus.html). |
| 3 | Cleric 8 → 9 | Select Fire and Healing. Check the four granted powers and one domain slot per nonzero spell level. At Wisdom 20, Fire Bolt and Rebuke Death each have eight uses. |
| 13 | Bard 4 → 5 | With Charisma 18 and Extra Performance, check 20 then 22 rounds. Choose Oratory for Versatile Performance. Check that Diplomacy and Sense Motive also offer the Perform total. Check Lore Master at 5. |
| 4 and 4c | Barbarian 8 → 9 | Choose Mad Dog. Create a companion supported by the Barbarian. On its sheet choose Tyrannosaurus, add 4c’s feats and gear, and check Current and Permanent. Reopen 4c after advancing 4. |
| 6 | Cleric 5 / Monk 1 → 7 | Try a Cleric level on one character and a Monk level on another. Keep the scimitar choice and domain features. Turn off Rebuke Death when using Restorative Touch. Record Aura of Heroism for Cleric 8 in the notes. |
| 7 | Bloodrager 4 / Monk 1 / Dragon Disciple 3 → 9 | Try one copy per possible next class. Check the bloodline, Breath Weapon and the temporary Bloodrage preview. Record Weapon Focus twice, choosing Claw and Bite. |
| 1 | Witch 6 → 7 | Check the familiar, selected hexes, Extra Hex and recorded spells. |
| 2 | Ranger 7 → 8 | Equip the composite longbow, select Arrow as ammunition and add Flaming to the arrow. Check Acid and Alchemist’s Fire, then the new Favored Terrain increment. |
| 5 | Sorcerer 9 → 10 | Choose the Efreeti bloodline. Add the planned Selective Spell at 10. |
| 9 | Fighter 3 → 4 | Check Bravery, shield and axe, then the level 4 bonus feat. |
| 10 | Bloodrager 4 → 5 | Follow the detailed regression check below. |
| 11 | Wizard 4 → 5 | Choose Exploiter Wizard, check Arcane Reservoir and add Potent Magic at 5. |
| 12 | Paladin 4 → 5 | At Charisma 16 check five uses of Lay on Hands, then Divine Bond at 5. |

Use Human for 1, 2, 6 and 12. Paladin 4 is inferred. The owner chose the
higher trial levels for 5 and 13. The lower alternatives are Sorcerer 8 → 9
and Bard 3 → 4. The next class for 6 and 7 remains the player’s choice.

On 4c enter the starting scores shown under the selected species. Apply one
Intelligence increase to reach the paper’s score of 3. In
**Attacks** add the natural attack Bite with Medium damage 1d8 and create a
routine for it. With the [species advancement](https://legacy.aonprd.com/bestiary/dinosaur.html#dinosaur-tyrannosaurus),
the sole melee bite deals 2d6 plus twice the Strength modifier before other
bonuses. Look for a second bite at −5 on a full attack at level 9.
**Paper discrepancy for 4c.** The owner chose the [companion table](https://legacy.aonprd.com/coreRulebook/classes/druid.html#animal-companions-184)
for this campaign. It gives 7 Hit Dice at effective level 8 and 8 at level 9.
Enter 6 in **Daily tracking → Paper Hit Dice** and save. Check the warning
before and after advancing. The paper value never changes statistics.

Use **Create one-off** for Lethal Stance on 4, Ecclesitheurge and Domain
Mastery on 6, Scaled Fist on 7 and Carefully Hidden on 10 and 12. Choose
Archetype, Class feature or Trait as appropriate. Link Ecclesitheurge to
Cleric and Scaled Fist to Monk. Remove the empty modifier
for a name alone. An entry with just a name records no mechanical changes.
Use the modifier fields for any bonuses the player can supply. Leave
unidentified traits on 4 and 6 and the unread second-level spell on 11 blank.

### Daily tracking

Choose **Show tracking** on the full sheet. Enter spells in individual
prepared slots. Use the extra slots labelled by domain or school where shown.
Mark a prepared slot spent or increase the spent count for spontaneous
casting. Cantrips cast at will do not spend a slot. For 6, use **Include
other lists** in the spell browser to look up spells such as Heroism and
agree on domain choices with the GM. Recording a preparation leaves the
Cleric list and known spells unchanged.

Choose **Save tracking**, then reopen the sheet. **Restore daily uses**
clears spent slots and daily ability uses when saved. It keeps preparations,
stock, effects and the paper comparison.

Acid, Alchemist’s Fire and Tanglefoot Bag start with one use each. Follow
the reminders for the ranged touch attack and effects. Record any ongoing
effect and target with **Add effect**. For 4c open **Track a special attack**. Use 0 rounds for ongoing
bleed or a prone target. Remove the effect when it ends. The player resolves attacks, saves, damage and recovery
and updates the number of rounds left.
For a wand or potion, choose **Sheet entries → Add entry → Item**, check
**Consumable** and remove the blank modifier. Record its name there so it
doesn’t consume a spell known. In **Daily tracking**, enter the actual
number of items or charges remaining and decrease it after each use.

## Try character 10

This checks the party build
through the browser. The [automated case](../convex/partySheets.integration.test.ts)
uses Constitution 12 and leaves the Human ability bonus undecided.

1. Choose Human and set the first class level to Bloodrager. Use **Level up**
   three times. With Constitution 12, look for 11 rounds of Bloodrage per day.
2. In **Catalog → Browse catalog**, add Abyssal Bloodrager Bloodline.
   Check that Abyssal Claws (BLO) and Demonic Bulk each appear once without
   adding them by hand. Add Lucerne Hammer and Agile Breastplate. Open the
   Armor Class breakdown and check that the breastplate contributes +6.
3. Select Power Attack, Combat Reflexes, Weapon Focus and Reactionary.
   Under **Create one-off**, choose **Trait**, remove the blank modifier and
   save `Carefully Hidden (Human; Keleshite)`. Record Long Arm and Shield
   under **Open spells**.
4. Reload. For a persistence check, replace Power Attack with Selective
   Channeling, the edit used by the automated case. Advance to Bloodrager 5
   and reload again. Check the replacement, the other choices and the two
   bloodline grants. At Constitution 12, Bloodrage should show 13 rounds.
5. Check the same sheet URL as another member of the campaign organization
   and as a nonmember. The member should see the changes. The nonmember
   should see “This character isn’t available.”

## Refresh after pulling new code or content

An existing trial keeps its original release. If the lock changes, use a
separate checkout for a new trial when you need to preserve the original
database. If you are ready to **delete every character in this trial**,
stop the server and run

```bash
pnpm dev:trial --discard
pnpm dev:trial
```

## Undo

`pnpm dev:trial --discard` removes exactly three things, and prints `Discarded
the trial instance ep-dev-…, its data and ….`:

- the trial's container, only if it carries this checkout's trial label;
- its Docker volume `ep-dev-…-data`, the trial's database with every campaign
  and character you created there;
- its directory `.local-convex/owner-trial/` (the built release, reports,
  `characters.txt` and the trial backend's credentials).

Stop a running trial with Ctrl+C first. It leaves the pulled Docker image,
your Clerk users and `public/build-identity.json` (ignored by git; ordinary
builds write it too). A container with the trial's name that this checkout did
not create is left alone, with a message naming `docker inspect`.

## What it never touches

- **Your ordinary `pnpm dev` instance and its data.** The trial has its own
  container name, volume and directory, derived from the checkout path plus
  `#owner-trial`, and refuses to run if they would be `pnpm dev`'s. Moving to
  sheet authority has no way back, which is why it never happens there.
- **Cloud deployments.** The command takes no deployment flags (any
  flag but `--discard` is refused), blanks every `CONVEX_*` variable from your
  shell and `.env` files, targets only the backend it started itself, and runs
  every release and migration step as a local target, never production. Each
  of those steps still runs its own checks (loopback address, instance name,
  key).
- **Your `.env` files** are read, never written. **Clerk** is only read.

Tests: `tests/local-convex-owner-trial.test.ts` and
`tests/initial-migration-local-trial.test.ts`.

## If the trial stops

If local Convex reports `IsolateNotClean` during release preparation, run
`pnpm dev:trial` again from the same checkout. The trial can resume on the
existing volume. Discarding it deletes the characters you created.

For troubleshooting, share the error and the relevant parts of
`characters.txt`, `trial-release.json` or `release/release-<n>.scope.json` from
`.local-convex/owner-trial/`. Keep the environment files and
`local-admin.key` private.
