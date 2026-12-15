import examples from './activation-examples.json';
import type { ReleaseRow } from '../src/lib/catalog/release-schema';

// The catalog suite rebuilds these summaries from a two-row party and
// compares them with these inputs to the application activation checks.
export function partyScopeSummary(status: 'QUALIFIED' | 'FAILED' | 'invalid'): ReleaseRow {
  return { ...examples[status], kind: 'report' };
}
