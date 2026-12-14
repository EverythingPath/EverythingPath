'use client';
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import {
  abilityKeys,
  abilityLabels,
  abilityTargets,
  type Ability,
} from '~/lib/character-sheet';
import styles from './sheet-summary.module.css';
import { formatModifier } from './sheet-parts';
import { ClassLine } from './sheet-class-line';
import { useUnresolvedReason } from './unresolved-statistics';
import { SheetStatistic } from './sheet-statistic';
import type { useCharacterSheet } from './use-character-sheet';

type Controller = ReturnType<typeof useCharacterSheet>;
type Calculated = Pick<
  NonNullable<Controller['sheet']>['calculated'],
  | 'abilities'
  | 'level'
  | 'hitDice'
  | 'hp'
  | 'companionProgression'
  | 'familiar'
  | 'breakdowns'
  | 'derivedStatistics'
>;

function usePinnedUnderTopBar(row: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const summary = row.current;
    const header = document.querySelector<HTMLElement>(
      '[data-shell-frame] > header',
    );
    if (!summary || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const top =
        header && getComputedStyle(header).position === 'sticky'
          ? header.offsetHeight
          : 0;
      summary.style.top = `${top}px`;
      const pinned =
        getComputedStyle(summary).position === 'sticky'
          ? summary.offsetHeight
          : 0;
      const root = summary.closest('main');
      const bar =
        top +
        (summary.parentElement &&
        getComputedStyle(summary.parentElement).display === 'grid'
          ? 0
          : pinned);

      root?.style.setProperty('--sheet-top', `${bar}px`);
      document.documentElement.style.scrollPaddingTop = `${bar + 8}px`;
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

const combatFigures = [
  ['ac', 'AC', 'Armor Class', false],
  ['fortitude', 'Fort', 'Fortitude', true],
  ['reflex', 'Ref', 'Reflex', true],
  ['will', 'Will', 'Will', true],
  ['initiative', 'Init', 'Initiative', true],
] as const;

function Score({
  ability,
  calculated,
  onEdit,
}: {
  ability: Ability;
  calculated: Calculated;
  onEdit?: (ability: Ability) => void;
}) {
  const unresolved = useUnresolvedReason(abilityTargets[ability]);
  const { score, modifier } = calculated.abilities[ability];
  return (
    <button
      type="button"
      onClick={() => onEdit?.(ability)}
      aria-label={
        abilityLabels[ability] +
        (unresolved
          ? ' unresolved'
          : ' ' + score + ', modifier ' + formatModifier(modifier)) +
        ', edit scores'
      }
    >
      <span>{ability.slice(0, 3)}</span>
      <b>
        {unresolved ? (
          '—'
        ) : (
          <>
            {score} <em>{formatModifier(modifier)}</em>
          </>
        )}
      </b>
    </button>
  );
}

export function SheetSummary({
  name,
  calculated,
  incompleteHpReason,
  classes,
  actions,
  tools,
  navigation,
  onEdit,
}: {
  name: string;
  calculated: Calculated;
  incompleteHpReason: string | null;
  classes?: string;
  actions?: ReactNode;
  tools?: ReactNode;
  navigation?: ReactNode;
  onEdit?: (ability: Ability) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  usePinnedUnderTopBar(row);
  return (
    <div ref={row} data-sheet-summary className={styles.summary}>
      <div className={styles.top}>
        <div className="min-w-0 flex-1">
          <h1
            className="line-clamp-2 text-xl wrap-anywhere md:text-2xl"
            title={name}
          >
            {name}
          </h1>
          <ClassLine calculated={calculated} classes={classes} />
        </div>
        {actions}
      </div>
      <div className={styles.metrics}>
        <dl className={styles.stats}>
          <div>
            <dt>Max HP</dt>
            <dd>
              <SheetStatistic
                isNarrow
                label="HP"
                statistic={calculated.breakdowns.hp}
                target="hp"
                incompleteReason={
                  calculated.hp === null
                    ? (incompleteHpReason ?? 'Hit points are incomplete.')
                    : null
                }
                className="text-xl"
              />
            </dd>
          </div>
          {combatFigures.map(([key, short, label, signed]) => (
            <div key={key}>
              <dt>{short}</dt>
              <dd>
                <SheetStatistic
                  isNarrow
                  label={'Summary ' + label}
                  target={{ kind: 'derived', statistic: key }}
                  statistic={calculated.derivedStatistics[key]}
                  format={signed ? formatModifier : String}
                  className="text-xl"
                />
              </dd>
            </div>
          ))}
        </dl>
        <div className={styles.scores}>
          {abilityKeys.map((ability) => (
            <Score
              key={ability}
              ability={ability}
              calculated={calculated}
              onEdit={onEdit}
            />
          ))}
        </div>
      </div>
      {tools}
      {navigation}
    </div>
  );
}
