# Engine work

Read [setup and integration](README.md) before editing the calculator.
For a catalog handoff, check the matching private Markdown record in
`${EP_ORCH:-$HOME/repos/everythingpath/ep-orch}/continuous-catalog/` on the
shared host, or the agreed private batch directory elsewhere. Match the key,
affected IDs, failing example and tested revisions. Resume the next pending
check and avoid repeating a completed handoff.

- Confirm the source and existing rule representation first. Send definition
  fixes to curation and display or persistence fixes to the app owner.
- For engine changes, reproduce the failure in a focused test, exercise
  boundaries and removal, then run `pnpm check`. Preserve existing saved shapes.
  Follow the shared host's resource policy for heavy jobs.
- Commit locally and return the full engine SHA, changed calculation inputs,
  affected IDs, results and remaining checks in the private record. With
  permission to coordinate, send the key and revision to the integrator.
- Leave adoption, calculation rotation and release checks to the integrator.
  Read `docs/agents/catalog-integration.md` in the application repository for
  that sequence. Keep private evidence outside Git. Obtain authorization
  before publication, destructive changes, spending or live operations.
