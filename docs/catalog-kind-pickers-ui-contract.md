# Pickers that load their own catalog choices: presentation contract (kind-choices-data, PRD #251)

The feat and trait pickers load their own choices; the class and Archetype blocks do once this slice's screen part lands; every other picker still reads the sheet's whole catalog list (`catalogView.definitions`), which every viewer received again on every sheet write until the sheet read it by its sources (release-choice-parts; While the sheet holds its catalog list, below). Each picker is to load only what it shows, when it shows it (`catalogChoices.byKind`, `catalogChoices.byIds`: [Catalog scopes](character-sheet/catalog-scopes.md)), and the list then leaves the read. This contract fixes, for every picker, what a player sees while its list loads, fails or is dropped.

The hook and the feat and trait picker's view model exist and are tested (`kind-choices-data`), and the feat and trait pickers load their own choices through them (`kind-choices-feats`), as specified here. Races and Browse catalog each have a section their own slice completes; classes and archetypes have theirs (B4).

## The hook

`useCatalogChoices({ scope, snapshot, request, isOpen })` in `src/components/character-sheet/use-catalog-choices.ts`:

- `scope`: the route's `CharacterScope`.
- `snapshot`: the sheet read (`controller.catalogSnapshot`). The hook reads only its Character's `_id` and `catalogView.releaseNumber`.
- `request`: `{ kind: 'byKind', definitionKind }` for one kind (any listed kind but `spell`, which does not type-check), or `{ kind: 'byIds', ids }` for the definitions among at most 256 IDs.
- `isOpen`: whether the picker or block that shows the choices is open.

It returns one of four states:

| State                                               | When                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{ kind: 'closed' }`                                | `isOpen` is false, or there is no sheet. Nothing is asked and nothing is kept: reopening asks again and reads `loading`.                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `{ kind: 'loading' }`                               | Asked, with no answer yet: from each ask (opening, `retry`, another kind or other IDs) until the new subscription's first answer, never an answer the client still holds from before the ask. An answer whose `releaseNumber` is not the sheet's `catalogView.releaseNumber` is dropped and also reads `loading`, as the Spell browser does. A ready list whose sheet moves to another release reads `loading` until the new release's answer arrives. A `null` answer, a Character without a sheet, also reads `loading`: the sheet's own unavailable state replaces the picker. |
| `{ kind: 'ready', definitions, heldDefinitionIds }` | The answer for the sheet's own release. By IDs, `ready` also has `missingIds`, the asked IDs whose own row the answer does not hold, and `retry`, for a view that reads a missing ID as a failure. An asked global the campaign prefers a copy of is answered as stored with the copy beside it, as the sheet's load holds both.                                                                                                                                                                                                                                                  |
| `{ kind: 'failed', retry }`                         | The query refused or failed. The failure stays in the picker, where `useQuery` would throw it to the route's error page (`src/app/characters/error.tsx`). `retry()` subscribes again, so the server runs the query again; until the new answer the state reads `loading`, never the earlier failure and never `closed`. A refusal that repeats, such as a kind with too many rows, reads `failed` again. `retry` is the same function on every render.                                                                                                                            |

How it waits: the hook subscribes through the Convex client's `watchQuery` and reads only what an update after its own subscription brings (`watch.onUpdate`), the way the repository's query client restarts a failed query (`restartFailedSubscription`, `src/lib/convex-query-client.ts`). The client keeps a query's last result after its last subscriber leaves, until its next transition, and builds a new `Error` on each read of a failure, so a result read at once could be the answer to an earlier subscription. Two hooks open on the same question share one client subscription, and the later one reads `loading` until the next answer, which may be the next sheet write: give each question one hook at a time, as below.

Each subscription reads the Character document, which every sheet write changes, so it runs again on every write while it is open. Subscribe only while the choices are shown.

### While the sheet holds its catalog list

Until the list leaves the read (B6) the sheet holds the whole list (`catalogView.definitions`), joined from its sources (`useCompleteCharacterSheet`: the Character's own choices, its campaign's and the release's globals in parts, of which a sheet write reads only the first again). While it does, a `byKind` request asks nothing and is answered from the list: `closed` while `isOpen` is false, otherwise `ready` at once, with the list's definitions of that kind in the list's order and the held IDs among them. It never reads `loading` or `failed`, so those lines and Try again do not show; everything else a picker shows is as specified below. `byIds` is asked as before.

The list's rows of a kind are what `byKind` answers: the same definitions in the same order and the same held IDs (`expectKindsAreListRows` in `tests/catalog-choice-sources.ts`, over the table of definition shapes with and without a release and on a release of several windows; on a copy of production's data on 2026-12-19, all 12 listed kinds for each of its 7 Characters). The sheet's own list puts the Character's definitions the sheet uses first, so among a kind's own rows the order can differ from `byKind`'s. The `definitions` and `heldDefinitionIds` arrays stay the same while a later list holds the same rows of the kind.

Why: the class and Archetype questions are open with their blocks, so each ran again on every sheet write, for every viewer, reading about 335 kB together (223 kB and 112 kB on release 19) for rows the sheet already held. Before the list leaves the read, a kind's read has to stop following sheet writes, for instance by answering from the Character's own rows, the campaign's and the release's parts of that kind; otherwise every mounted block reads its kind again on every write. The state object is new on every render; while the answer is the same, its `definitions` and `heldDefinitionIds` arrays and its `retry` are the same, so memoize on the state's `kind` and on those.

Tests mock `convex/react`'s `useConvex` with `useFakeConvex` from `catalog-choices-test-fixture.ts`, a stand-in for the client that behaves as it does: one subscription per question, shared; a result kept until the next transition; a new `Error` on each read of a failure. `answerCatalogChoices('byKind', args, answer)` is one transition: it answers a question, or refuses it when given an `Error`. `catalogChoicesServer.asks` lists what reached the server:

```ts
vi.mock('convex/react', async () => ({
  useQuery: …, // as the test already mocks it
  useMutation: …,
  useConvex: (await import('./catalog-choices-test-fixture')).useFakeConvex,
}));
beforeEach(resetCatalogChoicesServer);
```

Convex's own client runs against the repository's WebSocket fixture (`tests/convex-websocket.ts`) in `use-catalog-choices-convex.test.tsx`: a retry after a failure, and a quick reopen after a ready list, each read `loading` while the server's replies are paused.

## Feats and traits (`kind-choices-feats`)

### What subscribes when

One subscription for the Feats & traits block, for the slot whose picker is open: `byKind` of that slot's kind (`feat`, or `trait` for the trait slots and the drawback). None while no picker is open. Opening another slot's picker of another kind changes the question, and the new kind's picker shows `Loading traits…`, never the old kind's cards.

### The view model

`buildSelectionPickerView(snapshot, { slot, choices, isReadOnly, isSaving, stagedId, replacingName })` (`slot` with its `id`, `kind` and `label`; `replacingName` the name of the pick the slot holds when choosing replaces it, else `null`) in `character-sheet-selections-view-model.ts` gives:

- `list`: one of
  - `{ kind: 'loading', status }`
  - `{ kind: 'failed', alert, retryLabel, retry }`
  - `{ kind: 'empty', status }`
  - `{ kind: 'ready', candidates, searchLabel, listLabel }`

  `candidates` are the slot's kind only, sorted by name, each a `SelectionCandidateView` as today. They are the cards the list-built picker shows for the same sheet: the sheet's version for the same ID, held ones with the retired reason, and no original beside its campaign's preferred copy (`selection-picker-view-model.test.ts`, "a ready … picker shows the same cards, …").

- `isSearchEnabled`: true only when `list` is ready.
- `isChoosingEnabled`: false while loading, failed, empty, saving or under read-only maintenance.
- `isChoosingDescribedByReason`: true under read-only maintenance.
- `staged`: one of
  - `{ kind: 'none' }`
  - `{ kind: 'staged', candidate }`
  - `{ kind: 'waiting' }`: something is staged and the list is loading or failed; keep the staged ID and show no card.
  - `{ kind: 'gone', notice }`: the ready answer no longer offers the staged card.
- `texts`:
  - `title`: `Choose a feat`, `Choose a trait` or `Choose a drawback`, or `Replace Power Attack` when choosing replaces a pick;
  - `titleSlot`: ` for Level 1 feat`, read by screen readers after the title (`sr-only`);
  - `dragHint`: `Tap a card, or drag it into the selection area.`, for a fine pointer;
  - `tapHint`: `Tap a card to choose it.`, for a coarse one;
  - `confirm`: the button for the staged card, `Add Dodge`, or `Replace with Dodge` when choosing replaces a pick, `Saving…` while it saves; `null` while no staged card is shown.

`previewSelectionFromChoices(snapshot, input, ready)` previews from the answer. It equals `previewSelectionSlot` for the same definitions. For a cached preview use `createSelectionSlotPreview(snapshot, ready.definitions)`, memoized on `snapshot` and `ready.definitions`.

The preview seam: `SelectionPicker` keeps taking its preview through `controls.preview`, as today. Its default is the answer-backed preview: `character-sheet-selections.tsx` passes down the controller's `selections` with `preview` replaced by the cached preview above (null while the list is not ready). A test that renders the picker with its own `controls` keeps them, so the existing `selection-picker.test.tsx` cases with a null preview ("a slot the sheet no longer offers refuses the card with a reason and stages nothing") and a throwing one ("a preview that cannot be worked out never blocks the choice") keep their titles and assertions unchanged.

The view model supplies these texts and no others, and the component writes none of them: `selectionPickerCopy` (for `feat` and for `trait`: `loading`, `failed`, `empty`, `search` and `list`; then `retry`, `gone`, `dragHint`, `tapHint` and `saving`) and the view's `texts` (`title`, `titleSlot`, `dragHint`, `tapHint` and `confirm`), the same file. Every other text of the picker stays in the component, unchanged from today; among them `No feats match “…”.`, `Showing 30 of …`, `Close picker`, `Drop a card here`, `None selected`, the fallback of a preview that cannot be worked out (`Prerequisites can’t be shown right now. You can still add it.`), the Choice and Level gained fields, the unavailable reasons (`describeUnavailable`) and the save feedback.

### States and literal texts

| State                                 | Feat picker                                                                                                                 | Trait picker                                  | Role and pattern                                                                                                                                             |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Loading, first open                   | `Loading feats…` in place of the search and the cards                                                                       | `Loading traits…`                             | `<p role="status" tabIndex={-1}>` (focusable by script only, see Focus), styled as the Spell browser's loading line (`spell-browser.tsx`, `BrowserResults`)  |
| Ready                                 | the search (`Search feats`), the hint and the cards (`Feats`), as today                                                     | `Search traits`, `Traits`                     | as today                                                                                                                                                     |
| Empty                                 | `No feats available`                                                                                                        | `No traits available`                         | the existing muted line, in the same status line as Loading                                                                                                  |
| Failed (a refusal or any error)       | `Feats could not be loaded.` and a `Try again` button that calls `retry`                                                    | `Traits could not be loaded.` and `Try again` | `FailedLoadCard`'s sentence and button inline, not as a card: `<div role="alert">` holding the sentence and an outline `Button`. No server message is shown. |
| Answer from another release           | reads as Loading: `Loading feats…`                                                                                          | `Loading traits…`                             | as Loading                                                                                                                                                   |
| Staged card dropped by a ready answer | `That card is no longer available. Nothing changed.` in the existing feedback line                                          | the same                                      | the existing `<p role="status">` feedback                                                                                                                    |
| Staged card while loading or failed   | the selection area shows no card; the Add button is not shown                                                               | the same                                      | as today with nothing staged                                                                                                                                 |
| Maintenance (read-only)               | the list loads and search works; cards cannot be staged and the Add button is disabled, described by the block's one reason | the same                                      | `MaintenanceReasonScope` (already around the block) and `useMaintenanceReasonId`, as today                                                                   |
| Saving                                | cards cannot be staged; `Saving…`                                                                                           | the same                                      | `SaveFeedback`, as today                                                                                                                                     |
| Offline, never loaded                 | stays Loading: the app has no offline state                                                                                 | the same                                      | as Loading                                                                                                                                                   |

No copy names a kind, a definition, a limit or a row count.

A staged card whose kind changed is, to a picker that loads one kind, a card its list no longer offers: it reads as gone (`That card is no longer available. Nothing changed.`), and nothing is saved.

### Focus

Focus never falls to the page. While a picker is open, its list area has exactly one home element in every state of the table above:

- the search field when the list is ready (it has cards);
- the status line when it is loading or empty: one `<p role="status" tabIndex={-1}>` whose text changes (`Loading feats…`, `No feats available`), focusable by script only and never a tab stop;
- the Try again button when it has failed.

The home element reads the list's state alone (`list.kind` of the view). A staged card (shown, waiting or dropped), a save in progress and maintenance do not change it. So a staged card dropped by a ready answer leaves the search field as home when the answer still has cards, and the status line (`No feats available`) when it has none. An answer from another release and a list never loaded read as loading.

Four clauses move focus, and only these:

1. **Open:** opening a picker moves focus to the home element of the state it opens in. The block keeps one `byKind('trait')` question for the trait slots and the drawback, so a Drawback picker opened while the block's trait list has already failed opens on Try again.
2. **Try again:** pressing it moves focus to the status line (`Loading feats…`).
3. **Taken away:** after any change of the picker, if the element that had focus can no longer hold it (it is no longer in the picker, or it is disabled), focus moves to the first that can take it: the home element of the new state, then the picker's own group (named by its title, it handles Escape; `tabIndex={-1}`, never a tab stop). The rule does not read which element it was (a card, Add, a field, among others) or why (removed, or disabled by a pending save, maintenance or a retiring answer). Controls keep their native `disabled`. An empty answer keeps the status line, and focus with it.
4. **Left alone:** an element that stays in the picker and can take focus keeps focus, and focus outside the picker is never taken: cards that arrive after the player has moved on never take focus.

The search field takes focus by these clauses only.

### Files and the lines the UI role may change

- `character-sheet-view.tsx` (the `<CharacterSheetSelections>` element) and `character-sheet-blocks-test-fixture.tsx` (the same element): add `scope={scope}` and `snapshot={controller.catalogSnapshot}`.
- `character-sheet-selections.tsx`: take the two props, and pass each `SelectionSlotGroup` `controls` with the answer-backed `preview` (the preview seam). After `const [picker, setPicker] = useState…`, find the open slot (`view.slots.find((slot) => slot.id === picker?.slotId)`) and call `useCatalogChoices({ scope, snapshot, request: { kind: 'byKind', definitionKind: openSlot?.kind ?? 'feat' }, isOpen: openSlot !== undefined })`. Pass `choices` and `snapshot` to each `SelectionSlotGroup` in place of `candidates={view.candidates}`.
- `selection-slot-group.tsx`: replace the `candidates` prop with `choices` and `snapshot`, and pass them to `SelectionPicker`.
- `selection-picker.tsx`: replace the `candidates` prop with `choices` and `snapshot`. Build the view with `buildSelectionPickerView`, memoized on `snapshot`, the choice state's `kind`, its `retry`, its `definitions` and its `heldDefinitionIds`, `slot`, `replacingName` (`replacing?.name ?? null`), `maintenance.readOnly`, `isSaving` and `stagedId`. With neither the state's `kind` nor its `retry` among the inputs, a picker stays on Loading when its list fails with no sheet change (`selection-picker-view-model.test.ts`, "with no sheet change, a picker that was loading reads the failure and Try again once its list fails"); either alone is enough to leave Loading, and both are listed. Render `list`, `staged` and `texts` as in the table, and move focus as in Focus. Use the view's `isChoosingEnabled` where the picker uses `isDisabled` for staging, and keep `aria-describedby={reasonId}` on Add. Stage from `list.candidates`, take the preview through `controls.preview` (the preview seam above), and drop the local filter and sort. `describeUnavailable` keeps its texts for a card no longer offered, a retired card and a slot no longer on the sheet; every card is the slot's kind, so it has no text for another kind.
- Tests: the new file below. Existing tests in `selection-picker.test.tsx` and `character-sheet-selections.test.tsx` may change only how they supply the choices (props, or a `byKind` answer through the fake in place of `catalogView.definitions`), each keeping its title and assertions.

The UI role does not change:

- `use-character-sheet.ts`, `character-sheet-view-model.ts` and `buildCharacterSheetView`: `candidates` stays in the sheet view until the list leaves the read (B6).
- The view model, the hook, any `convex/` file, `use-character-spell-browser.ts`, or the race, class, archetype or Browse catalog code.

### Tests to add

Add them to `src/components/character-sheet/character-sheet-selections-choices.test.tsx`, through role and label queries over `CharacterSheetBlocks blocks={['selections']}`, with `convex/react` mocked as above. Use one test per state per picker, titled:

1. `a feat picker shows Loading feats… until its list arrives, then the cards`
2. `a trait picker shows Loading traits… until its list arrives, then the cards`
3. `a feat picker asks for feats only while it is open; closing it drops the question`
4. `a trait picker asks for traits only while it is open; closing it drops the question`
5. `opening a trait picker after a feat picker shows Loading traits…, never the feats`
6. `a feat picker drops a list from another release and keeps Loading feats…`
7. `a trait picker drops a list from another release and keeps Loading traits…`
8. `a failed feat list reads "Feats could not be loaded." and Try again asks again`
9. `a failed trait list reads "Traits could not be loaded." and Try again asks again`
10. `a failed feat list leaves the rest of the sheet in place`: the route's error page is not shown.
11. `a feat picker with no feats on offer reads No feats available`
12. `a trait picker with no traits on offer reads No traits available`
13. `under maintenance the feat picker lists and disables choosing, described by the reason`
14. `under maintenance the trait picker lists and disables choosing, described by the reason`
15. `while a feat pick saves, no feat card can be staged and the button reads Saving…`
16. `while a trait pick saves, no trait card can be staged and the button reads Saving…`
17. `a staged feat waits while its list loads: no card, no Add button and no gone notice`
18. `a staged trait waits while its list loads: no card, no Add button and no gone notice`
19. `a staged feat that the new list no longer offers reads That card is no longer available. Nothing changed.`
20. `a staged trait that the new list no longer offers reads That card is no longer available. Nothing changed.`
21. `a feat picker's cards, their order and the retired mark are those the sheet's catalog list gave`
22. `a trait picker's cards, their order and the retired mark are those the sheet's catalog list gave`
23. `opening a feat picker focuses Loading feats…, and the search field once the cards arrive`
24. `Try again moves focus to Loading feats…, and the search field takes it when the cards arrive`
25. `a failure after Try again moves focus from Loading feats… to the new Try again`
26. `cards that arrive after focus has left Loading feats… leave focus where it is`
27. `a list that goes back to loading moves focus from the search field to Loading feats…`
28. `opening a drawback picker while the trait list has failed focuses Try again`
29. `a list that goes back to loading while Add has focus moves focus to Loading feats…`
30. `a staged feat the new list no longer offers, with other feats left, moves focus from Add to the search field`
31. `a new list that still offers the staged feat leaves focus on Add`
32. `a staged feat dropped by a list with no feats moves focus from Add to No feats available`
33. `Enter on Add while its save is pending moves focus to the search field, and Escape closes the picker`
34. `maintenance beginning while Add has focus moves focus to the search field, and Escape closes the picker`
35. `a new answer that marks the focused card retired moves focus to the search field, and Escape closes the picker`

Cases 23 to 27 and 29 to 32 use the feat picker; case 28 opens a trait slot's picker, fails the trait list, then opens the Drawback picker. Cases 33 to 35 use the feat picker and press Escape where focus lands; no case puts focus on the group, because no state disables a home element. The trait picker renders through the same component. Offline, never loaded, is the pending case of 1 and 2: with no answer the picker stays on Loading. The existing `selection-picker.test.tsx` cases with a null and a throwing preview stay as they are (the preview seam).

## Races (B3: `kind-choices-races`, then `kind-choices-races-screen`)

The view model exists and is tested (`kind-choices-races`). Nothing is mounted yet: the app behaves as before. The screen part (`kind-choices-races-screen`, the UI role) builds from this section.

### What subscribes when

- **Races:** one `byKind('race')` question while the Race block is mounted, asked in `character-sheet-races.tsx`, with a race chosen or not. It is handed to the cards, the race equivalence choices and "Alternate racial traits". Never one per card, per row or per choice. On the party release about 64 index ranges and 60 KB read per sheet write; on the MVP-sized release about 70 and 57 KB (kind-choices-races phase 1).
- **Racial traits:** one `byKind('racialTrait')` question while "Alternate racial traits" is open, asked in `character-sheet-races.tsx`; none while it is closed. Open, it reads about 75 index ranges and 117 KB per sheet write on the party release, about 508 and 860 KB on the MVP-sized release. The whole kind is asked: the disclosure lists other races' alternates too, as the sheet's list did, and a stored racial trait names its race only in its release body.
- **What is selected asks nothing:** the recorded race's card, a selected alternate's row with its replacements and their names, the standards the replacement editor offers, the +2 ability choice, the race's rows, facts and statistics come from the sheet, which holds each of them.
- **In one sentence:** the race question is asked while the Race block is mounted and the racial trait question while "Alternate racial traits" is open, the same under maintenance.

### The view model

`buildRaceChoicesView(snapshot, { races, racialTraits, isReadOnly })` in `race-choices-view-model.ts` (`races` is the race question's state, `racialTraits` the racial trait question's, `closed` while the disclosure is shut; `isReadOnly` is `maintenance.readOnly`) gives:

- `cards`:
  - `list`, one of:
    - `{ kind: 'loading', status }` (also for `closed`)
    - `{ kind: 'failed', alert, retryLabel, retry }`
    - `{ kind: 'empty', status }`
    - `{ kind: 'ready' }`
  - `options`: the cards (`RaceOptionView`). Ready, the same cards `buildCharacterSheetRacesView(snapshot, list).raceOptions` gave, field for field (the answer's held ones marked retired, the races it does not offer marked as not offered), in the answer's order with no sort added: the Character's own races first in creation order, as `byKind` gives them (the sheet's list gave them in its load's order, newest first), then the other races in the answer's order, which is the list's, then the races only the sheet holds (an inactive row's race, say). Until the race answer is ready the cards are No race and exactly one card for each active race row, and no other race the sheet holds. The card is, in this order: the row's own definition, when the sheet's cards (`listRaceOptions` over the sheet alone) have it; else the first of the sheet's cards with the row's Rule Identity; else (a statistics copy held alone) a card built from the row's own definition: its name, size and creature types. No second card of the same Rule Identity. Empty is a ready answer that leaves no card.
  - `selectedRaceId`: the checked card; `null` checks No race. Ready, the card `findSelectedRaceId` gives, as with the sheet's list; until the race answer is ready, a card that is shown (the active race row's) or `null`.
  - `isChoosingEnabled`: false under maintenance only. No race is a card in every state.
- `equivalenceFor(row)`: a race equivalence choice (`RaceEquivalenceControl`) for a `RacialChoiceRowView` (`races.choiceRows`):
  - `value`, `options` and `emptyLabel` (null: the control's own `Choose race`);
  - `isMissing`: the blue outline, only from a ready answer;
  - `isEnabled`: false while the races load or fail and under maintenance;
  - `isDescribedByFailure`: true after a failure.

  Ready, the options are `listRaceEquivalenceOptions` over the answer's race names (`listRaceNames`: a race named after the first of its choosable definitions in the answer's order); a saved race the answer does not offer as choosable (absent, or held as retired) reads `Unavailable race`, disabled. While the races load, the saved value shows with `Loading races…` in place of its name (`emptyLabel` reads it too). After a failure the choice shows empty. An answer never clears or changes the saved value: only the player's choice saves.

- `alternates`:
  - `list`, one of:
    - `{ kind: 'closed' }`
    - `{ kind: 'loading', status }`
    - `{ kind: 'failed', alert, retryLabel, retry }` (`retry` asks again every question that failed)
    - `{ kind: 'empty', status }`
    - `{ kind: 'ready' }`
  - `options` (`RacialTraitOptionView`): ready only when both answers are, and then the same options the sheet list's `traitOptions` gave, field for field, in the answers' order: a Character's own alternates in creation order, oldest first (the sheet's list gave them newest first), then the released ones in the answer's order, which is the list's. Until then only the alternates the sheet records as Selections; closed, none.
  - `isChoosingEnabled`: true only when ready and not under maintenance.
- `selectedAlternateOptions`: each recorded alternate's option from the sheet alone (`listSelectedAlternateOptions(snapshot)`), for its row's own controls (`RacialRowChoices`, `RacialReplacementControl`) in place of `races.traitOptions`.
- `isChoosingDescribedByReason`: true under maintenance.
- `changeSignature`: `raceChangeSignature(snapshot)`, the sheet's own rows alone. `useCharacterSheetRaces` already reads it.

The view model supplies these texts and no others: `raceChoicesCopy` and `alternateRacialTraitsCopy` (whose `trigger`, `Alternate racial traits`, is the disclosure's button, the heading it replaces). Every other text stays in the components, unchanged: among them `No race`, `Race saved.`, `Saving race…`, `Choose race`, `counts as`, the cards' facts, `Replaces …`, `Belongs to another race`, `Other races` and the save feedback.

### States and literal texts

| State                                         | Race cards (`race-picker.tsx`)                                                                                                        | Race equivalence (`race-equivalence-choice.tsx`)                                                          | Alternate racial traits (`racial-trait-options.tsx`)                                                                        | Role and pattern                                                                                         |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Closed                                        | —                                                                                                                                     | —                                                                                                         | only the button `Alternate racial traits` (`aria-expanded="false"`); nothing asked                                          | `DormantGroup`'s button (`character-sheet-grants.tsx:68-83`)                                             |
| Loading, first ask                            | `Loading races…` under the Race label, then No race and one card for each active race row (rule 2), all choosable                     | the saved value reads `Loading races…`, disabled; never `Unavailable race`                                | `Loading alternate racial traits…` in the opened disclosure, then the recorded alternates' cards, their checkboxes disabled | `<p role="status" tabIndex={-1}>`, as the feat picker's loading line                                     |
| Ready                                         | the cards in the answer's order (rule 1)                                                                                              | the options, each race named after its first definition in the answer's order (rule 1)                    | the cards in the answers' order (rule 1)                                                                                    | the existing cards and controls                                                                          |
| Empty                                         | `No races available.` (exists) in the same status line, then No race, choosable                                                       | a saved race reads `Unavailable race`, disabled                                                           | `No alternate racial traits available.` (exists), in the same status line                                                   | as Loading                                                                                               |
| Failed                                        | `Races could not be loaded.` and `Try again` (calls `retry`), then the cards of Loading, the active race row's checked, all choosable | an empty, disabled choice described by `Races could not be loaded.` (`aria-describedby` the alert's `id`) | `Alternate racial traits could not be loaded.` and `Try again`, then the recorded alternates' cards, disabled               | `<div role="alert">` holding the sentence and an outline `Button`, as the feat picker; no server message |
| Answer from another release                   | reads as Loading                                                                                                                      | reads as Loading                                                                                          | reads as Loading                                                                                                            | as Loading                                                                                               |
| Maintenance (read-only)                       | the cards load and show; every card and No race disabled, described by the block's reason (`race-picker.tsx:72,83,86`, as now)        | disabled, as now                                                                                          | the disclosure opens, or stays open; the cards load and show, checkboxes disabled, described by the block's reason          | `MaintenanceReasonScope` and `useMaintenanceReasonId`, as now                                            |
| An answer arrives, or arrives again unchanged | no `Race or racial traits changed.` notice (rule 3)                                                                                   | no notice                                                                                                 | no notice; the cards stay                                                                                                   | —                                                                                                        |
| Offline, never loaded                         | stays Loading                                                                                                                         | stays Loading                                                                                             | stays Loading                                                                                                               | as Loading                                                                                               |

No copy names a kind, a definition, a limit or a row count.

**The open disclosure stays open** when maintenance starts (its cards disabled, described by the reason), when the race is switched or cleared (its options follow the sheet and the answers), and when a ready answer is followed by a failure (it reads Failed; a focused checkbox passes focus to `Try again`). It closes only by its button. The disclosure starts closed on every visit of the sheet and its open state is not stored (root, 2026-12-12; the owner's to overrule: showing the alternates always would read about 0.86 MB on every sheet write while a race is chosen on the MVP-sized release).

### The four rules

1. **Order.** The cards come in the answer's order as `byKind` gives it, a Character's own races in creation order within each range, then the races only the sheet holds (`mergeRaceCatalog`). No sort is added. The opened disclosure's cards come in the answers' order too: a Character's own alternates in creation order, oldest first, where the sheet's list gave them newest first. Where a Character holds several choosable definitions of one race, an equivalence choice names the race after the first in the answer's order (the Character's own oldest), where the sheet's list named it after the newest.
2. **A loading block shows only what the sheet records.** Until the race answer is ready the cards are No race and exactly one card for each active race row: the row's own definition, when the sheet's cards (`listRaceOptions` over the sheet alone) have it; else the first of the sheet's cards with the row's Rule Identity; else (a statistics copy held alone) a card built from the row's own definition: its name, size and creature types. No second card of the same Rule Identity, and `selectedRaceId` names a card that is shown (or is `null`, No race). Until both answers are ready the opened disclosure's cards are the recorded alternates'. A race or alternate the sheet merely holds (the Character's own homebrew, an inactive row's race, a detached race's original) is not shown.
3. **An answer is never a change by another player.** The block's change signature reads the sheet's own rows alone (`raceChangeSignature(snapshot)`); no answer is passed to `useCharacterSheetRaces`.
4. **Every state has a focus home** (Focus, below).

A selected alternate's own controls never wait for an answer: they read `selectedAlternateOptions`, whether the disclosure is open or not. A recorded alternate keeps its row's controls from the sheet alone, also where another race that the sheet does not hold lists it as a standard (the sheet's list hid them there).

### Focus

The feat picker's rule (Focus, above) applies, with B4's `useHomeFocus` (`use-home-focus.ts`, `isHomeAskedOnMount: false`: the Race block is not opened by the player). The home element is:

- **Race cards:** the checked card in every state: No race or the active race row's card. Its focus target is the card's native radio input (`src/components/ui/radio-group.tsx:59`, which `race-picker.tsx` renders through `RadioGroupItem`), found as `input[type="radio"]:checked` in the group. A focused card that leaves or is disabled passes focus to it. `Try again` moves focus to it. Whenever the checked card is disabled, for whatever reason (maintenance, a save in flight, its race no longer offered), the home is the cards' group (`role="radiogroup"`, `tabIndex={-1}`).
- **Alternate racial traits:** opening and closing leave focus on the button. Inside the opened disclosure the home element is the status line when loading or empty, `Try again` when failed, and the fieldset (`tabIndex={-1}`) when ready. A focused checkbox that leaves or is disabled passes focus to it. `Try again` moves focus to the status line; a failure that replaces a focused status line moves focus to `Try again`.
- **Race equivalence:** not a list area. Like a save, a change that disables a focused choice moves nothing.

### Files and the lines the UI role may change

- `character-sheet-view.tsx` (the `<CharacterSheetRaces>` element, lines 248–257 at `fbc5fa0e`, as at `da00f48a`) and `character-sheet-blocks-test-fixture.tsx` (the same element, lines 146–156): add `scope={scope}` and `snapshot={controller.catalogSnapshot}`; drop `raceNames`. B4's screen part moves these elements (lines 260–269 and 298–308 there) without changing them: stack on it.
- `character-sheet-races.tsx`:
  - take `scope` and `snapshot`;
  - ask the two questions (`useCatalogChoices`, `isOpen: true` for races, the disclosure's state for racial traits);
  - build `buildRaceChoicesView`, memoized on `snapshot`, each state's `kind`, `retry`, `definitions` and `heldDefinitionIds`, and `maintenance.readOnly`;
  - `optionsByEntry` (lines 105–109) from `selectedAlternateOptions`;
  - the `<RacePicker>` element (lines 150–155) takes `view.cards` and the failure's `id`;
  - the `<RacialTraitOptions>` element (lines 197–202) moves into the disclosure, in `DormantGroup`'s pattern (`character-sheet-grants.tsx:56-88`: a button with `aria-expanded` and `aria-controls`, the content rendered only while open);
  - `raceNames` (lines 71, 80, 135, 211) gives way to `view.equivalenceFor`.
- `race-picker.tsx`: lines 78–130 render `cards.list` and `cards.options` as in the table, No race always first; `isDisabled` (line 72) adds `!cards.isChoosingEnabled`; the group gets `tabIndex={-1}` and `useHomeFocus`'s root.
- `racial-trait-options.tsx`: `RacialTraitOptions` (lines 125–173) renders `alternates.list` and `alternates.options`; the legend (lines 135–137) gives way to the trigger, the fieldset named by it (`aria-labelledby`); the empty line (lines 138–141) comes from `list`; `TraitOptionCard`'s `isDisabled` (line 69) adds `!alternates.isChoosingEnabled`.
- `race-equivalence-choice.tsx`: lines 33–41 and 50–67 take a `RaceEquivalenceControl` in place of `raceNames`: `value`, `options`, `emptyLabel ?? 'Choose race'`, `isMissing`, `disabled={!control.isEnabled || isDisabled}`, `describedBy` the failure's `id` when `isDescribedByFailure`.
- `racial-row-choices.tsx`: `raceNames` (lines 21, 28, 39) gives way to the control.
- Tests: the new file below. The existing files that mount the block, `character-sheet-races.test.tsx`, `racial-statistics-editor.test.tsx`, `race-equivalence-choice.test.tsx` and the blocks' tests, may add the new props and the `convex/react` mock and change how they supply the choices, each keeping its titles and assertions. Existing tests of the alternates' cards may open "Alternate racial traits" in their setup; nothing else of them changes.

The UI role does not change:

- `use-character-sheet.ts`, `use-character-sheet-races.ts`, `buildCharacterSheetView` or `character-sheet-races-view-model.ts`. `sheet.races` keeps the rows, the choice rows, the standards and the race rows until the list leaves the read (B6).
- The view models, the hook, `use-home-focus.ts`, any `convex/` file, or class, Archetype, Browse catalog or pool pick code.

### Tests to add

Add them to `race-choices.test.tsx`, through role and label queries over `CharacterSheetBlocks blocks={['races']}`, with `convex/react` mocked as for feats:

1. `the Race cards show Loading races… until the race list arrives, then the cards, and No race stays choosable`
2. `one race question is asked while the Race block shows; a racial trait question only while Alternate racial traits is open, and closing it drops the question`
3. `the Race cards drop a list from another release and keep Loading races…`
4. `a failed race list reads "Races could not be loaded." and Try again asks again`
5. `a race list with no races on offer reads No races available. and No race stays choosable`
6. `while the race list loads the cards are No race and one card for each active race row, the checked one shown, never another race the sheet holds`
7. `the Race cards and the retired mark are those the sheet's catalog list gave, in the answer's order as byKind gives it, a Character's own races in creation order within each range, then the races only the sheet holds`
8. `under maintenance the Race cards show with choosing disabled, described by the reason`
9. `a saved race equivalence reads Loading races… while the race list loads and never Unavailable race`
10. `after a failed race list a saved race equivalence is an empty, disabled choice described by "Races could not be loaded."`
11. `Alternate racial traits start closed; opened, they read Loading alternate racial traits… until both lists arrive, then the cards`
12. `a failed racial trait list reads "Alternate racial traits could not be loaded." and Try again asks again every list that failed`
13. `opened Alternate racial traits with none on offer read No alternate racial traits available.`
14. `opened Alternate racial traits drop a list from another release and keep Loading alternate racial traits…`
15. `under maintenance Alternate racial traits open and show their cards, choosing disabled and described by the reason`
16. `with Alternate racial traits closed and no list, a selected alternate's row shows what it replaces and its replacements editor`
17. `a race or racial trait list arriving, or arriving again unchanged, shows no Race or racial traits changed. notice` (rule 3)
18. `an unrelated sheet write while Alternate racial traits are open keeps their cards and shows no Race or racial traits changed. notice`
19. `another player's race edit shows Race or racial traits changed.`
20. `a focused race card that leaves sends focus to the checked card`
21. `Try again in the Race cards moves focus to the checked card`
22. `opening and closing Alternate racial traits leave focus on the button`
23. `Try again in Alternate racial traits moves focus to Loading alternate racial traits…`
24. `a racial trait list failing while Loading alternate racial traits… has focus moves focus to Try again`
25. `a focused alternate's checkbox that leaves sends focus to Loading alternate racial traits…`

The data cases are in `race-choices-view-model.test.ts`: one per state per column, plus rule 1 ("a ready race answer gives the cards and the retired mark the sheet's catalog list gave, the Character's own races in creation order, then the races only the sheet holds"; "a saved race equivalence is named after the first of the race's definitions in the answer's order, the Character's own oldest, where the sheet's list named it after the newest"), rule 2 ("until the race answer is ready the cards show no unselected race the sheet holds"; "after Detach, while the race answer loads, the cards are No race and the detached copy alone, checked, though the sheet holds its original"; "a statistics copy held alone, while the race answer loads, is one card built from its own definition, checked"), rule 3 ("a race answer arriving, or arriving again unchanged, is never a change by another player") and the sheet alone ("a selected alternate's options, replacements and their names come from the sheet, with the disclosure closed and no answer, as the list gave them").

## Classes and archetypes (B4: `kind-choices-classes`, then `kind-choices-classes-screen`)

The view models exist and are tested (`kind-choices-classes`). Nothing is mounted yet: the app behaves as before. The screen part (`kind-choices-classes-screen`, the UI role) builds from this section.

### What subscribes when

- **Classes:** one `byKind('class')` question for the sheet, asked in `character-sheet-view.tsx` while Class Levels shows a level, or while the next level's class panel is open on a sheet with none. It is handed to every reader: the class rows, Rules used, the class panels, the Rules panel and the Archetype groups. Never one per row, per panel or per group. About 320 index ranges and under 210 KB per sheet write (root, 2026-12-11) when it is asked of the server; while the sheet holds its catalog list it is answered from the list and asks nothing (The hook, above).
- **Archetypes:** one `byKind('archetype')` question while the Archetype block is mounted, asked in `character-sheet-archetypes.tsx`; answered from the sheet's catalog list while the sheet holds it.
- **A switch target's class features:** one `byIds` question, while the Rules panel has a chosen version or copy (`candidate`) naming class features the sheet does not hold: `classSwitchFeatureIds(snapshot, classChoices, candidate)`, asked with `isOpen` only when that list has IDs. The preview needs them. Switching a 2nd-level Monk with a note on Evasion to the Unchained Monk lists Evasion as going dormant without the Unchained Monk's features, and nothing with them (`class-choices-view-model.test.ts`, "switching a Monk to the Unchained Monk previews another result …"). What is asked follows the features the target names, not whether it is a copy: switching to a copy whose class features the sheet holds asks nothing ("a switch to a copy whose class features the sheet holds asks for none and previews at once"), and a copy naming features the sheet does not hold asks for them. `byIds` answers each asked feature as stored and, for a global the campaign prefers a copy of (another Character's Customize), that copy beside it, as the switch write's sheet load holds both.
- **Pool picks** ask nothing: they read the sheet (`buildPoolPicksView(snapshot)`).
- **Under maintenance** the class and Archetype questions are still asked: what shows with the sheet still shows. The panels do not open, so the `byIds` question is never asked.

### The view models

`buildClassChoicesView(snapshot, { choices, isReadOnly })` in `class-choices-view-model.ts` (`choices` is the class question's state; `isReadOnly` is `maintenance.readOnly`) gives:

- `panel`, one of:
  - `{ kind: 'loading', status }` (also for `closed`)
  - `{ kind: 'failed', alert, retryLabel, retry }`
  - `{ kind: 'empty', status }`
  - `{ kind: 'ready', choices }`

  `choices` are the cards `buildCharacterSheetClassesView(snapshot, list).choices` gives today, equal, the answer's held ones marked retired, in the answer's order, with no sort added: the Character's own classes first in creation order, as `byKind` gives them, then the rest as today. The Archetype groups' cards follow the same rule.

- `isUnspecifiedEnabled`: always true. Unspecified is a card in every state.
- `isChoosingEnabled`: false under maintenance. The class fields and Rules used do not open.
- `isChoosingDescribedByReason`: true under maintenance.
- `preview(classEntryId, entryId?)`: a Prestige card's entry, from a ready answer; else null.
- `rulesUsedFor(entryId)`: `{ kind: 'hidden' }`, or `{ kind: 'shown', choices, isOpenEnabled }` from a ready answer with two or more choices. `choices` are today's `rulesChoicesFor`.
- `rowChoices` and `isVersionChange(previous, next)`: what a row's class field validates against. They come from a ready answer, else from the sheet's own classes.
- `classOf(classEntryId)`: a row's class `{ name, hitDie }`, from the sheet.
- `firstLevelOfClass(entryId)`: as today, from a ready answer, else from the sheet.
- `pickNextLevelClass(card)`: what a card chosen for the next level keeps of itself.
- `nextLevelClass(picked)`: the class Level up adds. It takes `picked: PickedNextLevelClass | null`, the block's state, `null` until the player picks.

`buildClassSwitchPreview(snapshot, { classes, features, entryId, classEntryId })` gives one of:

- `{ kind: 'loading', status }`
- `{ kind: 'failed', alert, retryLabel, retry }`
- `{ kind: 'ready', description, isSwitchEnabled }`

`description` is `describeClassDefinitionSwitch`'s, the `ClassSwitchPreview`'s `description`, or `null` when nothing would switch. `features` is the `byIds` state, `closed` when nothing is asked. The target is the sheet load's own last step, `projectHeldCatalog` (`src/lib/catalog-copy-references.ts`), over the target, the sheet's rows and the answer's. A feature the answer still names missing, one really gone, gives `failed`, its `retry` asking again.

`buildArchetypeChoicesView(snapshot, { archetypes, classes, isReadOnly })` in `archetype-choices-view-model.ts` gives:

- `groups`: today's class groups (`ArchetypeClassView`), each with:
  - `list`, one of:
    - `{ kind: 'loading', status }`
    - `{ kind: 'failed', alert, retryLabel, retry }` (`retry` asks again every question that failed)
    - `{ kind: 'empty', status }`
    - `{ kind: 'ready' }`
  - `isChoosingEnabled`

  Until both answers are ready, `options` are the cards a recorded Selection names, and no others. Ready, they are today's.

- `isChoosingDescribedByReason`
- `changeSignature`

The view models supply these texts and no others: `classChoicesCopy` and `archetypeChoicesCopy`. Every other text stays in the components, unchanged.

### States and literal texts

| State                                                 | Class panel (`class-level-class-picker.tsx`)                                                                                                                                                                                                                                      | Rules used and the Rules panel (`class-rules-control.tsx`)                                                                                                                                                                                          | Archetype group (`archetype-class-group.tsx`)                                                                   | Role and pattern                                                                                         |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Loading, first ask                                    | `Loading classes…` under the panel description, in place of the class cards; Unspecified stays a card and choosable                                                                                                                                                               | Rules used is not shown                                                                                                                                                                                                                             | `Loading Archetypes…` under the group heading; the sheet's selected Archetype card stays, its checkbox disabled | `<p role="status" tabIndex={-1}>`, as the feat picker's loading line                                     |
| Ready                                                 | the cards, as today                                                                                                                                                                                                                                                               | as today                                                                                                                                                                                                                                            | the cards, as today                                                                                             | as today                                                                                                 |
| Empty                                                 | `No classes available.` (exists) above Unspecified, in the same status line                                                                                                                                                                                                       | not shown (fewer than two choices)                                                                                                                                                                                                                  | `No Archetypes available for this class.` (exists), in the same status line                                     | as Loading                                                                                               |
| Failed                                                | `Classes could not be loaded.` and `Try again` (calls `retry`); Unspecified usable                                                                                                                                                                                                | not shown; the failure is in the class panel                                                                                                                                                                                                        | `Archetypes could not be loaded.` and `Try again`                                                               | `<div role="alert">` holding the sentence and an outline `Button`, as the feat picker; no server message |
| Switch preview loading                                | —                                                                                                                                                                                                                                                                                 | `Loading class features…` in the preview's place; Switch all not shown                                                                                                                                                                              | —                                                                                                               | as Loading                                                                                               |
| Switch preview failed                                 | —                                                                                                                                                                                                                                                                                 | `Class features could not be loaded.` and `Try again`, also when a feature is missing; Switch all not shown                                                                                                                                         | —                                                                                                               | as Failed                                                                                                |
| Answer from another release                           | reads as Loading                                                                                                                                                                                                                                                                  | Rules used hidden; an open Rules panel closes (Focus)                                                                                                                                                                                               | reads as Loading                                                                                                | as Loading                                                                                               |
| Maintenance (read-only)                               | the class fields and the next-level field show and do not open, described by the block's reason; the panel never opens and asks nothing; a class panel open when maintenance begins closes as if dismissed: nothing is chosen, a staged class stays staged, and its question ends | Rules used shows from the loaded answer, disabled, described by the reason; the Rules panel and the switch preview never open and ask nothing; a Rules panel open when maintenance begins closes as Cancel closes it, and its `byIds` question ends | the cards load and show; checkboxes disabled, described by the block's reason                                   | `MaintenanceReasonScope` and `useMaintenanceReasonId`, as today                                          |
| An answer arrives, or arrives again unchanged         | no notice                                                                                                                                                                                                                                                                         | no notice                                                                                                                                                                                                                                           | no `Archetypes or replaced features changed.` notice (rule 1)                                                   | —                                                                                                        |
| Class answer drops or reloads after a next-level pick | the next-level field keeps the picked class's name; Level up adds that class (rule 2)                                                                                                                                                                                             | —                                                                                                                                                                                                                                                   | —                                                                                                               | —                                                                                                        |
| Offline, never loaded                                 | stays Loading                                                                                                                                                                                                                                                                     | Rules used not shown                                                                                                                                                                                                                                | stays Loading                                                                                                   | as Loading                                                                                               |

No copy names a kind, a definition, a limit or a row count.

### The two rules

1. **An answer is never a change by another player.** The Archetype block's change signature reads the sheet's own rows alone (`archetypeChangeSignature(snapshot)`, `view.changeSignature`). No answer is passed to `useCharacterSheetArchetypes`, whose signature line the screen part replaces with that function.
2. **A picked next-level class stays picked.** The block keeps `PickedNextLevelClass` (`pickNextLevelClass(card)`, or `{ kind: 'unspecified' }`), never only an ID. `nextLevelClass(picked)` gives the class, its name and its hit die in every state, a ready answer refreshing them. Level up sends `nextLevelClass(picked)?.classEntryId`, never Unspecified in its place.

### Focus

The feat picker's rule (Focus, above) applies to the class panel and the Rules panel, with the screen part's extracted `useHomeFocus`. The home element is:

- **Class panel:** the checked card (`[role="radio"][tabindex="0"]`, as `onOpenAutoFocus` finds it today) when ready or empty (when empty, Unspecified: checked when no class is staged; a staged class keeps it unchecked by rule 2, and it stays home and the tab stop); the status line when loading; Try again when failed. The fallback is the panel itself (`SheetContent`).
- **Rules panel:** the checked card in every state, because the panel opens only from a ready answer. Try again in the switch preview moves focus to the preview's status line. When the preview arrives, focus taken from that line goes to the checked card. If the class answer leaves ready while the panel is open, the panel closes and focus goes to the Rules used trigger if it is still shown, else the row's class field.
- **Maintenance beginning** with the class panel or the Rules panel open closes it (the table); focus goes where that close sends it (the class field, or Rules used), and while that is disabled to the first that can take focus: the row's class field, then its `Level N` heading; for the next level, its line (`Level N as`, `tabIndex={-1}`).
- **Archetype group:** the home element is the status line when loading or empty, Try again when failed, and the group (`role="group"`, `tabIndex={-1}`) when ready. A focused checkbox that is disabled or removed passes focus to the home element. Try again moves focus to the status line; a failure that replaces a focused status line moves focus to Try again.

### Files and the lines the UI role may change

- `character-sheet-view.tsx` (above `return`, and the `<ClassLevels>` and `<CharacterSheetArchetypes>` elements) and `character-sheet-blocks-test-fixture.tsx` (the same):
  - ask the class question;
  - keep `isClassPanelOpen` for a sheet with no level;
  - pass `classChoices`, `scope` and `snapshot={controller.catalogSnapshot}` to both blocks, and `onClassPanelOpenChange` to Class Levels.
- `class-levels.tsx`:
  - build `buildClassChoicesView`, memoized on `snapshot`, the state's `kind`, `retry`, `definitions` and `heldDefinitionIds`, and `maintenance.readOnly`;
  - replace `pickedNextClass` and `nextClassChoice` (lines 173–178) and Level up's `levels.add(…)` (line 313) by rule 2;
  - pass the view down.
- `class-level-class-picker.tsx`: `ClassPickerPanel` and `ClassPicker` render `panel` and Unspecified as in the table. The trigger's name comes from `classOf`, or from `nextLevelClass` for the next level. Add an optional `onOpenChange`.
- `class-level-choices.tsx`: the row's class field wiring (line 139, `<ClassPicker>` and its `value`), including showing an unsaved class from the answer.
- `class-level-row.tsx`: `findClass`, `findFamilyName`, `isFirstOfClass` and the form's `classChoices` and `isClassVersionChange` (lines 42–61, 114–123) read `classOf`, `rulesUsedFor`, `firstLevelOfClass`, `rowChoices` and `isVersionChange`.
- `class-rules-control.tsx`: `choices` (line 253) from `rulesUsedFor`; `hasCastingLinks` (line 37) from the ready `panel.choices`. In `RulesPanel`, ask `byIds` for the candidate and render `buildClassSwitchPreview` in place of `previewRulesSwitch` (lines 134–135, 185–215).
- `class-definition-switch-notice.tsx`: `resultVersionName` and `fallbackName` (lines 19–29, 53–57) from `rulesUsedFor` and `classOf`.
- `character-sheet-archetypes.tsx`: ask the Archetype question, build `buildArchetypeChoicesView`, and use its `groups` in place of `archetypes.classes` (lines 56, 92–107).
- `archetype-class-group.tsx`: lines 63–85 render `list`; the group's root (line 47) becomes focusable (`tabIndex={-1}`) and takes `useHomeFocus`'s `root`.
- `selection-picker.tsx`: `useHomeFocus` (line 176) moves to its own module for the class panel, the Rules panel and the Archetype groups. The feat and trait pickers keep their behaviour and their tests unchanged.
- `archetype-card.tsx`: line 57 adds `!group.isChoosingEnabled` to `isDisabled`.
- `use-character-sheet-archetypes.ts`: the `signature` (lines 39–56) becomes `archetypeChangeSignature(snapshot)`.
- Tests: the new file below. Existing tests in `class-levels.test.tsx`, `character-sheet-archetypes.test.tsx` and the blocks' tests may change only how they supply the choices, each keeping its title and assertions.

The UI role does not change:

- `use-character-sheet.ts`, `use-character-sheet-classes.ts` or `buildCharacterSheetView`. `controller.classes` keeps the writes, statuses, notices and favored-class rewards until the list leaves the read (B6).
- The view models, the hook, any `convex/` file, or races, Browse catalog or pool pick code.

### Tests to add

Add them to `class-choices.test.tsx`, through role and label queries over `CharacterSheetBlocks blocks={['levels', 'archetypes']}`, with `convex/react` mocked as for feats:

1. `the class panel shows Loading classes… until the class list arrives, then the cards, and Unspecified stays choosable`
2. `Rules used shows once the class list arrives, never before`
3. `one class question serves the rows, the panels, Rules used and the Archetypes; none while no level is shown, unless the next level's class panel is open`
4. `a class panel drops a list from another release and keeps Loading classes…`
5. `a failed class list reads "Classes could not be loaded." in the panel and Try again asks again`
6. `a class panel with no classes on offer reads No classes available.`
7. `under maintenance the class fields and Rules used show, do not open, and are described by the reason; nothing is asked for class features`
8. `the class panel's cards and the retired mark are those the sheet's catalog list gave, in the answer's order as byKind gives it, a Character's own classes in creation order within each range`
9. `a switch preview reads Loading class features… until the target's features arrive, then what the switch changes`
10. `a failed switch preview reads "Class features could not be loaded." and Try again asks again`
11. `a switch to a copy whose class features the sheet holds asks for no class features`
12. `an Archetype group shows Loading Archetypes… until its list arrives, keeping the selected Archetype's card`
13. `a failed Archetype list reads "Archetypes could not be loaded." and Try again asks again`
14. `an Archetype group with none on offer reads No Archetypes available for this class.`
15. `under maintenance the Archetype cards show with choosing disabled, described by the reason`
16. `an Archetype group's cards and the retired mark are those the sheet's catalog list gave, in the answer's order as byKind gives it, a Character's own Archetypes in creation order within each range`
17. `an Archetype list arriving, or arriving again unchanged, shows no Archetypes or replaced features changed. notice` (rule 1)
18. `a class picked for the next level stays picked when the class list drops or reloads, and Level up adds it` (rule 2)
19. `opening the class panel focuses Loading classes…, and the checked card once the cards arrive`
20. `Try again in the class panel moves focus to Loading classes…`
21. `Try again in the switch preview moves focus to Loading class features…, and the checked card takes it when the preview arrives`
22. `a class list from another release closes an open Rules panel and returns focus to Rules used or the class field`
23. `Try again in an Archetype group moves focus to Loading Archetypes…`
24. `an Archetype list failing while Loading Archetypes… has focus moves focus to Try again`

The data cases are in `class-choices-view-model.test.ts` and `archetype-choices-view-model.test.ts`: one per state per block, plus rule 1 ("an Archetype answer arriving, or arriving again unchanged, is never a change by another player") and rule 2 ("a class picked for the next level stays picked, with its name and hit die, when the class answer drops, and a reload refreshes them").

## Browse catalog (B5: `kind-choices-browse`, then `kind-choices-browse-screen`)

The view models exist and are tested (`kind-choices-browse`). Nothing is mounted yet: the app behaves as before. The screen part (`kind-choices-browse-screen`, the UI role) builds from this section.

Browse catalog's shape (root's ruling, **the owner's to overrule**): on opening, nothing is chosen and nothing is asked. The player chooses what to browse; the search runs within that choice. Class features and Spells list what this Character's sheet holds and are never asked by kind. What a player loses against today:

- You can no longer search every kind of entry at once: choose what to browse first.
- Class features lists the features this Character's sheet has, not other classes' features.
- A campaign's homebrew class feature or spell shows here only once this Character has it.

A search across everything would cost a search index, a schema and parser change.

### What subscribes when

- **Browse catalog:** one `byKind(section)` question, while Browse catalog is open with a section that is asked by kind: `useCatalogChoices({ scope, snapshot, ...catalogBrowserQuestion({ isOpen, section }) })` in `catalog-browser.tsx`. None while it is closed, while nothing is chosen, or with Class features or Spells chosen. Choosing another section changes the question.
- **A Definition panel:** one `byIds([definition._id])` question, while the panel is open (and with it its editor, or the editor Customize for campaign opens) and the sheet is not under read-only maintenance: `useCatalogChoices({ scope, snapshot, ...definitionPanelQuestion(definition._id, { isOpen, isReadOnly: maintenance.readOnly }) })` in `catalog-definition-panel.tsx`. A panel opened from a card and one opened from a sheet row ask the same way.
- Nothing else. Add to sheet, Save to catalog, Detach and the Catalog block's notice ask nothing.

`scope` is not in the catalog context today: `sheet-catalog-context.tsx` adds it to `SheetCatalogValue` (lines 14–18) and to the provider's value (lines 81–83, `value={{ catalog, snapshot: snapshot ?? null }}`), from the provider's own `scope` prop (line 74). That file is the screen part's.

### The view models

`catalog-browser-view-model.ts`:

- `catalogBrowserSections`: the sections, in the Sheet entries order: `race`, `racialTrait`, `archetype`, `classFeature`, `feat`, `trait`, `manual`, `item`, `spell`, `spellEffect`, `condition`. Every kind Add to sheet takes (`isSelectableCatalogSheetEntryKind`), so the list's own filter by selectable kind goes.
- `catalogBrowserSectionLabel(section)`: each section's option, the Sheet entries section titles (`sectionTitles`, `character-sheet-grants-view-model.ts`, lines 75–89), except Races, which those titles name in the singular: `Races`, `Racial traits`, `Archetypes`, `Class features`, `Feats`, `Traits`, `Personal adjustments`, `Items`, `Spells`, `Spell Effects`, `Conditions`.
- `catalogBrowserQuestion({ isOpen, section })`: `{ request, isOpen }` for the hook, above.
- `buildCatalogBrowserView(snapshot, { section, choices, search })`, with `section` the chosen one or `null`, `choices` the question's state and `search` the field's text, gives:
  - `chooser`: `{ legend, options }`, each option `{ section, label, isChecked }`.
  - `search`: `{ label, value, isEnabled }`. `value` is the kept text in every state; `isEnabled` only when `list` is ready.
  - `list`, one of:
    - `{ kind: 'unchosen', status }`
    - `{ kind: 'loading', status }` (also for `closed`)
    - `{ kind: 'failed', alert, retryLabel, retry }`
    - `{ kind: 'empty', status }`
    - `{ kind: 'ready', label, entries, status, overflow }`: `entries` are `{ key, definition }`, at most `catalogBrowserShownLimit` (25); `status` is `No matching entries.` when the search matches none, else `null`; `overflow` is `Showing 25 of 40. Search to narrow the list.` when more match, else `null`.
  - `home`: `'chooser' | 'status' | 'retry' | 'search'` (Focus).

  A section's rows are the answer's of that kind, or, for Class features and Spells, the sheet's own rows of that kind (`snapshot.catalogEntries`) without an original beside its campaign's preferred copy (`withoutReplacedOriginals`, `src/lib/catalog-preferred-copies.ts`, the feat and trait pickers' rule). The Spells section can show a global Spell the sheet holds, which today's list leaves out. `key` is the card's React key: a campaign's preferred copy keeps its original's ID while the original is not listed, so a card's open controls stay with it after Customize for campaign.

`catalog-definition-panel-view-model.ts`:

- `definitionPanelQuestion(definitionId, { isOpen, isReadOnly })`: `{ request, isOpen }` for the hook, above.
- `definitionCapabilities(snapshot, { definition, answer })`: `{ canEdit, canSaveToCatalog, canCustomizeForCampaign, canDetach }`. `canEdit` comes from the panel's answer alone: its row for the same ID, ready, not in `missingIds`, not global and not base scores. Loading, closed, failed or missing grant nothing. The other three read the shown row's `scope`, as `capabilitiesFor` does today; `scope` is never projected.
- `browsedSelectCapability(snapshot, definition)`: Add to sheet for a browsed entry, from the row Browse catalog lists.
- `buildDefinitionPanelView(snapshot, { definition, answer, hasRowEditor, isShownByForm, isReadOnly })`, with `isShownByForm` the editor's `hasEditableModifiers`, gives:
  - `edit`, one of:
    - `{ kind: 'hidden' }`: a row never edited here (no sheet, global, base scores, Modifiers the form cannot show, a Character definition whose row has its own editor), under maintenance, or a ready answer that grants no editing.
    - `{ kind: 'loading', status }` (also for `closed`)
    - `{ kind: 'failed', alert, retryLabel, retry }`
    - `{ kind: 'shown', definition }`: Edit definition shows, and its editor reads this row, the answer's, not the row the panel was opened with.
  - `capabilities`: `definitionCapabilities`'s.
  - `home`: `'status'`, `'retry'` or `null` (Focus).

`useCharacterSheetCatalog` (`use-character-sheet-catalog.ts`) gains, for the screen part, and keeps every existing member as it is: `capabilitiesOf(definition, answer)`; `canSelectBrowsed(definition)`; `selectBrowsed(definition, input)` (status under `selectionKey(definition._id)`, as `select`) and `selectBrowsedForForm`; `editFromPanel(definition, answer, changes)` and `editFromPanelForForm`, which refuse unless `canEdit`; `customizeFromPanel(definition, answer)`. They throw, as the existing writes do, when the capability is not granted.

The view models supply these texts and no others: `catalogBrowserCopy` (its `failed(section)` the failure line), `catalogBrowserSectionLabel` and `definitionPanelCopy`. Every other text stays in the components, unchanged.

### States and literal texts

| State                                     | Browse catalog (`catalog-definition-browser.tsx`)                                                                                                                            | Definition panel: Edit definition's place (`catalog-definition-panel.tsx`)                                                                                                | Role and pattern                                                                                         |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Nothing chosen (opening)                  | the chooser; the search field, disabled; `Choose what to browse.`; no entries                                                                                                | —                                                                                                                                                                         | `<p role="status" tabIndex={-1}>`, as the feat picker's loading line                                     |
| Loading, first ask                        | the chooser; the search field, disabled, keeping its text; `Loading catalog…` (exists); no entries                                                                           | `Loading…` in Edit definition's place; the other actions as today                                                                                                         | as above                                                                                                 |
| Ready                                     | the chooser, the search and the entries, by name, at most 25, as today; `No matching entries.` (exists) and `Showing 25 of 40. Search to narrow the list.` (exists) as today | Edit definition, as today, from the answer's row                                                                                                                          | the entries list keeps `aria-label="Catalog entries"`                                                    |
| Class features or Spells chosen           | ready at once from the sheet, never Loading; empty when the sheet holds none                                                                                                 | —                                                                                                                                                                         | as Ready                                                                                                 |
| Empty                                     | the chooser; the search field, disabled; `No catalog entries available.` (exists), which no longer replaces the chooser                                                      | —                                                                                                                                                                         | as Loading                                                                                               |
| Failed                                    | `<Noun> could not be loaded.` with the chosen option's noun (`Feats could not be loaded.`, `Racial traits could not be loaded.`) and `Try again`; the chooser stays usable   | `This entry could not be loaded.` and `Try again`; the other actions stay usable                                                                                          | `<div role="alert">` holding the sentence and an outline `Button`, as the feat picker; no server message |
| Missing (the answer does not hold the ID) | —                                                                                                                                                                            | Edit definition not shown, no message: today's list lacks every such row too (another Character's or campaign's, a racial statistics copy, a global Spell, a deleted row) | —                                                                                                        |
| Answer from another release               | reads as Loading                                                                                                                                                             | reads as Loading; an open editor closes as Cancel does (Focus)                                                                                                            | as Loading                                                                                               |
| Maintenance (read-only)                   | the chooser, the search and the entries work; Add to sheet is disabled, described by the block's reason, as today                                                            | Edit definition is not shown and nothing is asked; maintenance beginning closes an open panel, its editor and its Customize form as Cancel does, and its question ends    | `MaintenanceReasonScope` and `useMaintenanceReasonId`, as today                                          |
| A sheet write while open                  | the answer arrives again: no notice, no change                                                                                                                               | the same; an open editor keeps its draft                                                                                                                                  | —                                                                                                        |
| An answer arrives, or arrives again       | never `Another player changed these definitions. Your edits are kept.` (rule 3)                                                                                              | the editor raises no remote change (rule 3)                                                                                                                               | —                                                                                                        |
| Offline, never loaded                     | stays Loading                                                                                                                                                                | stays Loading                                                                                                                                                             | as Loading                                                                                               |
| No sheet yet                              | as today: the Catalog block's controls stay, disabled; nothing is asked                                                                                                      | nothing is granted; Edit definition not shown                                                                                                                             | —                                                                                                        |

No copy names a kind, a definition, a limit or a row count.

### The chooser

A radio group, as Create one-off's Kind (`catalog-one-off-kind-cards.tsx`, lines 32–57): a `<span id>` label `What to browse` naming a `RadioGroup` (`aria-labelledby`), one `RadioGroupItem` per `chooser.options`, its `value` the section and its text the `label`, `checked` from `isChecked`. With nothing chosen, no option is checked. It stays enabled in every state, maintenance included: choosing reads, it writes nothing.

### The rules

1. **Entries come from the answer.** A section's entries are the answer's, or the sheet's for Class features and Spells; never `catalog.definitions`. They come by name, ties in the order the answer gives them: a Character's own first, in creation order, as `byKind` gives them.
2. **No entry before its answer.** Until a section's answer is ready, the page shows the chooser and a status line, never an entry the answer has not given. Class features and Spells show at once.
3. **An answer is never a change by another player.** The Catalog block's notice reads the sheet alone (`use-character-sheet-catalog.ts`, its `signature`); no answer is passed to it. The editor compares a row that arrives again unchanged as equal (`useSheetFormState`), so it raises nothing.
4. **Every state has a focus home** (Focus).
5. **Maintenance beginning** closes an open panel, its editor and its Customize form as Cancel does, and its question ends (`useSelfClosingPanel`, `use-home-focus.ts`).
6. **Permission is as today.** Add to sheet comes from the browsed row (`canSelectBrowsed`); Edit definition only from the panel's answer (`capabilitiesOf(...).canEdit`), never from the list or a projected field. The editor saves through `editFromPanel`, which refuses what the answer does not grant.
7. **One rule, one place.** The original-beside-copy filter is `withoutReplacedOriginals`; the name filter, the sort, the 25 shown and the card key are `buildCatalogBrowserView`'s. `catalog-definition-browser.tsx` deletes its own copies.

### Focus

`useHomeFocus` (`use-home-focus.ts`, from the classes screen part) over Browse catalog's area, with `isHomeAskedOnMount: false`: opening Browse catalog leaves focus on its toggle. The home element is `view.home`: the chooser's checked option (the first option while nothing is checked) for `'chooser'`, the status line for `'status'`, Try again for `'retry'`, the search field for `'search'`.

- Choosing a section leaves focus on the option chosen.
- A section change while focus is in the list area (an entry's control, the status line, Try again or the search field, when it is disabled or leaves) moves focus to the chooser's checked option, never to the new section's home.
- Otherwise the feat picker's clauses hold: Try again moves focus to the status line; a failure replacing a focused status line moves it to Try again; entries arriving while the status line has focus move it to the search field; an element that stays and can take focus keeps it; focus outside the area is never taken.

The Definition panel:

- Opening it leaves focus on the Definition toggle, as today.
- Try again moves focus to the `Loading…` line; a failure replacing it moves focus to Try again; Edit definition arriving while `Loading…` has focus takes it.
- An open editor whose `edit` leaves `shown` (another release, a failure, the row gone) closes as Cancel does: focus goes to the panel's home (`Loading…`, Try again), else the Definition toggle. After Customize for campaign the editor is asked to open and opens, Name focused as today, when `edit` first reads `shown` for the copy; `Loading…` is shown until then.
- Maintenance beginning closes the panel; focus goes to the Definition toggle.

### Files and the lines the UI role may change

- `sheet-catalog-context.tsx`: lines 14–18 and 81–83, `scope` in the value (above).
- `catalog-browser.tsx`: keep `section` and `search` beside `isOpen` (line 12), ask the question, and pass the state to the browser (line 35).
- `catalog-definition-browser.tsx`: render `buildCatalogBrowserView` (lines 46–108), memoized on `snapshot`, the state's `kind`, `retry` and `definitions`, `section` and `search`; render the chooser; delete `shownDefinitionLimit`, `listSelectableDefinitions`, `listMatchingDefinitions` and `findCardKey` (lines 9–39).
- `catalog-definition-row.tsx`: lines 32–33 mark the card as browsed, so its Add to sheet reads `canSelectBrowsed` and writes with `selectBrowsed`.
- `catalog-selection-control.tsx`: line 30 and `select` (lines 35–39), for a browsed card; a sheet row's control as today.
- `catalog-definition-panel.tsx`: ask the panel's question; `buildDefinitionPanelView` replaces `capabilitiesFor` and `canEditHere` (lines 43–48); render `edit` (lines 59–68, 93–107); the editor reads `edit.definition`; maintenance and Customize as in Focus.
- `catalog-campaign-action.tsx`: take `capabilities` from the panel (line 20) and customize with `customizeFromPanel` (lines 50–56).
- `catalog-definition-editor.tsx`: take the panel's answer, and save through `editFromPanelForForm` (line 60).
- `catalog-definition-controls.tsx`: the panel's open state (line 32) closes when maintenance begins.
- Tests: the new file below. Existing tests may change only how they supply the choices (a `byKind` or `byIds` answer through the fake in place of `catalogView.definitions`), each keeping its title and assertions; a fixture answers only what the real query returns.

The UI role does not change the view models, `use-character-sheet-catalog.ts`, `use-catalog-choices.ts`, any `convex/` file, or the feat, trait, class, archetype or race code.

### Tests to add

Add them to `catalog-browser-choices.test.tsx`, through role and label queries over the Catalog block, with `convex/react` mocked as for feats:

1. `opening Browse catalog shows the chooser and Choose what to browse., asks nothing and lists no entries`
2. `a chosen section shows Loading catalog… and no entries until its answer arrives, then the entries by name`
3. `a chosen section asks byKind for that section alone, and nothing once Browse catalog closes`
4. `Class features and Spells list what the sheet holds at once and ask nothing`
5. `a section from another release keeps Loading catalog…`
6. `a failed section reads "Feats could not be loaded." and Try again asks again; the chooser stays usable`
7. `a section with nothing on offer reads No catalog entries available. under the chooser`
8. `the search text survives a change of section and searches only the chosen section`
9. `a section shows at most 25 entries, then Showing 25 of 40. Search to narrow the list.`
10. `a section's entries are those today's Browse catalog lists for that kind, in byKind's order for equal names`
11. `under maintenance the chooser, search and entries work and Add to sheet is disabled, described by the reason`
12. `an answer arriving, or arriving again unchanged, shows no Another player changed these definitions. notice`
13. `Add to sheet adds a browsed entry the sheet's list does not hold`
14. `a Definition panel asks byIds for its entry alone while open, and nothing under maintenance`
15. `a Definition panel shows Loading… until its answer arrives, then Edit definition`
16. `a failed Definition panel answer reads This entry could not be loaded. and Try again asks again`
17. `an entry its answer names missing shows no Edit definition`
18. `a global entry's panel never shows Edit definition, and Customize for campaign opens the copy's editor once its answer arrives`
19. `maintenance beginning closes an open Definition panel and its editor, and focus goes to the Definition toggle`
20. `an answer from another release closes an open editor as Cancel does, and focus goes to Loading…`
21. `opening Browse catalog leaves focus on its toggle; choosing a section leaves it on the option`
22. `a section change with focus on an entry moves focus to the chooser's checked option`
23. `Try again in Browse catalog moves focus to Loading catalog…, and a failure replacing it moves focus to Try again`
24. `entries arriving while Loading catalog… has focus move focus to the search field`
25. `Try again in a Definition panel moves focus to Loading…, and Edit definition takes it when the answer arrives`

The data cases are in `catalog-browser-view-model.test.ts`, `catalog-definition-panel-view-model.test.ts`, `use-character-sheet-catalog.test.ts` and `src/lib/catalog-preferred-copies.test.ts`.
