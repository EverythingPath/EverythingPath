import { ConvexError } from 'convex/values';

/**
 * The return bound: the most definitions a catalog list read returns,
 * Convex's 8,192 array elements. It counts the list the read returns, after
 * release membership and replaced originals (the sheet read returns held
 * rows beside the selectable ones, `list` leaves them out); a complete list
 * over it refuses and is never cut.
 */
export const maxCatalogBrowserRows = 8192;

/** picker-read-ranges: the catalog list refuses rather than truncates. */
export function requireCatalogChoicesWithinLimit(returned: number) {
  if (returned > maxCatalogBrowserRows)
    throw new ConvexError(
      `Catalog choices exceed the ${maxCatalogBrowserRows} definition limit (${returned} returned)`,
    );
}
