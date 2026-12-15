import { expect, test } from 'vitest';
import { planReleaseImpact } from '../src/lib/catalog/release-impact';
import { importedCatalogEntrySchema } from '../src/lib/catalog/imported-entry-schema';
import {
  calculateCharacterSheetForRelease,
  isInCalculationWindow,
  outsideCalculationWindowMessage,
} from '../src/lib/catalog/calculation-dispatch';
import {
  priorCalculationIdentity,
  supersededCalculationIdentities,
} from '../src/lib/catalog/calculation-identities';
import {
  abilityKeys,
  abilityTargets,
  type CharacterSheetInput,
} from '../src/lib/character-sheet';

test('still serves the prior calculation identity and rejects the superseded pre-rebase identities', () => {
  const landedIdentity = priorCalculationIdentity;
  const input: CharacterSheetInput = {
    characterKind: 'pc',
    entries: [
      {
        _id: 'base-row',
        kind: 'base',
        active: true,
        catalogEntryId: 'base',
        state: { kind: 'base' },
      },
    ],
    catalogEntries: [
      {
        _id: 'base',
        ruleIdentity: 'base',
        modifiers: abilityKeys.map((ability) => ({
          target: abilityTargets[ability],
          bonusType: 'base',
          value: 10,
        })),
      },
    ],
  };
  expect(isInCalculationWindow(landedIdentity)).toBe(true);
  expect(calculateCharacterSheetForRelease(landedIdentity, input).level).toBe(
    0,
  );
  for (const supersededIdentity of supersededCalculationIdentities) {
    expect(isInCalculationWindow(supersededIdentity)).toBe(false);
    expect(() =>
      calculateCharacterSheetForRelease(supersededIdentity, input),
    ).toThrow(outsideCalculationWindowMessage(supersededIdentity));
  }
});

test('imported definitions accept only the grant shape the importer emits: a key with a class level from 1 to 20 (option-power-rows)', () => {
  const body = (grants: unknown) => ({
    externalKey: 'pf1/Feature',
    upstreamKey: 'Feature',
    pack: 'feats',
    name: 'Feature',
    detail: { kind: 'manual' },
    description: '',
    sources: [],
    modifiers: [],
    unsupported: [],
    grants,
  });
  for (const grants of [
    [{ externalKey: 'pf1/UnemittedGrant' }],
    [{ catalogEntryId: 'stored', classLevel: 1 }],
    [{ externalKey: 'pf1/Power', classLevel: 21 }],
  ])
    expect(
      importedCatalogEntrySchema.safeParse(body(grants)).success,
      JSON.stringify(grants),
    ).toBe(false);
  expect(
    importedCatalogEntrySchema.parse(
      body([{ externalKey: 'pf1/Power', classLevel: 6 }]),
    ).grants,
  ).toEqual([{ externalKey: 'pf1/Power', classLevel: 6 }]);
});

test.each([
  {
    name: 'old relationship removed',
    roots: ['class'],
    old: [{ from: 'class', to: 'feat' }],
    next: [],
    changed: ['feat'],
    isAffected: true,
  },
  {
    name: 'new Grant relationship',
    roots: ['class'],
    old: [],
    next: [{ from: 'class', to: 'feat' }],
    changed: ['feat'],
    isAffected: true,
  },
  {
    name: 'copy retains a global reference',
    roots: ['copy'],
    old: [{ from: 'copy', to: 'feat' }],
    next: [],
    changed: ['feat'],
    isAffected: true,
  },
  {
    name: 'copiedFrom is provenance only',
    roots: ['copy'],
    old: [],
    next: [],
    changed: ['original'],
    isAffected: false,
  },
  {
    name: 'keyed spell relationship',
    roots: ['grant'],
    old: [],
    next: [{ from: 'grant', to: 'key:spell' }],
    changed: ['key:spell'],
    isAffected: true,
  },
  {
    name: 'shared rule resource',
    roots: ['resource:casting'],
    old: [],
    next: [],
    changed: ['resource:casting'],
    isAffected: true,
  },
  {
    name: 'unrelated notice',
    roots: ['class'],
    old: [],
    next: [],
    changed: ['legal:notices'],
    isAffected: false,
  },
])('$name', ({ roots, old, next, changed, isAffected }) => {
  expect(
    planReleaseImpact({
      roots,
      oldEdges: old,
      newEdges: next,
      changed,
      hasCalculationChanged: false,
    }).isAffected,
  ).toBe(isAffected);
});

test('a resolver-only release includes every sheet without graph changes', () => {
  expect(
    planReleaseImpact({
      roots: [],
      oldEdges: [],
      newEdges: [],
      changed: [],
      hasCalculationChanged: true,
    }),
  ).toEqual({ isAffected: true, reasons: ['calculation'] });
});
