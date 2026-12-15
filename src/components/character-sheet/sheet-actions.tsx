'use client';
import { CircleArrowUp, Menu, Moon, PawPrint } from 'lucide-react';
import { SheetFinder } from './sheet-finder';
import { SheetLinks } from './sheet-links';
import { CompanionName } from './companion-name';
import type { useCharacterSheet } from './use-character-sheet';
import type { useSheetAreas } from './sheet-areas';
type Controller = ReturnType<typeof useCharacterSheet>;
type ReadySheet = NonNullable<Controller['sheet']>;
type Areas = ReturnType<typeof useSheetAreas>;
export function SheetActions({
  sheet,
  controller,
  areas: { jump, visitTarget },
  associated,
  canRest,
  showTracking,
  resetSkillFilters,
}: {
  sheet: ReadySheet;
  controller: Controller;
  areas: Areas;
  associated: boolean | undefined;
  canRest: boolean | undefined;
  showTracking: () => void;
  resetSkillFilters: () => void;
}) {
  const linked =
    controller.companions.rows?.filter(
      (row) => row.status === 'active' && row.href,
    ) ?? [];
  const menu = [
    {
      id: 'sheet-record',
      label: 'Edit character',
      hint: 'Name, kind and notes',
    },
    {
      id: 'sheet-creation',
      label: 'Creation settings',
      hint: 'Ability scores and traits',
    },
    {
      id: 'area-Custom',
      label: 'Custom content',
      hint: 'Catalog, one-offs and personal adjustments',
    },
    {
      id: 'sheet-membership',
      label: 'Campaign & ownership',
      hint: sheet.character.campaignId
        ? 'Move, leave or archive'
        : 'Join a campaign or delete',
    },
  ];

  return (
    <>
      {linked.length > 0 && (
        <SheetLinks
          title="Linked characters"
          trigger={
            <>
              <PawPrint aria-hidden />
              <span className="hidden md:inline">Linked</span>
            </>
          }
        >
          {linked.map((row) => (
            <CompanionName key={row.href} row={row} />
          ))}
        </SheetLinks>
      )}
      {!associated && (
        <button
          type="button"
          data-wide
          aria-label="Go to level up"
          onClick={() =>
            jump({
              id: 'sheet-levels',
              field: '[data-sheet-next] button',
            })
          }
        >
          <CircleArrowUp aria-hidden />
          Level up
        </button>
      )}
      {canRest && (
        <button
          type="button"
          data-wide
          onClick={() => {
            showTracking();
            jump({
              id: 'sheet-tracking',
              field: '[data-restore]',
            });
          }}
        >
          <Moon aria-hidden />
          Rest
        </button>
      )}
      <SheetFinder
        visitTarget={visitTarget}
        resetSkillFilters={resetSkillFilters}
      />
      <SheetLinks
        title="Character menu"
        trigger={
          <>
            <Menu aria-hidden />
            <span className="hidden md:inline">Menu</span>
          </>
        }
        links={menu}
        onSelect={jump}
      />
    </>
  );
}
