import { expect, test } from 'vitest';
import {
  calculateCharacterSheet,
  type CharacterSheetCatalogEntry,
  type RuleValue,
  type SheetEntry,
} from './character-sheet';
import {
  baseClass,
  baseScores,
  classLevelSheet,
} from './character-sheet-rule-value-fixture';

const rage = 'classFeat_rage';
const blood = 'classFeat_bloodrage';
const channel = 'classFeat_channelEnergy';
const fist = 'classFeat_stunningFist';
const training = 'pf1/RzEzudurxQFirFoF';
const gloves = 'pf1-content/HmiOKJhLVpLqTc9v';
const paladin = 'pf1/tHObxrPeyhimmz9V';
const power = 'pf1/HJMvo9iDrDwjLAgM';
const domain = 'pf1/8aFTPx0YF8gKMOYN';
const cleric = 'pf1/SjFqQceVeVBzBwgn';
const inquisitor = 'pf1/Fv3FbmXptuDRiL5y';
const feature = (
  id: string,
  ...ruleValues: RuleValue[]
): CharacterSheetCatalogEntry => ({
  _id: id,
  ruleIdentity: id,
  name: id,
  modifiers: [],
  detail: { kind: 'classFeature' },
  ruleValues,
});
const maximum = (
  key: string,
  amount: number,
  unit: 'uses' | 'rounds' = 'rounds',
) => feature(key, { kind: 'dailyMaximum', key, unit, amount });
const boost = (
  key: string,
  shared: 'extraRage' | 'extraChannel',
): CharacterSheetCatalogEntry => ({
  ...feature(shared, {
    kind: 'dailyMaximumIncrease',
    key,
    amount: shared === 'extraRage' ? 6 : 2,
    shared,
    ...(shared === 'extraChannel' ? { oncePerSource: true } : {}),
  }),
  detail: { kind: 'feat', repeatable: 'yes' },
});
const catalog: CharacterSheetCatalogEntry[] = [
  baseScores(),
  maximum(rage, 12),
  maximum(blood, 12),
  maximum(channel, 7, 'uses'),
  maximum(fist, 3, 'uses'),
  maximum('classFeat_divineAnger', 4),
  boost(rage, 'extraRage'),
  boost(channel, 'extraChannel'),
  feature(paladin),
  feature(training),
  { ...feature(gloves), detail: { kind: 'item' } },
  feature('tactics', {
    kind: 'dailyMaximumIncrease',
    key: fist,
    amount: 1,
    perTrainingBonus: 'unarmedStrike',
    oncePerSource: true,
  }),
  baseClass('fighter', 'Fighter', [
    { classLevel: 5, catalogEntryId: training },
    { classLevel: 9, catalogEntryId: 'tier2' },
  ]),
  {
    ...feature('tier2'),
    detail: { kind: 'classFeature', parentFeature: training },
  },
  {
    ...baseClass('cleric', 'Cleric', [
      { classLevel: 1, catalogEntryId: 'domains' },
    ]),
    _id: cleric,
    ruleIdentity: cleric,
  },
  {
    ...baseClass('inquisitor', 'Inquisitor', [
      { classLevel: 1, catalogEntryId: 'pf1/dMtxCqoMLtD9nEjU' },
    ]),
    _id: inquisitor,
    ruleIdentity: inquisitor,
  },
  baseClass('druid', 'Druid', []),
  feature('domains'),
  feature('pf1/dMtxCqoMLtD9nEjU'),
  {
    ...feature(domain),
    detail: { kind: 'classFeature', optionOf: ['domains'] },
    grants: [{ classLevel: 8, catalogEntryId: power }],
  },
  feature(power, {
    kind: 'dailyMaximum',
    key: rage,
    unit: 'rounds',
    joins: true,
    amount: { formula: '@classLevel.cleric + @classLevel.inquisitor' },
  }),
];
const row = (
  catalogEntryId: string,
  index = 0,
): Extract<SheetEntry, { kind: 'classFeature' | 'feat' | 'item' }> => {
  const base = { _id: catalogEntryId + index, catalogEntryId, active: true };
  if (catalogEntryId === gloves)
    return { ...base, kind: 'item', state: { kind: 'item' } };
  if (catalogEntryId.startsWith('extra'))
    return { ...base, kind: 'feat', state: { kind: 'feat' } };
  return { ...base, kind: 'classFeature', state: { kind: 'classFeature' } };
};
function sheet(
  keys: string[],
  classes: string[] = [],
  extra: SheetEntry[] = [],
) {
  return calculateCharacterSheet(
    classLevelSheet(classes, [...keys.map(row), ...extra], catalog),
  ).dailyMaxima;
}
test('only active maxima compete after joins, never Divine Anger or potential classes', () => {
  expect(sheet([blood, 'extraRage'], Array(8).fill(cleric))).toMatchObject([
    { value: 18 },
  ]);
  expect(sheet(['classFeat_divineAnger', 'extraRage'])).toMatchObject([
    { value: 4 },
  ]);
  expect(
    sheet([blood, 'extraRage'], [], [{ ...row(rage), active: false }]),
  ).toMatchObject([{ value: 18 }]);
  expect(sheet(['extraRage'])).toEqual([]);
});
test('spend one allowance across two independent bases, once per selection', () => {
  expect(sheet([blood, rage, 'extraRage', 'extraRage'])).toMatchObject([
    { value: 12 },
    { value: 12 },
    { key: 'extraRage', value: 12, pool: { amount: 12 } },
  ]);
});
test('two channels share one nonstacking increase, restricted uses never raise healing', () => {
  expect(sheet([channel, 'extraChannel', 'extraChannel'])).toMatchObject([
    { value: 9 },
  ]);
  expect(
    sheet([channel, paladin, 'extraChannel', 'extraChannel']),
  ).toMatchObject([{ value: 7 }, { key: 'extraChannel', value: 2 }]);
  expect(sheet([paladin, 'extraChannel'])).toMatchObject([
    { value: 2, pool: { targets: [{ key: paladin }] } },
  ]);
  expect(sheet(['extraChannel'])).toEqual([]);
});
test('Rage only joins when granted and a domain alone gives its own rounds', () => {
  const levels = Array(8).fill(cleric);
  expect(sheet([rage, domain], levels)).toMatchObject([{ value: 20 }]);
  expect(sheet([domain], levels)).toMatchObject([{ value: 8 }]);
  expect(sheet([domain], levels.slice(1))).toEqual([]);
  expect(sheet([rage, domain, domain], levels)).toMatchObject([{ value: 20 }]);
  expect(sheet([domain], Array(8).fill(inquisitor))).toMatchObject([
    { value: 8 },
  ]);
});
test.each([
  ['Close', false, 5],
  [' Monk ', true, 7],
  ['Natural', true, 7],
  ['Axes', true, 3],
  ['', true, 3],
] as const)('training %s with gloves %s', (choice, worn, want) => {
  const pick: SheetEntry = {
    _id: 'pick',
    catalogEntryId: training,
    active: true,
    kind: 'classFeature',
    state: { kind: 'classFeature', choice },
    grantKey: { source: 'fighter', classLevel: 5, entry: training },
  };
  expect(
    sheet(
      [fist, 'tactics', ...(worn ? [gloves, gloves] : [])],
      Array(9).fill('fighter'),
      [pick],
    ),
  ).toMatchObject([{ value: want }]);
});

const domainAt = (level: number) => ({
  ...row(domain, level),
  gainedAtClassLevel: 'level-' + level,
});

test.each([
  [cleric, inquisitor],
  [inquisitor, cleric],
])(
  'Rage uses both classes with %s first, even when only Cleric chose it',
  (first, second) => {
    const levels = [...Array(4).fill(first), ...Array(4).fill(second)];
    const clericPick = domainAt(levels.indexOf(cleric) + 1);
    const inquisitorPick = domainAt(levels.indexOf(inquisitor) + 1);
    const shared = [clericPick, inquisitorPick];
    expect(sheet([], levels.slice(0, 7), [clericPick])).toEqual([]);
    expect(sheet([], levels, [clericPick])).toMatchObject([
      { key: rage, value: 8 },
    ]);
    expect(sheet([], levels, shared)).toMatchObject([{ key: rage, value: 8 }]);
    expect(sheet([], levels, [{ ...clericPick, active: false }])).toEqual([]);
    expect(
      sheet([], levels, [{ ...clericPick, active: false }, inquisitorPick]),
    ).toMatchObject([{ key: rage, value: 8 }]);
    const advanced = [...levels, ...Array(4).fill(cleric)];
    expect(sheet([], advanced, [clericPick])).toMatchObject([
      { key: rage, value: 12 },
    ]);
    expect(sheet([rage], advanced, shared)).toMatchObject([
      { key: rage, value: 24 },
    ]);
    expect(sheet([rage], advanced, [inquisitorPick])).toMatchObject([
      { key: rage, value: 24 },
    ]);
  },
);

test('Rage requires a resolved domain and excludes Druid levels', () => {
  const levels = [...Array(4).fill(cleric), ...Array(4).fill(inquisitor)];
  expect(sheet(['extraRage'], levels)).toEqual([]);
  expect(sheet([domain], levels)).toEqual([]);
  const withDruid = [...Array(4).fill('druid'), ...levels];
  expect(sheet([], withDruid, [domainAt(1)])).toEqual([]);
  expect(sheet([], withDruid.slice(0, 11), [domainAt(5)])).toEqual([]);
  expect(sheet([], withDruid, [domainAt(5)])).toMatchObject([
    { key: rage, value: 8 },
  ]);
});

test('overlapping training groups never stack and a later group starts at one', () => {
  const pick = (
    entry: string,
    classLevel: number,
    choice: string,
  ): SheetEntry => ({
    _id: 'pick-' + classLevel,
    catalogEntryId: entry,
    active: true,
    kind: 'classFeature',
    state: { kind: 'classFeature', choice },
    grantKey: { source: 'fighter', classLevel, entry },
  });
  const levels = Array(9).fill('fighter');
  const second = pick('tier2', 9, 'Natural');
  expect(sheet([fist, 'tactics'], levels, [second])).toMatchObject([
    { value: 4 },
  ]);
  expect(
    sheet([fist, 'tactics'], levels, [second, pick(training, 5, 'Close')]),
  ).toMatchObject([{ value: 5 }]);
  expect(sheet([fist, gloves], levels, [second])).toMatchObject([{ value: 3 }]);
});
