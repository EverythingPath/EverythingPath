# Specify a mechanic before coding

For a new calculation, an ambiguous rule or a change that could affect
existing totals or saved choices, put these examples in the existing private
handoff. Curator and implementer use the same entry. For ordinary content,
continue source checks, focused tests and any required record review.

## Copy into the capability entry

```md
### <key> — <player-visible outcome>

- Scope and baseline — affected IDs, enabled sources, app/catalog/engine revisions.
- Evidence — pinned source references and what they establish.
- Owner decision — ruling and reference, or unresolved alternatives and their different results.

| Case           | Inputs and action                                                           | Observed on baseline | Expected and why |
| -------------- | --------------------------------------------------------------------------- | -------------------- | ---------------- |
| Positive       | Smallest qualifying choice                                                  |                      |                  |
| Counterexample | Change one input so the effect must stop or move                            |                      |                  |
| Threshold      | Just below, at and above the boundary                                       |                      |                  |
| Saved edit     | Save, reload, change the choice, save and reload, then remove it and repeat |                      |                  |

- Challenge — missing case, objection and resolution or pending decision.
- Return — tested revisions, failing then passing tests, saved results, evidence path and next check.
```

Give actual values at each step, including what stays unchanged. Mark missing
observations untested. If there is no numeric threshold, use the condition
that switches the effect on and off. Remove the effect through a supported
edit such as replacing a choice. Identify fixture-only checks separately.

## Challenge the examples

For consequential or ambiguous mechanics, when authorized, have an independent
reviewer challenge the examples **before substantial coding**. Follow the
assigning repository's delegation, model and author separation rules. Permission
to review committed records alone does not authorize this step. If unavailable,
record the gap and test the assumptions yourself.

As reviewer, derive the result from the cited evidence. Find an input that would
let a plausible wrong formula pass the positive case. Try another eligible
recipient, an ineligible lookalike, combined levels, reversed choice order,
duplicate grants or a minimum applied before a bonus. Return the smallest
distinguishing case with both results and the evidence or question it exposes.
Raise unresolved interpretations with the owner early. Leave dependent changes
open while independent work continues.

The implementer turns the agreed examples into focused regression tests.
Confirm the test fails for the reported reason, then make it pass and retain
the passing controls.
Verify the [affected saved journeys](catalog-integration.md#engineering-checks)
and append the results. Only the separate [record review](orchestration/t3-reviews.md)
can support promotion to `checked`.

## Synthetic example

An invented rule grants one extra use to the selected counter from rank 3.
Both counters start at two uses. Assume the owner ruled that spending stays
on the original counter. The baseline gives both counters the bonus. Pairs
show uses left on A and B, in that order. Save and reload after each edit.

| Case           | Inputs and action                                                      | Observed                 | Expected                 |
| -------------- | ---------------------------------------------------------------------- | ------------------------ | ------------------------ |
| Positive       | Rank 3, select A                                                       | A has 3                  | A has 3                  |
| Counterexample | Rank 3, select B instead                                               | (3, 3)                   | (2, 3)                   |
| Threshold      | Select A at ranks 2, 3, 4                                              | (2, 2) → (3, 3) → (3, 3) | (2, 2) → (3, 2) → (3, 2) |
| Saved edit     | Rank 3 with A selected. Spend one on A, switch to B, remove selection. | (2, 3) → (2, 3) → (1, 2) | (2, 2) → (1, 3) → (1, 2) |
