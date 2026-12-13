/**
 * #741/#716: the rule tables key on the seeded rule identities, such as
 * `ranger`, `ranger-beast-master` or `monk-flurry`. An imported entry's rule
 * identity is its catalog key: `everythingpath/<id>` for a #716 identity
 * (`scripts/catalog/everythingpath-identities.json`), `pf1/<id>` for a
 * Foundry record. A rule key therefore matches its own identity, the #716
 * identity with the same id, and the Foundry records reviewed as the same
 * class, feature or feat (the precedent is
 * `character-sheet-archetype-helpers.ts`). An alias may also be another
 * built-in identity of the same rule, as each class's own Uncanny Dodge row
 * is. A Map, so a key is only ever one of its own: a clause naming
 * `constructor` matches nothing.
 */
const foundryAliases: ReadonlyMap<string, readonly string[]> = new Map(
  Object.entries({
    // Foundry v11.11 packs/classes/<name>.<id>.yaml.
    ranger: ['pf1/w3wjj6s3N69BsMc3'],
    barbarian: ['pf1/g3pq7xWWdUVYw6ai'],
    druid: ['pf1/7eZQP0MzeO2svmVF'],
    hunter: ['pf1/Immo2BuSe5WGdRW9'],
    summoner: ['pf1/BrnHPJ2EVSQSyNQ8'],
    monk: ['pf1/W8dxwZ1CZiwLKsqr'],
    'unchained-monk': ['pf1/5mQIOIw4hDhlREPo'],
    // The familiar classes (feat-rule-aliases): a familiar's rule kind and its
    // master's levels (CRB pp. 82–83; APG p. 67).
    witch: ['pf1/RC4D4WFT5kRKkdqp'], // APG pp. 65–71
    wizard: ['pf1/0c4lYDywj6bQ0i8r'], // CRB pp. 77–83
    sorcerer: ['pf1/AoWSbnuTSGIxmv61'], // CRB pp. 70–77
    // packs/class-abilities/flurry-of-blows.JKJoHy5NveXGaZqv.yaml (CRB p. 57)
    // and flurry-of-blows-uc.TaBxJdJQp5SFDPyn.yaml (PU p. 14), the features
    // the two monk classes link at 1st level.
    'monk-flurry': ['pf1/JKJoHy5NveXGaZqv'],
    'unchained-monk-flurry': ['pf1/TaBxJdJQp5SFDPyn'],
    // packs/class-abilities/unarmed-strike.a4SPdPuOFdmfJdHN.yaml (CRB p. 58,
    // PU p. 14), the one Unarmed Strike both monk classes link at 1st level
    // (monk-unarmed-damage).
    'monk-unarmed-strike': ['pf1/a4SPdPuOFdmfJdHN'],
    'unchained-monk-unarmed-strike': ['pf1/a4SPdPuOFdmfJdHN'],
    // The class features through which a Druid or Ranger Class Level entitles
    // an animal companion (companion-entitlement-replaced): packs/
    // class-abilities/nature-bond.wZ40bxNVn95BbLBV.yaml (CRB p. 51) and
    // hunter-s-bond.Bs5i98ja24ODe9WL.yaml (CRB p. 66), the features the
    // reviewed Druid and Ranger schedules link at 1st and 4th level.
    'druid-nature-bond': ['pf1/wZ40bxNVn95BbLBV'],
    'ranger-hunters-bond': ['pf1/Bs5i98ja24ODe9WL'],
    // packs/class-abilities/armor-training.5JFfSqLMCpbRmERa.yaml (CRB p. 56),
    // the Fighter's feature at 3rd level (rotation-1).
    'fighter-armor-training': ['pf1/5JFfSqLMCpbRmERa'],
    // packs/class-abilities/uncanny-dodge.7WaQxnVaaoL4AGr8.yaml (its record
    // cites CRB pp. 34, 69 and ACG p. 15), the one Uncanny Dodge every
    // reviewed schedule links, and the built-in classes' own rows (convex/lib/
    // representativeClassCatalog.ts); the Rogue's seed is `uncanny-dodge`
    // itself (uncanny-dodge).
    'uncanny-dodge': [
      'pf1/7WaQxnVaaoL4AGr8',
      'barbarian-uncanny-dodge',
      'unchained-barbarian-uncanny-dodge',
      'unchained-rogue-uncanny-dodge',
      'shadowdancer-uncanny-dodge',
    ],
    // pf1-content src/pf-racial-traits/Slow_and_Steady__Dwarf__JsvoElxHBPdle8s8
    // (ARG p. 13; PRD advancedRaceGuide/coreRaces/dwarves.html:362), the
    // dwarf's racial trait: land speed is never reduced by armor (rotation-4).
    'slow-and-steady': ['pf1-content/JsvoElxHBPdle8s8'],
    // packs/armors-and-shields/buckler.gsE0PAOmCwivue5A.yaml (CRB pp. 150–151),
    // the Buckler, which Foundry files under the shield subtype `other`
    // (buckler-category-other).
    buckler: ['pf1/gsE0PAOmCwivue5A'],
    // The feats with hand-written rules (feat-rule-aliases): packs/feats/
    // <name>.<id>.yaml, each reviewed as the same feat by name and page.
    // Core Rulebook unless noted. Arcane Strike's alias and its curation
    // record came together later (party-feat-rules).
    'two-weapon-fighting': ['pf1/Ee7JHADKEK37tTHs'], // p. 136
    'improved-two-weapon-fighting': ['pf1/3fNdl7eIUJ5d5fwg'], // p. 128
    'greater-two-weapon-fighting': ['pf1/ieltigobtFrlTXIt'], // p. 126
    'double-slice': ['pf1/VK8TgwfjeomMwGjd'], // p. 122
    'two-weapon-rend': ['pf1/tGDNVHHZnNFPPgiY'], // p. 136
    'shield-master': ['pf1/yB4JlE2GC1MYlweS'], // p. 133
    'weapon-finesse': ['pf1/vWiTqHC4Y3Xn1Pme'], // p. 136
    'improved-unarmed-strike': ['pf1/2aTFNMs3pW6nUBlr'], // p. 128
    multiattack: ['pf1/RmhtvELGu73iR8yh'], // Bestiary p. 315
    'precise-shot': ['pf1/53urYIbYYpQuoSLd'], // p. 131
    'quick-draw': ['pf1/WKIVfdosc5SqYzmP'], // pp. 131–132
    'rapid-reload': ['pf1/11ClnanF4PdEPd9g'], // p. 132
    'improved-critical': ['pf1/TbOPtIL8Fv8obXtP'], // p. 127
    'power-attack': ['pf1/FUW5mIXHNBBIQ1Sq'], // p. 131
    'deadly-aim': ['pf1/K4FEFu94JKOP2l51'], // p. 121
    'combat-expertise': ['pf1/NFxHebU1XhEs5WJh'], // p. 119
    'rapid-shot': ['pf1/NABgOSBRECIREaha'], // p. 132
    manyshot: ['pf1/w23dO02t0poRrno0'], // p. 130
    'vital-strike': ['pf1/26k1Gi7t5BoqxhIj'], // p. 136
    'improved-vital-strike': ['pf1/DorPGQ2mifJbMKH8'], // p. 128
    'greater-vital-strike': ['pf1/zKNk7a4XxXsygJ67'], // p. 126
    lunge: ['pf1/xq2TFr7bsYBBHOi5'], // p. 130
    'medusas-wrath': ['pf1/sOCyCmNxe2MBbEaI'], // medusa-s-wrath, p. 130
    'arcane-strike': ['pf1/QvlxYVVsBDlykPKe'], // party-feat-rules, p. 118
    // The party's feats with hand-written rules (party-feat-rules): pf1-content
    // src/pf-feats/<Name>_<id>.yaml, each reviewed as the feat by name and by
    // its PCGen SOURCEPAGE.
    'dervish-dance': ['pf1-content/d6QNMzuR0Sy1CE4I'], // Inner Sea World Guide p. 286
    'dragon-style': ['pf1-content/VELtWb5IvSZzThdx'], // Ultimate Combat p. 98
    'dragon-ferocity': ['pf1-content/ylnxyX4kccdSNziU'], // Ultimate Combat p. 98
    'crusaders-flurry': ['pf1-content/Llfr5Gcj7DmCJzwi'], // Ultimate Combat p. 94
  }),
);

/** Whether a rule identity is the one a rule table names by this key. */
export function ruleKeyMatches(
  identity: string | null | undefined,
  ruleKey: string,
) {
  if (identity === null || identity === undefined) return false;
  return (
    identity === ruleKey ||
    identity === `everythingpath/${ruleKey}` ||
    (foundryAliases.get(ruleKey)?.includes(identity) ?? false)
  );
}

/** The first of some rule keys an identity matches. */
export function matchingRuleKey<Key extends string>(
  identity: string | null | undefined,
  ruleKeys: readonly Key[],
): Key | undefined {
  return ruleKeys.find((ruleKey) => ruleKeyMatches(identity, ruleKey));
}
