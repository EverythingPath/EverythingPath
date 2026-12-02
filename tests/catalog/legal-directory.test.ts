// @vitest-environment node
import { expect, it } from 'vitest';
import { git } from './tracked-modules';

/** A per-entry legal record or its evidence, by batch family. */
const perEntryRecord =
  /^(armors-and-shields|buffs|class-abilities|classes|companion-features|feats|inherited-notices|items|monster-abilities|pf-buffs|pf-companion-features|pf-companions|pf-special-qualities|racial-hd|racial-traits|races|spells|traits|weapons-and-ammo)-\d{3}(-evidence)?\.json$/;

it('holds only the per-entry legal records with their evidence', () => {
  const files = git(
    process.cwd(),
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
    '--',
    'scripts/catalog/legal',
  ).map((path) => path.slice('scripts/catalog/legal/'.length));
  expect(files.filter((name) => !perEntryRecord.test(name))).toEqual([]);
});
