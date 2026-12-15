import { useMemo } from 'react';
import { extractCatalogDescriptionText } from '~/lib/catalog/description-text';

/** Release descriptions can contain markup. Keep the saved source intact
 * and use the same text for the row, its accessible name and its tooltip. */
export function useCatalogDescription(description = '') {
  return useMemo(
    () =>
      /<[a-z]|&(?:#\d+|#x[\da-f]+|[a-z]+);/i.test(description)
        ? extractCatalogDescriptionText({ html: description })
        : description,
    [description],
  );
}
