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
const tactics = 'pf1-content/0DhYC502Ty1xs0pQ';
const kick = 'pf1-content/79sRm1nWZCNIFIaJ';
const shield = 'pf1-content/ktLQZduCQt7Q9x0j';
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
  { ...maximum(fist, 3, 'uses'), ruleIdentity: 'pf1/2ausI8g6SsmbOpgF' },
  { ...feature(kick), detail: { kind: 'feat' } },
  { ...feature(shield), detail: { kind: 'feat', repeatable: 'unreviewed' } },
  maximum('classFeat_divineAnger', 4),
  boost(rage, 'extraRage'),
  boost(channel, 'extraChannel'),
  feature(paladin),
  feature(training),
  { ...feature(gloves), detail: { kind: 'item' } },
  feature(tactics, {
    kind: 'dailyMaximumIncrease',
    key: fist,
    amount: 1,
    perTrainingBonus: 'selectedGroup',
    oncePerSource: true,
  }),
  baseClass('fighter', 'Fighter', [
    { classLevel: 5, catalogEntryId: training },
  ]),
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
  if (catalogEntryId.startsWith('extra') || catalogEntryId === kick)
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
test.each([
  [-3, 0],
  [-2, 1],
  [-1, 1],
  [0, 2],
  [1, 2],
  [6, 2],
])('Paladin adds four before flooring raw Lay on Hands %i', (raw, expected) => {
  const hands = 'classFeat_layOnHands';
  const definitions = [...catalog, maximum(hands, raw, 'uses')];
  for (const mixed of [false, true]) {
    const keys = [paladin, hands, 'extraChannel', 'extraChannel'];
    if (mixed) keys.push(channel);
    const { dailyMaxima } = calculateCharacterSheet(
      classLevelSheet([], keys.map(row), definitions),
    );
    expect(dailyMaxima.find((m) => m.key === hands)?.value).toBe(
      Math.max(0, raw),
    );
    const extra = dailyMaxima.find((m) => m.key === 'extraChannel');
    expect(extra?.value).toBe(mixed ? 2 : expected);
    expect(extra?.pool?.amount).toBe(mixed ? 2 : expected);
    if (expected < 2)
      expect(extra?.pool?.targets).toContainEqual({
        key: paladin,
        name: paladin,
        limit: expected,
      });
  }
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
test.each([cleric, inquisitor])(
  'a standalone %s power never receives Extra Rage',
  (family) => {
    const levels = Array(8).fill(family);
    expect(sheet([domain, 'extraRage'], levels)).toEqual([
      expect.objectContaining({ key: rage, value: 8 }),
    ]);
    expect(sheet([blood, domain, 'extraRage', 'extraRage'], levels)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: blood, value: 24 }),
        expect.objectContaining({ key: rage, value: 8 }),
      ]),
    );
    expect(sheet([rage, domain, 'extraRage'], levels)).toMatchObject([
      { value: 26 },
    ]);
    const both = sheet([blood, rage, domain, 'extraRage'], levels);
    expect(both).toMatchObject([
      { value: 12 },
      { value: 20 },
      { key: 'extraRage', value: 6 },
    ]);
  },
);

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

function chosen(id: string, choice: string): SheetEntry {
  return {
    _id: id + '-pick',
    catalogEntryId: id,
    active: true,
    kind: 'classFeature',
    state: { kind: 'classFeature', choice },
    ...(id === training && {
      grantKey: { source: 'fighter', classLevel: 5, entry: id },
    }),
  };
}
test.each([
  [9, '5: Close', '5: Close · Stunning Fist', false, 2],
  [9, '5: Axes', '5: Axes · Stunning Fist', true, 4],
  [13, '5: Axes; 9: Close', '9: Close · Stunning Fist', false, 2],
  [17, '5: Natural; 13: Bows', '13: Bows · Stunning Fist', false, 2],
  [20, '5: Monk', '5: Monk · Stunning Fist', false, 4],
] as const)(
  'Fighter %i, %s with %s and gloves %s',
  (level, groups, choice, worn, amount) => {
    const result = sheet(
      [fist, ...(worn ? [gloves, gloves] : [])],
      Array(level).fill('fighter'),
      [chosen(training, groups), chosen(tactics, choice)],
    );
    expect(result).toMatchObject([
      { value: 3, training: { amount, feat: 'Stunning Fist' } },
    ]);
  },
);
test.each([
  ['Close', 'Stunning Fist'],
  ['Close', '5: Close · Stunning Fist'],
  ['5: Close', 'Stunning Fist'],
  ['5: Close', '5: Close · Punishing Kick'],
  ['5: Close', '5: Axes · Stunning Fist'],
  ['5: Close', '9: Close · Stunning Fist'],
  ['5: Close', '5: Close · Dodge'],
  ['5: Axes; 9: Close', '9: Close · Stunning Fist'],
])('no benefit for missing, stale or unavailable %s / %s', (groups, choice) => {
  const result = sheet([fist, gloves], Array(9).fill('fighter'), [
    chosen(training, groups),
    chosen(tactics, choice),
  ]);
  expect(result).toMatchObject([{ value: 3 }]);
  expect(result[0]).not.toHaveProperty('training');
});
test('one owned recipient without a tracked maximum gets only its conditional bonus', () => {
  const result = sheet([fist, kick], Array(9).fill('fighter'), [
    chosen(training, '5: Close'),
    chosen(tactics, '5: Close · Punishing Kick'),
  ]);
  expect(result).toMatchObject([
    { value: 3 },
    {
      value: null,
      training: { amount: 2, group: 'Close', feat: 'Punishing Kick' },
    },
  ]);
});

test('different shields share one conditional increase while the feat is active', () => {
  const levels = Array(13).fill('fighter');
  const feat = 'Greater Shield Specialization';
  const picks = [
    chosen(training, '5: Close'),
    chosen(tactics, '5: Close · ' + feat),
  ];
  const shields = ['Heavy shield', 'Light shield'].map(
    (choice): Extract<SheetEntry, { kind: 'feat' }> => ({
      _id: choice,
      catalogEntryId: shield,
      active: true,
      kind: 'feat',
      state: { kind: 'feat', choice },
    }),
  );
  const result = sheet([fist, kick], levels, [...picks, ...shields]);
  expect(result).toMatchObject([
    { value: 3 },
    { value: null, training: { amount: 3, group: 'Close', feat } },
  ]);
  expect(result[0]).not.toHaveProperty('training');
  expect(sheet([kick], levels, picks)).toEqual([]);
  expect(
    sheet([kick], levels, [
      ...picks,
      ...shields.map((entry) => ({ ...entry, active: false })),
    ]),
  ).toEqual([]);
});
