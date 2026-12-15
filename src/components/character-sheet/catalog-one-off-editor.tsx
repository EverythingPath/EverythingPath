'use client';
import { useState } from 'react';
import { useInitialMigrationMaintenance } from '~/components/use-initial-migration-maintenance';
import { Form } from '~/components/ui/form';
import { saveAndReportWhenClean } from './catalog-definition-editor';
import { CatalogDefinitionFormFields } from './catalog-definition-form-fields';
import {
  CatalogOneOffKindCards,
  type OneOffKind,
} from './catalog-one-off-kind-cards';
import { ChoiceSelect } from './choice-select';
import type { CatalogDefinition, SheetCatalog } from './sheet-catalog-context';
import type { CharacterSheetSnapshot } from './use-character-sheet';
import type { PersonalAdjustmentInput } from './use-character-sheet';
import type { OneOffCatalogInput } from './use-character-sheet-catalog';
import { usePersonalAdjustmentForm } from './use-personal-adjustment-form';

// Each kind carries the detail fields its definition requires; a new one-off
// starts with no linked races, traits or replacements.
function buildOneOff(
  kind: OneOffKind,
  input: PersonalAdjustmentInput,
  baseClass?: CatalogDefinition,
): OneOffCatalogInput {
  const definition = { ...input, stacksWithItself: false, sources: [] };
  if (kind === 'manual')
    return { definition: { ...definition, detail: { kind } } };
  if (kind === 'race')
    return {
      definition: { ...definition, detail: { kind, racialTraits: [] } },
    };
  if (kind === 'racialTrait')
    return {
      definition: {
        ...definition,
        detail: { kind, raceEntryIds: [], replaces: [] },
      },
    };
  if (kind === 'archetype')
    return {
      definition: {
        ...definition,
        detail: {
          kind,
          classEntryIds: baseClass ? [baseClass._id] : [],
          replaces: [],
          adds: [],
        },
      },
    };
  return { definition: { ...definition, detail: { kind } } };
}

function archetypeClasses(
  snapshot: CharacterSheetSnapshot | null,
  kind: OneOffKind,
  classId: string,
) {
  const chosen = new Set(
    snapshot?.calculated.classLevels.map((level) => level.classEntryId),
  );
  const classes =
    snapshot?.catalogEntries.filter(
      (row) => row.detail.kind === 'class' && chosen.has(row._id),
    ) ?? [];
  const baseClass = classes.find((row) => row._id === classId);
  const missingClass = kind === 'archetype' && Boolean(classId) && !baseClass;
  return { classes, baseClass, missingClass };
}

/**
 * A Character-specific definition and its sheet entry, created together in
 * place: kind, name and Modifiers. Closes after a clean save; the new row
 * then takes focus. A refusal keeps the draft for another try.
 */
export function CatalogOneOffEditor({
  catalog,
  snapshot,
  initialName = '',
  initialKind,
  onClose,
}: {
  catalog: SheetCatalog;
  snapshot: CharacterSheetSnapshot | null;
  initialName?: string;
  initialKind: OneOffKind;
  onClose: () => void;
}) {
  const maintenance = useInitialMigrationMaintenance();
  const [kind, setKind] = useState<OneOffKind>(initialKind);
  const [classId, setClassId] = useState('');
  const { classes, baseClass, missingClass } = archetypeClasses(
    snapshot,
    kind,
    classId,
  );
  const editor = usePersonalAdjustmentForm({
    adjustment: { name: initialName, modifiers: [] },
    save: (input) => catalog.createForForm(buildOneOff(kind, input, baseClass)),
  });
  const isDisabled = !catalog.available || maintenance.readOnly;
  // Kind and class live outside the form's dirty-field tracking. Keep
  // them fixed while the pending save decides whether to close the form.
  const choosingDisabled = isDisabled || editor.status.kind === 'saving';
  return (
    <Form {...editor.form}>
      <form
        noValidate
        aria-label="New one-off"
        className="border-foreground/20 space-y-2 border p-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (isDisabled || missingClass) return;
          // A prefilled name is a new entry even if the player accepts every default.
          void saveAndReportWhenClean({
            form: editor.form,
            save: editor.saveAdditionalChanges,
          }).then(({ outcome, hasNewerInput }) => {
            if (outcome === 'saved' && !hasNewerInput) onClose();
          });
        }}
      >
        <p className="text-muted-foreground text-xs">
          Only this character uses this definition.
        </p>
        <CatalogOneOffKindCards
          kind={kind}
          isDisabled={choosingDisabled}
          onChange={setKind}
        />
        {kind === 'archetype' && (classes.length > 0 || missingClass) ? (
          <div className="space-y-1">
            <span className="text-sm">Class for this archetype</span>
            <ChoiceSelect
              label="Class for this archetype"
              emptyLabel="No linked class"
              value={classId}
              disabled={choosingDisabled}
              options={[
                ...classes.map((row) => ({ value: row._id, label: row.name })),
                ...(missingClass
                  ? [
                      {
                        value: classId,
                        label: 'Removed class',
                        disabled: true as const,
                      },
                    ]
                  : []),
              ]}
              onValueChange={setClassId}
            />
            {missingClass ? (
              <p role="alert">
                That class was removed. Choose another class or clear the link.
              </p>
            ) : null}
          </div>
        ) : null}
        <CatalogDefinitionFormFields
          editor={editor}
          isDisabled={isDisabled || missingClass}
          submitLabel="Save one-off"
          shouldFocusName
          onClose={onClose}
        />
      </form>
    </Form>
  );
}
