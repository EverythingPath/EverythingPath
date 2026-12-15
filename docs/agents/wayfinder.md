# Wayfinder sessions in this repo

Several `/wayfinder` sessions often run at once against the same map issue and the same shared docs (`GLOSSARY.md`, `docs/pf-character-sheet-data-model.md` with its section files in `docs/character-sheet/`, `docs/adr/`). These rules keep their output separable.

## Shared edits

For local planning, keep decisions in the requested draft. When authorized to publish, refresh the shared map and relevant tickets before writing. Preserve concurrent edits. Keep any requested commit scoped to the decision and its supporting docs. Push only when authorized. If concurrent changes disagree, resolve the underlying decision before combining the text.

## Check state before writing about another ticket

Ticket state moves while a session runs. Before writing that another ticket is pending, open, decided or blocked, re-read it: `gh issue view <n> --json state,title --jq '.state'`, and its latest comments when the decision matters.
