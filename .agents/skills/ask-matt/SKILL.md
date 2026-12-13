---
name: ask-matt
description: Recommend the smallest useful skill or workflow for the user's current situation.
disable-model-invocation: true
---

Recommend a starting point and explain which uncertainty it resolves. Verify the relevant skill is available and check its actual instructions before recommending it. The user may already have enough information to proceed directly.

## Deliver or review a change

- A clear request or ticket can go straight to `implement`. For an agreed milestone spanning multiple tickets, use `implement-spec` where installed. Use `orchestrate-spec` when coordinating a larger delivery in a project that provides it.
- Use `tdd` for a test-first implementation and `diagnosing-bugs` to investigate an unclear failure. Use `code-review` for a focused review of the diff. Follow the project’s verification and publication instructions.
- For incoming reports, use `triage` to separate actionable work from questions. For a requested pull request, use `pr` if installed.

## Settle a decision

- Use `grill-me` for a conversation or `grill-with-docs` when the decisions belong in project docs. Use `grilling` for the interview itself. Use `domain-modeling` to resolve conflicting terms.
- Use `research` for evidence, `prototype` for a question best answered by trying something, or `to-questionnaire` for questions another person must answer.
- Use `wayfinder` for a large set of unresolved decisions. Use `to-spec` to synthesize a settled plan and `to-tickets` when a breakdown is useful. Skip artifacts the user doesn't need.

## Other situations

- Use `codebase-design` to shape a module and `improve-codebase-architecture` to survey design opportunities.
- Use `retro` for recurring process problems, `writing-for-agents` for steering documents, and `setup-matt-pocock-skills` for tracker or documentation setup.
- Use `wizard` for a repeatable procedure requiring human action, `teach` for guided learning and `wait-what` for a clearer explanation.
- For a change of workspace or session, see [continuity](PHASE-BOUNDARIES.md).
