'use client';
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import {
  Backpack,
  BookOpen,
  Dices,
  Feather,
  Swords,
  UserRound,
} from 'lucide-react';
import { getLevelAnchorId } from './class-level-row';
import { revealSheetTarget } from './sheet-parts';
import type { useCharacterSheet } from './use-character-sheet';

type Sheet = NonNullable<ReturnType<typeof useCharacterSheet>['sheet']>;
const areas = {
  Character: UserRound,
  Combat: Swords,
  Skills: Dices,
  Spells: BookOpen,
  Equipment: Backpack,
  Features: Feather,
};
type SheetArea =
  | keyof typeof areas
  | 'Resources'
  | 'Settings'
  | 'Custom'
  | 'Management';
export type Destination = {
  label: string;
  id: string;
  field?: string;
  hint?: string;
  skillLevelId?: string;
};

function characterChoices(sheet: Sheet, associated: boolean) {
  const choices: Destination[] = [];

  if (!associated) {
    if (!sheet.levels.length)
      choices.push({
        label: 'Choose first class',
        id: 'sheet-levels',
        field: '[data-sheet-next] button',
      });
    if (!sheet.races.selectedRaceId)
      choices.push({
        label: 'Choose race',
        id: 'sheet-identity',
        field: '[aria-label="Race"] input[type="radio"]',
      });
    if (sheet.classChoices.length && !sheet.favoredClassIds.length)
      choices.push({
        label: 'Choose favored class',
        id: 'sheet-identity',
        field: 'input[type="checkbox"]',
      });
  }
  return choices;
}

function levelChoices(sheet: Sheet) {
  const choices: Destination[] = [];
  for (const level of sheet.levels) {
    const prefix = 'Level ' + level.state.position + ' · ';
    const id = getLevelAnchorId(level._id);
    if (!level.state.classEntryId)
      choices.push({
        label: prefix + 'Choose class',
        id,
        field: '[role="combobox"]',
      });
    if (level.state.hpGained === null)
      choices.push({
        label: prefix + 'Hit points',
        id,
        field: '[aria-label="Level ' + level.state.position + ' hit points"]',
      });
    const metadata = sheet.calculated.classLevels.find(
      (row) => row.entryId === level._id,
    );
    const ranks = metadata?.skillRanksRemaining ?? 0;
    if (ranks > 0)
      choices.push({
        label: prefix + 'Skill ranks',
        id: 'sheet-skills',
        field: '[aria-label="Allocate ranks at level"]',
        hint: ranks + ' left',
        skillLevelId: level._id,
      });
    if (!level.state.abilityIncrease && metadata?.abilityIncreaseDue)
      choices.push({
        label: prefix + 'Ability increase',
        id,
        field:
          '[aria-label="Ability increase at level ' +
          level.state.position +
          '"]',
      });
  }
  return choices;
}

export function openChoices(sheet: Sheet, associated: boolean) {
  if (!sheet.showMissingChoices) return [];
  const choices = [
    ...characterChoices(sheet, associated),
    ...levelChoices(sheet),
  ];
  for (const slot of sheet.selections.slots) {
    if (slot.kind === 'feat' && slot.remaining > 0)
      choices.push({
        label: slot.label,
        id: 'sheet-slot-' + slot.id,
        field: '[data-add-selection]',
        hint: slot.remaining + ' open',
      });
  }
  return choices;
}

function isTab(value: string): value is keyof typeof areas {
  return Object.hasOwn(areas, value);
}
function isArea(value: string | undefined): value is SheetArea {
  return (
    value !== undefined &&
    (isTab(value) ||
      ['Resources', 'Settings', 'Custom', 'Management'].includes(value))
  );
}

type Visit = {
  area: SheetArea;
  previous: SheetArea;
  field?: string;
  target?: HTMLElement;
  focus?: HTMLElement;
};
// Keep the editors mounted. A jump first reveals the area, then the nested
// disclosures, and only then moves focus to the requested control.
export function useSheetAreas(
  initial: SheetArea,
  hasSpells: boolean,
  showMoveOnOpen: boolean,
) {
  const [visit, setVisit] = useState<Visit>({
    area: showMoveOnOpen ? 'Management' : initial,
    previous: initial,
  });
  const active =
    visit.area === 'Spells' && !hasSpells ? 'Character' : visit.area;
  const previous =
    visit.previous === 'Spells' && !hasSpells ? 'Character' : visit.previous;
  const isTool = !(active in areas);
  const choose = (area: SheetArea) => jump({ id: 'area-' + area });
  function jump({ id, field }: Pick<Destination, 'id' | 'field'>) {
    const el = document.getElementById(id);
    if (!el) return;
    visitTarget(el, undefined, field);
  }
  function visitTarget(
    target: HTMLElement,
    focus?: HTMLElement,
    field?: string,
  ) {
    const area =
      target.closest<HTMLElement>('[data-sheet-area]')?.dataset.sheetArea;
    if (isArea(area))
      setVisit((current) => ({
        area,
        target,
        focus,
        field,
        previous: area in areas ? area : current.previous,
      }));
  }
  useEffect(() => {
    function fromHash() {
      if (!location.hash.startsWith('#sheet-')) return;
      const el = document.getElementById(location.hash.slice(1));
      if (el) visitTarget(el);
    }
    function fromEditor(event: Event) {
      if (event.target instanceof HTMLElement && event instanceof CustomEvent)
        visitTarget(
          event.target,
          event.detail instanceof HTMLElement ? event.detail : undefined,
        );
    }
    fromHash();
    window.addEventListener('hashchange', fromHash);
    document.addEventListener('reveal-sheet-target', fromEditor);
    return () => {
      window.removeEventListener('hashchange', fromHash);
      document.removeEventListener('reveal-sheet-target', fromEditor);
    };
  }, []);
  useLayoutEffect(() => {
    const { target, focus, field } = visit;
    if (!target?.isConnected || visit.area !== active) return;
    const control =
      (field ? target.querySelector<HTMLElement>(field) : null) ?? target;
    revealSheetTarget(control, focus ?? control, 'start');
  }, [visit, active]);
  const tabs = Object.keys(areas)
    .filter(isTab)
    .filter((key) => key !== 'Spells' || hasSpells);
  return {
    active,
    jump,
    visitTarget,
    choose,
    back: isTool ? (
      <button
        type="button"
        className="mb-2 min-h-10 text-sm text-sky-300 underline"
        onClick={() => choose(previous)}
      >
        ← Back to {previous}
      </button>
    ) : null,
    navigation: (
      <nav
        aria-label="Sheet sections"
        className="border-foreground/15 flex border-t"
      >
        {tabs.map((name) => {
          const Icon = areas[name];
          return (
            <button
              type="button"
              key={name}
              onClick={() => choose(name)}
              aria-label={name === 'Equipment' ? 'Equipment (Gear)' : name}
              aria-controls={'area-' + name}
              aria-pressed={active === name}
              className="text-muted-foreground hover:bg-foreground/10 aria-pressed:text-primary aria-pressed:border-primary aria-pressed:bg-primary/15 flex flex-1 items-center justify-center gap-1 border-b-2 border-transparent text-sm font-medium max-[370px]:text-[11px] max-md:flex-col max-md:gap-0.5 max-md:text-xs max-sm:first:grow-[1.35] max-sm:last:grow-[1.2]"
            >
              <Icon className="size-4" aria-hidden />
              {name === 'Equipment' ? (
                <>
                  <span className="md:hidden">Gear</span>
                  <span className="hidden md:inline">Equipment</span>
                </>
              ) : (
                name
              )}
            </button>
          );
        })}
      </nav>
    ),
  };
}

export function Area({
  name,
  active,
  children,
}: {
  name: SheetArea;
  active: SheetArea;
  children: ReactNode;
}) {
  return (
    <div
      id={'area-' + name}
      data-sheet-area={name}
      tabIndex={-1}
      hidden={active !== name}
      className="min-w-0 space-y-3 outline-none"
    >
      {children}
    </div>
  );
}
