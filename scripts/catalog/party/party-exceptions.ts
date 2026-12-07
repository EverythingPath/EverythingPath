import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { PartyGroup } from './party-builds.ts';

/**
 * The party's recorded exceptions (`party-exceptions.json`): what the party
 * enters as one-off entries until the catalog has it, each with who decided
 * and when. A `key` exception names a scope row, an `unmatched` one a name
 * the builds leave unmatched, and a `form` one a kind of entry the catalog
 * has no form for, which the builds never name. What they cover and when
 * one is stale is `partyExceptionRule`, which qualification
 * (`party-qualification.ts`) and the status (`party-status.ts`) both apply.
 */
export const partyExceptionsPath =
  'scripts/catalog/party/party-exceptions.json';

const text = z.string().trim().min(1);
const subject = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('key'),
    key: z.string().regex(/^[a-z0-9-]+\/[A-Za-z0-9_./-]+$/),
  }),
  z.strictObject({ kind: z.literal('unmatched'), name: text }),
  z.strictObject({ kind: z.literal('form'), name: text }),
]);
const exception = z.strictObject({
  subject,
  reason: text,
  decidedBy: text,
  decidedOn: z.iso.date(),
});
export type PartyException = z.infer<typeof exception>;
export type PartyExceptionSubject = PartyException['subject'];

/** What an exception covers, as one string: its kind, then its key or name. */
export const exceptionSubject = (subject: PartyExceptionSubject) =>
  `${subject.kind} ${subject.kind === 'key' ? subject.key : subject.name}`;

const partyExceptionsSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    scopeVersion: z.literal('campaign-party-v1'),
    note: text,
    exceptions: z.array(exception),
  })
  .superRefine(({ exceptions }, context) => {
    const subjects = exceptions.map(({ subject }) => exceptionSubject(subject));
    subjects.forEach((current, index) => {
      const prior = subjects[index - 1];
      if (prior !== undefined && prior >= current)
        context.addIssue({
          code: 'custom',
          path: ['exceptions', index],
          message:
            prior === current
              ? `Exception ${current} appears twice.`
              : `Exception ${current} is out of order: exceptions sort by kind, then key or name.`,
        });
    });
  });

export function parsePartyExceptions(value: unknown) {
  return partyExceptionsSchema.parse(value).exceptions;
}

export async function readPartyExceptions(path = partyExceptionsPath) {
  return parsePartyExceptions(JSON.parse(await readFile(path, 'utf8')));
}

/**
 * What the recorded exceptions cover, for a scope, the gaps the builds leave
 * (their unmatched names and open races) and whether the gate admits a scope
 * row. A `key` exception covers its row while the row fails; an `unmatched`
 * one covers the name the builds leave unmatched, never an open race; a
 * `form` one covers nothing the builds name. An exception is stale when its
 * key is no row of the scope or a row the gate admits, or when no
 * character's builds leave its name unmatched
 * (`tests/catalog/party-qualification.test.ts`,
 * `tests/catalog/party-status.test.ts`).
 */
export function partyExceptionRule({
  exceptions,
  scope,
  gaps,
  admits,
}: {
  exceptions: readonly PartyException[];
  scope: { scopeVersion: string; rows: readonly { key: string }[] };
  gaps: readonly { group: PartyGroup; name: string }[];
  /** Whether the gate admits the scope row with this key. */
  admits: (key: string) => boolean;
}) {
  const byKey = new Map<string, PartyException>();
  const byName = new Map<string, PartyException>();
  for (const exception of exceptions)
    if (exception.subject.kind === 'key')
      byKey.set(exception.subject.key, exception);
    else if (exception.subject.kind === 'unmatched')
      byName.set(exception.subject.name, exception);
  const keys = new Set(scope.rows.map(({ key }) => key));
  const names = new Set(
    gaps.filter(({ group }) => group !== 'race').map(({ name }) => name),
  );
  /** Why an exception covers nothing, or undefined while it covers something. */
  const staleReason = (subject: PartyExceptionSubject) => {
    if (subject.kind === 'key') {
      if (!keys.has(subject.key))
        return `${subject.key} is no row of ${scope.scopeVersion}.`;
      if (admits(subject.key))
        return `The gate admits ${subject.key}; remove its exception.`;
    } else if (subject.kind === 'unmatched' && !names.has(subject.name))
      return `No character's builds leave ${subject.name} unmatched; remove its exception.`;
    return undefined;
  };
  const stale = exceptions.flatMap(({ subject }) => {
    const reason = staleReason(subject);
    return reason === undefined
      ? []
      : [
          {
            code: 'exception-stale' as const,
            key: exceptionSubject(subject),
            reason,
          },
        ];
  });
  return {
    /** The exception that covers a scope row, when the row fails. */
    row: (key: string, fails: boolean) => (fails ? byKey.get(key) : undefined),
    /** The exception that covers a gap: an unmatched name, never an open race. */
    gap: ({ group, name }: { group: PartyGroup; name: string }) =>
      group === 'race' ? undefined : byName.get(name),
    /** Exceptions that cover nothing, each with why (`exception-stale`). */
    stale,
  };
}
