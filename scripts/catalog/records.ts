import { z } from 'zod';
import { pins, type Repository } from './inventory.ts';
import journalTargets from './rules-journal-targets.json';
import { readObject, readText } from './values.ts';

export const upstreamRecord = z.object({
  _id: z.string().regex(/^[A-Za-z0-9]+$/),
  _key: z.string(),
  name: z.string(),
  type: z.string().default(''),
  items: z.array(z.record(z.string(), z.unknown())).optional(),
  folder: z.string().nullable().optional(),
  system: z.record(z.string(), z.unknown()).default({}),
});
export type SourceRecord = z.infer<typeof upstreamRecord>;
export type LoadedRecord = {
  repo: Repository;
  pack: string;
  path: string;
  record: SourceRecord;
};
export function toExternalKey({
  repo,
  record,
}: {
  repo: Repository;
  record: Pick<SourceRecord, '_id'>;
}): string {
  return `${repo}/${record._id}`;
}
export type Unsupported = { field: string; reason: string; value?: unknown };
function descriptionText({
  description,
  biography,
}: {
  description: unknown;
  biography: unknown;
}): string {
  const fields = readObject(description);
  return (
    readText({ value: fields.value }) ||
    readText({ value: fields.unidentified }) ||
    readText({ value: readObject(biography).value }) ||
    readText({ value: biography })
  );
}
export function sourceDescription(record: SourceRecord): string {
  return descriptionText({
    description: record.system.description,
    biography: readObject(record.system.details).biography,
  });
}
export function sourceBody({ source }: { source: LoadedRecord }): string {
  const { repo, pack, record } = source;
  const details = readObject(record.system.details);
  const body = descriptionText({
    description: record.system.description,
    biography: details.biography,
  });
  if (repo !== 'pf1-content' || pack !== 'pf-companions') return body;
  // Companion actors store their stat blocks in notes. Retain that text
  // after the existing body, without importing unrelated actor bookkeeping.
  const notes = details.notes;
  const text =
    readText({ value: readObject(notes).value }) || readText({ value: notes });
  if (!text.trim() || text.trim() === body.trim()) return body;
  return body.trim() ? `${body}\n${text}` : text;
}
const targets = z
  .object({
    pins: z.object({
      pf1: z.literal(pins.pf1.commit),
      'pf1-content': z.literal(pins['pf1-content'].commit),
    }),
    journals: z.array(
      z.object({
        repo: z.enum(['pf1', 'pf1-content']),
        path: z.string(),
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
        id: z.string(),
        pages: z.array(z.string()),
      }),
    ),
  })
  .parse(journalTargets);
const journalPages = new Map(
  targets.journals.map((journal) => [
    `${journal.repo}/${journal.id}`,
    new Set(journal.pages),
  ]),
);

/**
 * #738: rules journals are excluded from catalog definitions. Their complete
 * pinned target index lets bounded imports verify journals and pages without
 * importing rules bodies. See catalog-journal-targets.ts for source hashes.
 * Fragments are retained only as text; no fragment navigation is promised.
 */
export function isRulesJournalLink(uuid: string): boolean {
  const match =
    /^Compendium\.(pf1\.(?:pf1e-rules|rules)|pf-content\.pf-rules)\.(?:JournalEntry\.)?([A-Za-z0-9]+)(?:\.JournalEntryPage\.([A-Za-z0-9]+))?(?:#[^\s\]]*)?$/.exec(
      uuid,
    );
  if (!match) return false;
  const repo = match[1]?.startsWith('pf1.') ? 'pf1' : 'pf1-content';
  const pages = journalPages.get(`${repo}/${match[2]}`);
  return pages !== undefined && (match[3] === undefined || pages.has(match[3]));
}
/**
 * #716 E3: reviewed links that name the wrong pack, by exact UUID. pf1-content's
 * Animal Companion Feats list (and the 125 companions that embed a copy of it)
 * links Improved Natural Armor under its own feats pack, where no record has
 * that `_id`; the record is the system's
 * `packs/feats/improved-natural-armor.n1wLrcwaqOSDqrOo.yaml`. Only this one
 * link: a rule for every pf-content link whose `_id` exists only in the
 * system would also move two others (Freeze, Blindsense) no review covers.
 * mvp-required-links: pf1-content's two Multiattacks, the eidolon evolution
 * (`src/pf-eidolon-evolutions/Multiattack_KIUb7L9aIqLANp75.yaml:14`) and the
 * companion feature (`src/pf-companion-features/Multiattack_fZ8uC8TAnvzYp9YQ.yaml:19`),
 * write `@Compendium[pf-content.pf-feats.RmhtvELGu73iR8yh]{Multiattack}`,
 * where no pf1-content record has that `_id`; the record is the system's
 * `packs/feats/multiattack.RmhtvELGu73iR8yh.yaml`, named Multiattack. No
 * other pinned record writes that link. The entry is the spelling the two
 * records hold, without `Item.`.
 */
const reviewedWrongPackLinks: Readonly<Record<string, string>> = {
  'Compendium.pf-content.pf-feats.Item.n1wLrcwaqOSDqrOo':
    'pf1/n1wLrcwaqOSDqrOo',
  'Compendium.pf-content.pf-feats.RmhtvELGu73iR8yh': 'pf1/RmhtvELGu73iR8yh',
};
/**
 * mvp-required-links: reviewed links to records that are no catalog kind, by
 * exact UUID. A labelled link whose UUID is listed imports as its label, plain
 * text, like a rules journal link (#738), and is not recorded as unsupported;
 * a label-less one is stripped like any unresolved link. Each entry gives the
 * label it imports as, the record it names (`record`) and its evidence: the
 * one entry's record is a monster ability that `classify` (map.ts) excludes,
 * since from monster-abilities the import admits only `naturalAttackIds`, the
 * 12 generic natural attacks and Unarmed Strike. Only these links: every
 * other unresolved link still fails its referrer (#227). A listed link whose
 * UUID's key or named record is an imported record is refused, labelled or
 * not (`isReviewedNonCatalogLink`): it is a catalog link to review.
 */
type ReviewedNonCatalogLink = {
  uuid: string;
  label: string;
  record: string;
  evidence: string;
};
export const reviewedNonCatalogLinks: readonly ReviewedNonCatalogLink[] = [
  {
    uuid: 'Compendium.pf-content.pf-universal-monster-rules.tbYOVRDBl2uywz2o',
    label: 'Frightful Presence (Ex)',
    record: 'pf1/tbYOVRDBl2uywz2o',
    evidence:
      'pf1-content src/pf-eidolon-evolutions/Frightful_Presence__3_EP__EDoSy9O3XWva5SjL.yaml:33-34 writes the link; pf1-content has no record with that _id (its pf-universal-monster-rules pack is unassigned); the record is the system monster ability packs/monster-abilities/frightful-presence.tbYOVRDBl2uywz2o.yaml (Frightful Presence), which classify (map.ts) excludes: from monster-abilities the import admits only the 13 records of naturalAttackIds (inventory.ts), the 12 generic natural attacks and Unarmed Strike. No other pinned record writes that link.',
  },
];
for (const [index, { uuid }] of reviewedNonCatalogLinks.entries())
  if (
    Object.hasOwn(reviewedWrongPackLinks, uuid) ||
    reviewedNonCatalogLinks.findIndex((link) => link.uuid === uuid) !== index
  )
    throw new Error(`Reviewed non-catalog link listed twice: ${uuid}`);
/**
 * Whether `uuid` is a reviewed non-catalog link; throws naming the key when a
 * listed link's UUID key or named record is `imported` (a stale entry).
 */
export function isReviewedNonCatalogLink(
  uuid: string,
  { imported }: { imported: (key: string) => boolean },
): boolean {
  const link = reviewedNonCatalogLinks.find((entry) => entry.uuid === uuid);
  if (!link) return false;
  for (const key of [uuidKey(uuid), link.record])
    if (key !== undefined && imported(key))
      throw new Error(
        `Stale reviewed non-catalog link ${uuid}: ${key} is an imported record.`,
      );
  return true;
}
export function uuidKey(uuid: string): string | undefined {
  if (Object.hasOwn(reviewedWrongPackLinks, uuid))
    return reviewedWrongPackLinks[uuid];
  const match =
    /^Compendium\.(pf1|pf-content|pf1-content)\.[^.]+\.(?:Item\.|Actor\.)?([A-Za-z0-9]+)$/.exec(
      uuid,
    );
  return match
    ? toExternalKey({
        repo: match[1] === 'pf1' ? 'pf1' : 'pf1-content',
        record: { _id: match[2] ?? '' },
      })
    : undefined;
}
