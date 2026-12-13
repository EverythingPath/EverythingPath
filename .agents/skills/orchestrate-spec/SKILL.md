---
name: orchestrate-spec
description: Coordinate delivery of a specified outcome, including explicitly requested parallel work.
disable-model-invocation: true
---

Own the integrated result. Use [the project workflow](../../../docs/agents/orchestration.md) to choose the next missing behaviour and verify it through the real product. A request to continue an old run starts from the current checkout and the latest user decisions. Check outstanding work before repeating it.

Implement directly unless the user requests parallel work. For independent assignments, consult [runtime guidance](RUNTIMES.md). Keep the shared path and final verification with one owner. Continue until the requested scope is verified or only external blockers remain.
