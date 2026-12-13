'use client';
import { useId, useMemo } from 'react';
import {
  MaintenanceReason,
  MaintenanceReasonScope,
} from '~/components/campaign-shell/maintenance-reason';
import { useInitialMigrationMaintenance } from '~/components/use-initial-migration-maintenance';
import type { SpellNames } from './archetype-casting-view-model';
import { buildArchetypeChoicesView } from './archetype-choices-view-model';
import { ArchetypeClassGroup } from './archetype-class-group';
import type { CharacterScope } from './character-scope';
import {
  listRepresentedSelectionIds,
  type ArchetypesController,
  type FeatureNames,
} from './character-sheet-archetypes-view-model';
import { DormantGroup, GrantEntryList } from './character-sheet-grants';
import type { GrantSectionView } from './character-sheet-grants-view-model';
import { useSteadyChoices } from './class-level-class-picker';
import { Block, fieldLabel, RemoteNotice } from './sheet-parts';
import {
  useCatalogChoices,
  type CatalogChoicesState,
} from './use-catalog-choices';
import type {
  CharacterSheetSnapshot,
  SheetWarningView,
  useCharacterSheet,
} from './use-character-sheet';
import { useFocusAfterGrantDiscard } from './use-focus-after-grant-discard';

type Controller = ReturnType<typeof useCharacterSheet>;

/**
 * Archetypes beside the Class Levels (#305): for each class, its
 * Archetypes as cards that apply to all of the class's levels, the chosen
 * ones opened into what they replace and add, their conflicts and warnings,
 * and the exact rows they replace. A Selection whose class is gone stays
 * under "Not counting now" with the Grants UI's Keep and Discard; the class
 * features they add or replace stay in the Grants UI. Loading and a missing
 * sheet are the sheet's own states. While the block is mounted it asks for
 * the Archetypes (`byKind('archetype')`); each class group shows them once
 * they and the sheet's class list (`classChoices`) have arrived.
 */
export function CharacterSheetArchetypes({
  scope,
  snapshot,
  classChoices,
  archetypes,
  section,
  featureNames,
  spellNames,
  grants,
  warnings,
  warningController,
}: {
  scope: CharacterScope;
  snapshot: CharacterSheetSnapshot | null | undefined;
  /** The sheet's class question, which Class Levels shares. */
  classChoices: CatalogChoicesState;
  /** The Archetype writes, their statuses and another player's change. */
  archetypes: ArchetypesController;
  /** The sheet's recorded Archetype Selections as Grant rows. */
  section: GrantSectionView | undefined;
  featureNames: FeatureNames;
  /** Spell names for per-Spell casting conflicts (#422). */
  spellNames?: SpellNames;
  grants: Controller['grants'];
  warnings: SheetWarningView[];
  warningController: Controller['warnings'];
}) {
  const maintenance = useInitialMigrationMaintenance();
  const reasonId = useId();
  const archetypeChoices = useSteadyChoices(
    useCatalogChoices({
      scope,
      snapshot,
      request: { kind: 'byKind', definitionKind: 'archetype' },
      isOpen: true,
    }),
  );
  const classes = useSteadyChoices(classChoices);
  const isReadOnly = maintenance.readOnly;
  const groups = useMemo(
    () =>
      snapshot
        ? buildArchetypeChoicesView(snapshot, {
            archetypes: archetypeChoices,
            classes,
            isReadOnly,
          }).groups
        : [],
    [snapshot, archetypeChoices, classes, isReadOnly],
  );
  const represented = listRepresentedSelectionIds(groups);
  const retainedRows = (section?.rows ?? []).filter(
    (row) => !represented.has(row.rowId),
  );
  const dormantRows = (section?.dormantRows ?? []).filter(
    (row) => !represented.has(row.rowId),
  );
  const focus = useFocusAfterGrantDiscard(
    section ? [section] : [],
    grants.discard,
  );
  const rowProps = {
    actions: { ...grants, discard: focus.discard },
    registerRow: focus.registerRow,
    warnings,
    warningController,
  };
  const grantProps = {
    grantRows: new Map(
      [...(section?.rows ?? []), ...(section?.dormantRows ?? [])].map((row) => [
        row.rowId,
        row,
      ]),
    ),
    rowProps,
  };
  return (
    <MaintenanceReasonScope id={reasonId}>
      <Block title="Archetypes">
        <div className="flex flex-col gap-3">
          <RemoteNotice
            isShown={archetypes.hasRemoteChange}
            message="Archetypes or replaced features changed."
            subject="archetypes"
            onDismiss={archetypes.dismissRemoteChange}
          />
          {groups.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Add a class to choose an Archetype.
            </p>
          ) : (
            groups.map((group) => (
              <ArchetypeClassGroup
                key={group.classEntryId}
                group={group}
                featureNames={featureNames}
                spellNames={spellNames}
                grantProps={grantProps}
                actions={archetypes}
                warnings={warnings}
                warningController={warningController}
              />
            ))
          )}
          {retainedRows.length > 0 ? (
            <div className="flex flex-col gap-1">
              <p className={fieldLabel}>Not counting now</p>
              <GrantEntryList
                rows={retainedRows}
                className="border-foreground/10 border-y"
                {...rowProps}
              />
            </div>
          ) : null}
          <DormantGroup
            rows={dormantRows}
            label={`Not counting now (${dormantRows.length})`}
            {...rowProps}
          />
        </div>
        <MaintenanceReason
          id={reasonId}
          notice={maintenance}
          className="mt-2 text-xs"
        />
      </Block>
    </MaintenanceReasonScope>
  );
}
