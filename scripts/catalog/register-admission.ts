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
 * included, is refused. Without one, the committed register and frozen
 * stored notices.
 */
export async function readRegisterAdmission(
  attributionPath: string | undefined,
): Promise<RegisterAdmission> {
  if (attributionPath === undefined) return readCommittedRegisterAdmission();
  const value: unknown = JSON.parse(await readFile(attributionPath, 'utf8'));
  const record = isRecord(value) ? value : undefined;
  if (record && 'evidence' in record && !isEmptyRecord(record.evidence))
    throw new Error(
      `${attributionPath} carries attribution evidence; evidence is no longer read (per-book licensing), so its "evidence" must be absent or {}.`,
    );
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
