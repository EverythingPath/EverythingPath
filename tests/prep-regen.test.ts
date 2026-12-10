// @vitest-environment node
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { describe, expect, it } from 'vitest';
import {
  pinComment,
  pinnedSum,
  registryBindingRefusal,
  regeneratePin,
  scopeChanges,
  type ScopeRevision,
} from '../scripts/orchestration/prep-regen';
import pinSumForms from '../scripts/orchestration/pin-sum-forms.json';

// The shape of tests/catalog/launch-document.test.ts around its CLI pin.
function pinFile(comments: string[], identity: string, outstanding: number) {
  return [
    "it('exposes the preserved inventory identity', () => {",
    "  const output = '';",
    ...comments.map((line) => `  // ${line}`),
    '  expect(JSON.parse(output)).toEqual({',
    "    version: 'campaign-mvp-v1',",
    '    identity:',
    `      '${identity}',`,
    `    outstandingRequirements: ${outstanding},`,
    '  });',
    '}, 70_000);',
    '',
  ].join('\n');
}
const identity = (digit: string) => `sha256:${digit.repeat(64)}`;

describe('pinComment', () => {
  const waveBase = pinFile(['#780 (96583).'], identity('1'), 96583);

  it('is the comment lines the wave added just above the pin', () => {
    const wave = pinFile(
      ['#780 (96583).', 'Wave CL2 re-assesses 48', '(96583 - 46).'],
      identity('2'),
      96537,
    );
    expect(pinComment(waveBase, wave)).toBe(
      '  // Wave CL2 re-assesses 48\n  // (96583 - 46).\n',
    );
  });

  it('is empty when the wave changed only the pinned values', () => {
    expect(
      pinComment(waveBase, pinFile(['#780 (96583).'], identity('2'), 1)),
    ).toBe('');
  });

  it('refuses a wave that changed the file outside its pin', () => {
    const edited = pinFile(['#780 (96583).'], identity('1'), 96583).replace(
      "const output = '';",
      "const output = 'x';",
    );
    expect(() => pinComment(waveBase, edited)).toThrow(
      /outside its pinned values and the comment above them\. Generated launch artifacts are never hand-merged: repair the inputs or the generator and regenerate them, or escalate\./,
    );
    const reworded = pinFile(['#780 (96584).'], identity('1'), 96583);
    expect(() => pinComment(waveBase, reworded)).toThrow(/outside/);
    const code = pinFile(['#780 (96583).'], identity('1'), 96583).replace(
      '  expect(JSON',
      '  const extra = 1;\n  expect(JSON',
    );
    expect(() => pinComment(waveBase, code)).toThrow(/outside/);
  });

  it('refuses a file without exactly one pin', () => {
    expect(() => pinComment(waveBase, 'no pin\n')).toThrow(/one CLI pin/);
  });
});

describe('regeneratePin', () => {
  const summary = {
    version: 'campaign-mvp-v1',
    identity: identity('3'),
    outstandingRequirements: 96537,
  };

  it("pins the regenerated summary under the base's comments and the wave's", async () => {
    const base = pinFile(
      ['#772 (96600).', '#780 (96583).'],
      identity('1'),
      96583,
    );
    expect(
      await regeneratePin({
        base,
        comment: '  // Wave CL2 (96583 - 46).\n',
        summary,
      }),
    ).toBe(
      pinFile(
        ['#772 (96600).', '#780 (96583).', 'Wave CL2 (96583 - 46).'],
        identity('3'),
        96537,
      ),
    );
  });

  it('keeps a comment the base already carries once', async () => {
    const base = pinFile(['#780 (96583).', 'Wave CL2.'], identity('1'), 1);
    expect(
      await regeneratePin({ base, comment: '  // Wave CL2.\n', summary }),
    ).toBe(pinFile(['#780 (96583).', 'Wave CL2.'], identity('3'), 96537));
  });
});

// regen-pin-arithmetic: landed slices record each change to the pinned count
// as a further term. The base's pin block as it stood at c93e404a5 (its
// comment shortened), with its count as COUNT.
function basePin(identityHex: string, count: string) {
  return [
    "it('exposes the preserved inventory identity and qualification through the CLI', async () => {",
    "  const output = '';",
    '  // discrepancies-736 (2026-12-07): 110 contracts become `accepted',
    '  // discrepancy` (61560 - 11097 - 13 - 110).',
    '  expect(JSON.parse(output)).toEqual({',
    "    version: 'campaign-mvp-v1',",
    '    identity:',
    `      'sha256:${identityHex}',`,
    '    roots: 31,',
    '    checkpoints: 420,',
    '    rows: 19173,',
    '    pools: 384,',
    '    inventoryErrors: 0,',
    `    outstandingRequirements: ${count},`,
    '    genericComplete: true,',
    '    launchQualified: false,',
    "    party: 'pending',",
    '  });',
    '}, 70_000);',
    '',
  ].join('\n');
}
const baseIdentity =
  'c390d53dbe263d676555b4af451b445d9e4855fd892d421ffe02a51acf3d5df8';
function baseSummary(identityHex: string, outstandingRequirements: number) {
  return {
    version: 'campaign-mvp-v1',
    identity: `sha256:${identityHex}`,
    roots: 31,
    checkpoints: 420,
    rows: 19173,
    pools: 384,
    inventoryErrors: 0,
    outstandingRequirements,
    genericComplete: true,
    launchQualified: false,
    party: 'pending',
  };
}
const regenerated = (base: string, summary: Record<string, unknown>) =>
  regeneratePin({ base, comment: '', summary });

// Every form of pin-sum-forms.json, the table gate-operator.test.py also
// runs through the proof's gate_core.pin_sum: pinnedSum reads each as a sum of
// the table's value or as no sum, exactly as the proof does.
const forms = pinSumForms.forms;
const title = (text: string) =>
  JSON.stringify(text.length > 40 ? `${text.slice(0, 40)}…` : text);
// The base pin with ROW added just above its count, and the summary with KEY.
const withRow = (base: string, row: string) =>
  base.replace(
    '    outstandingRequirements',
    `${row}\n    outstandingRequirements`,
  );
function summaryWith(key: string, value: unknown) {
  return Object.fromEntries(
    Object.entries(baseSummary(baseIdentity, 50340)).flatMap(([k, v]) =>
      k === 'outstandingRequirements'
        ? [
            [key, value],
            [k, v],
          ]
        : [[k, v]],
    ),
  );
}

// The base pin with a comment as the repository's Prettier leaves it, one per
// place a worker puts one; 'the comment fixtures' below formats each and
// finds it unchanged, so a fixture cannot drift from what the formatter writes.
const liveSum = '61560 - 11097 - 13 - 110';
const liveRow = `    outstandingRequirements: ${liveSum},`;
const commentFixtures = {
  'a block comment under the live row': basePin(baseIdentity, liveSum).replace(
    liveRow,
    `${liveRow}\n    /* before discrepancies-736:\n    outstandingRequirements: 61560 - 11097 - 13,\n    */`,
  ),
  'a line comment under the live row': basePin(baseIdentity, liveSum).replace(
    liveRow,
    `${liveRow}\n    // outstandingRequirements: 61560 - 11097 - 13,`,
  ),
  // Prettier moves the row's comma behind the comment's close.
  'a block comment after the live sum': basePin(baseIdentity, liveSum).replace(
    liveRow,
    `    outstandingRequirements: ${liveSum} /* was:\n    outstandingRequirements: 61560 - 11097 - 13,\n    */,`,
  ),
  'a line comment after the live row': basePin(baseIdentity, liveSum).replace(
    liveRow,
    `${liveRow} // was 61560 - 11097 - 13`,
  ),
  'a line comment above the live row': withRow(
    basePin(baseIdentity, liveSum),
    '    // a note',
  ),
  'a block comment inside the sum': basePin(
    baseIdentity,
    '61560 /* x */ - 11097 - 13 - 110',
  ),
};

describe('a pinned integer sum', () => {
  it('reads the whole table', () => {
    expect(forms.length).toBeGreaterThanOrEqual(39);
  });

  for (const form of forms)
    it(`reads ${title(form.text)} as ${form.sum ? form.value : 'no sum'}`, () => {
      expect(pinnedSum(form.text)).toBe(form.sum ? form.value : undefined);
    });

  it("keeps the base's bytes when the sum's value is the summary's and the identity is unchanged", async () => {
    const base = basePin(baseIdentity, '61560 - 11097 - 13 - 110');
    expect(await regenerated(base, baseSummary(baseIdentity, 50340))).toBe(
      base,
    );
  });

  it("changes only the identity's line when the identity moves", async () => {
    const base = basePin(baseIdentity, '61560 - 11097 - 13 - 110');
    const output = await regenerated(base, baseSummary('ab'.repeat(32), 50340));
    expect(output).toBe(basePin('ab'.repeat(32), '61560 - 11097 - 13 - 110'));
    const changed = output
      .split('\n')
      .filter((line, i) => line !== base.split('\n')[i]);
    expect(changed).toEqual([`      'sha256:${'ab'.repeat(32)}',`]);
  });

  it('writes the literal when the summary moves the value', async () => {
    const base = basePin(baseIdentity, '61560 - 11097 - 13 - 110');
    expect(await regenerated(base, baseSummary(baseIdentity, 50341))).toBe(
      basePin(baseIdentity, '50341'),
    );
  });

  it('writes a plain literal as before', async () => {
    const base = basePin(baseIdentity, '50340');
    expect(await regenerated(base, baseSummary(baseIdentity, 50340))).toBe(
      base,
    );
    expect(await regenerated(base, baseSummary(baseIdentity, 50341))).toBe(
      basePin(baseIdentity, '50341'),
    );
  });

  // Sums Prettier leaves as they are, a zero and a negative difference among
  // them: the writer keeps each byte for byte when the summary holds its value.
  it.each(['0 + 3', '0 - 0', '1 - 2'])(
    "keeps the formatted sum %j whose value is the summary's",
    async (form) => {
      const value = Number(pinnedSum(form));
      expect(
        await regenerated(
          basePin(baseIdentity, form),
          baseSummary(baseIdentity, value),
        ),
      ).toBe(basePin(baseIdentity, form));
    },
  );

  for (const form of forms)
    it(`writes ${title(form.text)} in the base ${form.sum ? 'as kept text' : 'as the summary literal'}`, async () => {
      const output = await regenerated(
        basePin(baseIdentity, form.text),
        baseSummary(baseIdentity, form.value),
      );
      if (form.sum)
        expect(output).not.toContain(
          `outstandingRequirements: ${JSON.stringify(form.value)},`,
        );
      else
        expect(output).toBe(basePin(baseIdentity, JSON.stringify(form.value)));
    });
});

// A row the writer cannot read costs only itself: the base's unchanged sum is
// still written as its text.
describe('an unreadable row in the base pin', () => {
  const sum = '61560 - 11097 - 13 - 110';

  // The row holds a sum equal to the summary's value, so only a writer that
  // skips the row writes the literal there.
  it.each(['path\u00e9', 'ch\u00e9ckpoints'])(
    'with the key %j is skipped, its own sum written as the literal, and the unchanged sum kept',
    async (key) => {
      const base = withRow(basePin(baseIdentity, sum), `    ${key}: 2 - 1,`);
      expect(await regenerated(base, summaryWith(key, 1))).toBe(
        withRow(basePin(baseIdentity, sum), `    ${key}: 1,`),
      );
    },
  );

  it.each(Object.entries(commentFixtures))(
    'the comment fixture with %s is what Prettier writes',
    async (_place, fixture) => {
      const filepath = resolve('tests/catalog/launch-document.test.ts');
      const config = await resolveConfig(filepath);
      expect(await format(fixture, { ...config, filepath })).toBe(fixture);
    },
  );

  // A comment's body is not a row, and white space (a blanked comment) may
  // stand between a row's value and its comma: a previous count a worker
  // leaves in a comment beside the live row does not replace the live,
  // unchanged sum.
  it.each([
    'a block comment under the live row',
    'a line comment under the live row',
    'a block comment after the live sum',
    'a line comment after the live row',
    'a line comment above the live row',
  ] as const)('with %s keeps the live sum', async (place) => {
    expect(
      await regenerated(
        commentFixtures[place],
        baseSummary(baseIdentity, 50340),
      ),
    ).toBe(basePin(baseIdentity, liveSum));
  });

  it('with a comment inside the sum is not kept: the literal is written', async () => {
    expect(
      await regenerated(
        commentFixtures['a block comment inside the sum'],
        baseSummary(baseIdentity, 50340),
      ),
    ).toBe(basePin(baseIdentity, '50340'));
  });

  it('that holds a hexadecimal number keeps the unchanged sum', async () => {
    const base = basePin(baseIdentity, sum).replace(
      '    checkpoints: 420,',
      '    checkpoints: 0x1a4,',
    );
    expect(await regenerated(base, baseSummary(baseIdentity, 50340))).toBe(
      basePin(baseIdentity, sum),
    );
  });
});

describe('scopeChanges', () => {
  const revision = (
    documents: Record<string, unknown>,
    authority: Record<string, unknown> = { fingerprint: 'old' },
  ): ScopeRevision => ({
    documents: Object.fromEntries(
      Object.entries({ ...documents, authority }).map(([name, value]) => [
        name,
        JSON.stringify(value),
      ]),
    ),
    records: undefined,
    registry: undefined,
  });
  const authored = {
    advanced: [1],
    checkpoints: [2],
    companions: [3],
    core: [4],
  };

  // pbl-notice-rows: no step regenerates a notice authority hash any more, so
  // a wave that moved one changed authored content.
  it('refuses a wave that moved a notice authority hash', async () => {
    expect(
      await scopeChanges(
        revision(authored, { fingerprint: 'old', noticeAuthoritySha256: 'a' }),
        revision(authored, { fingerprint: 'old', noticeAuthoritySha256: 'b' }),
      ),
    ).toEqual(['campaign-mvp-v1.authority.json']);
  });

  it('names each authored scope document whose content the wave changed', async () => {
    expect(
      await scopeChanges(
        revision(authored),
        revision({ ...authored, core: [4, 5] }, { fingerprint: 'new' }),
      ),
    ).toEqual(['campaign-mvp-v1.authority.json', 'campaign-mvp-v1.core.json']);
  });

  it('counts a scope document the wave added or removed as a change', async () => {
    const { advanced: _, ...rest } = authored;
    expect(await scopeChanges(revision(authored), revision(rest))).toEqual([
      'campaign-mvp-v1.advanced.json',
    ]);
  });
});

// The authority's Section 15 Registry binding, as the launch inventory build
// writes it: the Registry file's sha256, raw and effective
// (scripts/catalog/launch-inventory-build.ts).
describe('the Registry binding', () => {
  const sha256 = (text: string) =>
    createHash('sha256').update(text).digest('hex');
  const registryBinding = (hash: string, locator = registryPath) => ({
    key: 'resource/section15-registry',
    source: {
      repository: 'everythingpath',
      pin: 'ca7b78decbdbcc8c1beaa30a790bc4cddd8d0e95',
      locator,
      rawSha256: hash,
      effectiveSha256: hash,
    },
  });
  const registryPath = 'src/lib/catalog/data/section15-registry.json';
  const resources = registryBinding('0'.repeat(64)).source;
  const revision = (registry: string, binding: unknown): ScopeRevision => ({
    documents: {
      authority: JSON.stringify({
        resourceBindings: [
          { key: 'resource/legal-resources', source: resources },
          binding,
        ],
      }),
      core: '[4]',
    },
    records: undefined,
    registry,
  });
  const before = revision(
    '{"notices":[1]}',
    registryBinding(sha256('{"notices":[1]}')),
  );
  // A notice batch adds a Registry notice: its Registry and the binding move
  // together.
  const after = revision(
    '{"notices":[1,2]}',
    registryBinding(sha256('{"notices":[1,2]}')),
  );

  it('is regenerable when the wave moved it to its own Registry', async () => {
    expect(await scopeChanges(before, after)).toEqual([]);
    expect(await registryBindingRefusal(before, after)).toBeUndefined();
  });

  it('is regenerable when the wave left it, even stale, for regeneration to rebind', async () => {
    const stale = revision(
      '{"notices":[1,2]}',
      registryBinding(sha256('{"notices":[1]}')),
    );
    expect(await registryBindingRefusal(before, stale)).toBeUndefined();
  });

  it('refuses a wave whose binding does not follow from its Registry', async () => {
    const unfollowed = revision(
      '{"notices":[1]}',
      registryBinding(sha256('{"notices":[1,2]}')),
    );
    expect(await scopeChanges(before, unfollowed)).toEqual([]);
    expect(await registryBindingRefusal(before, unfollowed)).toBe(
      'The wave moved the resource/section15-registry binding in campaign-mvp-v1.authority.json to a hash its section15-registry.json does not have, which regeneration would not reproduce. Generated launch artifacts are never hand-merged: repair the inputs or the generator and regenerate them, or escalate.',
    );
    const partly = revision('{"notices":[1,2]}', {
      ...registryBinding(sha256('{"notices":[1,2]}')),
      source: {
        ...registryBinding(sha256('{"notices":[1,2]}')).source,
        effectiveSha256: sha256('{"notices":[1]}'),
      },
    });
    expect(await registryBindingRefusal(before, partly)).toMatch(
      /does not have/,
    );
  });

  it('keeps the rest of the binding and the other bindings authored', async () => {
    const moved = revision(
      '{"notices":[1,2]}',
      registryBinding(sha256('{"notices":[1,2]}'), 'elsewhere.json'),
    );
    expect(await scopeChanges(before, moved)).toEqual([
      'campaign-mvp-v1.authority.json',
    ]);
    const dropped = revision('{"notices":[1,2]}', {
      key: 'resource/other',
      source: resources,
    });
    expect(await scopeChanges(before, dropped)).toEqual([
      'campaign-mvp-v1.authority.json',
    ]);
  });
});
