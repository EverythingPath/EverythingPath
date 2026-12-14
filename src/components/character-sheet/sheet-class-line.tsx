'use client';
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
          <dd className="truncate">
            <a
              href="#sheet-animal-progression"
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
          <dd className="truncate" title={classes}>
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
  return classes ?? (calculated.familiar ? 'Familiar' : calculated.level);
}
