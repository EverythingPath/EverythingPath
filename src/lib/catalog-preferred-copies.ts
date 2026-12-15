/** What the filter reads of a catalog definition. */
type CopyRow = {
  _id: string;
  scope: 'global' | 'campaign' | 'character';
  copiedFrom?: string;
  campaignPreference?: boolean;
};

/**
 * The definitions a picker offers from rows that may hold a global original
 * beside its campaign's preferred copy (a Customize for campaign copy: a
 * campaign row with `campaignPreference` and `copiedFrom`), as a `byIds`
 * answer and the sheet's load hold both: the rows in their order, without
 * each global original whose preferred copy is among them
 * (docs/character-sheet/catalog-scopes.md). The feat and trait pickers and
 * Browse catalog's sections that list the sheet's own rows call this one
 * function.
 */
export function withoutReplacedOriginals<Row extends CopyRow>(
  rows: readonly Row[],
): Row[] {
  const replaced = new Set<string>(
    rows.flatMap((row) =>
      row.scope === 'campaign' && row.campaignPreference && row.copiedFrom
        ? [row.copiedFrom]
        : [],
    ),
  );
  return rows.filter(
    (row) => !(row.scope === 'global' && replaced.has(row._id)),
  );
}
