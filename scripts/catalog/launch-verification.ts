import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  importedCatalogEntrySchema,
  type ImportedClassFeatureSpellcasting,
} from '../../src/lib/catalog/imported-entry-schema.ts';
import { canonicalReleaseJson } from '../../src/lib/catalog/release-schema.ts';
import { preparedItemWeapon } from '../../src/lib/catalog/imported-item.ts';
import { isAcceptedResource } from '../../src/lib/catalog/release-resources.ts';
import { currentCalculationIdentity } from '../../src/lib/catalog/calculation-identities.ts';
import {
  importedArchetypeKeys,
  preparedArchetypeDetail,
} from '../../src/lib/catalog/imported-archetype.ts';
import {
  classListCollectionPath,
  launchMechanismProofSchema,
  launchMechanismProofs,
  proofNamesMechanism,
  provenModifierMechanisms,
  type GrantedLevelsRoute,
  type LaunchMechanismProof,
  type NamedMechanismProof,
  type ReviewedLevelGrant,
} from './launch-mechanism-proofs.ts';
import { sourcePrerequisitesGate } from './launch-source-prerequisites.ts';
import {
  gearGate,
  gearNamesMechanism,
  gearUnboundIssues,
} from './launch-gear.ts';
import {
  carriesReviewedSlot,
  provenClassLevelSlots,
  type UnsupportedIssue,
} from './launch-class-level-slots.ts';
import { sourceBodyGate } from './launch-source-body.ts';
import {
  reviewedGrantedSpells,
  type GrantedSpellRecord,
} from './granted-spells.ts';
import {
  launchProseCaseSchema,
  launchProseCases,
  launchProseCategoryIds,
  isArchetypeProficiencyProse,
  proseMechanisms,
  type LaunchProseCase,
  type LaunchProseCategory,
} from './launch-prose-categories.ts';
import type { LaunchManifest, LaunchRow } from './launch-inventory-schema.ts';

/**
 * The launch verification projection (content-verification design, Q2 and
 * Q5). The inventory stays frozen requirements; this module reads one current
 * build and says which of a row's observations it verifies. It never admits
 * content: only the existing gate does, and only its `admitted` result counts.
 * Held, failed, retained, omitted or unassessed rows and stale bindings
 * verify nothing; an inventory hold stays the row's own launch failure, which
 * no projection clears. `release-scope.ts` and `mvp:status` share
 * `verifyLaunchRows`.
 */
export const launchObservationFields = ['admission', 'structure'] as const;
export type LaunchObservationField = (typeof launchObservationFields)[number];

/** A row the projection verifies at least one observation or mechanism of. */
export type VerifiedLaunchRow = {
  key: string;
  verified: LaunchObservationField[];
  /** Outstanding mechanisms a current proof registry entry proves. */
  mechanisms: string[];
  /**
   * Outstanding mechanisms a reviewed prose case makes permitted prose
   * (`launch-prose-categories.ts`), none of them proven. Only a case category
   * appears here; D7 is issue-only.
   */
  prose: { mechanism: string; category: LaunchProseCategory }[];
  /** Gate evidence IDs, the scoped entry's or resource source's SHA-256. */
  evidence: string[];
};

type GateRow = { externalKey: string; reason: string };
/** The gate result fields the projection reads (`assessCatalogAdmission`). */
export type LaunchGate = {
  admitted: readonly (GateRow & {
    missingNotices?: readonly string[];
    evidence?: readonly string[];
  })[];
  held: readonly GateRow[];
  dependentOmissions: readonly GateRow[];
  retainedExceptions: readonly GateRow[];
  failures: readonly GateRow[];
};
export type GateClass =
  | 'admitted'
  | 'held'
  | 'failed'
  | 'retained'
  | 'dependent-omitted';

/** Each assessed key's gate class; a failure overrides every other class. */
export function classifyGate(gate: LaunchGate) {
  const classes = new Map<string, { gate: GateClass; reason: string }>();
  const set = (key: string, gateClass: GateClass, reason: string) =>
    classes.set(key, { gate: gateClass, reason });
  for (const row of gate.admitted) set(row.externalKey, 'admitted', row.reason);
  for (const row of gate.dependentOmissions)
    set(row.externalKey, 'dependent-omitted', row.reason);
  for (const row of gate.retainedExceptions)
    set(row.externalKey, 'retained', row.reason);
  for (const row of gate.held) set(row.externalKey, 'held', row.reason);
  for (const { externalKey, reason } of gate.failures) {
    const known = classes.get(externalKey);
    set(
      externalKey,
      'failed',
      known?.gate === 'failed' ? `${known.reason} ${reason}` : reason,
    );
  }
  return classes;
}

/** The release rows a `resource/` requirement is satisfied by. */
export function resourceReleaseKey(key: string) {
  const name = key.slice('resource/'.length);
  if (name.startsWith('builtin:')) return { kind: 'resource', key: name };
  if (name === 'section15-registry') return { kind: 'legal', key: 'registry' };
  if (name === 'legal-resources') return { kind: 'legal', key: 'resources' };
  return undefined;
}

function sha256(value: string | Buffer) {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * The resource outputs of a scoped build: each `resource/<name>` row the
 * build emits, with the SHA-256 of the source bytes it read. An authored
 * resource is a `builtin:` key; the legal registry and resources are emitted
 * by every build, but only bytes the build actually read are bound.
 */
export function scopeBuildResources({
  authored,
  registry,
  legalResources,
}: {
  authored: readonly { key: string; source: string }[];
  registry?: string;
  legalResources?: string;
}) {
  const resources = new Map<string, string>();
  for (const { key, source } of authored)
    resources.set(`resource/${key}`, sha256(source));
  if (registry !== undefined)
    resources.set('resource/section15-registry', sha256(registry));
  if (legalResources !== undefined)
    resources.set('resource/legal-resources', sha256(legalResources));
  return resources;
}

const projectRoot = fileURLToPath(new URL('../../', import.meta.url));

/**
 * The companion progression rules resource. No release emits it
 * (`resourceReleaseKey`), so its row is verified from the bytes of its bound
 * source, which the projection reads as it reads an authored resource's.
 */
export const companionProgressionRules = {
  key: 'companion-progression-rules',
  locator: 'src/lib/catalog/representative-companion-rules.ts',
} as const;

/** Each authored resource a build emits, with the rule resource it reads. */
const authoredResourceNames = {
  'builtin:casting-tables': 'castingTables',
  'builtin:representative-class-catalog': 'representativeClassCatalog',
  'builtin:representative-selection-catalog': 'representativeSelectionCatalog',
  'builtin:representative-archetype-catalog': 'representativeArchetypeCatalog',
  'builtin:representative-spellcasting-catalog':
    'representativeSpellcastingCatalog',
  'builtin:representative-race-catalog': 'representativeRaceCatalog',
} as const;

/**
 * The source texts of the authored resources a build emits, from its rule
 * resources (`readAuthoredRuleResources`), and the companion progression
 * rules' source text (`readSource`, the checkout's file by default), for
 * `scopeBuildResources`.
 */
export function authoredResourceSources(
  ruleResources: Record<
    (typeof authoredResourceNames)[keyof typeof authoredResourceNames],
    { source: string }
  >,
  readSource = (path: string) => readFileSync(join(projectRoot, path), 'utf8'),
) {
  return [
    ...Object.entries(authoredResourceNames).map(([key, name]) => ({
      key,
      source: ruleResources[name].source,
    })),
    {
      key: companionProgressionRules.key,
      source: readSource(companionProgressionRules.locator),
    },
  ];
}

/** What one scoped build produced (`catalog:release build --scope`). */
export type LaunchScopeBuild = {
  /** The definitions the scoped import emits (`scopeBuildDefinitions`). */
  entries: readonly unknown[];
  /** Applied remaps: a manifest key to its release key. */
  remaps: ReadonlyMap<string, string>;
  /** `scopeBuildResources`. */
  resources: ReadonlyMap<string, string>;
};

/** The key verification reads a scoped definition by: its `externalKey`. */
function definitionKey(value: unknown) {
  const parsed = importedCatalogEntrySchema
    .pick({ externalKey: true })
    .safeParse(value);
  return parsed.success ? parsed.data.externalKey : undefined;
}

/** The part of a scoped import's catalog verification reads. */
type ScopedCatalog = {
  entries: readonly unknown[];
  resources: readonly unknown[];
  remaps: readonly { from: string; to: string; applied: boolean }[];
};

/**
 * The definitions a scoped build emits, as verification reads them: every
 * catalog entry, and each catalog resource release discovery accepts
 * (`isAcceptedResource`, by the key verification reads it by). A resource
 * discovery refuses is not among them, so its row never verifies
 * `structure`, whatever its payload.
 */
export function scopeBuildDefinitions(
  catalog: Pick<ScopedCatalog, 'entries' | 'resources'>,
) {
  return [
    ...catalog.entries,
    ...catalog.resources.filter((resource) => {
      const key = definitionKey(resource);
      return key !== undefined && isAcceptedResource(key, resource);
    }),
  ];
}

/**
 * What verification reads of a scoped import: the definitions it emits
 * (`scopeBuildDefinitions`), its applied remaps and its resource outputs
 * (`scopeBuildResources`). The projection build and the scope report both
 * read their scoped import through it.
 */
export function launchScopeBuild(
  catalog: ScopedCatalog,
  resources: ReadonlyMap<string, string>,
): LaunchScopeBuild {
  return {
    entries: scopeBuildDefinitions(catalog),
    remaps: new Map(
      catalog.remaps
        .filter(({ applied }) => applied)
        .map(({ from, to }) => [from, to]),
    ),
    resources,
  };
}

/**
 * One scoped import's projection with the current evidence: `verifyLaunchRows`
 * over what the import emits (`launchScopeBuild`), with the mechanism proof
 * registry, the reviewed prose cases and the current calculation identity.
 * The projection build (`buildLaunchVerification`) and the scope report
 * (`accountReleaseScope`) both project their scoped import through it.
 */
export function verifyScopedImport(
  manifest: VerifiableManifest,
  {
    admission,
    catalog,
    resources,
    unsupported,
    sha256Of,
  }: {
    admission: LaunchGate;
    catalog: ScopedCatalog;
    /** `scopeBuildResources`. */
    resources: ReadonlyMap<string, string>;
    unsupported: LaunchVerificationInput['unsupported'];
    /** Reads a proof's test file for the registry (`currentMechanismProofs`). */
    sha256Of: MechanismProofEvidence['sha256Of'];
  },
) {
  return verifyLaunchRows(manifest, {
    admission,
    scopeBuild: launchScopeBuild(catalog, resources),
    unsupported,
    proofs: { registry: launchMechanismProofs, sha256Of },
    proseCases: launchProseCases,
    calculationIdentity: currentCalculationIdentity,
    stale: [],
  });
}

export type LaunchVerificationInput = {
  admission: LaunchGate;
  scopeBuild: LaunchScopeBuild;
  unsupported: {
    entries: readonly {
      externalKey: string;
      issues: readonly { field: string; reason?: string; value?: unknown }[];
    }[];
  };
  /** The proof registry, read only through `currentMechanismProofs`. */
  proofs: MechanismProofEvidence;
  /** The reviewed prose cases (`launchProseCases`). */
  proseCases: readonly LaunchProseCase[];
  calculationIdentity: string;
  /** Why the evidence is stale; any reason verifies nothing. */
  stale: readonly string[];
  /** The granted-spell map's records; the committed map by default. */
  grantedSpells?: readonly GrantedSpellRecord[];
};

type VerifiableRow = Pick<
  LaunchRow,
  | 'key'
  | 'kind'
  | 'catalogKey'
  | 'requirement'
  | 'holds'
  | 'mechanisms'
  | 'sources'
>;
type VerifiableManifest = {
  rows: readonly VerifiableRow[];
  edges: readonly Pick<
    LaunchManifest['edges'][number],
    'from' | 'to' | 'kind'
  >[];
  /**
   * The contracts whose `targets` and `from` a `rule/` row relates; both
   * builds pass the whole manifest. Only a manifest without a `rule/` row may
   * omit it: `verifyLaunchRows` refuses the omission otherwise, since it would
   * read every rule row as one without a contract.
   */
  semanticContracts?: readonly Pick<
    LaunchManifest['semanticContracts'][number],
    'id' | 'from' | 'targets'
  >[];
};

/** Why an entry would not survive the release validator and adapter prepare. */
export function structureProblem(
  value: unknown,
  entries: ReadonlyMap<string, unknown>,
) {
  const parsed = importedCatalogEntrySchema.safeParse(value);
  if (!parsed.success) return 'The entry fails the release entry schema.';
  const { detail } = parsed.data;
  try {
    if (detail.kind === 'item' && detail.weapon)
      preparedItemWeapon({ weapon: detail.weapon });
    if (detail.kind === 'classFeature') classFeatureReferences(detail, entries);
    if (detail.kind === 'archetype') {
      for (const key of importedArchetypeKeys(detail)) reference(key, entries);
      preparedArchetypeDetail(detail, (key) => reference(key, entries));
    }
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return undefined;
}

type ImportedDetail = z.infer<typeof importedCatalogEntrySchema>['detail'];

/**
 * A class feature's upgrade is in the same build, and (granted-levels S1)
 * each of its Granted Spells is a Spell of the same build.
 */
function classFeatureReferences(
  detail: Extract<ImportedDetail, { kind: 'classFeature' }>,
  entries: ReadonlyMap<string, unknown>,
) {
  if (detail.duplicateUpgrade) reference(detail.duplicateUpgrade, entries);
  const facts = detail.spellcasting;
  const spells =
    facts && 'grantedSpells' in facts ? facts.grantedSpells.spells : [];
  for (const { spellKey } of spells) {
    const parsed = importedCatalogEntrySchema.safeParse(entries.get(spellKey));
    if (!parsed.success || parsed.data.detail.kind !== 'spell')
      throw new Error(`Granted Spell ${spellKey} is not in the scoped build.`);
  }
}

/** A referenced key's prepared reference, from the same scoped build. */
function reference(key: string, entries: ReadonlyMap<string, unknown>) {
  const parsed = importedCatalogEntrySchema.safeParse(entries.get(key));
  if (!parsed.success)
    throw new Error(`Reference ${key} is not in the scoped build.`);
  const { detail } = parsed.data;
  return {
    id: key,
    ruleIdentity: key,
    ...(detail.kind === 'classFeature' && detail.parentFeature
      ? { parentFeature: detail.parentFeature }
      : {}),
    ...(detail.kind === 'classFeature' && detail.part
      ? { part: detail.part }
      : {}),
  };
}

const incrementMechanism = 'Reviewed schedule increment';

function disqualifies(proof: LaunchMechanismProof, field: string) {
  return proof.disqualifying.some(
    (name) => name === '*' || field === name || field.startsWith(`${name}.`),
  );
}

/** A detail field holds at least one value: a non-empty array, object or text. */
function holdsValue(value: unknown) {
  if (value === undefined || value === null || value === '') return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return true;
}

/**
 * The scoped entry, with this release key, records what the named family's
 * scope requires. A classFeature row is in scope only through a level-grant
 * scope (`featureGrants`), so no unscoped entry proves a class feature.
 */
function inScope(
  context: Context,
  proof: NamedMechanismProof,
  {
    row,
    key,
    entry,
    slotIssue,
  }: {
    row: VerifiableRow;
    key: string;
    entry: unknown;
    /** The raw change the class-level slots family took, if it proved the row. */
    slotIssue?: UnsupportedIssue;
  },
) {
  const { scope } = proof;
  if (row.kind === 'classFeature' && !scope?.featureGrants) return false;
  if (!scope) return true;
  const parsed = importedCatalogEntrySchema.safeParse(entry);
  if (!parsed.success || parsed.data.detail.kind !== scope.detailKind)
    return false;
  const { detail } = parsed.data;
  const fields: Record<string, unknown> = detail;
  if (
    !scope.nonEmpty.every((field) => holdsValue(fields[field])) ||
    scope.empty.some((field) => holdsValue(fields[field]))
  )
    return false;
  if (scope.featureGrants)
    return featureGrantProven(context, scope.featureGrants, {
      row,
      key,
      entry: parsed.data,
      slotIssue,
    });
  return listsInScope(context, scope, { key, detail });
}

type ImportedEntry = z.infer<typeof importedCatalogEntrySchema>;

/**
 * A level-grant family's row: it is on the reviewed list; its entry carries
 * no prerequisites or proficiencies, no slots unless its record reviews its
 * schedule slot, and no Modifiers unless its record reviews Situational ones
 * (a descriptive note is no Modifier); a
 * required class row's scoped entry lists it in `featuresByLevel` (the class
 * need not be admitted, root decision R1); every required increment of it
 * (a schedule increment row whose `requirement` edge names it) is
 * gate-admitted; and it has no outgoing `requirement` edge.
 */
function featureGrantProven(
  context: Context,
  {
    reviewed,
  }: NonNullable<NonNullable<NamedMechanismProof['scope']>['featureGrants']>,
  {
    row,
    key,
    entry,
    slotIssue,
  }: {
    row: VerifiableRow;
    key: string;
    entry: ImportedEntry;
    slotIssue?: UnsupportedIssue;
  },
) {
  const listed = reviewed.find(({ key: found }) => found === row.key);
  const outputs = [entry.prerequisites, entry.proficiencies];
  return (
    listed !== undefined &&
    situationalReviewed(listed, { row, entry }) &&
    scheduleSlotReviewed(listed, { key, entry, slotIssue }) &&
    !outputs.some(holdsValue) &&
    (context.listingClasses.get(key) ?? []).some(
      ({ requirement }) => requirement === 'required',
    ) &&
    (context.increments.get(row.key) ?? [])
      .filter(({ requirement }) => requirement === 'required')
      .every((increment) => gateAdmitted(context, increment)) &&
    !(context.outgoing.get(row.key) ?? []).some(
      ({ kind }) => kind === 'requirement',
    )
  );
}

/**
 * The entry's Modifiers are the record's reviewed Situational ones (#775
 * slice 1b): the same Modifiers in the same order, from the row's reviewed
 * source bytes. A record without them allows no Modifier.
 */
function situationalReviewed(
  { situational }: ReviewedLevelGrant,
  { row, entry }: { row: VerifiableRow; entry: ImportedEntry },
) {
  if (!situational) return !holdsValue(entry.modifiers);
  return (
    row.sources.some(
      ({ rawSha256 }) => rawSha256 === situational.sourceSha256,
    ) &&
    canonicalReleaseJson(entry.modifiers) ===
      canonicalReleaseJson(situational.modifiers)
  );
}

/**
 * The entry's slots are the record's reviewed schedule slot (#783 slice 3a):
 * exactly the row's reviewed slot, with the class-level slots family having
 * proven the row and taken its raw change. A record without it allows no
 * slot.
 */
function scheduleSlotReviewed(
  { scheduleSlot }: ReviewedLevelGrant,
  {
    key,
    entry,
    slotIssue,
  }: { key: string; entry: ImportedEntry; slotIssue?: UnsupportedIssue },
) {
  if (!scheduleSlot) return !holdsValue(entry.grantsSlots);
  return slotIssue !== undefined && carriesReviewedSlot(key, entry.grantsSlots);
}

/**
 * A spell family's lists: every class list passes `collections`; a
 * class-list family needs at least one, and a granted-levels family needs
 * its granted pairs proven (`grantedLevelsProven`) instead.
 */
function listsInScope(
  context: Context,
  { collections, grantedLevels }: NonNullable<NamedMechanismProof['scope']>,
  { key, detail }: { key: string; detail: ImportedDetail },
) {
  const lists = detail.kind === 'spell' ? Object.entries(detail.levels) : [];
  const listed = classListsProven(collections, lists);
  if (grantedLevels)
    return (
      detail.kind === 'spell' &&
      listed &&
      grantedLevelsProven(context, grantedLevels, {
        key,
        pairs: detail.grantedLevels,
      })
    );
  return !collections || (lists.length > 0 && listed);
}

/**
 * Every class on the Spell's lists holds it by a path at a level the family
 * proves for that path; without `collections`, any lists do.
 */
function classListsProven(
  collections: NonNullable<NamedMechanismProof['scope']>['collections'],
  lists: readonly [string, number][],
) {
  return (
    !collections ||
    lists.every(([classTag, level]) => {
      const path = classListCollectionPath(classTag);
      return collections.some(
        (proven) => proven.path === path && proven.levels.includes(level),
      );
    })
  );
}

/**
 * Every (kind, name, level) pair a Spell's `grantedLevels` names is granted
 * by the feature of the checked record for that pair, at that level, by a
 * proven route; and the records granting the Spell are exactly those pairs'
 * (the pairs equal the records' inverse). A Spell without pairs is outside.
 */
function grantedLevelsProven(
  context: Context,
  routes: readonly GrantedLevelsRoute[],
  {
    key,
    pairs,
  }: { key: string; pairs: Record<string, Record<string, number>> },
) {
  const named = Object.entries(pairs).flatMap(([kind, names]) =>
    Object.entries(names).map(([name, level]) => ({ kind, name, level })),
  );
  const grants = (record: GrantedSpellRecord) =>
    record.spells.filter(
      ({ spellKey }) => context.releaseKey(spellKey) === key,
    );
  const granting = context.grantedSpells.filter(
    (record) => grants(record).length > 0,
  );
  return (
    named.length > 0 &&
    granting.length === named.length &&
    named.every(({ kind, name, level }) => {
      const record = granting.find(
        ({ grantedLevels }) =>
          grantedLevels.kind === kind && grantedLevels.name === name,
      );
      return (
        record !== undefined &&
        grants(record).every(({ spellLevel }) => spellLevel === level) &&
        featureGrants(context, routes, { record, key, level })
      );
    })
  );
}

/**
 * The record's feature is a required row the gate admits, and its scoped
 * entry grants the Spell at the level by one of the routes.
 */
function featureGrants(
  context: Context,
  routes: readonly GrantedLevelsRoute[],
  {
    record,
    key,
    level,
  }: { record: GrantedSpellRecord; key: string; level: number },
) {
  const row = context.catalogRows.get(record.featureKey);
  if (row?.requirement !== 'required' || !gateAdmitted(context, row))
    return false;
  const parsed = importedCatalogEntrySchema.safeParse(
    context.entries.get(context.releaseKey(row.key)),
  );
  if (!parsed.success || parsed.data.detail.kind !== 'classFeature')
    return false;
  const facts = parsed.data.detail.spellcasting;
  if (
    !facts ||
    !('grantedSpells' in facts) ||
    !facts.grantedSpells.spells.some(
      ({ spellKey, spellLevel }) => spellKey === key && spellLevel === level,
    )
  )
    return false;
  return routes.some((route) => routeMatches(route, facts, level));
}

type GrantingFacts = Extract<
  ImportedClassFeatureSpellcasting,
  { grantedSpells: unknown }
>;

/**
 * The feature's facts follow the route at the level. The facts' variant fixes
 * the style and extra slot (`importedClassFeatureSpellcastingSchema`); a
 * bloodline's schedule must also hold a row at the level, with every row at
 * class level 2N + 1.
 */
function routeMatches(
  route: GrantedLevelsRoute,
  facts: GrantingFacts,
  level: number,
) {
  if (route.optionKind !== facts.optionKind || !route.levels.includes(level))
    return false;
  if (facts.optionKind === 'domain') return true;
  const { schedule } = facts.grantedSpells;
  return (
    schedule.some((step) => step.spellLevel === level) &&
    schedule.every((step) => step.classLevel === 2 * step.spellLevel + 1)
  );
}

type Context = ReturnType<typeof projectionContext>;

/** The build's evidence, indexed once per projection. */
function projectionContext(
  manifest: VerifiableManifest,
  input: LaunchVerificationInput,
) {
  const entries = new Map<string, unknown>();
  for (const entry of input.scopeBuild.entries) {
    const key = definitionKey(entry);
    if (key !== undefined) entries.set(key, entry);
  }
  const outgoing = new Map<string, VerifiableManifest['edges'][number][]>();
  const incoming = new Map<string, VerifiableManifest['edges'][number][]>();
  for (const edge of manifest.edges) {
    outgoing.set(edge.from, [...(outgoing.get(edge.from) ?? []), edge]);
    incoming.set(edge.to, [...(incoming.get(edge.to) ?? []), edge]);
  }
  const releaseKey = (key: string) => input.scopeBuild.remaps.get(key) ?? key;
  const rows = new Map(manifest.rows.map((row) => [row.key, row]));
  return {
    input,
    classes: classifyGate(input.admission),
    admitted: new Map(
      input.admission.admitted.map((row) => [row.externalKey, row]),
    ),
    entries,
    rows,
    catalogRows: new Map(
      manifest.rows.flatMap((row) =>
        row.catalogKey ? [[row.catalogKey, row] as const] : [],
      ),
    ),
    grantedSpells: (input.grantedSpells ?? reviewedGrantedSpells).filter(
      ({ status }) => status === 'checked',
    ),
    outgoing,
    incoming,
    /** `subjectShips`, by subject key, filled as the projection reads it. */
    shipped: new Map<string, boolean>(),
    contracts: new Map(
      (manifest.semanticContracts ?? []).map((contract) => [
        contract.id,
        contract,
      ]),
    ),
    listingClasses: listingClasses(manifest, entries, releaseKey),
    increments: incrementRows(manifest, rows),
    unsupported: new Map(
      input.unsupported.entries.map(({ externalKey, issues }) => [
        externalKey,
        issues,
      ]),
    ),
    proofs: currentMechanismProofs(input.proofs).filter(
      ({ calculationIdentity }) =>
        calculationIdentity === input.calculationIdentity,
    ),
    releaseKey,
  };
}

/** Each feature release key's class rows whose scoped entry lists it. */
function listingClasses(
  manifest: VerifiableManifest,
  entries: ReadonlyMap<string, unknown>,
  releaseKey: (key: string) => string,
) {
  const listing = new Map<string, VerifiableRow[]>();
  for (const row of manifest.rows) {
    if (row.kind !== 'class') continue;
    const parsed = importedCatalogEntrySchema.safeParse(
      entries.get(releaseKey(row.key)),
    );
    if (!parsed.success || parsed.data.detail.kind !== 'class') continue;
    for (const { externalKey } of parsed.data.detail.featuresByLevel)
      listing.set(externalKey, [...(listing.get(externalKey) ?? []), row]);
  }
  return listing;
}

/** Each parent's schedule increment rows, by their `requirement` edge. */
function incrementRows(
  manifest: VerifiableManifest,
  rows: ReadonlyMap<string, VerifiableRow>,
) {
  const increments = new Map<string, VerifiableRow[]>();
  for (const { from, to, kind } of manifest.edges) {
    const row = rows.get(from);
    if (
      kind === 'requirement' &&
      row?.mechanisms.some(({ name }) => name === incrementMechanism)
    )
      increments.set(to, [...(increments.get(to) ?? []), row]);
  }
  return increments;
}

/**
 * The resource row's bound source equals the bytes the scoped build read for
 * it: a resource with release output, or the companion progression rules.
 */
function resourceVerified(context: Context, key: string) {
  const row = context.rows.get(key);
  const emitted = context.input.scopeBuild.resources.get(key);
  return (
    row?.kind === 'resource' &&
    (resourceReleaseKey(key) !== undefined ||
      key === `resource/${companionProgressionRules.key}`) &&
    emitted !== undefined &&
    row.sources.length === 1 &&
    row.sources[0]?.rawSha256 === emitted
  );
}

/** The gate admitted the row, and an increment's parent too. */
function gateAdmitted(context: Context, row: VerifiableRow) {
  const admitted = (key: string) =>
    context.classes.get(context.releaseKey(key))?.gate === 'admitted';
  if (!admitted(row.key)) return false;
  if (!row.mechanisms.some(({ name }) => name === incrementMechanism))
    return true;
  const parents = (context.outgoing.get(row.key) ?? []).filter(
    ({ kind }) => kind === 'requirement',
  );
  return parents.length === 1 && parents.every(({ to }) => admitted(to));
}

/**
 * The reviewed-list families' gates: each proves its own mechanism only
 * through its list and keeps any other entry naming that mechanism from
 * proving it. A later reviewed-list family adds its gate here.
 */
const reviewedListGates = [sourcePrerequisitesGate, sourceBodyGate, gearGate];

/**
 * The outstanding mechanisms a current registry entry proves for the row: the
 * entry names the row's kind, no `unsupported` issue it names applies (except
 * one a prose category records), and either it names the mechanism and the
 * row's scoped entry is in its scope, or it is a Modifiers family (plain or
 * rank-scaled) and proves every one of the row's Modifiers from the entry and
 * the row's remaining issues (`provenModifierMechanisms`), or it is the gear
 * family and proves a listed item's Gear and Item Abilities with the
 * record's Modifier mechanisms (`gearGate`; the issues its record binds no
 * longer apply, `gearUnboundIssues`), or it is the
 * class-level slots family and proves the row's `Modifier bonusFeats …`
 * (`classLevelSlots`). The raw change that family takes when it proves the
 * row disqualifies no level-grant family (#783); every other issue still
 * does.
 */
function provenMechanisms(
  context: Context,
  row: VerifiableRow,
  { key, entry }: { key: string; entry: unknown },
) {
  const issues = (context.unsupported.get(key) ?? []).filter(
    (issue) => !isArchetypeProficiencyProse(row, issue),
  );
  const outstanding = row.mechanisms
    .filter(
      ({ disposition, status }) =>
        status === 'outstanding' && disposition !== 'permitted prose',
    )
    .map(({ name }) => name);
  const eligible = (
    proof: LaunchMechanismProof,
    remaining: readonly UnsupportedIssue[],
  ) =>
    proof.kinds.includes(row.kind) &&
    !remaining.some(({ field }) => disqualifies(proof, field)) &&
    reviewedListGates.every((gate) =>
      gate(proof, {
        row,
        entry,
        issues,
        admitted: (target) => context.classes.get(target)?.gate === 'admitted',
        entryOf: (target) => context.entries.get(context.releaseKey(target)),
      }),
    );
  const slots = classLevelSlots(context, row, {
    key,
    entry,
    issues,
    names: outstanding,
    eligible,
  });
  const proven = context.proofs
    .filter((proof) =>
      eligible(
        proof,
        'scope' in proof && proof.scope?.featureGrants
          ? issues.filter((issue) => issue !== slots?.rawIssue)
          : gearUnboundIssues(proof, row.key, issues),
      ),
    )
    .flatMap((proof) => {
      if ('classLevelSlots' in proof) return slots?.mechanisms ?? [];
      // `gearGate` proved the listed row whole: its Gear and Item Abilities
      // and the record's Modifier mechanisms, together.
      if ('gear' in proof)
        return outstanding.filter((name) =>
          gearNamesMechanism(proof.gear, row.key, name),
        );
      if ('mechanism' in proof)
        return outstanding.filter(
          (name) =>
            name === proof.mechanism &&
            inScope(context, proof, {
              row,
              key,
              entry,
              slotIssue: slots?.rawIssue,
            }),
        );
      return provenModifierMechanisms(proof, {
        key: row.key,
        kind: row.kind,
        names: outstanding,
        entry,
        issues,
      });
    });
  return [...new Set(outstanding.filter((name) => proven.includes(name)))];
}

/**
 * The row's `Modifier bonusFeats …` mechanism a current class-level slots
 * entry proves, with the raw change it takes (`provenClassLevelSlots`): from
 * the parent's scoped entry and issues, the scoped entries of every class
 * whose scoped entry lists it, and its increment rows' entries and gate
 * admission.
 */
function classLevelSlots(
  context: Context,
  row: VerifiableRow,
  {
    key,
    entry,
    issues,
    names,
    eligible,
  }: {
    key: string;
    entry: unknown;
    issues: readonly UnsupportedIssue[];
    names: readonly string[];
    eligible: (
      proof: LaunchMechanismProof,
      remaining: readonly UnsupportedIssue[],
    ) => boolean;
  },
) {
  const input = {
    row,
    names,
    entry,
    issues,
    listings: (context.listingClasses.get(key) ?? []).map((listing) =>
      context.entries.get(context.releaseKey(listing.key)),
    ),
    increments: new Map(
      (context.increments.get(row.key) ?? []).map((increment) => [
        context.releaseKey(increment.key),
        gateAdmitted(context, increment),
      ]),
    ),
    entryOf: (found: string) => context.entries.get(found),
  };
  for (const proof of context.proofs)
    if ('classLevelSlots' in proof && eligible(proof, issues)) {
      const proven = provenClassLevelSlots(proof.classLevelSlots, input);
      if (proven) return proven;
    }
  return undefined;
}

/** The scoped build emits a valid definition, and every resource the row names. */
function structured(context: Context, row: VerifiableRow, entry: unknown) {
  return (
    entry !== undefined &&
    structureProblem(entry, context.entries) === undefined &&
    (context.outgoing.get(row.key) ?? [])
      .filter(({ kind }) => kind === 'resource')
      .every(({ to }) => resourceVerified(context, to))
  );
}

function verifyCatalogRow(
  context: Context,
  row: VerifiableRow,
): VerifiedLaunchRow | undefined {
  if (!gateAdmitted(context, row)) return undefined;
  const key = context.releaseKey(row.key);
  const entry = context.entries.get(key);
  const fields: LaunchObservationField[] = ['admission'];
  const hasStructure = structured(context, row, entry);
  if (hasStructure) fields.push('structure');
  const mechanisms = provenMechanisms(context, row, { key, entry });
  return {
    key: row.key,
    verified: fields,
    mechanisms,
    prose: proseMechanisms(row, {
      entry,
      issues: context.unsupported.get(key) ?? [],
      cases: context.input.proseCases,
    }).filter(({ mechanism }) => !mechanisms.includes(mechanism)),
    evidence: [
      ...(context.admitted.get(key)?.evidence ?? []),
      ...(hasStructure
        ? [`entry:sha256:${sha256(JSON.stringify(entry))}`]
        : []),
    ],
  };
}

/**
 * What a `rule/` row relates: its contract's `targets` and its `from`; a row
 * without a contract relates each parent that is not a `rule/` row, by an
 * incoming edge other than a citation.
 */
function ruleSubjects(context: Context, row: VerifiableRow) {
  const contract = context.contracts.get(row.key);
  const subjects = contract
    ? [...contract.targets, contract.from]
    : (context.incoming.get(row.key) ?? [])
        .filter(({ kind, from }) => kind !== 'citation' && !isRuleKey(from))
        .map(({ from }) => from);
  return [...new Set(subjects)].sort();
}

const isRuleKey = (key: string) => key.startsWith('rule/');

/** Rows in key order: the builder, the stored form's decoder and its writer share it. */
const byKey = (a: { key: string }, b: { key: string }) =>
  a.key < b.key ? -1 : a.key > b.key ? 1 : 0;

/**
 * The subject ships: it carries no inventory hold, the gate admits it (an
 * increment's parent too) and the scoped build emits it without a structure
 * problem, with every resource its row names verified. A `rule/` subject and
 * a resource row have no gate result, so neither ever ships as a subject; a
 * resource row's own verification from its bound bytes is its row's alone.
 */
function subjectShips(context: Context, key: string) {
  const known = context.shipped.get(key);
  if (known !== undefined) return known;
  const ships = subjectShipsUncached(context, key);
  context.shipped.set(key, ships);
  return ships;
}

function subjectShipsUncached(context: Context, key: string) {
  const row = context.rows.get(key);
  if (isRuleKey(key) || row?.kind === 'resource' || row?.holds.length)
    return false;
  if (row)
    return (
      gateAdmitted(context, row) &&
      structured(context, row, context.entries.get(context.releaseKey(key)))
    );
  return entryShips(context, context.releaseKey(key));
}

/** A subject without an inventory row: admitted and emitted without a structure problem. */
function entryShips(context: Context, releaseKey: string) {
  const entry = context.entries.get(releaseKey);
  return (
    context.classes.get(releaseKey)?.gate === 'admitted' &&
    entry !== undefined &&
    structureProblem(entry, context.entries) === undefined
  );
}

/**
 * A `rule/` row's `admission` and `structure` are verified when it relates at
 * least one subject and every subject ships (`subjectShips`), its `from`
 * included. Its mechanisms are the relation itself and stay outstanding. It
 * records no evidence: its subjects are the inventory's, which the projection
 * binds (`launchScopeIdentity`), and their own rows carry their gate evidence.
 */
function verifyRuleRow(
  context: Context,
  row: VerifiableRow,
): VerifiedLaunchRow | undefined {
  const subjects = ruleSubjects(context, row);
  if (!subjects.length || !subjects.every((key) => subjectShips(context, key)))
    return undefined;
  return {
    key: row.key,
    verified: [...launchObservationFields],
    mechanisms: [],
    prose: [],
    evidence: [],
  };
}

/**
 * A manifest with a `rule/` row names its contract table: without it every
 * rule row would read as one without a contract.
 */
function requireContractTable(manifest: VerifiableManifest) {
  if (
    !manifest.semanticContracts &&
    manifest.rows.some(({ key }) => isRuleKey(key))
  )
    throw new Error(
      'The manifest has rule/ rows but omits its semanticContracts table, which their subjects are read from.',
    );
}

/**
 * Each row whose observations or mechanisms this build verifies, in key
 * order. Catalog rows: `admission` needs the gate's `admitted` class (an
 * increment's parent's too); `structure` also needs the scoped build to emit
 * a definition (`scopeBuildDefinitions`: an entry, or a resource release
 * discovery accepts) that survives `structureProblem`, with every resource
 * the row names verified. An admitted row's outstanding mechanism is proven by a current registry entry in whose scope the scoped entry falls,
 * or else made permitted prose by a category's recorded evidence
 * (`proseMechanisms`). A resource row is verified when the scoped build emits
 * it from bytes equal to the row's bound source. A `rule/` row has no gate
 * result of its own: its observations are verified when every subject it
 * relates ships (`verifyRuleRow`), and its mechanisms never are. Any other
 * row without a catalog key is never verified here.
 */
export function verifyLaunchRows(
  manifest: VerifiableManifest,
  input: LaunchVerificationInput,
): VerifiedLaunchRow[] {
  requireContractTable(manifest);
  if (input.stale.length) return [];
  const context = projectionContext(manifest, input);
  const verified: VerifiedLaunchRow[] = [];
  for (const row of [...manifest.rows].sort(byKey)) {
    if (row.kind === 'resource') {
      if (resourceVerified(context, row.key))
        verified.push({
          key: row.key,
          verified: [...launchObservationFields],
          mechanisms: [],
          prose: [],
          evidence: [
            `source:sha256:${input.scopeBuild.resources.get(row.key)}`,
          ],
        });
      continue;
    }
    if (isRuleKey(row.key)) {
      const projected = verifyRuleRow(context, row);
      if (projected) verified.push(projected);
      continue;
    }
    if (!row.catalogKey) continue;
    const projected = verifyCatalogRow(context, row);
    if (projected) verified.push(projected);
  }
  return verified;
}

const sha = z.string().regex(/^[a-f0-9]{64}$/);
const identity = z.string().regex(/^sha256:[a-f0-9]{64}$/);
const verificationRowSchema = z.strictObject({
  key: z.string().min(1),
  verified: z.array(z.enum(launchObservationFields)),
  mechanisms: z.array(z.string().min(1)),
  prose: z.array(
    z.strictObject({
      mechanism: z.string().min(1),
      category: z.enum(launchProseCategoryIds),
    }),
  ),
  evidence: z.array(z.string().min(1)),
});
/** `launchVerificationPackages`: the package resolution the build ran on. */
const packagesSchema = z.strictObject({
  parsers: z.strictObject({
    dependencyVersions: z.record(z.string().min(1), z.string().min(1)),
    resolutionSha256: sha,
  }),
  imports: z.record(
    z.string().min(1),
    z.strictObject({ version: z.string().min(1), lockSha256: sha }),
  ),
});
export type LaunchVerificationPackages = z.infer<typeof packagesSchema>;
/** A projection as `verifyLaunchRows` gives it: every row in full, in key order. */
const launchVerificationDocumentSchema = z.strictObject({
  version: z.literal(1),
  scopeVersion: z.string().min(1),
  binding: z.strictObject({
    launchScopeIdentity: identity,
    calculationIdentity: identity,
    proofsSha256: sha,
    gate: z.strictObject({
      extractionFingerprint: sha,
      reviewedInputsFingerprint: sha,
      legalResourcesFingerprint: sha,
      upstream: z.array(
        z.strictObject({ repository: z.string(), commit: z.string() }),
      ),
    }),
    /** Every file the gate, import and projection can read, with its bytes' SHA-256. */
    inputs: z.record(z.string().min(1), sha),
    packages: packagesSchema,
  }),
  rows: z.array(verificationRowSchema),
});
const ruleRecordSchema = verificationRowSchema.omit({ key: true });
type RuleRecord = z.infer<typeof ruleRecordSchema>;

/**
 * Why a stored projection's `ruleRows` cannot be decoded: each key a `rule/`
 * key, listed once and in key order, and no `rule/` row also stored in full.
 */
function storedRuleRowsProblem(
  rows: readonly { key: string }[],
  keys: readonly string[],
) {
  const stored = rows.find(({ key }) => isRuleKey(key));
  if (stored)
    return `The rule row ${stored.key} is stored in full beside the rule rows' common record.`;
  for (const [index, key] of keys.entries()) {
    if (!isRuleKey(key))
      return `The rule rows' keys list ${key}, which is no rule/ key.`;
    const previous = keys[index - 1];
    if (previous !== undefined && previous >= key)
      return previous === key
        ? `The rule rows' keys list ${key} twice.`
        : `The rule rows' keys are not in key order at ${key}.`;
  }
  return undefined;
}

/**
 * The committed projection (`campaign-mvp-v1.verification.json`) stores each
 * fact once (`docs/agents/generated-artifacts.md`): the `rule/` rows, which
 * `verifyRuleRow` gives one record, are their keys in key order under
 * `ruleRows` with that record once, and every other row is stored in full.
 * Parsing decodes it to the document `verifyLaunchRows` gave, every row in
 * full and in key order; a document already in that form (no `ruleRows`)
 * parses as it is. `serializeLaunchVerification` writes the stored form.
 */
export const launchVerificationSchema = launchVerificationDocumentSchema
  .extend({
    ruleRows: z
      .strictObject({
        record: ruleRecordSchema,
        keys: z.array(z.string().min(1)).min(1),
      })
      .optional(),
  })
  .transform(({ ruleRows, ...document }, context) => {
    if (!ruleRows) return document;
    const problem = storedRuleRowsProblem(document.rows, ruleRows.keys);
    if (problem) {
      context.addIssue({ code: 'custom', message: problem, input: ruleRows });
      return z.NEVER;
    }
    const { record } = ruleRows;
    const decoded = ruleRows.keys.map((key) => ({
      key,
      verified: [...record.verified],
      mechanisms: [...record.mechanisms],
      prose: record.prose.map((entry) => ({ ...entry })),
      evidence: [...record.evidence],
    }));
    return { ...document, rows: [...document.rows, ...decoded].sort(byKey) };
  });
export type LaunchVerification = z.infer<typeof launchVerificationSchema>;

export function parseLaunchVerification(value: unknown) {
  return launchVerificationSchema.parse(value);
}

/**
 * The stored form of a projection (`launchVerificationSchema`). It refuses
 * rows out of key order, a repeated `rule/` row, and a `rule/` row whose
 * record is not the one every `rule/` row carries, rather than storing any of
 * them another way; another row stays stored as given, a repeated one too.
 */
export function serializeLaunchVerification(document: LaunchVerification) {
  const parsed = launchVerificationDocumentSchema.parse(document);
  const inputs = Object.fromEntries(
    Object.entries(parsed.binding.inputs).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    ),
  );
  const unordered = parsed.rows.find((row, index) => {
    const previous = parsed.rows[index - 1];
    return (
      previous !== undefined &&
      (byKey(previous, row) > 0 ||
        (previous.key === row.key && isRuleKey(row.key)))
    );
  });
  if (unordered)
    throw new Error(
      `The projection's rows are not in key order, or repeat a rule row, at ${unordered.key}.`,
    );
  const ruleRows = parsed.rows.filter(({ key }) => isRuleKey(key));
  const [first] = ruleRows;
  const record = first && ruleRecord(first);
  const differing = ruleRows.find(
    (row) => JSON.stringify(ruleRecord(row)) !== JSON.stringify(record),
  );
  if (differing)
    throw new Error(
      `The rule row ${differing.key} does not carry the record every rule row carries, ${JSON.stringify(record)}.`,
    );
  const stored = {
    ...parsed,
    binding: { ...parsed.binding, inputs },
    rows: parsed.rows.filter(({ key }) => !isRuleKey(key)),
    ...(record && {
      ruleRows: { record, keys: ruleRows.map(({ key }) => key) },
    }),
  };
  return `${JSON.stringify(stored, null, 2)}\n`;
}

function ruleRecord({ key: _, ...record }: VerifiedLaunchRow): RuleRecord {
  return record;
}

/** A proof registry and the checkout its test files are read from. */
export type MechanismProofEvidence = {
  registry: readonly unknown[];
  /** A repository file's bytes' SHA-256, or undefined when it is missing. */
  sha256Of: (path: string) => string | undefined;
};

/**
 * The registry entries that count as evidence: each parses (so names at
 * least one test) and every test file it names exists with its recorded
 * bytes. Everything else, including an entry without tests, proves nothing.
 */
export function currentMechanismProofs({
  registry,
  sha256Of,
}: MechanismProofEvidence): LaunchMechanismProof[] {
  return registry.flatMap((entry) => {
    const parsed = launchMechanismProofSchema.safeParse(entry);
    return parsed.success &&
      parsed.data.tests.every(
        ({ path, sha256: hash }) => sha256Of(path) === hash,
      )
      ? [parsed.data]
      : [];
  });
}

/** A repository file's bytes' SHA-256, or undefined when it is missing. */
export function repositoryFileSha256(root: string, path: string) {
  try {
    return sha256(readFileSync(join(root, path)));
  } catch {
    return undefined;
  }
}

/** The registry's identity, bound into the projection's header. */
export function mechanismProofsSha256(proofs: readonly LaunchMechanismProof[]) {
  return sha256(JSON.stringify(proofs));
}

type StalenessCurrent = {
  scopeVersion: string;
  launchScopeIdentity: string;
  calculationIdentity: string;
  proofsSha256: string;
  proofs: MechanismProofEvidence;
  /** The reviewed prose cases (`launchProseCases`). */
  proseCases: readonly unknown[];
  /** A file's bytes' SHA-256, or undefined when it is missing. */
  sha256Of: (path: string) => Promise<string | undefined>;
  /** `launchVerificationPackages` for the bound package names. */
  packages: (imports: readonly string[]) => Promise<LaunchVerificationPackages>;
};

async function changedInputs(
  { binding }: LaunchVerification,
  current: StalenessCurrent,
) {
  const changed: string[] = [];
  for (const [path, hash] of Object.entries(binding.inputs))
    if ((await current.sha256Of(path)) !== hash) changed.push(path);
  return changed.length
    ? [
        `${changed.length} bound input${changed.length === 1 ? '' : 's'} changed (${changed.slice(0, 3).join(', ')}${changed.length > 3 ? ', …' : ''})`,
      ]
    : [];
}

async function changedPackages(
  { binding }: LaunchVerification,
  current: StalenessCurrent,
) {
  const bound = binding.packages;
  const packages = await current
    .packages(Object.keys(bound.imports))
    .catch((error: unknown) =>
      error instanceof Error ? error : new Error(String(error)),
    );
  if (packages instanceof Error)
    return [`the package resolution cannot be read (${packages.message})`];
  const same = (a: unknown, b: unknown) =>
    canonicalReleaseJson(a ?? null) === canonicalReleaseJson(b ?? null);
  const names = new Set([
    ...Object.keys(bound.imports),
    ...Object.keys(packages.imports),
  ]);
  const differing = [
    ...(same(packages.parsers, bound.parsers) ? [] : ['parsers']),
    ...[...names]
      .sort()
      .filter((name) => !same(bound.imports[name], packages.imports[name])),
  ];
  return differing.length
    ? [`the package resolution changed (${differing.join(', ')})`]
    : [];
}

/**
 * Rows naming a mechanism no current registry entry proves: no entry names
 * it, or, for a plain Modifier, its change is no proven pair.
 */
function unprovenMechanisms(
  document: LaunchVerification,
  current: StalenessCurrent,
) {
  const proofs = currentMechanismProofs(current.proofs);
  const unproven = document.rows.filter(({ key, mechanisms }) =>
    mechanisms.some(
      (name) => !proofs.some((proof) => proofNamesMechanism(proof, key, name)),
    ),
  );
  return unproven.length
    ? [
        `${unproven.length} row${unproven.length === 1 ? ' names' : 's name'} a mechanism no current registry entry proves`,
      ]
    : [];
}

/**
 * Rows naming prose no current reviewed case records. Every category a
 * projection can name is a case category (`launchProseCategoryIds`), so each
 * prose entry is checked; the build's other evidence (an unparsed
 * prerequisite's clauses) is bound by its inputs.
 */
function unrecordedProse(
  document: LaunchVerification,
  current: StalenessCurrent,
) {
  const cases = current.proseCases.flatMap((value) => {
    const parsed = launchProseCaseSchema.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  });
  const unrecorded = document.rows.filter(({ key, prose }) =>
    prose.some(
      ({ mechanism, category }) =>
        !cases.some(
          (reviewed) =>
            reviewed.key === key &&
            reviewed.mechanism === mechanism &&
            reviewed.category === category,
        ),
    ),
  );
  return unrecorded.length
    ? [
        `${unrecorded.length} row${unrecorded.length === 1 ? ' names' : 's name'} prose no reviewed case records`,
      ]
    : [];
}

/**
 * Why a committed projection no longer describes the current checkout: a
 * changed scope identity, calculation identity, proof registry, bound input
 * file or package resolution, a row naming a mechanism no current registry
 * entry proves, or one naming reviewed-case prose no current case records.
 * Each check is cheap; none rebuilds anything. An empty list means current.
 */
export async function launchVerificationStaleness(
  document: LaunchVerification,
  current: StalenessCurrent,
) {
  const reasons: string[] = [];
  const { binding } = document;
  if (document.scopeVersion !== current.scopeVersion)
    reasons.push(
      `scope ${document.scopeVersion} is not ${current.scopeVersion}`,
    );
  if (binding.launchScopeIdentity !== current.launchScopeIdentity)
    reasons.push('the launch inventory identity changed');
  if (binding.calculationIdentity !== current.calculationIdentity)
    reasons.push('the calculation identity changed');
  if (binding.proofsSha256 !== current.proofsSha256)
    reasons.push('the mechanism proof registry changed');
  return [
    ...reasons,
    ...(await changedInputs(document, current)),
    ...(await changedPackages(document, current)),
    ...unprovenMechanisms(document, current),
    ...unrecordedProse(document, current),
  ];
}
