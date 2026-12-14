'use client';
import { useSheetCatalog } from './sheet-catalog-context';
import { CatalogDefinitionBrowser } from './catalog-definition-browser';
import { Plus } from 'lucide-react';
import { useId, useState } from 'react';
import {
  MaintenanceReason,
  MaintenanceReasonScope,
} from '~/components/campaign-shell/maintenance-reason';
import { useInitialMigrationMaintenance } from '~/components/use-initial-migration-maintenance';
import { Button } from '~/components/ui/button';
import { EquipmentRow } from './equipment-row';
import { EquipmentSummary } from './equipment-summary';
import type { CatalogDefinition } from './sheet-catalog-context';
import { addAction, addActions, Block, RemoteNotice } from './sheet-parts';
import type { SpellEffectView } from './spell-effect-target-chips';
import type {
  SheetWarningView,
  useCharacterSheet,
} from './use-character-sheet';
import { useHasGearCatalog } from './gear-catalog-choices';
import { WeaponCatalogChoices } from './weapon-catalog-choices';

type Controller = ReturnType<typeof useCharacterSheet>;

/**
 * Equipment (approved variant B, beside Defenses): every armor and shield on
 * the Character, equipped or not, with what the equipped ones add up to.
 * AC and its variants stay in Defenses, which already include them; the
 * skill totals already include the armor check penalty. Items are added and
 * removed as Sheet entries; their gear state is edited here. Weapons are
 * added here too, each with its default attack routine under Attacks.
 */
export function Equipment({
  equipment,
  attacks,
  catalogEntries,
  spellEffects,
  warnings,
  warningController,
}: {
  equipment: Controller['equipment'];
  attacks?: Controller['attacks'];
  /** The definitions the item editor's Item Ability picker offers from. */
  catalogEntries?: readonly CatalogDefinition[];
  /** The sheet's Spell Effects, for the chips on the items they target. */
  spellEffects?: readonly SpellEffectView[];
  warnings: SheetWarningView[];
  warningController: Controller['warnings'];
}) {
  const maintenance = useInitialMigrationMaintenance();
  const reasonId = useId();
  const shared = useSheetCatalog();
  const [items, setItems] = useState(false);
  const weaponPickerId = useId();
  const [isAddingWeapon, setIsAddingWeapon] = useState(false);
  const canAddWeapon = useCanAddWeapon(attacks);
  return (
    <Block
      anchor="sheet-gear"
      title="Equipment"
      aside={
        <div className={addActions}>
          {shared && (
            <Button
              type="button"
              variant="outline"
              aria-expanded={items}
              size="sm"
              className={addAction}
              onClick={() => setItems(!items)}
            >
              <Plus aria-hidden className="size-3" />
              <span>
                <span className="@max-[22rem]:sr-only">Add</span> armor or item
              </span>
            </Button>
          )}
          {attacks ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={addAction}
              aria-expanded={isAddingWeapon}
              aria-controls={isAddingWeapon ? weaponPickerId : undefined}
              disabled={!canAddWeapon}
              onClick={() => setIsAddingWeapon(!isAddingWeapon)}
            >
              <Plus aria-hidden className="size-3" />
              <span>
                <span className="@max-[22rem]:sr-only">Add</span> weapon
              </span>
            </Button>
          ) : null}
        </div>
      }
    >
      <MaintenanceReasonScope id={reasonId}>
        <div className="space-y-2">
          {shared && items && (
            <CatalogDefinitionBrowser itemOnly catalog={shared.catalog} />
          )}
          <RemoteNotice
            isShown={equipment.hasRemoteChange}
            message="Changed by another player."
            subject="equipment"
            onDismiss={equipment.dismissRemoteChange}
          />
          {attacks && isAddingWeapon ? (
            <WeaponCatalogChoices id={weaponPickerId} attacks={attacks} />
          ) : null}
          {equipment.totals ? (
            <EquipmentSummary totals={equipment.totals} />
          ) : null}
          {equipment.rows.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No armor or shields.
            </p>
          ) : (
            <ul className="divide-foreground/10 divide-y">
              {equipment.rows.map((row) => (
                <li
                  key={row.entryId}
                  data-sheet-entry
                  data-entry-id={row.entryId}
                  tabIndex={-1}
                  aria-label={row.name}
                >
                  <EquipmentRow
                    row={row}
                    equipment={equipment}
                    catalogEntries={catalogEntries}
                    operationId={attacks?.operationId}
                    spellEffects={spellEffects}
                    warnings={warnings}
                    warningController={warningController}
                  />
                </li>
              ))}
            </ul>
          )}
          <MaintenanceReason
            id={reasonId}
            notice={maintenance}
            className="text-xs"
          />
        </div>
      </MaintenanceReasonScope>
    </Block>
  );
}
function useCanAddWeapon(attacks?: Controller['attacks']) {
  return useHasGearCatalog() || (attacks?.weaponCatalog.length ?? 0) > 0;
}
