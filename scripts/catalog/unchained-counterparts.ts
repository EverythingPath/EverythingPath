/**
 * unchained-link (PRD #251): the class each Pathfinder Unchained class is a
 * version of, keyed by the Unchained class's pf1 key, valued by the original
 * class's pf1 key (root's decision 2026-12-05, point 1: a closed, reviewed
 * list; never matched by name or tag). The importer writes the value as the
 * Unchained class's `counterpartOf` (`details.ts`), which the sheet reads as
 * "a version of" the original (docs/character-sheet/unchained-classes.md).
 *
 * The pinned Foundry records name no original. Each row is reviewed against
 * the pinned PCGen Pathfinder Unchained data, which models every Unchained
 * class as a class selection of its original
 * (pathfinder_unchained/pu_abilities_class.lst:114-117, `KEY:<Class> ~
 * Unchained Class`, `TYPE:<Class> Class Selection`), and against the two
 * Foundry class records named beside it (pf1 packs/classes/).
 */
export const unchainedCounterparts: Readonly<Record<string, string>> = {
  // barbarian-unchained.W3EjUgYLJ1D9qDKw.yaml → barbarian.g3pq7xWWdUVYw6ai.yaml
  // (pu_abilities_class.lst:114, `KEY:Barbarian ~ Unchained Class`).
  'pf1/W3EjUgYLJ1D9qDKw': 'pf1/g3pq7xWWdUVYw6ai',
  // monk-unchained.5mQIOIw4hDhlREPo.yaml → monk.W8dxwZ1CZiwLKsqr.yaml
  // (pu_abilities_class.lst:115, `KEY:Monk ~ Unchained Class`).
  'pf1/5mQIOIw4hDhlREPo': 'pf1/W8dxwZ1CZiwLKsqr',
  // rogue-unchained.5tsZI6zk29yX1ckA.yaml → rogue.24b0LaabeAlUx5gN.yaml
  // (pu_abilities_class.lst:116, `KEY:Rogue ~ Unchained Class`).
  'pf1/5tsZI6zk29yX1ckA': 'pf1/24b0LaabeAlUx5gN',
  // summoner-unchained.5iDrtRQMuIhLymUA.yaml → summoner.BrnHPJ2EVSQSyNQ8.yaml
  // (pu_abilities_class.lst:117, `KEY:Summoner ~ Unchained Class`).
  'pf1/5iDrtRQMuIhLymUA': 'pf1/BrnHPJ2EVSQSyNQ8',
};

/** The pf1 key of the class this Unchained class is a version of, or undefined for any other class. */
export const unchainedCounterpartOf = (upstreamKey: string) =>
  Object.hasOwn(unchainedCounterparts, upstreamKey)
    ? unchainedCounterparts[upstreamKey]
    : undefined;
