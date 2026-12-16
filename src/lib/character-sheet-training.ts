import type { CharacterSheetCatalogEntry, SheetEntry } from './character-sheet';

const weaponTraining = 'pf1/RzEzudurxQFirFoF';
export const abundantTactics = 'pf1-content/0DhYC502Ty1xs0pQ';
const stunningFist = 'pf1/2ausI8g6SsmbOpgF';
const recipients = new Map([
  [stunningFist, 'Stunning Fist'],
  ['pf1/GsjouI6B8X7BA5wN', 'Stunning Fist'],
  ['pf1-content/1NiYcDLPZqYUT0Jc', 'Elemental Fist'],
  ['pf1-content/79sRm1nWZCNIFIaJ', 'Punishing Kick'],
  ['pf1-content/ktLQZduCQt7Q9x0j', 'Greater Shield Specialization'],
  ['pf1-content/MBTwGGV4iL6p49Av', 'Touch of Serenity'],
  ['pf1-content/NljMuaHURtGXFsLr', 'Perfect Strike'],
]);

const trainingGrants = new Map([
  [weaponTraining, 5],
  ['everythingpath/fighter-weapon-training-9', 9],
  ['everythingpath/fighter-weapon-training-13', 13],
  ['everythingpath/fighter-weapon-training-17', 17],
]);
export const trainingLevels = [...trainingGrants.values()];
export function trainingLevel(identity: string) {
  return trainingGrants.get(identity);
}
// Group names from the pinned Weapon Training definition.
export const trainingGroups = [
  'Axes',
  'Blades, Heavy',
  'Blades, Light',
  'Bows',
  'Close',
  'Crossbows',
  'Double',
  'Flails',
  'Hammers',
  'Monk',
  'Natural',
  'Polearms',
  'Siege engines',
  'Spears',
  'Thrown',
  'Tribal',
];

// Keep each level explicit in the existing readable choice.
// An old free-text group could have been learned at any level.
export function learnedGroups(choice: string | null | undefined) {
  const groups = new Map<number, string>();
  if (!choice) return groups;
  for (const part of choice.split('; ')) {
    const [tier, name] = part.split(': ');
    const level = Number(tier);
    if (
      !trainingLevels.includes(level) ||
      !name ||
      !trainingGroups.includes(name) ||
      part !== trainingLabel(level, name) ||
      groups.has(level) ||
      [...groups.values()].includes(name)
    )
      return new Map<number, string>();
    groups.set(level, name);
  }
  return groups;
}

export function trainingLabel(level: number, group: string) {
  return `${level}: ${group}`;
}

export function tacticsChoice(choice: string | null | undefined) {
  const [training = '', feat = '', ...extra] = choice?.split(' · ') ?? [];
  return extra.length ? { training: '', feat: '' } : { training, feat };
}

type TrainingRow = { entry: SheetEntry; catalog: CharacterSheetCatalogEntry };

// Full schedules have one grant per tier. A reduced schedule may retain only
// the grant at five. Never move a choice on a later grant to an earlier tier.
export function groupSlots(
  level: number,
  fighterLevel: number,
  separateTiers: boolean,
) {
  return level === 5 && !separateTiers
    ? trainingLevels.filter((tier) => tier <= fighterLevel)
    : [level];
}

function trainedGroups(
  { entry, catalog }: TrainingRow,
  separateTiers: boolean,
) {
  const level = trainingLevel(catalog.ruleIdentity);
  if (
    !level ||
    entry.kind !== 'classFeature' ||
    entry.grantKey?.classLevel !== level
  )
    return [];
  const groups = learnedGroups(entry.state.choice);
  return [...groups].filter(
    ([tier]) => tier === level || (level === 5 && !separateTiers),
  );
}

function previousGroups(
  available: readonly TrainingRow[],
  fighterLevel: number,
) {
  const separateTiers = available.some(
    ({ catalog }) => (trainingLevel(catalog.ruleIdentity) ?? 0) > 5,
  );
  const groups = new Map<string, number>();
  const seen = new Set<string>();
  // Taking advanced training instead of a group still advances prior groups.
  for (const row of available) {
    for (const [level, group] of trainedGroups(row, separateTiers)) {
      if (fighterLevel < level + 4 || seen.has(group)) continue;
      groups.set(trainingLabel(level, group), level);
      seen.add(group);
    }
  }
  return groups;
}

function ownedFeat({ entry, catalog }: TrainingRow) {
  const key = catalog.ruleIdentity;
  const kind = key === stunningFist ? 'classFeature' : 'feat';
  return entry.kind === kind ? recipients.get(key) : undefined;
}

export function trainingOptions(
  available: readonly TrainingRow[],
  fighterLevel: number,
) {
  const feats = new Set<string>();
  const groups = previousGroups(available, fighterLevel);
  let gloves = false;
  let fistId: string | undefined;
  for (const { entry, catalog } of available) {
    const key = catalog.ruleIdentity;
    if (entry.kind === 'item' && key === 'pf1-content/HmiOKJhLVpLqTc9v')
      gloves = true;
    const feat = ownedFeat({ entry, catalog });
    if (feat) {
      feats.add(feat);
      if (key === stunningFist) fistId = entry._id;
    }
  }
  return { feats: [...feats], groups, gloves, fistId };
}

export function resolveTraining(
  available: readonly TrainingRow[],
  fighterLevel: number,
) {
  const options = available.filter(
    ({ catalog }) => catalog.ruleIdentity === abundantTactics,
  );
  if (!options.length) return;
  const { feats, groups, gloves, fistId } = trainingOptions(
    available,
    fighterLevel,
  );
  for (const { entry, catalog } of options) {
    if (entry.kind !== 'classFeature') continue;
    const index = (catalog.ruleValues ?? []).findIndex(
      (value) =>
        value.kind === 'dailyMaximumIncrease' &&
        value.perTrainingBonus === 'selectedGroup',
    );
    if (index < 0) continue;
    const { training, feat } = tacticsChoice(entry.state.choice);
    const level = groups.get(training);
    if (!level || !feats.includes(feat)) continue;
    return {
      entryId: entry._id,
      index,
      host: feat === 'Stunning Fist' ? fistId : undefined,
      group: training.slice(training.indexOf(': ') + 2),
      feat,
      bonus: trainingBonus(fighterLevel, level, gloves),
    };
  }
}

function trainingBonus(
  fighterLevel: number,
  learnedAt: number,
  gloves: boolean,
) {
  return (
    1 +
    Math.floor((Math.min(fighterLevel, 17) - learnedAt) / 4) +
    (gloves ? 2 : 0)
  );
}
