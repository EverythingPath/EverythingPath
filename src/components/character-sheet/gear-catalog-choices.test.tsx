import type { Id } from '@convex/_generated/dataModel';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { FunctionReference } from 'convex/server';
import { beforeEach, expect, test, vi } from 'vitest';
import {
  answerCatalogChoices,
  catalogChoicesServer,
  resetCatalogChoicesServer,
} from './catalog-choices-test-fixture';
import { characterSheetNames } from './character-sheet-api-test-fixture';
import { CharacterSheetBlocks } from './character-sheet-blocks-test-fixture';
import {
  buildSheet,
  characterId,
  emptyOwnerCandidates,
  representativeEquipment,
  representativeWeapon,
} from './character-sheet-test-fixture';
import type { CharacterSheetSnapshot } from './use-character-sheet';

const nameOf = characterSheetNames();
const write = vi.fn();
let snapshot: CharacterSheetSnapshot;
vi.mock('../use-initial-migration-maintenance', () => ({
  useInitialMigrationMaintenance: () => ({
    kind: 'ready',
    readOnly: false,
    message: '',
  }),
}));
vi.mock(
  '../ui/select',
  () => import('../weekly-draft-workspace/native-select-test-double'),
);
vi.mock('convex/react', async () => ({
  // `useReleaseChoices`: a sheet that carries its whole list asks for no part.
  useQueries: () => ({}),
  useConvex: (await import('./catalog-choices-test-fixture')).useFakeConvex,
  useQuery: (query: FunctionReference<'query'>) => {
    const name = nameOf(query);
    return name === 'read' ? snapshot : name === 'companions' ? [] : undefined;
  },
  usePaginatedQuery: () => emptyOwnerCandidates(),
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) =>
    write(nameOf(mutation), args),
}));

const scope = { organizationId: 'org', characterId };
const items = { ...scope, kind: 'item' };
const abilities = { ...scope, kind: 'itemAbility' };
const sword = representativeWeapon('longsword', 'sword');
const catalog = buildSheet({
  catalogOnly: [
    sword,
    representativeWeapon('arrows', 'arrows'),
    representativeWeapon('dagger', 'dagger'),
  ],
  itemAbilities: ['bane', 'flaming', 'keen', 'shadow'],
}).catalogEntries;

/** The catalog as a release lists it: two rows are the campaign's. */
const listed = catalog.map((row) => ({
  ...row,
  scope:
    row._id === 'flaming' || row._id === 'arrows-catalog'
      ? 'campaign'
      : 'global',
}));

function answer(args: typeof items, releaseNumber = 7) {
  answerCatalogChoices('byKind', args, {
    releaseNumber,
    definitions: listed.filter((row) => row.detail.kind === args.kind),
    heldDefinitionIds: args.kind === 'item' ? ['dagger-catalog'] : ['keen'],
  });
}

/** The sheet as read once the list has left it: the pickers ask by kind. */
function renderSheet(sheet: CharacterSheetSnapshot) {
  snapshot = {
    ...sheet,
    catalogView: { releaseNumber: 7, advisories: [] },
  } as unknown as CharacterSheetSnapshot;
  render(<CharacterSheetBlocks blocks={['equipment', 'attacks', 'catalog']} />);
  expect(catalogChoicesServer.asks).toEqual([]);
}

beforeEach(() => {
  resetCatalogChoicesServer();
  write.mockReset().mockImplementation(() => new Promise(() => undefined));
});

test('while the sheet holds its catalog list the item choices are its rows at once, a held one left out, and nothing is asked', () => {
  snapshot = {
    ...buildSheet(),
    catalogView: {
      releaseNumber: 7,
      advisories: [],
      definitions: listed,
      heldDefinitionIds: ['dagger-catalog', 'keen'],
    },
  } as unknown as CharacterSheetSnapshot;
  render(<CharacterSheetBlocks blocks={['equipment', 'attacks', 'catalog']} />);
  const equipment = within(screen.getByRole('region', { name: 'Equipment' }));
  const attacks = within(screen.getByRole('region', { name: 'Attacks' }));
  fireEvent.click(equipment.getByRole('button', { name: 'Add weapon' }));
  expect(equipment.queryByText('Loading weapons…')).toBeNull();
  expect(equipment.queryByRole('button', { name: 'Dagger' })).toBeNull();
  fireEvent.click(equipment.getByRole('button', { name: 'Longsword' }));
  expect(write).toHaveBeenCalledWith(
    'selectEntry',
    expect.objectContaining({ catalogEntryId: 'sword-catalog' }),
  );
  fireEvent.click(attacks.getByRole('button', { name: 'Add ammunition' }));
  fireEvent.click(attacks.getByRole('button', { name: 'Arrows' }));
  expect(write).toHaveBeenCalledWith(
    'selectEntry',
    expect.objectContaining({ catalogEntryId: 'arrows-catalog' }),
  );
  expect(catalogChoicesServer.asks).toEqual([]);
});

test('a fresh sheet shares released item choices between Equipment and Attacks and selects their catalog IDs', () => {
  renderSheet(buildSheet());
  const equipment = within(screen.getByRole('region', { name: 'Equipment' }));
  const attacks = within(screen.getByRole('region', { name: 'Attacks' }));
  const addWeapon = equipment.getByRole('button', { name: 'Add weapon' });
  const addAmmunition = attacks.getByRole('button', { name: 'Add ammunition' });
  expect(attacks.getByRole('button', { name: 'Add weapon' })).toBeEnabled();
  fireEvent.click(addWeapon);
  expect(catalogChoicesServer.asks).toEqual([{ name: 'byKind', args: items }]);
  answer(items, 6);
  expect(equipment.getByText('Loading weapons…')).toBeVisible();
  expect(equipment.queryByRole('button', { name: 'Longsword' })).toBeNull();
  answerCatalogChoices('byKind', items, new Error('refused'));
  fireEvent.click(equipment.getByRole('button', { name: 'Try again' }));
  expect(catalogChoicesServer.asks).toHaveLength(2);
  answer(items);
  expect(equipment.queryByRole('button', { name: 'Dagger' })).toBeNull();
  fireEvent.click(equipment.getByRole('button', { name: 'Longsword' }));
  expect(write).toHaveBeenCalledWith(
    'selectEntry',
    expect.objectContaining({ catalogEntryId: 'sword-catalog' }),
  );

  fireEvent.click(addAmmunition);
  expect(catalogChoicesServer.asks).toHaveLength(2);
  fireEvent.click(addWeapon);
  fireEvent.click(attacks.getByRole('button', { name: 'Arrows' }));
  expect(write).toHaveBeenCalledWith(
    'selectEntry',
    expect.objectContaining({ catalogEntryId: 'arrows-catalog' }),
  );
  fireEvent.click(addAmmunition);
  expect(catalogChoicesServer.subscribers.size).toBe(0);
});

test('a weapon on the sheet offers released Bane and campaign Flaming and saves the chosen ability on that weapon', () => {
  renderSheet(
    buildSheet({
      sheetEntries: [sword],
      attackRoutines: [
        { id: 'strike', name: 'Sword strike', weaponEntryId: 'sword' },
      ],
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Edit Sword strike' }));
  expect(catalogChoicesServer.asks).toEqual([
    { name: 'byKind', args: abilities },
  ]);
  answer(abilities);
  const add = screen.getByRole('combobox', { name: 'Add ability' });
  expect(
    within(add)
      .getAllByRole('option')
      .map((option) => option.getAttribute('value')),
  ).toEqual(['', 'bane', 'flaming']);
  fireEvent.change(add, { target: { value: 'bane' } });
  expect(write).toHaveBeenCalledWith(
    'editEquipment',
    expect.objectContaining({
      entryId: 'sword',
      end: 'primary',
      abilities: [{ catalogEntryId: 'bane' }],
    }),
  );
  expect(screen.getByRole('textbox', { name: 'Foe' })).toBeVisible();
});

test('Equipment shares one ability query across shield parts and saves Flaming on the bash alone', () => {
  renderSheet(
    buildSheet({
      sheetEntries: [representativeEquipment('heavy-steel-shield', 'shield')],
    }),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Edit Heavy steel shield' }),
  );
  expect(catalogChoicesServer.asks).toEqual([
    { name: 'byKind', args: abilities },
  ]);
  expect(
    [...catalogChoicesServer.subscribers.values()].map(
      (readers) => readers.size,
    ),
  ).toEqual([1]);
  answer(abilities, 6);
  expect(
    screen.queryByRole('combobox', { name: 'Add ability, shield bash' }),
  ).toBeNull();
  answer(abilities);
  const bash = screen.getByRole('combobox', {
    name: 'Add ability, shield bash',
  });
  fireEvent.change(bash, { target: { value: 'flaming' } });
  expect(write).toHaveBeenCalledWith(
    'editEquipment',
    expect.objectContaining({
      entryId: 'shield',
      end: 'bash',
      abilities: [{ catalogEntryId: 'flaming' }],
    }),
  );
});

const specificWeapons = buildSheet({
  catalogOnly: [
    sword,
    {
      id: 'tongue',
      name: 'Flame tongue',
      detail: {
        kind: 'item',
        consumable: false,
        baseItem: 'sword-catalog' as Id<'catalogEntry'>,
      },
      modifiers: [],
    },
  ],
}).catalogEntries.filter((row) => row.detail.kind === 'item');

test('an earlier copy can use a Base Item already on the sheet without offering that original', () => {
  renderSheet(buildSheet({ sheetEntries: [sword] }));
  const attacks = within(screen.getByRole('region', { name: 'Attacks' }));
  fireEvent.click(attacks.getByRole('button', { name: 'Add weapon' }));
  answerCatalogChoices('byKind', items, {
    releaseNumber: 7,
    definitions: specificWeapons.map((row) =>
      row._id === 'sword-catalog'
        ? {
            ...row,
            scope: 'campaign',
            _id: 'preferred',
            copiedFrom: row._id,
            campaignPreference: true,
            name: 'Preferred sword',
          }
        : { ...row, scope: 'campaign', copiedFrom: 'global-tongue' },
    ),
    heldDefinitionIds: [],
  });
  const picker = within(attacks.getByRole('region', { name: 'Add weapon' }));
  expect(
    picker.getByRole('button', { name: 'Flame tongue' }),
  ).toHaveAccessibleDescription(/1d8/);
  expect(picker.getByRole('button', { name: 'Preferred sword' })).toBeEnabled();
  expect(picker.queryByRole('button', { name: 'Longsword' })).toBeNull();
  expect(catalogChoicesServer.asks).toHaveLength(1);
});

test.each(['campaign', 'character'] as const)(
  'a specific weapon takes its stats from the %s copy of its Base Item',
  (copyScope) => {
    const sheet = buildSheet();
    if (copyScope === 'character')
      sheet.character.carriedCatalogReferences = {
        'sword-catalog': 'copy' as Id<'catalogEntry'>,
      };
    renderSheet(sheet);
    const attacks = within(screen.getByRole('region', { name: 'Attacks' }));
    fireEvent.click(attacks.getByRole('button', { name: 'Add weapon' }));
    const definitions = specificWeapons.map((row) =>
      row._id === 'sword-catalog'
        ? {
            ...row,
            _id: 'copy',
            copiedFrom: row._id,
            scope: copyScope,
            campaignPreference: copyScope === 'campaign',
          }
        : { ...row, scope: 'global' },
    );
    answerCatalogChoices('byKind', items, {
      releaseNumber: 7,
      definitions,
      heldDefinitionIds: [],
    });
    const specific = attacks.getByRole('button', { name: 'Flame tongue' });
    expect(specific).toHaveAccessibleDescription(/1d8/);
    fireEvent.click(specific);
    expect(write).toHaveBeenCalledWith(
      'selectEntry',
      expect.objectContaining({ catalogEntryId: 'tongue-catalog' }),
    );
  },
);

test('a refused addition cannot be resubmitted once held, but a saved held ability can remain', async () => {
  renderSheet(
    buildSheet({
      sheetEntries: [
        { ...sword, itemState: { abilities: [{ catalogEntryId: 'keen' }] } },
      ],
      itemAbilities: ['keen'],
      attackRoutines: [
        { id: 'strike', name: 'Sword strike', weaponEntryId: 'sword' },
      ],
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Edit Sword strike' }));
  answer(abilities);
  write.mockRejectedValueOnce(new Error('refused'));
  const add = screen.getByRole('combobox', { name: 'Add ability' });
  fireEvent.change(add, { target: { value: 'bane' } });
  const retry = await screen.findByRole('button', {
    name: /Try again saving Item Abilities/,
  });
  expect(retry).toBeEnabled();
  answerCatalogChoices('byKind', abilities, {
    releaseNumber: 7,
    definitions: catalog.filter((row) => row.detail.kind === 'itemAbility'),
    heldDefinitionIds: ['keen', 'bane'],
  });
  expect(
    screen.queryByRole('button', { name: /Try again saving Item Abilities/ }),
  ).toBeNull();
  expect(add).toBeDisabled();
  fireEvent.click(
    screen.getByRole('button', { name: 'Remove Unavailable Item Ability' }),
  );
  expect(write).toHaveBeenCalledTimes(2);
  expect(write).toHaveBeenLastCalledWith(
    'editEquipment',
    expect.objectContaining({ abilities: [{ catalogEntryId: 'keen' }] }),
  );
  expect(add).toBeEnabled();
});
