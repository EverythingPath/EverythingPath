// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

// #780 re-parsed caster-level clauses (docs/catalog-import/curation.md,
// "Caster-level re-parse (#780)"). The batch inventories' `prerequisiteParse780`
// supplements, which this test checked, were deleted with the per-entry legal
// records (pbl-delete-legal-records); the section they pointed at stays.
describe('the #780 prerequisite re-parse', () => {
  it('keeps its section in the curation doc', async () => {
    const curation = await readFile('docs/catalog-import/curation.md', 'utf8');
    expect(curation).toContain('### Caster-level re-parse (#780)');
  });
});
