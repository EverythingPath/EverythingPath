---
name: diagnosing-bugs
description: Investigate an unclear bug, intermittent failure or performance regression and verify the cause.
---

# Diagnose a failure

Identify the exact symptom, expected result and conditions that distinguish it from a nearby failure. Inspect the relevant code, recent changes and available traces. Keep secrets and personal data out of commands, fixtures and reports. Use sanitized inputs and isolated environments.

## Find a signal

Choose the cheapest check that reaches the real failure. A focused test, CLI example, browser interaction or trace replay can all work. Run it on the affected revision. Pin only the inputs needed to make it repeatable. Preserve the original scenario when reducing it.

- For intermittent failures, record the rate and triggering order. Control time, seeds or concurrency where useful. A single passing retry is weak evidence.
- For performance, capture a baseline on a representative workload. Use a profile, query plan or timing breakdown to locate the cost.
- If reproduction needs unavailable access, use independent evidence to narrow the cause. State what is inferred and which observation would confirm it. Ask for the minimum missing input after exhausting safe alternatives.

## Test the cause

Predict what should change if the leading explanation is correct. Use a targeted probe that distinguishes it from plausible alternatives. Revisit the explanation when evidence disagrees. For regressions, compare known good and bad revisions in isolation when that is faster.

## Verify the result

For diagnosis alone, report the cause, evidence and remaining uncertainty. When a fix is in scope, capture the failing case through the interface that exposes it, apply the correction and rerun both the focused case and original scenario. Compare performance or failure rates under the same conditions. Remove temporary instrumentation and preserve a useful regression check.
