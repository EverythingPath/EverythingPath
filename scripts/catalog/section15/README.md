# Section 15 per book

Licensing is checked once per source book (owner decision of 2026-11-25). This directory holds the per-book Section 15 confirmations of the PCGen books, their reviewed inputs, their matcher and the Registry alias checks. The #227 rule and its scripted match are in [`scripts/catalog/attribution/`](../attribution/).

- `section15-match.ts` writes `scripts/catalog/section15/section15-confirmations-716.json` and `src/lib/catalog/data/section15-registry.json`. Run `node --import tsx scripts/catalog/section15/section15-match.ts` to write them, or with `--check` to compare them with what it would write. See [the catalog import README](../../../docs/catalog-import/README.md#pcgen-sources-716), "Section 15 per book".
- `section15-confirmations.ts` reads the confirmations. A matched book's `pcgen:<code>` Registry record names its confirmation in its provenance as `confirmation: section15-confirmations-716.json#<code>`: the file's name and the book's code, without a directory (`tests/catalog/section15-registry.test.ts`).
- `registry-aliases.ts` holds the reviewed Registry aliases' checks against Foundry's `sources.mjs`; `registry-aliases.test.ts` checks the committed Registry with `findRegistryAliasProblems`.

The matcher wrote `scripts/catalog/legal/held-notices.json` and `scripts/catalog/legal/section15-holds-716.json` until pbl-delete-holds deleted them with the other hold files and their clearance of 2026-10-30, which stays on record in Git history. On the committed inputs every confirmation's `waivedHoldIds` is byte-equal to the committed list (the review receipts hash the payload) and `--check` passes; a confirmation the matcher cannot match carries none. Code: `section15-match.ts`; tests: `tests/catalog/section15-match.test.ts`.
