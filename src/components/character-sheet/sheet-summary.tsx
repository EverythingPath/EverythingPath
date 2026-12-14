'use client';
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { cn } from '~/lib/utils';
import { fieldLabel, formatModifier } from './sheet-parts';
import { useIsUnresolved } from './unresolved-statistics';
import { SheetStatistic } from './sheet-statistic';
import type { useCharacterSheet } from './use-character-sheet';

type Controller = ReturnType<typeof useCharacterSheet>;
type Calculated = Pick<
  NonNullable<Controller['sheet']>['calculated'],
  'level' | 'hitDice' | 'hp' | 'breakdowns' | 'derivedStatistics'
>;

// From tablet width the row sticks directly under the shell's top bar, whose
// height changes with wrapping and the maintenance banner, so it is measured
// rather than assumed. The same height, plus the pinned row's own, becomes
// the document's scroll padding so a focused input or an appended level is
// never scrolled under them. A focused control also keeps a bottom margin
// from the viewport's edge (globals.css, html:has([data-sheet-summary])).
function usePinnedUnderTopBar(row: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const summary = row.current;
    const header = document.querySelector<HTMLElement>(
      '[data-shell-frame] > header',
    );
    if (!summary || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const top = header?.offsetHeight ?? 0;
      summary.style.top = `${top}px`;
      const pinned =
        getComputedStyle(summary).position === 'sticky'
          ? summary.offsetHeight
          : 0;
      document.documentElement.style.scrollPaddingTop = `${top + pinned + 8}px`;
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (header) observer.observe(header);
    observer.observe(summary);
    return () => {
      observer.disconnect();
      document.documentElement.style.scrollPaddingTop = '';
    };
  }, [row]);
}

// The narrow sheet keeps the seven figures used most often in play.
const combatFigures = [
  ['ac', 'AC', 'Armor Class', false, true],
  ['touchAc', 'Touch', 'Touch AC', false, false],
  ['flatFootedAc', 'FF', 'Flat-footed AC', false, false],
  ['fortitude', 'Fort', 'Fortitude', true, true],
  ['reflex', 'Ref', 'Reflex', true, true],
  ['will', 'Will', 'Will', true, true],
  ['bab', 'BAB', 'Base attack bonus', true, true],
  ['initiative', 'Init', 'Initiative', true, true],
  ['cmb', 'CMB', 'Combat Maneuver Bonus', true, false],
  ['cmd', 'CMD', 'Combat Maneuver Defense', false, false],
] as const;

function Figure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-1">
      <dt className={fieldLabel}>{label}</dt>
      <dd className="font-mono text-sm">{children}</dd>
    </div>
  );
}

export function SheetSummary({
  name,
  calculated,
  incompleteHpReason,
  navigation,
}: {
  name: string;
  calculated: Calculated;
  incompleteHpReason: string | null;
  navigation?: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  usePinnedUnderTopBar(row);
  // A familiar without its base creature has no Hit Dice to count yet.
  const isHitDiceUnresolved = useIsUnresolved('hitDice');
  return (
    <div
      ref={row}
      data-sheet-summary
      className="bg-background/95 border-foreground/15 z-20 -mx-4 mb-3 flex flex-col gap-y-1.5 border-b px-4 py-1.5 backdrop-blur md:sticky md:-mx-6 md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-x-4 md:gap-y-0 md:px-6"
    >
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 md:block md:flex-1">
        <h1 className="font-sans text-xl leading-tight [overflow-wrap:anywhere]">
          {name}
        </h1>
        <dl className="flex flex-wrap gap-x-3">
          <Figure label="Level">{calculated.level}</Figure>
          <Figure label="Hit Dice">
            {isHitDiceUnresolved ? (
              <span className="text-muted-foreground text-sm">Unresolved</span>
            ) : (
              calculated.hitDice
            )}
          </Figure>
        </dl>
      </div>
      {navigation}
      <dl className="flex items-start justify-between md:gap-3">
        <div className="flex flex-col items-center">
          <dt className={fieldLabel}>HP</dt>
          <dd>
            <SheetStatistic
              isNarrow
              label="HP"
              statistic={calculated.breakdowns.hp}
              target="hp"
              incompleteReason={
                calculated.hp === null ? incompleteHpReason : null
              }
              className="min-h-11 min-w-8 text-xl md:min-h-8 md:min-w-6"
            />
          </dd>
        </div>
        {combatFigures.map(([key, short, name, signed, mobile]) => (
          <div
            key={key}
            title={name}
            className={cn(
              'flex-col items-center',
              mobile ? 'flex' : 'hidden lg:flex',
            )}
          >
            <dt className={fieldLabel}>{short}</dt>
            <dd>
              <SheetStatistic
                isNarrow
                label={`Summary ${name}`}
                target={
                  key === 'bab' ? key : { kind: 'derived', statistic: key }
                }
                statistic={calculated.derivedStatistics[key]}
                format={signed ? formatModifier : String}
                className="min-h-11 min-w-8 text-lg md:min-h-8 md:min-w-6"
              />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
