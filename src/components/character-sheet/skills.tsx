'use client';
import { useId, useState, useRef, useImperativeHandle, type Ref } from 'react';
import {
  MaintenanceReason,
  MaintenanceReasonScope,
} from '~/components/campaign-shell/maintenance-reason';
import { useInitialMigrationMaintenance } from '~/components/use-initial-migration-maintenance';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select';
import { Input } from '~/components/ui/input';
import { abilityLabels, type ResolvedStatistic } from '~/lib/character-sheet';
import { isOwnCharacterSheetOperation } from '~/lib/character-sheet-operations';
import { cn } from '~/lib/utils';
import { InlineWarnings } from './inline-warning';
import { Block, chip, fieldLabel, formatModifier } from './sheet-parts';
import { performanceOptions } from './versatile-performance';
import { SkillRankCell } from './skill-rank-cell';
import { SheetStatistic } from './sheet-statistic';
import type { useCharacterSheet } from './use-character-sheet';
import { useCharacterSheetSkills } from './use-character-sheet-skills';

type Controller = ReturnType<typeof useCharacterSheet>;
type SkillsView = ReturnType<typeof useCharacterSheetSkills>;
type Skill = SkillsView['skills'][number];
type LevelRow = SkillsView['levels'][number];
type SelectedLevel = { row: LevelRow; level: number; isOwnChange: boolean };

const tableHeadingClass = cn(
  fieldLabel,
  'px-1 pb-1 text-left font-normal md:px-2',
);
const tableCellClass = 'px-1 py-0.5 md:px-2';

// "Level 2 · Rogue 1 · 3/8": the row, its class so far, and its ranks.
function describeLevel(row: LevelRow) {
  const metadata = row.metadata;
  const className = metadata?.classLevel
    ? `${row.className} ${metadata.classLevel}`
    : row.className;
  return `Level ${row.state.position} · ${className}`;
}

function describeLevelOption(row: LevelRow) {
  const metadata = row.metadata;
  const spent = metadata?.skillRanksSpent ?? 0;
  const budget = metadata?.skillRankBudget ?? null;
  const ranks = budget === null ? `${spent} spent` : `${spent}/${budget}`;
  return `${describeLevel(row)} · ${ranks}`;
}

// What the level has to spend and how much of it is spent, with how high a
// skill may be taken through it. Without a class the budget is unknown; the
// warning under it says what to choose.
function RankSummary({ metadata }: { metadata: LevelRow['metadata'] }) {
  const spent = metadata?.skillRanksSpent ?? 0;
  const budget = metadata?.skillRankBudget ?? null;
  const remaining = metadata?.skillRanksRemaining ?? null;
  const cap = metadata?.skillRankCap ?? null;
  if (budget === null)
    return (
      <p className="text-muted-foreground font-mono text-xs">{spent} spent</p>
    );
  return (
    <p className="font-mono text-xs">
      {spent}/{budget} spent
      {remaining !== null && remaining > 0 ? (
        <span className="text-sky-300"> · {remaining} left</span>
      ) : null}
      {remaining !== null && remaining < 0 ? (
        <span className="text-amber-300"> · {-remaining} over</span>
      ) : null}
      {cap !== null ? (
        <span className="text-muted-foreground"> · up to {cap} per skill</span>
      ) : null}
    </p>
  );
}

/**
 * Which Class Level's ranks the table's inputs spend, with that level's
 * budget and the warnings about its allocation. The level being built is
 * chosen by default.
 */
function RankAllocation({
  levels,
  selected,
  onSelect,
  reasonId,
}: {
  levels: LevelRow[];
  selected: SelectedLevel | null;
  onSelect: (entryId: string) => void;
  /** The block's one maintenance reason, stated beside the selector. */
  reasonId: string;
}) {
  const maintenance = useInitialMigrationMaintenance();
  if (!selected)
    return (
      <p className="text-muted-foreground text-sm">
        Add a Class Level to allocate skill ranks.
      </p>
    );
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="text-muted-foreground max-sm:sr-only">
          Allocate ranks at level
        </span>
        <Select value={selected.row._id} onValueChange={onSelect}>
          <SelectTrigger
            aria-label="Allocate ranks at level"
            title={describeLevel(selected.row)}
            className="w-full rounded-none font-mono text-sm data-[size=default]:h-11 sm:w-64 md:py-1 md:data-[size=default]:h-8"
          >
            <SelectValue>{describeLevel(selected.row)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {levels.map((row) => (
              <SelectItem key={row._id} value={row._id}>
                {describeLevelOption(row)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <RankSummary metadata={selected.row.metadata} />
        <MaintenanceReason id={reasonId} notice={maintenance} />
      </div>
    </div>
  );
}

// The name with its marks inline: a class skill, and the armor check
// penalty where armor applies to it.
function SkillName({ skill }: { skill: Skill }) {
  return (
    <>
      {skill.name}
      {skill.classSkill ? (
        <span className={cn(chip, 'border-primary/60 text-primary ml-1.5')}>
          Class skill
        </span>
      ) : null}
      {skill.armorCheckPenalty !== 0 ? (
        <abbr
          title="Armor check penalty"
          className={cn(chip, 'ml-1.5 text-amber-300 no-underline')}
        >
          ACP {formatModifier(skill.armorCheckPenalty)}
        </abbr>
      ) : null}
    </>
  );
}

function SkillRow({
  skill,
  statistic,
  performance,
  types,
  selected,
  saveRank,
  hidden,
}: {
  hidden: boolean;
  skill: Skill;
  statistic: ResolvedStatistic;
  performance?: ResolvedStatistic;
  types?: Set<string>;
  selected: SelectedLevel | null;
  saveRank: SkillsView['saveRank'];
}) {
  return (
    <tr
      role="row"
      hidden={hidden}
      data-skill={skill.key}
      className="border-foreground/10 border-b align-middle max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_3.25rem_4rem] max-sm:grid-rows-[auto_auto_auto] max-sm:items-center max-sm:py-1"
    >
      <th
        role="rowheader"
        scope="row"
        className={cn(
          tableCellClass,
          'py-1.5 text-left text-sm font-normal wrap-anywhere max-sm:col-start-1 max-sm:row-start-1',
        )}
      >
        <SkillName skill={skill} />
      </th>
      <td
        role="cell"
        className={cn(
          tableCellClass,
          'text-center max-sm:col-start-2 max-sm:row-start-1',
        )}
      >
        <SheetStatistic
          label={skill.name}
          statistic={statistic}
          target={skill.key}
          format={formatModifier}
          className="min-h-11 min-w-11 justify-center text-sm md:min-h-8 md:min-w-8"
          alternates={{ isStacked: true }}
        />
        {types && performance ? (
          <div className="text-muted-foreground text-xs">
            Or Perform ({[...types].join(', ')}){' '}
            <SheetStatistic
              label="Perform"
              target="skill.prf"
              statistic={performance}
              format={formatModifier}
              className="min-h-7 text-sm"
              alternates={{ isStacked: true }}
            />
          </div>
        ) : null}
      </td>
      <td
        role="cell"
        className={cn(
          tableCellClass,
          'py-1.5 text-center font-mono text-sm max-sm:col-start-2 max-sm:row-start-2 max-sm:text-xs',
        )}
      >
        <span className="sm:hidden">Ranks </span>
        {skill.ranks}
      </td>
      {selected ? (
        <td
          role="cell"
          className={cn(
            tableCellClass,
            'max-sm:pointer-events-none max-sm:col-span-full max-sm:row-span-full max-sm:grid max-sm:grid-cols-subgrid max-sm:grid-rows-subgrid max-sm:self-stretch max-sm:p-0',
          )}
        >
          <SkillRankCell
            key={`${selected.row._id}:${skill.key}`}
            exceededCap={
              selected.row.metadata?.exceededSkillRankCaps.some(
                (r) => r.skill === skill.key,
              )
                ? selected.row.metadata.skillRankCap
                : null
            }
            skill={skill.name}
            isOwnChange={selected.isOwnChange}
            level={selected.level}
            ranks={selected.row.ranksFor(skill.key)}
            save={(ranks) => saveRank(selected.row._id, skill.key, ranks)}
          />
        </td>
      ) : null}
      <td
        role="cell"
        className={cn(
          tableCellClass,
          'text-muted-foreground py-1.5 font-mono text-sm max-sm:col-start-1 max-sm:row-start-2 sm:text-center',
        )}
      >
        <abbr title={abilityLabels[skill.ability]} className="no-underline">
          {abilityLabels[skill.ability].slice(0, 3)}
        </abbr>
      </td>
    </tr>
  );
}

/**
 * Skills (approved variant B): every skill with its current total and its
 * breakdown, its ranks across all levels, and an input spending the chosen
 * Class Level's ranks, with that level's budget and cap read above the
 * table. Class skills and armor check penalties are marked by the name. On
 * the phone each skill wraps into two lines within this block.
 */
export function Skills({
  controller,
  resetFiltersRef,
}: {
  controller: Controller;
  resetFiltersRef?: Ref<(levelId?: string) => void>;
}) {
  const { skills, levels, saveRank } = useCharacterSheetSkills(controller);
  const reasonId = useId();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  function resetFilters(levelId?: string) {
    if (levelId) setPickedLevelId(levelId);
    setFilter('all');
    setQuery('');
  }
  useImperativeHandle(resetFiltersRef, () => resetFilters);
  const table = useRef<HTMLDivElement>(null);
  const preference =
    'skills:' + controller.sheet?.character._id + ':' + levels.at(-1)?._id;
  const [pickedLevelId, setPickedLevelId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(preference);
    } catch {
      return null;
    }
  });
  const pickedIndex = levels.findIndex((row) => row._id === pickedLevelId);
  const index = pickedIndex === -1 ? levels.length - 1 : pickedIndex;
  const row = levels[index];
  const selected = row
    ? {
        row,
        level: row.state.position,
        isOwnChange: isOwnCharacterSheetOperation(
          controller.classes.lastOperationId,
        ),
      }
    : null;
  const sheet = controller.sheet;
  if (!sheet) return null;
  const options = performanceOptions(controller.catalogSnapshot);
  const matches = (skill: Skill) =>
    skill.name.toLowerCase().includes(query.trim().toLowerCase()) &&
    (filter === 'all' ||
      (filter === 'class'
        ? skill.classSkill
        : filter === 'trained'
          ? skill.ranks > 0
          : Boolean(row?.ranksFor(skill.key))));
  return (
    <Block
      anchor="sheet-skills"
      title="Skills"
      aside={
        <p className="text-muted-foreground font-mono text-xs">
          Ranks use permanent Intelligence at every level.
        </p>
      }
    >
      <MaintenanceReasonScope id={reasonId}>
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Input
              type="search"
              aria-label="Find a skill"
              placeholder="Find a skill"
              className="h-11 min-w-0 flex-1 text-base"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter')
                  table.current
                    ?.querySelector<HTMLInputElement>('tr:not([hidden]) input')
                    ?.focus();
              }}
            />
            <select
              aria-label="Filter skills"
              className="bg-background h-11 max-w-[48%] border px-1 text-sm"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            >
              <option value="all">All skills</option>
              <option value="class">Class skills</option>
              <option value="trained">Trained</option>
              <option value="level">This level</option>
            </select>
          </div>
          <div className="bg-card sticky top-[var(--sheet-top,0px)] z-10 py-1 [@media(max-height:500px)]:static">
            <RankAllocation
              levels={levels}
              selected={selected}
              onSelect={(id) => {
                setPickedLevelId(id);
                try {
                  sessionStorage.setItem(preference, id);
                } catch {
                  /* Optional tab preference. */
                }
              }}
              reasonId={reasonId}
            />
          </div>
          {selected && (
            <InlineWarnings
              warnings={selected.row.warnings.filter(
                (warning) => warning.check !== 'skillRanksUnspent',
              )}
              controller={controller.warnings}
            />
          )}
          {!skills.some(matches) && (
            <p role="status" className="text-sm">
              No matching skills.{' '}
              <button
                className="min-h-11 underline"
                type="button"
                onClick={() => resetFilters()}
              >
                Show all skills
              </button>
            </p>
          )}
          <div
            ref={table}
            data-skills-table
            className="[&_input]:scroll-mt-24 [@media(max-height:500px)]:[&_input]:scroll-mt-0"
          >
            <table
              role="table"
              aria-label="Skills"
              className="w-full border-collapse text-sm max-sm:block max-sm:[&_tbody]:block"
            >
              <thead role="rowgroup" className="max-sm:sr-only">
                <tr role="row" className="border-foreground/20 border-b">
                  <th role="columnheader" className={tableHeadingClass}>
                    Skill
                  </th>
                  <th
                    role="columnheader"
                    className={cn(tableHeadingClass, 'text-center')}
                  >
                    Total
                  </th>
                  <th
                    role="columnheader"
                    className={cn(tableHeadingClass, 'text-center')}
                  >
                    Ranks
                  </th>
                  {selected ? (
                    <th
                      role="columnheader"
                      className={cn(tableHeadingClass, 'text-center')}
                    >
                      At level {selected.level}
                    </th>
                  ) : null}
                  <th
                    role="columnheader"
                    className={cn(tableHeadingClass, 'text-center')}
                  >
                    Ability
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {skills.map((skill) => (
                  <SkillRow
                    key={skill.key}
                    hidden={!matches(skill)}
                    skill={skill}
                    statistic={sheet.calculated.breakdowns[skill.key]}
                    types={options.get(skill.key)}
                    performance={sheet.calculated.breakdowns['skill.prf']}
                    selected={selected}
                    saveRank={saveRank}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </MaintenanceReasonScope>
    </Block>
  );
}
