'use client';
import { useState } from 'react';
import { TrackingSummary } from './tracking-summary';
import { Button } from '~/components/ui/button';
import {
  playResources,
  restoresDaily,
  spendingNotices,
  inactiveChannelNotices,
} from './play-resources';
import { TrackingEditor } from './tracking-editor';
import { Block, formatModifier } from './sheet-parts';
import { SheetStatistic } from './sheet-statistic';
import type {
  CharacterSheetSnapshot,
  useCharacterSheet,
} from './use-character-sheet';

type Controller = ReturnType<typeof useCharacterSheet>;

export function tracking(snapshot: CharacterSheetSnapshot) {
  const { resources, truncated, saved } = playResources(snapshot);
  const revision = saved?.revision ?? 0;
  const notices = [
    ...inactiveChannelNotices(snapshot, saved?.data),
    ...spendingNotices(resources, saved?.data, snapshot.calculated.dailyMaxima),
  ];
  return {
    warning: paperDiscrepancy(
      snapshot.calculated.companionProgression,
      saved?.data.paperHitDice,
    ),
    isAnimal: snapshot.calculated.companionProgression?.kind === 'animal',
    resources,
    collections: snapshot.calculated.spellCollections.collections,
    truncated,
    notices,
    canRest: notices.length > 0 || resources.some(restoresDaily),
    revision,
    saved: saved?.data,
    key: JSON.stringify([revision, resources, notices]),
  };
}

export type Tracking = ReturnType<typeof tracking>;

function paperDiscrepancy(
  progression: CharacterSheetSnapshot['calculated']['companionProgression'],
  paper?: number,
) {
  if (
    progression?.status !== 'active' ||
    progression.hitDice === null ||
    paper === undefined ||
    paper === progression.hitDice
  )
    return null;
  return `Paper discrepancy · ${paper} Hit Dice on paper. Using ${progression.hitDice} from the progression table at effective level ${progression.effectiveLevel}.`;
}

export function DailyTracking({
  controller,
  live,
  expanded,
  setExpanded,
}: {
  controller: Controller;
  live: Tracking;
  expanded: boolean;
  setExpanded: (value: boolean) => void;
}) {
  const [draft, setDraft] = useState<Tracking | null>(null);
  const [message, setMessage] = useState('');
  const snapshot = controller.catalogSnapshot;
  if (!snapshot || !controller.sheet) return null;
  const current = draft ?? live;
  const showEditor = Boolean(expanded || draft);
  const progression = snapshot.calculated.companionProgression;
  const warning = live.warning;
  return (
    <Block
      title="Daily tracking"
      anchor="sheet-tracking"
      className="py-1 [&>header]:mb-0 [&>header]:items-center"
      aside={
        <Button
          type="button"
          className="min-h-11 px-2 max-sm:font-mono md:h-8 md:min-h-8"
          variant="outline"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Hide tracking' : 'Show tracking'}
        </Button>
      }
    >
      <TrackingSummary
        tracking={live}
        hidden={showEditor}
        open={() => setExpanded(true)}
      />
      {warning ? <p className="text-sm text-amber-300">{warning}</p> : null}
      <p role="status" className="text-muted-foreground text-xs">
        {draft ? 'Unsaved tracking changes' : message}
      </p>
      {showEditor ? (
        <div hidden={!expanded} className="py-2">
          {live.isAnimal ? (
            <details className="mb-2 text-sm">
              <summary className="cursor-pointer">
                Track a special attack
              </summary>
              <p>
                If the attack grants trip, check CMB{' '}
                <SheetStatistic
                  label="Combat Maneuver Bonus"
                  statistic={controller.sheet.calculated.derivedStatistics.cmb}
                  target={{ kind: 'derived', statistic: 'cmb' }}
                  format={formatModifier}
                />{' '}
                against the target’s CMD after a hit. Record prone on success.
              </p>
              <p>
                For bleed, add the target and damage per turn as an ongoing
                effect. Apply the worst bleed of each damage type at the start
                of the target’s turn. Remove it after a DC 15 Heal check or a
                spell that cures hit point damage.
              </p>
            </details>
          ) : null}
          <TrackingEditor
            key={current.key}
            current={current}
            reveal={() => setExpanded(true)}
            dirty={draft !== null}
            changed={live.key !== current.key}
            companion={Boolean(progression)}
            begin={() => {
              setDraft(current);
              setMessage('');
            }}
            discard={() => {
              setDraft(null);
              setMessage('');
            }}
            save={async (data) => {
              await controller.savePlay(current.revision, data);
              setDraft(null);
              setMessage('Tracking saved');
            }}
          />
        </div>
      ) : null}
    </Block>
  );
}
