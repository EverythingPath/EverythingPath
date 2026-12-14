'use client';
import { SituationPicker } from './situation-picker';
import type { useSituationSelection } from './use-situation-selection';
import type { useCharacterSheet } from './use-character-sheet';
import type { useSheetAreas } from './sheet-areas';
type Controller = ReturnType<typeof useCharacterSheet>;
type Areas = ReturnType<typeof useSheetAreas>;
export function SheetEffects({
  controller,
  situations,
  activeEffects,
  jump,
}: {
  controller: Controller;
  situations: ReturnType<typeof useSituationSelection>;
  activeEffects: string;
  jump: Areas['jump'];
}) {
  return (
    <div id="sheet-effects" tabIndex={-1} data-find="Effects and conditions">
      {activeEffects && (
        <div className="mb-2 flex items-center justify-between gap-2 text-sm text-amber-300">
          <span>{activeEffects}</span>
          {situations.selectedKeys.length > 0 && (
            <button
              type="button"
              className="min-h-10 shrink-0 text-sky-300"
              onClick={situations.clear}
            >
              Clear preview
            </button>
          )}
        </div>
      )}
      <SituationPicker
        groups={controller.situations}
        selection={situations}
        findPrerequisiteName={controller.findPrerequisiteName}
      />
      <button
        type="button"
        className="min-h-10 text-sky-300 underline"
        onClick={() => jump({ id: 'sheet-entries' })}
      >
        Manage conditions &amp; effects
      </button>
    </div>
  );
}
