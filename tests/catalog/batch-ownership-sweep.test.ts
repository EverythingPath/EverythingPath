// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readLegalRecords } from '../../scripts/catalog/legal-records';
import { readBatchInventory } from './batch-ownership';

// The inventories the #749 ownership checks read, by their format. Since
// pbl-delete-attribution no Attribution Assessment or evidence is committed,
// so the sweep of each batch's own rows over the shared data has no subject;
// what stays is which inventories the checks can read.

/**
 * Inventories from before the formats the ownership checks read (recorded
 * binding snapshots or recorded evidence baselines). Their own tests still
 * check them; `readBatchInventory` can't.
 */
const earlierFormats = new Set([
  'feats-330',
  'feats-331',
  'feats-332',
  'feats-333',
  'feats-334',
  'feats-335',
  'feats-336',
  'feats-337',
  'feats-338',
  'feats-339',
  'feats-340',
  'feats-341',
  'feats-342',
  'feats-344',
  'races-328',
  'racial-hd-329',
  'spells-516-evidence',
  'spells-517',
  'spells-518',
  'spells-519',
  'spells-520',
  'spells-521',
  'spells-522',
  'spells-523',
  'spells-524',
]);

/** Batch inventories that own content rows: a non-empty `candidates` list. */
function listContentInventories() {
  const batches: string[] = [];
  for (const { name, record } of readLegalRecords((name) =>
    /^[a-z]+(-[a-z]+)*-\d+(-evidence)?\.json$/.test(name),
  )) {
    const candidates =
      typeof record === 'object' && record !== null && 'candidates' in record
        ? record.candidates
        : undefined;
    if (Array.isArray(candidates) && candidates.length > 0)
      batches.push(name.replace(/\.json$/, ''));
  }
  return batches.sort();
}

const swept = listContentInventories().filter(
  (batch) => !earlierFormats.has(batch),
);

describe('the batch ownership sweep', () => {
  it('covers every content inventory but the listed earlier formats', () => {
    expect(swept.length).toBeGreaterThanOrEqual(57);
    expect(swept).toContain('feats-343');
    expect(swept).toContain('traits-378');
  });

  it.each([...earlierFormats])(
    'leaves out %s only while the checks cannot read it',
    (batch) => {
      expect(() => readBatchInventory(`${batch}.json`)).toThrow();
    },
  );
});
