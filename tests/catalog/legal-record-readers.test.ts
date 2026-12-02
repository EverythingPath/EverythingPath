// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  legalRecordNamesIn,
  readLegalRecord,
} from '../../scripts/catalog/legal-records';
import { readLegalInventory } from './legal-inventory';
import { findLegalRecordGuardProblems } from './legal-record-guard';
import { trackedModules } from './tracked-modules';

describe('the typed readers beside the loader', () => {
  it('reads a batch inventory with every field it records', () => {
    expect(readLegalInventory('feats-347.json')).toEqual(
      readLegalRecord('feats-347.json'),
    );
  });

  it('refuses a legal record without candidates', () => {
    expect(() => readLegalInventory('inherited-notices-264.json')).toThrow(
      /"candidates"[\s\S]*expected array, received undefined/,
    );
  });
});

// The readers of plain records. Guard 3 run with every legal record assumed
// encoded names each module that still reads one other than through the
// loader; encoded records it names nowhere (the guard test). This list pins
// what it names, each with what keeps it, so a new bare reader fails here
// before its record could be encoded. Since legal-l4 every batch record is
// encoded but those listed in the legal-record docs (curation.md, "Reading a
// legal record"), so each module below reads a plain one.

const perRecordTypes =
  'imports a batch record as a JSON module and reads fields only its own inferred type has, so that record stays plain (legal-l4 scope decision)';

const group = (reason: string, modules: string[]) =>
  modules.map((module) => [module, reason] as const);

/** The modules that read a plain legal record, each with what keeps it. */
const plainRecordReaders = new Map([
  ...group(perRecordTypes, ['tests/catalog/pinned-sources.test.ts']),
]);

it('with every legal record assumed encoded, guard 3 names only the readers of plain records', () => {
  const root = process.cwd();
  const problems = findLegalRecordGuardProblems({
    files: trackedModules(root).files,
    encoded: legalRecordNamesIn(root),
    unwired: [],
  });
  const modules = [
    ...new Set(
      problems.map((problem) => problem.slice(0, problem.indexOf(':'))),
    ),
  ].sort();
  expect(modules).toEqual([...plainRecordReaders.keys()].sort());
});
