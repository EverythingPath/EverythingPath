# EverythingPath PF1 engine

This private TypeScript source package resolves a sheet and its derived statistics. Its public input and result types are in `src/lib/character-sheet.ts`. Stored row validators live in `src/lib/sheet-entry-storage.ts`. The standalone schema module and the application's Convex schema re-export the same validator.

Run `pnpm install --frozen-lockfile` and `pnpm check` with Node 22. Integration tests using a live catalog shape, Convex storage, or UI belong to the application. The runtime keeps the logical paths included in the catalog calculation fingerprint. Do not edit an installation in the app.

Commit changes here. Import the commit into the application as its independent engine branch, regenerate the source lock, then verify the calculation identity, app tests and release compatibility before adoption. Keep the prior commit reachable for older checkouts.
