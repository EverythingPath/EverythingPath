// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { parseLaunchInventory } from '../../scripts/catalog/launch-inventory-document';
import type { LaunchBinding } from '../../scripts/catalog/launch-inventory-schema';
import { sourceHash } from '../../scripts/catalog/launch-inventory-sources';

const repoRoot = new URL('../../', import.meta.url);

const manifest = parseLaunchInventory(
  JSON.parse(
    await readFile(
      new URL('scripts/catalog/scopes/campaign-mvp-v1.json', repoRoot),
      'utf8',
    ),
  ),
);

function isBinding(value: object): value is LaunchBinding {
  return 'repository' in value && 'locator' in value && 'rawSha256' in value;
}

/** Every binding of the manifest, wherever it stands (rows, contracts, pools, accounting). */
function bindings(value: unknown, found: LaunchBinding[] = []) {
  if (Array.isArray(value)) for (const item of value) bindings(item, found);
  else if (value !== null && typeof value === 'object') {
    if (isBinding(value)) found.push(value);
    else for (const item of Object.values(value)) bindings(item, found);
  }
  return found;
}

/** The whole-file bindings (no `rawFileSha256`) of files in this repository. */
const wholeFileSources = bindings(manifest).filter(
  (binding) =>
    binding.repository === 'everythingpath' &&
    binding.rawFileSha256 === undefined,
);

/**
 * The whole-file sources of this repository the committed inventory binds, by
 * kind: the launch audit's product-policy text and the resource inputs
 * (`launchResourceInputs`). A new binding is added here knowingly.
 */
const knownSources: Record<string, string> = {
  'convex/lib/representativeArchetypeCatalog.ts': 'resource input',
  'convex/lib/representativeClassCatalog.ts': 'resource input',
  'convex/lib/representativeRaceCatalog.ts': 'resource input',
  'convex/lib/representativeSelectionCatalog.ts': 'resource input',
  'convex/lib/representativeSpellcastingCatalog.ts': 'resource input',
  'docs/character-sheet/companions.md': 'product-policy source',
  'scripts/catalog/reviewed-casting-tables.json': 'resource input',
  'src/lib/catalog/data/resources.json': 'resource input',
  'src/lib/catalog/data/section15-registry.json': 'resource input',
  'src/lib/catalog/representative-companion-rules.ts': 'resource input',
};

/** Null when the bytes have the hash the inventory records for the file, else why not. */
function staleWholeFileSource(binding: LaunchBinding, bytes: Buffer) {
  const hash = sourceHash(bytes);
  if (hash === binding.rawSha256 && hash === binding.effectiveSha256)
    return null;
  const kind = knownSources[binding.locator] ?? 'source';
  return `${binding.locator} is a hash-bound ${kind} of the launch inventory (scripts/catalog/scopes/campaign-mvp-v1.json binds it by sha256 ${binding.rawSha256}; the tree has ${hash}): restore its bytes, or redo the launch audit and regenerate the inventory (pnpm catalog:launch-inventory --write).`;
}

it('finds exactly the known whole-file sources of this repository', () => {
  expect(
    [...new Set(wholeFileSources.map(({ locator }) => locator))].sort(),
  ).toEqual([
    'convex/lib/representativeArchetypeCatalog.ts',
    'convex/lib/representativeClassCatalog.ts',
    'convex/lib/representativeRaceCatalog.ts',
    'convex/lib/representativeSelectionCatalog.ts',
    'convex/lib/representativeSpellcastingCatalog.ts',
    'docs/character-sheet/companions.md',
    'scripts/catalog/reviewed-casting-tables.json',
    'src/lib/catalog/data/resources.json',
    'src/lib/catalog/data/section15-registry.json',
    'src/lib/catalog/representative-companion-rules.ts',
  ]);
  expect(Object.keys(knownSources)).toEqual([
    'convex/lib/representativeArchetypeCatalog.ts',
    'convex/lib/representativeClassCatalog.ts',
    'convex/lib/representativeRaceCatalog.ts',
    'convex/lib/representativeSelectionCatalog.ts',
    'convex/lib/representativeSpellcastingCatalog.ts',
    'docs/character-sheet/companions.md',
    'scripts/catalog/reviewed-casting-tables.json',
    'src/lib/catalog/data/resources.json',
    'src/lib/catalog/data/section15-registry.json',
    'src/lib/catalog/representative-companion-rules.ts',
  ]);
});

it('keeps every whole-file source of this repository at the bytes the inventory binds', async () => {
  const stale = new Set<string>();
  for (const binding of wholeFileSources) {
    const problem = staleWholeFileSource(
      binding,
      await readFile(new URL(binding.locator, repoRoot)),
    );
    if (problem) stale.add(problem);
  }
  expect([...stale]).toEqual([]);
});

it('fails a whole-file source whose bytes differ, naming the file and both ways out', () => {
  const binding: LaunchBinding = {
    repository: 'everythingpath',
    pin: 'ca7b78decbdbcc8c1beaa30a790bc4cddd8d0e95',
    locator: 'docs/character-sheet/companions.md',
    rawSha256:
      '6ce33f926ad51f062c588499edbe9a49002399483b2d88ff692cce854ecb6229',
    effectiveSha256:
      '6ce33f926ad51f062c588499edbe9a49002399483b2d88ff692cce854ecb6229',
  };
  expect(staleWholeFileSource(binding, Buffer.from('edited\n'))).toBe(
    'docs/character-sheet/companions.md is a hash-bound product-policy source of the launch inventory (scripts/catalog/scopes/campaign-mvp-v1.json binds it by sha256 6ce33f926ad51f062c588499edbe9a49002399483b2d88ff692cce854ecb6229; the tree has 68f01b289aedcf28e96fce1f9444365e83b9bfc7e1bf32df20f1f15966835316): restore its bytes, or redo the launch audit and regenerate the inventory (pnpm catalog:launch-inventory --write).',
  );
});

it('fails a binding whose effective hash differs from its raw one', () => {
  const bytes = Buffer.from('edited\n');
  const hash =
    '68f01b289aedcf28e96fce1f9444365e83b9bfc7e1bf32df20f1f15966835316';
  expect(
    staleWholeFileSource(
      {
        repository: 'everythingpath',
        pin: 'ca7b78decbdbcc8c1beaa30a790bc4cddd8d0e95',
        locator: 'docs/character-sheet/companions.md',
        rawSha256: hash,
        effectiveSha256: hash,
      },
      bytes,
    ),
  ).toBeNull();
  expect(
    staleWholeFileSource(
      {
        repository: 'everythingpath',
        pin: 'ca7b78decbdbcc8c1beaa30a790bc4cddd8d0e95',
        locator: 'docs/character-sheet/companions.md',
        rawSha256: hash,
        effectiveSha256: null,
      },
      bytes,
    ),
  ).toMatch(/^docs\/character-sheet\/companions\.md is a hash-bound/);
});
