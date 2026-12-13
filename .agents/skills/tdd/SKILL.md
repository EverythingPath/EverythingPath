---
name: tdd
description: Develop a feature or regression fix test-first through a public interface. Use for TDD, red-green-refactor or behavioural integration tests.
---

# Test-driven development

Choose an existing seam that can observe the promised behaviour and catch the real failure. Prefer the interface the caller actually uses. Use the project's domain terms and established examples. Decide where to test yourself unless the user asked to agree on it or the choice would change the product contract.

1. **Red.** Pick one behaviour. Write the smallest test that demonstrates it and run it. Confirm the failure is the expected symptom. If it already passes, check what the test actually proves before changing code.
2. **Green.** Make the behaviour work across the layers it needs. Rerun the test and nearby cases.
3. **Refactor.** With the tests green, simplify the changed code where it helps the next step. Keep the tests independent of implementation details. Repeat until the requested behaviours work together.

Use independent expectations such as a worked example, an agreed rule or a known failure. Assert externally visible results. For persisted state, read it back through the normal interface. For a refusal, check that protected state stayed intact.

See [test examples](tests.md) for assertion choices and [mocking guidance](mocking.md) for external dependencies. If the real scenario cannot be reproduced at the proposed seam, move to one that can expose it or explain the remaining evidence gap.
