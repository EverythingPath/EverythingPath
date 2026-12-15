---
name: code-review
description: Review a branch, pull request or working diff for actionable defects, unmet requirements and maintainability risks.
---

# Code review

Review the complete requested change in one pass. Stay read-only for a review request. A request to implement or fix also allows correcting issues within that scope.

## Choose the comparison

Use the requested base and target. For a branch or PR, compare with the merge base of its intended target. For local work, inspect staged, unstaged and relevant new files. When reviewing an implementation you just made, isolate your changes from pre-existing edits. Verify the refs and state the comparison if it might surprise the user. Ask only when plausible bases would materially change the review. Report an empty diff plainly.

## Follow the risks

Check the user's latest requirements and any linked issue, including decisions in comments. Use relevant project standards and established behaviour. Where intent is unclear, distinguish an assumption from a defect.

Trace the affected callers, data and tests. Prioritize incorrect results, lost or exposed data, broken interactions, compatibility and recovery. Check ordinary use and plausible failure cases such as stale edits, retries or missing access. Evaluate maintainability where it has a concrete cost. Separate documented requirements from stylistic preferences.

Use a focused test or a concrete counterexample when it would settle a finding. If independent review is required, identify which risk needs another reviewer and which revision they must inspect. Self-review cannot satisfy that requirement. Recheck a correction and its consequences without reopening unrelated accepted work.

## Report

Lead with findings ordered by impact. Give the location, trigger, consequence and evidence for each. Include a practical correction where useful. Keep optional improvements separate. If there are no actionable findings, say so and identify meaningful gaps in verification. Report only checks actually run.
