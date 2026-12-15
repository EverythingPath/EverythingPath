---
name: implement
description: Implement and verify a requested behaviour from a task, ticket or spec.
disable-model-invocation: true
---

Own the change through verification. Read any referenced ticket and relevant decisions, then check what the current code already does. Use the user's requested outcome as the stopping point.

Choose an existing public interface that exposes the result. Work through the affected layers together. When behaviour is missing or broken, start with a failing example where practical. Run focused checks while editing and fix failures you introduce. If the first approach stalls, try another within scope.

Inspect the completed diff for regressions and follow the project's verification and review requirements. Verify the integrated result with the relevant suite and exercise a changed user interaction when possible. Distinguish observed behaviour from assumptions and untested paths.

Resolve reversible technical choices yourself. Ask before changing the intended behaviour or taking an action outside the authorization. Finish other in-scope work while blocked. Follow the user's commit and publication instructions.
