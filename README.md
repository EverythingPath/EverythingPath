# EverythingPath PF1 engine

This private TypeScript source package resolves a sheet and its derived statistics. Its public input and result types are in `src/lib/character-sheet.ts`. Stored row validators live in `src/lib/sheet-entry-storage.ts`. The standalone schema module and the application's Convex schema re-export the same validator.

Run `pnpm install --frozen-lockfile` and `pnpm check` with Node 22. Integration tests using a live catalog shape, Convex storage, or UI belong to the application. The runtime keeps the logical paths included in the catalog calculation fingerprint. Do not edit an installation in the app.

Follow the [engineering handoff](AGENTS.md) for catalog work. Commit changes here and give the integrator the full SHA. Keep the prior commit reachable for older checkouts.

From the application checkout, the integrator stages the reviewed commit with `pnpm engine:adopt "$ENGINE_SHA" --from "$ENGINE_REPO" --into "$NEW_CHECKOUT"`. Use a new directory outside the app. Follow the application's `docs/agents/catalog-integration.md` for calculation changes, tests and release checks. A documentation commit alone needs no new app pin.
