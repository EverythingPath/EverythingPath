import { expect, test } from 'vitest';
import { withoutReplacedOriginals } from './catalog-preferred-copies';

// The one filter the feat and trait pickers and Browse catalog's sheet
// sections call (kind-choices-browse, PRD #251): no global original beside
// its campaign's preferred copy (docs/character-sheet/catalog-scopes.md).

const row = (
  _id: string,
  scope: 'global' | 'campaign' | 'character',
  fields: { copiedFrom?: string; campaignPreference?: boolean } = {},
) => ({ _id, scope, ...fields });

test('a global original beside its campaign’s preferred copy is left out; every other row keeps its place', () => {
  const rows = [
    row('cleave', 'global'),
    row('cleave-copy', 'campaign', {
      copiedFrom: 'cleave',
      campaignPreference: true,
    }),
    // A copy that is not the campaign's preference, a Character's own copy,
    // and a copy whose original is not among the rows replace nothing.
    row('dodge', 'global'),
    row('dodge-copy', 'campaign', { copiedFrom: 'dodge' }),
    row('aim', 'global'),
    row('aim-copy', 'character', {
      copiedFrom: 'aim',
      campaignPreference: true,
    }),
    row('lone-copy', 'campaign', {
      copiedFrom: 'elsewhere',
      campaignPreference: true,
    }),
  ];
  expect(withoutReplacedOriginals(rows).map(({ _id }) => _id)).toEqual([
    'cleave-copy',
    'dodge',
    'dodge-copy',
    'aim',
    'aim-copy',
    'lone-copy',
  ]);
});

test('a campaign row named as the original is kept: only a global original gives way', () => {
  const rows = [
    row('homebrew', 'campaign'),
    row('homebrew-copy', 'campaign', {
      copiedFrom: 'homebrew',
      campaignPreference: true,
    }),
  ];
  expect(withoutReplacedOriginals(rows)).toEqual(rows);
});
