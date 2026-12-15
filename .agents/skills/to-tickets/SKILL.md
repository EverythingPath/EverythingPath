---
name: to-tickets
description: Split an agreed outcome into independently verifiable tickets with their real dependencies.
disable-model-invocation: true
---

Read the source plan and relevant decisions. Check current code and existing tickets for completed or overlapping work. Stay within the requested milestone.

## Size by behaviour

Each ticket should deliver a narrow, demonstrable outcome through the layers it actually needs. Keep implementation, tests and necessary preparation together. Split when two outcomes can be verified independently or when a genuine dependency requires it. A single ticket is fine.

For broad compatibility changes, introduce support for both forms, migrate callers in safe groups, then retire the old form once unused. State what proves each transition is safe.

For each ticket give a short title, the behaviour delivered, observable acceptance criteria and real blockers. Include a parent reference when applicable. Distinguish a missing decision or external input from a dependency on another ticket. Leave unrelated work on the original backlog.

## Deliver the requested breakdown

Use the project's tracker conventions. Present a draft when the user requested planning or wants to review first. Resolve routine sizing choices yourself. Ask about ambiguous scope only if it changes what will be delivered.

When authorized to file tickets, reuse existing issues, create missing ones in dependency order, then link real identifiers. Use native sub-issues and blocking edges where available, otherwise list blockers in the body. Apply the project's readiness labels only to actionable work. For a local tracker, write one numbered file per ticket in the project's issue directory. Leave parent completion and implementation to their own requests.
