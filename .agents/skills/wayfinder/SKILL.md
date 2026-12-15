---
name: wayfinder
description: Map unresolved decisions for a large effort or resolve a specific question on an existing decision map.
disable-model-invocation: true
---

# Wayfinder

Start with the destination and what is already settled. Use this skill for decisions that change the outcome or how it can be delivered. When the path is clear, explain the next concrete step. Avoid creating a planning backlog for an implementation that is already understood.

## Chart a new map

Describe the destination and the questions that must be answered to reach it. Resolve facts from available evidence. Ask the user about consequential choices only they can make. Link related decisions by descriptive titles.

For a shared map, use the project's tracker conventions. Keep the map a short index with **Destination**, **Notes**, **Decisions so far**, **Not yet specified** and **Out of scope**. Link to the answer where it lives. Record a precise open question as a child decision. Leave questions that depend on unknown answers in **Not yet specified** until they become concrete.

Use the existing map label `wayfinder:map` and one decision type per child where supported.

- `wayfinder:research` for a fact that needs primary sources.
- `wayfinder:prototype` when an example or interaction will settle a choice.
- `wayfinder:grilling` for a product decision requiring the user's judgement.
- `wayfinder:task` for a prerequisite action that supplies evidence for the decision.

## Resolve an existing decision

Read the map and the named ticket, or choose the first unclaimed child whose blockers are resolved. Check the latest comments and only the linked decisions needed for this question. Preserve earlier decisions unless new evidence or the user changes them. Never answer on the user's behalf.

Record the answer, its implications and supporting evidence. Update only the affected decisions and distinguish deferred work from resolved questions. Stop at the requested decision or the agreed destination. Implementation needs its own scope.

## Tracker operations

When authorized to publish, use the project's claim and resolution conventions. Recheck the shared map before editing it. Create children before wiring their native dependencies or fallback links. On resolution, link the answer from the map and close the resolved child when authorized. Preserve concurrent changes. Otherwise provide a draft with the same decisions and dependencies. A planning request alone requires no remote writes, branches or delegated research.
