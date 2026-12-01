import {
  assessCatalogAdmission,
  type AttributionPath,
} from '../../scripts/catalog/admission';

/**
 * A legal batch's tests run the gate on the assessment path alone. They are
 * the frozen record of what each batch's Attribution Assessments decided, not
 * of what the catalog admits: the #227 rule, which admits a row on its
 * declared book when the assessment path doesn't, is the gate's default, and
 * `admission-227.test.ts` covers it (`docs/catalog-import/curation.md`).
 */
export const batchAttributionPath = {
  kind: 'assessments-only',
} as const satisfies AttributionPath;

/** The gate as a legal batch's tests run it: the assessment path alone. */
export function assessBatchAdmission(
  input: Parameters<typeof assessCatalogAdmission>[0],
) {
  return assessCatalogAdmission({
    ...input,
    attributionPath: batchAttributionPath,
  });
}
