'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { projectHeldCatalog } from '~/lib/catalog-copy-references';
import type { CharacterSheetSnapshot } from './use-character-sheet';
import type { CharacterScope } from './character-scope';
import { useCatalogChoices } from './use-catalog-choices';

type Kind = 'item' | 'itemAbility';
type Sheet = { scope: CharacterScope; snapshot: CharacterSheetSnapshot };

// Both blocks can be open at once, as can the ends of a double weapon.
// Share one subscription per kind until its last picker closes.
function useGearQuestion(sheet: Sheet, definitionKind: Kind) {
  const [readers, setReaders] = useState(0);
  const subscribe = useCallback(() => {
    setReaders((count) => count + 1);
    return () => setReaders((count) => count - 1);
  }, []);
  const choices = useCatalogChoices({
    ...sheet,
    request: { kind: 'byKind', definitionKind },
    isOpen: readers > 0,
  });
  const ready = choices.kind === 'ready' ? choices : undefined;
  const definitions = ready?.definitions;
  const heldIds = ready?.heldDefinitionIds;
  const carried = sheet.snapshot.character.carriedCatalogReferences;
  const offered = useMemo(() => {
    if (!definitions) return [];
    const held = new Set(heldIds);
    const available = definitions.filter((row) => !held.has(row._id));
    // byKind replaces a preferred copy's original in the list. A specific
    // item's Base Item must follow that copy, just as on the loaded sheet.
    return definitionKind === 'item'
      ? projectHeldCatalog(available, carried)
      : available;
  }, [definitions, heldIds, carried, definitionKind]);
  return {
    subscribe,
    choices: ready ? { ...ready, definitions: offered } : choices,
  };
}

const GearContext = createContext<Record<
  Kind,
  ReturnType<typeof useGearQuestion>
> | null>(null);

export function GearCatalogProvider({
  children,
  ...sheet
}: Sheet & { children: ReactNode }) {
  const item = useGearQuestion(sheet, 'item');
  const itemAbility = useGearQuestion(sheet, 'itemAbility');
  return (
    <GearContext.Provider value={{ item, itemAbility }}>
      {children}
    </GearContext.Provider>
  );
}

export function useHasGearCatalog() {
  return useContext(GearContext) !== null;
}

/** Outside a released sheet the editor uses its supplied options. */
export function useGearCatalog(kind: Kind) {
  const source = useContext(GearContext)?.[kind];
  const subscribe = source?.subscribe;
  useEffect(() => subscribe?.(), [subscribe]);
  return source?.choices;
}
