'use client';
import { useId, useState } from 'react';
import { definitionKindLabels } from './catalog-labels';
import { useSheetCatalog } from './sheet-catalog-context';
import { Input } from '~/components/ui/input';
import { isSelectableCatalogSheetEntryKind } from '~/lib/character-sheet-entries';
import { CatalogDefinitionRow } from './catalog-definition-row';
import type { CatalogDefinition, SheetCatalog } from './sheet-catalog-context';
import { fieldLabel } from './sheet-parts';

const shownDefinitionLimit = 25;

// The kinds `canSelect` accepts: Base scores and Classes are never generic
// Selections, so they are not cards here.
function listSelectableDefinitions(definitions: CatalogDefinition[]) {
  return definitions.filter((definition) =>
    isSelectableCatalogSheetEntryKind(definition.detail.kind),
  );
}

function listMatchingDefinitions(
  definitions: CatalogDefinition[],
  search: string,
) {
  const words = search.trim().toLocaleLowerCase().split(/\s+/);
  return definitions
    .filter((definition) =>
      words.every((word) =>
        (definition.name + ' ' + definitionKindLabels[definition.detail.kind])
          .toLocaleLowerCase()
          .includes(word),
      ),
    )
    .sort((left, right) => left.name.localeCompare(right.name));
}

// A copy made with Customize for campaign takes its original's place in the
// list. Keeping the original's key keeps that card's open controls, so the
// campaign copy's editor opens from the live read.
function findCardKey(definition: CatalogDefinition, listedIds: Set<string>) {
  const original = definition.campaignPreference
    ? definition.copiedFrom
    : undefined;
  return original && !listedIds.has(original) ? original : definition._id;
}

/**
 * The accessible definitions Add to sheet can offer, preferred copies in
 * place of their originals, filtered by name. Nothing is invented while the
 * list is loading.
 */
export function CatalogDefinitionBrowser({
  catalog,
  itemOnly,
  create,
}: {
  catalog: SheetCatalog;
  itemOnly?: boolean;
  create?: (name: string, kind: string) => void;
}) {
  const [term, setTerm] = useState('');
  const [kind, setKind] = useState('');
  const searchId = useId();
  const { selectable, owned, listedIds, kinds, matches } = useDefinitions(
    catalog,
    term,
    itemOnly ? 'item' : kind,
  );
  if (selectable?.length === 0)
    return (
      <p role="status" className="text-muted-foreground text-sm">
        No catalog entries available.
      </p>
    );

  const shown = matches.slice(0, shownDefinitionLimit);
  function results() {
    const createMatch = term.trim() && create;
    return !selectable ? (
      <p role="status" className="text-muted-foreground text-sm">
        Loading catalog…
      </p>
    ) : shown.length === 0 ? (
      <p role="status" className="text-muted-foreground text-sm">
        No matching entries.
        {createMatch && (
          <button
            type="button"
            className="block min-h-11 wrap-anywhere text-sky-300 underline"
            onClick={() => createMatch(term.trim(), kind)}
          >
            Create “{term.trim()}” for this character
          </button>
        )}
      </p>
    ) : (
      <ul
        aria-label={itemOnly ? 'Equipment catalog' : 'Catalog entries'}
        className="divide-foreground/10 divide-y"
      >
        {shown.map((definition) => (
          <CatalogDefinitionRow
            key={findCardKey(definition, listedIds)}
            definition={definition}
            alreadyAdded={owned.has(definition._id)}
            catalog={catalog}
          />
        ))}
      </ul>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={searchId} className={fieldLabel}>
        {itemOnly ? 'Search equipment' : 'Search catalog'}
      </label>
      <Input
        id={searchId}
        type="search"
        autoComplete="off"
        value={selectable ? term : ''}
        disabled={!selectable}
        className="h-11 md:h-8"
        onChange={(event) => setTerm(event.target.value)}
      />
      {!itemOnly && (
        <select
          aria-label="Catalog type"
          className="bg-background h-11 border px-2 text-sm"
          value={kind}
          onChange={(event) => setKind(event.target.value)}
        >
          <option value="">All types</option>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {definitionKindLabels[k]}
            </option>
          ))}
        </select>
      )}
      {results()}
      {matches.length > shown.length ? (
        <p className="text-muted-foreground text-xs">
          Showing {shown.length} of {matches.length}. Search to narrow the list.
        </p>
      ) : null}
    </div>
  );
}

function useDefinitions(catalog: SheetCatalog, term: string, kind: string) {
  const snapshot = useSheetCatalog()?.snapshot;
  const owned = new Set<string>(
    snapshot?.entries.flatMap((entry) =>
      'catalogEntryId' in entry ? [entry.catalogEntryId] : [],
    ),
  );
  const selectable =
    catalog.definitions && listSelectableDefinitions(catalog.definitions);
  const all = selectable ?? [];
  const listedIds = new Set<string>(all.map((row) => row._id));
  const kinds = [...new Set(all.map((row) => row.detail.kind))].sort();
  const matches = listMatchingDefinitions(
    all.filter((row) => !kind || row.detail.kind === kind),
    term,
  );
  return { owned, selectable, listedIds, kinds, matches };
}
