// @vitest-environment node
import { expect, it } from 'vitest';
import { git } from './tracked-modules';

/** A per-entry legal record or its evidence, by batch family. */
const perEntryRecord =
  /^(armors-and-shields|buffs|class-abilities|classes|companion-features|feats|inherited-notices|items|monster-abilities|pf-buffs|pf-companion-features|pf-companions|pf-special-qualities|racial-hd|racial-traits|races|spells|traits|weapons-and-ammo)-\d{3}(-evidence)?\.json$/;
/** The hold files. */
const holdFiles = new Set([
  'held-notices.json',
  'held-notices.ts',
  'known-notice-holds.json',
  'notice-clearances.json',
  'notice-clearances.ts',
  'notice-dependency-waivers.json',
  'section15-holds-716.json',
]);

it('holds only the per-entry legal records with their evidence and the seven hold files', () => {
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
  expect(files.filter((name) => holdFiles.has(name)).sort()).toEqual([
    ...holdFiles,
  ]);
  expect(
    files.filter((name) => !holdFiles.has(name) && !perEntryRecord.test(name)),
  ).toEqual([]);
});
