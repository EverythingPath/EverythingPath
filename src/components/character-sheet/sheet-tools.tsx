'use client';
import { Activity, CircleDashed, Layers } from 'lucide-react';
import { SheetLinks } from './sheet-links';
import styles from './sheet-summary.module.css';
import type { useSheetAreas, Destination } from './sheet-areas';
type Areas = ReturnType<typeof useSheetAreas>;
export function SheetTools({
  areas: { jump, choose },
  activeEffects,
  choices,
  selectSkillLevel,
}: {
  selectSkillLevel: (id: string) => void;
  areas: Areas;
  activeEffects: string;
  choices: Destination[];
}) {
  return (
    <div className={styles.tools}>
      <button
        type="button"
        title={activeEffects || 'Effects'}
        onClick={() => jump({ id: 'sheet-effects' })}
        className={activeEffects ? 'max-w-[40%] text-amber-300' : ''}
      >
        <Activity aria-hidden />
        <span className="truncate">{activeEffects || 'Effects'}</span>
      </button>
      <button type="button" onClick={() => choose('Resources')}>
        <Layers aria-hidden />
        Resources
      </button>
      {choices.length > 0 ? (
        <SheetLinks
          className="whitespace-nowrap text-amber-300"
          title={
            choices.length === 1
              ? '1 open choice'
              : `${choices.length} open choices`
          }
          description="Choose in any order. Unfinished choices can wait."
          trigger={
            <>
              <CircleDashed aria-hidden />
              {choices.length} open
            </>
          }
          links={choices}
          onSelect={(choice) => {
            if (choice.skillLevelId) selectSkillLevel(choice.skillLevelId);
            jump(choice);
          }}
        />
      ) : (
        <span className="text-muted-foreground text-xs whitespace-nowrap">
          0 open<span className="sr-only"> choices</span>
        </span>
      )}
    </div>
  );
}
