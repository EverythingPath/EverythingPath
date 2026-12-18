'use client';
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import {
  abilityKeys,
  abilityLabels,
  abilityTargets,
  type Ability,
} from '~/lib/character-sheet';
import styles from './sheet-summary.module.css';
import { formatModifier } from './sheet-parts';
import { SheetBack, type BackLink } from './sheet-back';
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

// On narrow sheets the name has its own row. Let it scroll away with the
// app bar, keeping the controls, figures and tabs pinned. In landscape the
// summary sits beside the sheet and needs no vertical scroll clearance.
function usePinnedSummary(row: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const summary = row.current;
    if (!summary || typeof ResizeObserver === 'undefined') return;
    const root = summary.closest('main');
    const controls = summary.querySelector<HTMLElement>(
      '[data-sheet-controls]',
    );
    const header = root
      ?.closest('[data-shell-frame]')
      ?.querySelector(':scope > header');
    const overview = summary.querySelector<HTMLElement>(
      '[data-sheet-overview]',
    );
    const showOverflow = () => {
      if (!overview) return;
      const remaining =
        overview.scrollHeight - overview.clientHeight - overview.scrollTop;
      overview.toggleAttribute('data-more', remaining > 2);
    };
    const measure = () => {
      const sheet = summary.parentElement;
      const rail = sheet && getComputedStyle(sheet).display === 'grid';
      // The app bar above the sheet scrolls away. Reserve its initial space
      // so the rail fits even before the user scrolls the document.
      if (rail) {
        const top = sheet.getBoundingClientRect().top + window.scrollY;
        summary.style.setProperty('--rail-offset', Math.ceil(top) + 'px');
      }
      showOverflow();
      const inFlow = getComputedStyle(summary).position !== 'sticky' || rail;
      const offset = inFlow ? 0 : (controls?.offsetTop ?? 0);
      summary.style.top = `-${offset}px`;
      const pinned = inFlow ? 0 : summary.offsetHeight - offset;
      root?.style.setProperty('--sheet-top', `${pinned}px`);
      document.documentElement.style.scrollPaddingTop = `${pinned + 8}px`;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(summary);
    if (overview) {
      observer.observe(overview);
      for (const child of overview.children) observer.observe(child);
      overview.addEventListener('scroll', showOverflow);
    }
    if (header) observer.observe(header);
    // A height-only breakpoint can change stickiness without resizing the summary.
    window.addEventListener('resize', measure);
    if (controls) observer.observe(controls);
    return () => {
      observer.disconnect();
      overview?.removeEventListener('scroll', showOverflow);
      window.removeEventListener('resize', measure);
      root?.style.removeProperty('--sheet-top');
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
  back,
  calculated,
  incompleteHpReason,
  classes,
  actions,
  tools,
  navigation,
  onEdit,
}: {
  name: string;
  back?: BackLink;
  calculated: Calculated;
  incompleteHpReason: string | null;
  classes?: string;
  actions?: ReactNode;
  tools?: ReactNode;
  navigation?: ReactNode;
  onEdit?: (ability: Ability) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  usePinnedSummary(row);
  return (
    <div ref={row} data-sheet-summary className={styles.summary}>
      <div data-sheet-overview className={styles.overview}>
        <div className={styles.identity}>
          {back && <SheetBack back={back} compact />}
          <div className="min-w-0 flex-1">
            <h1
              className="line-clamp-2 text-xl wrap-anywhere md:text-2xl"
              title={name}
            >
              {name}
            </h1>
            <ClassLine calculated={calculated} classes={classes} />
          </div>
        </div>
        <div className={styles.top} data-sheet-controls>
          {tools}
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
      </div>
      {navigation}
    </div>
  );
}
