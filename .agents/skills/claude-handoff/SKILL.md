---
name: claude-handoff
description: Transfer scoped work to a Claude background agent when the user explicitly requests that transfer.
argument-hint: "What will the next session be used for?"
disable-model-invocation: true
---

Use [handoff](../handoff/SKILL.md) to prepare a short, sanitized restart note. Include the requested scope, the current checkout and uncommitted changes, any other writer, and what the next agent should verify.

Use the host's supported background delegation mechanism with a descriptive title and the requested Claude provider. Check [runtime guidance](../orchestrate-spec/RUNTIMES.md) before transferring. Ensure only one agent edits the assigned files at a time. If the requested provider or background execution is unavailable, return the note and explain the limitation.

Report where the work was transferred and what remains in progress. A successful launch confirms only that the work started.
