import { readFile } from 'node:fs/promises';
import { reviewedAdmissionSchema } from '../../src/lib/catalog/admission-schema.ts';
import {
  committedStoredNotices,
  storedNoticesOf,
  type StoredNotices,
} from './stored-required-notices.ts';

type ReviewedAdmission = ReturnType<typeof reviewedAdmissionSchema.parse>;

/**
 * The admission gate's attribution input under per-book licensing (owner
 * decision of 2026-11-25): the notice register, with any retained uses and
 * exceptions, and the notices each stored assessment required
 * (`storedNotices`), but no Attribution Assessment or evidence. The gate
 * decides every row on the books it comes from and those notices
 * (`decideOnDeclaredBooks`). The empty `assessments` and `evidence` stay
 * because the stored hashes of these inputs include them (the verification
 * projection's and the preview's `reviewedInputsFingerprint`).
 */
export type RegisterAdmission = Omit<
  ReviewedAdmission,
  'assessments' | 'evidence'
> & {
  storedNotices: StoredNotices;
  assessments: [];
  evidence: Record<string, never>;
};

/**
 * An admission's register, retained uses and exceptions and stored notices,
 * without its per-entry proof. The stored notices are the admission's own
 * when it gives them, else its assessments' (`storedNoticesOf`, which refuses
 * a key assessed twice).
 */
export function registerOnly(
  admission: Pick<ReviewedAdmission, 'registry'> &
    Partial<
      Pick<
        ReviewedAdmission,
        'retainedUses' | 'retainedExceptions' | 'assessments'
      >
    > & { storedNotices?: StoredNotices },
): RegisterAdmission {
  return {
    registry: admission.registry,
    retainedUses: admission.retainedUses ?? [],
    retainedExceptions: admission.retainedExceptions ?? [],
    storedNotices:
      admission.storedNotices ?? storedNoticesOf(admission.assessments ?? []),
    assessments: [],
    evidence: {},
  };
}

async function readRegister() {
  const registry: unknown = JSON.parse(
    await readFile(
      new URL(
        '../../src/lib/catalog/data/section15-registry.json',
        import.meta.url,
      ),
      'utf8',
    ),
  );
  return registerOnly({
    ...reviewedAdmissionSchema.parse({
      registry,
      assessments: [],
      evidence: {},
    }),
    storedNotices: committedStoredNotices,
  });
}

let committed: Promise<RegisterAdmission> | undefined;

/**
 * The committed notice register and frozen stored notices
 * (`stored-required-notices.json`) as the gate's input, read once per
 * process (a failed read is not kept). The release build and the preview,
 * conditions, party-status, verification and notice-coverage commands read
 * this, never the committed Attribution Assessments or evidence.
 */
export function readCommittedRegisterAdmission() {
  committed ??= readRegister().catch((error: unknown) => {
    committed = undefined;
    throw error;
  });
  return committed;
}

/**
 * The gate's input from `--attribution <file>`: plain JSON in the
 * reviewed-admission shape (`reviewedAdmissionSchema`). The file replaces
 * both inputs: the committed register by its Registry, and the committed
 * frozen stored notices by the notice lists of its own assessments; its
 * retained uses and exceptions come with them. A key it assesses twice is
 * refused (`storedNoticesOf`). Its `evidence` must be absent or empty:
 * evidence is no longer read, so a file that carries any, the encoded form
 * included, is refused, decided on the file's text (`refuseInText`). Without
 * one, the committed register and frozen stored notices.
 */
export async function readRegisterAdmission(
  attributionPath: string | undefined,
): Promise<RegisterAdmission> {
  if (attributionPath === undefined) return readCommittedRegisterAdmission();
  const text = await readFile(attributionPath, 'utf8');
  const value: unknown = JSON.parse(text);
  refuseInText(attributionPath, text);
  const record = isRecord(value) ? value : undefined;
  return registerOnly(
    reviewedAdmissionSchema.parse(record ? { evidence: {}, ...record } : value),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isEmptyRecord(value: unknown) {
  return isRecord(value) && Object.keys(value).length === 0;
}

/**
 * Refuses, on an `--attribution` file's text (already valid JSON), what
 * `JSON.parse` would hide by keeping a member's last value: a top-level
 * member named twice, and an `evidence` member, named once or more, that is
 * anything but `{}`.
 */
function refuseInText(path: string, text: string) {
  const members = topLevelMembers(text);
  const evidence = members.filter(({ name }) => name === 'evidence');
  if (
    evidence.length > 1 ||
    evidence.some(({ value }) => !isEmptyRecord(JSON.parse(value)))
  )
    throw new Error(
      `${path} carries attribution evidence; evidence is no longer read (per-book licensing), so its "evidence" must be absent or {}.`,
    );
  const names = members.map(({ name }) => name);
  const twice = names.find((name, index) => names.indexOf(name) !== index);
  if (twice !== undefined)
    throw new Error(
      `${path} names its top-level ${JSON.stringify(twice)} more than once.`,
    );
}

/** A JSON object text's top-level members, each name with its value's text. */
function topLevelMembers(text: string) {
  const members: { name: string; value: string }[] = [];
  let at = skipSpace(text, 0);
  if (text[at] !== '{') return members;
  at = skipSpace(text, at + 1);
  while (text[at] === '"') {
    const keyEnd = stringEnd(text, at);
    const name = String(JSON.parse(text.slice(at, keyEnd)));
    const start = skipSpace(text, skipSpace(text, keyEnd) + 1);
    const end = valueEnd(text, start);
    members.push({ name, value: text.slice(start, end) });
    at = skipSpace(text, end);
    if (text[at] === ',') at = skipSpace(text, at + 1);
  }
  return members;
}

function skipSpace(text: string, at: number) {
  let next = at;
  while (/[ \t\n\r]/.test(text[next] ?? '')) next += 1;
  return next;
}

/** The index after the string literal that opens at `at`. */
function stringEnd(text: string, at: number) {
  let next = at + 1;
  while (text[next] !== '"') next += text[next] === '\\' ? 2 : 1;
  return next + 1;
}

/** The index after the JSON value that starts at `start`. */
function valueEnd(text: string, start: number) {
  const first = text[start];
  if (first === '"') return stringEnd(text, start);
  if (first === '{' || first === '[') return nestedEnd(text, start);
  // A number, true, false or null: up to the next delimiter.
  let next = start;
  while (next < text.length && !/[,\s}\]]/.test(text[next] ?? '')) next += 1;
  return next;
}

/** The index after the object or array that opens at `start`. */
function nestedEnd(text: string, start: number) {
  let depth = 0;
  let next = start;
  while (next < text.length) {
    const char = text[next];
    if (char === '"') {
      next = stringEnd(text, next);
      continue;
    }
    if (char === '{' || char === '[') depth += 1;
    else if (char === '}' || char === ']') {
      depth -= 1;
      if (depth === 0) return next + 1;
    }
    next += 1;
  }
  return next;
}
