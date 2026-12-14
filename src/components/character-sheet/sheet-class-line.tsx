'use client';
import { plainClick } from '../campaign-shell/navigation-guard';
import { revealSheetTarget } from './sheet-parts';
import { useIsUnresolved } from './unresolved-statistics';
import type { useCharacterSheet } from './use-character-sheet';

type Calculated = NonNullable<
  ReturnType<typeof useCharacterSheet>['sheet']
>['calculated'];
type LevelFigures = Pick<
  Calculated,
  'level' | 'hitDice' | 'companionProgression' | 'familiar'
>;
export function ClassLine({
  calculated,
  classes,
}: {
  calculated: LevelFigures;
  classes?: string;
}) {
  const unresolved = useIsUnresolved('hitDice');
  const progression = calculated.companionProgression;
  const animal =
    progression?.kind === 'animal' && progression.status === 'active';
  const hitDice = unresolved ? 'Unresolved' : calculated.hitDice;

  const showDice = animal || needsHitDice(calculated);
  return (
    <dl className="text-muted-foreground flex items-center gap-2 text-xs md:text-sm">
      {animal ? (
        <div className="flex min-w-0 gap-1">
          <dt className="sr-only">Effective level</dt>
          <dd>
            <a
              href="#sheet-animal-progression"
              onClick={(event) => {
                if (!plainClick(event)) return;
                const target = document.getElementById(
                  'sheet-animal-progression',
                );
                if (!target) return;
                event.preventDefault();
                revealSheetTarget(target, target, 'start');
              }}
              className="text-sky-300 underline"
            >
              {progression.effectiveLevel} · Progression
            </a>
          </dd>
        </div>
      ) : (
        <div className="flex min-w-0 gap-1">
          <dt className={classes || calculated.familiar ? 'sr-only' : ''}>
            Level
          </dt>
          <dd className="min-w-0 wrap-anywhere" title={classes}>
            {levelLabel(calculated, classes)}
          </dd>
        </div>
      )}
      {showDice ? (
        <div className="flex shrink-0 gap-1">
          <dt className="sr-only">Hit Dice</dt>
          <dd>{hitDice} HD</dd>
        </div>
      ) : null}
    </dl>
  );
}

function needsHitDice(calculated: LevelFigures) {
  return (
    Boolean(calculated.familiar) || calculated.hitDice !== calculated.level
  );
}
function levelLabel(calculated: LevelFigures, classes?: string) {
  if (!classes) return calculated.familiar ? 'Familiar' : calculated.level;
  const parts = classes.split(' / ');
  return parts.map((name, index) => (
    <span key={name} className="mr-1 inline-block max-w-full last:mr-0">
      {name}
      {index + 1 < parts.length ? ' / ' : null}
    </span>
  ));
}
