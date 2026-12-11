# Pickers that load their own catalog choices: presentation contract (kind-choices-data, PRD #251)

Today every picker reads the sheet read's whole catalog list (`catalogView.definitions`), which every viewer receives again on every sheet write. Each picker is to load only what it shows, when it shows it (`catalogChoices.byKind`, `catalogChoices.byIds`: [Catalog scopes](character-sheet/catalog-scopes.md)), and the list then leaves the read. This contract fixes, for every picker, what a player sees while its list loads, fails or is dropped.

The hook and the feat and trait picker's view model exist and are tested (`kind-choices-data`). Nothing is mounted yet: the app behaves as before. The feat and trait pickers are the next slice (`kind-choices-feats`, the UI role) and are fully specified here. Races, classes and archetypes, and Browse catalog, each have a section their own slice completes.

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
| `{ kind: 'ready', definitions, heldDefinitionIds }` | The answer for the sheet's own release. By IDs, `ready` also has `missingIds`: the IDs the Character's list does not hold.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `{ kind: 'failed', retry }`                         | The query refused or failed. The failure stays in the picker, where `useQuery` would throw it to the route's error page (`src/app/characters/error.tsx`). `retry()` subscribes again, so the server runs the query again; until the new answer the state reads `loading`, never the earlier failure and never `closed`. A refusal that repeats, such as a kind with too many rows, reads `failed` again. `retry` is the same function on every render.                                                                                                                            |

How it waits: the hook subscribes through the Convex client's `watchQuery` and reads only what an update after its own subscription brings (`watch.onUpdate`), the way the repository's query client restarts a failed query (`restartFailedSubscription`, `src/lib/convex-query-client.ts`). The client keeps a query's last result after its last subscriber leaves, until its next transition, and builds a new `Error` on each read of a failure, so a result read at once could be the answer to an earlier subscription. Two hooks open on the same question share one client subscription, and the later one reads `loading` until the next answer, which may be the next sheet write: give each question one hook at a time, as below.

Each subscription reads the Character document, which every sheet write changes, so it runs again on every write while it is open. Subscribe only while the choices are shown. The state object is new on every render; while the answer is the same, its `definitions` and `heldDefinitionIds` arrays and its `retry` are the same, so memoize on the state's `kind` and on those.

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

## Races (B3, its own slice)

What is decided (root decision 2026-12-09, points 4 and 5): the Race cards keep a `byKind('race')` subscription while the Race block is mounted (13 races on the MVP-sized release). The equivalence names read the same answer. The Character's own selected race and traits come from the sheet.

| State           | Race cards (`race-picker.tsx`)                                                                 | Alternate racial traits (`racial-trait-options.tsx`)         |
| --------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Loading         | `Loading races…` under the Race label; "No race" stays choosable                               | `Loading alternate racial traits…` in the opened disclosure  |
| Ready           | the cards, as today (the common rules: [States and literal texts](#states-and-literal-texts))  | the same                                                     |
| Empty           | `No races available.` (exists)                                                                 | `No alternate racial traits available.` (exists)             |
| Failed          | `Races could not be loaded.` + `Try again`                                                     | `Alternate racial traits could not be loaded.` + `Try again` |
| Another release | dropped; Loading                                                                               | dropped; Loading                                             |
| Maintenance     | the lists load; choosing disabled, described by the block's reason (exists, `race-picker.tsx`) | the same                                                     |
| Offline         | stays Loading, as the common rules say                                                         | the same                                                     |

OPEN (the owner's): whether "Alternate racial traits" sits behind a disclosure that loads on opening. Root's default is yes. Showing them always would read about 0.83 MB on every sheet write while a race is chosen.

## Classes and archetypes (B4, its own slice)

What is decided: "Rules used" and the class picker panel use `byKind('class')` while Class Levels has a level (39 classes). The Archetype cards use `byKind('archetype')` while their block is mounted (18 archetypes). A class switch target's features come through `byIds`: Class Features refuse by kind on a release of the MVP's size. The next class's name and hit die chosen in the panel are kept locally.

| State           | Class picker panel and Rules used                                                                              | Archetypes (`archetype-class-group.tsx`)                                                |
| --------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Loading         | `Loading classes…` under the panel description; Unspecified stays choosable; Rules used hidden until loaded    | `Loading Archetypes…` per class group; a selected Archetype's card from the sheet stays |
| Ready           | the classes and Rules used, as today (the common rules: [States and literal texts](#states-and-literal-texts)) | the cards, as today                                                                     |
| Empty           | `No classes available.` (exists)                                                                               | `No Archetypes available for this class.` (exists)                                      |
| Failed          | `Classes could not be loaded.` + `Try again`; Unspecified usable                                               | `Archetypes could not be loaded.` + `Try again`                                         |
| Another release | dropped; Loading                                                                                               | dropped; Loading                                                                        |
| Maintenance     | the lists load; choosing disabled, described by the block's reason                                             | the same                                                                                |
| Offline         | stays Loading, as the common rules say                                                                         | the same                                                                                |

## Browse catalog (B5, its own slice)

What is decided: `byIds([id])` serves an open Definition panel's view. It returns a definition as the sheet's list gives it, the Character's own with their Grant references projected through the campaign's preferred copies, not the stored row; the definition editor reads stored fields, and projected ones never grant edit permission ([Catalog scopes](character-sheet/catalog-scopes.md)). Where the editor and its `canEdit` read the stored row is B5's to fix.

| State           | Browse catalog (`catalog-definition-browser.tsx`)                                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Loading         | `Loading catalog…` (exists)                                                                                                               |
| Ready           | the entries, as today (the common rules: [States and literal texts](#states-and-literal-texts))                                           |
| Empty           | `No catalog entries available.` (exists)                                                                                                  |
| Failed          | the chosen kind's failure line, `<Noun> could not be loaded.` + `Try again`, its noun fixed by B5; Class features are never asked by kind |
| Another release | dropped; Loading                                                                                                                          |
| Maintenance     | as today (`character-sheet-catalog.tsx`)                                                                                                  |
| Offline         | stays Loading, as the common rules say                                                                                                    |

OPEN (the owner's): Browse catalog's shape. Root's default is that a kind is chosen first and the search runs within it, with Class features listing only this Character's classes' features from the sheet. An all-kinds search as today would cost a search index: a schema and parser change.
