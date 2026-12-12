import type { Doc, Id } from '../_generated/dataModel';

/**
 * sheet-read-headroom: how far release reconciliation follows a class's
 * per-level rows on one sheet. The sheet calculation gives a class's feature
 * only at the class level its schedule names, counting the Character's
 * levels in the class family (`characterSheetClassFamily`: the class's rule
 * identity, or an Unchained class's original's), so a row above that count
 * cannot change the Character's calculated sheet or facts until it levels,
 * and the level-up reads the release selected then.
 *
 * Each side of the walk counts with its own release's bodies: the selected
 * release's projections for the selected side, the candidate's for the
 * candidate side. Identity allocation stores a class without its schedule or
 * counterpart; only the release body carries them, as the calculation reads
 * them.
 */
type Definition = Doc<'catalogEntry'>;

/** A definition's body under one release, or `null` when it has none. */
export type ReadBody = (id: Id<'catalogEntry'>) => Promise<Definition | null>;
/** A stored definition's rule identity, which no release changes. */
export type ReadRuleIdentity = (
  id: Id<'catalogEntry'>,
) => Promise<string | undefined>;

type ScheduleRow = { classLevel: number; catalogEntryId: Id<'catalogEntry'> };

export type ClassLevelReach = {
  /** The sheet's class levels in each class family, under one release. */
  levelsByFamily: ReadonlyMap<string, number>;
  /** The classes each Archetype entry on the sheet is selected for. */
  archetypeClasses: ReadonlyMap<
    Id<'catalogEntry'>,
    readonly Id<'catalogEntry'>[]
  >;
  readBody: ReadBody;
  ruleIdentityOf: ReadRuleIdentity;
};

/** The family the calculation counts a class body's levels in. */
async function classFamilyOf(
  definition: Definition,
  ruleIdentityOf: ReadRuleIdentity,
) {
  const detail = definition.detail;
  const counterpart =
    detail.kind === 'class' && 'counterpartOf' in detail
      ? detail.counterpartOf
      : undefined;
  if (!counterpart) return definition.ruleIdentity;
  return (await ruleIdentityOf(counterpart)) ?? counterpart;
}

/**
 * The sheet's class levels under one release: each Class Level counts in
 * the family of its class's body under that release.
 */
export async function readClassLevelReach(
  entries: readonly Doc<'characterSheetEntry'>[],
  readBody: ReadBody,
  ruleIdentityOf: ReadRuleIdentity,
): Promise<ClassLevelReach> {
  const levelsByFamily = new Map<string, number>();
  const archetypeClasses = new Map<Id<'catalogEntry'>, Id<'catalogEntry'>[]>();
  for (const entry of entries) {
    if (entry.kind === 'archetype' && entry.state.classEntryId)
      archetypeClasses.set(entry.catalogEntryId, [
        ...(archetypeClasses.get(entry.catalogEntryId) ?? []),
        entry.state.classEntryId,
      ]);
    if (entry.kind !== 'classLevel' || !entry.state.classEntryId) continue;
    const definition = await readBody(entry.state.classEntryId);
    if (definition?.detail.kind !== 'class') continue;
    const family = await classFamilyOf(definition, ruleIdentityOf);
    levelsByFamily.set(family, (levelsByFamily.get(family) ?? 0) + 1);
  }
  return { levelsByFamily, archetypeClasses, readBody, ruleIdentityOf };
}

/** The Character's levels in a class body's family; 0 without a level. */
async function classLevelsOf(reach: ClassLevelReach, definition: Definition) {
  const family = await classFamilyOf(definition, reach.ruleIdentityOf);
  return reach.levelsByFamily.get(family) ?? 0;
}

/**
 * The most levels the Character has in any class an Archetype belongs to:
 * the classes its body names and the class each of its entries is selected
 * for, each read under the same release.
 */
async function archetypeLevelsOf(
  reach: ClassLevelReach,
  definition: Definition,
  classEntryIds: readonly Id<'catalogEntry'>[],
) {
  let levels = 0;
  for (const classId of [
    ...classEntryIds,
    ...(reach.archetypeClasses.get(definition._id) ?? []),
  ]) {
    const baseClass = await reach.readBody(classId);
    if (baseClass?.detail.kind === 'class')
      levels = Math.max(levels, await classLevelsOf(reach, baseClass));
  }
  return levels;
}

const withinLevels = <Row extends ScheduleRow>(
  rows: readonly Row[],
  levels: number,
) => rows.filter((row) => row.classLevel <= levels);

/**
 * The body whose references reconciliation follows (for
 * `listCatalogReferences`, never stored or calculated): a class's
 * `featuresByLevel`, and an Archetype's `adds` and `replaces`, keep only
 * their rows at or below the Character's levels under the same release.
 * Every other field is the body's own, so a target another field names is
 * still followed.
 */
export async function withinClassLevels(
  reach: ClassLevelReach,
  definition: Definition,
): Promise<object> {
  const detail = definition.detail;
  if (detail.kind === 'class' && 'featuresByLevel' in detail)
    return {
      ...definition,
      detail: {
        ...detail,
        featuresByLevel: withinLevels(
          detail.featuresByLevel,
          await classLevelsOf(reach, definition),
        ),
      },
    };
  if (detail.kind === 'archetype') {
    const levels = await archetypeLevelsOf(
      reach,
      definition,
      detail.classEntryIds,
    );
    return {
      ...definition,
      detail: {
        ...detail,
        adds: withinLevels(detail.adds, levels),
        replaces: withinLevels(detail.replaces, levels),
      },
    };
  }
  return definition;
}
