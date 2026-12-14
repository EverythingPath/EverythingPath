'use client';
import { ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CharacterSheetOrigin } from '~/lib/campaign-routes';
import { formatCharacterKind } from '~/lib/character-kind';
import { AbilityChanges } from './ability-changes';
import { AttackRoutines } from './attack-routines';
import { BaseScoresEditor } from './base-scores-editor';
import { BreakdownResolverProvider } from './breakdown-resolver';
import { BuildOutControl } from './build-out-control';
import { CharacterCompanions } from './character-companions';
import type { CharacterScope } from './character-scope';
import { CharacterSheetCatalog } from './character-sheet-catalog';
import { CharacterSheetArchetypes } from './character-sheet-archetypes';
import { CharacterSheetEntries } from './character-sheet-entries';
import { CharacterSheetFamiliar } from './character-sheet-familiar';
import { CharacterSheetFrame, type BackLink } from './character-sheet-frame';
import { CharacterSheetGrants } from './character-sheet-grants';
import { CharacterSheetRaces } from './character-sheet-races';
import { CharacterSheetSelections } from './character-sheet-selections';
import { ClassLevels } from './class-levels';
import { DefensesBlock } from './defenses-block';
import { Equipment } from './equipment';
import { FavoredClassesEditor } from './favored-classes-editor';
import { OffenseBlock } from './offense-block';
import { SheetOppositionSchools } from './opposition-schools-editor';
import { PersonalAdjustments } from './personal-adjustments';
import { PoolPickChoices } from './pool-pick-choices';
import { Proficiencies } from './proficiencies';
import { CreationSettingsEditor } from './creation-settings-editor';
import { SelectionOrderProvider } from './selection-order-context';
import { RevealEntryRowProvider } from './reveal-entry-row';
import { SheetCatalogProvider } from './sheet-catalog-context';
import { Block, chip, fieldLabel, RemoteNotice } from './sheet-parts';
import { SheetFinder } from './sheet-finder';
import { useBreakpoint } from '../use-breakpoint';
import { SheetSummary } from './sheet-summary';
import { buildSelectedSituations } from './situation-copy';
import { SituationPicker } from './situation-picker';
import { DailyTracking } from './daily-tracking';
import { Skills } from './skills';
import { SpellcastingBlock } from './spellcasting-block';
import { useCatalogChoices } from './use-catalog-choices';
import type { useCharacterSheet } from './use-character-sheet';
import { useSituationSelection } from './use-situation-selection';
import {
  describeSheetUnresolved,
  describeIncompleteHp,
  findArchetypeSection,
  listGrantBlockSections,
  listSelectionSections,
  listUnplacedSelections,
} from './character-sheet-view-helpers';

type Controller = ReturnType<typeof useCharacterSheet>;
type ReadySheet = NonNullable<Controller['sheet']>;

function hasIdentityWarning(sheet: ReadySheet) {
  const sources = new Set([
    sheet.calculated.racial.raceEntryId,
    ...sheet.races.rows.map((row) => row.rowId),
  ]);
  return sheet.warnings.some(
    ({ target, accepted }) =>
      !accepted &&
      (target.kind === 'favoredClasses' ||
        ((target.kind === 'entry' || target.kind === 'modifier') &&
          sources.has(target.entryId))),
  );
}

function identitySummary(sheet: ReadySheet) {
  const { races, classChoices, favoredClassIds } = sheet;
  const race = races.raceOptions.find(
    (option) => option.catalogEntryId === races.selectedRaceId,
  );
  const favored = classChoices.filter((option) =>
    favoredClassIds.includes(option._id),
  );
  const suffix = race ? ` (${race.name})` : null;
  const traits = races.rows
    .filter((row) => row.counting)
    .map((row) => {
      return suffix && row.name.endsWith(suffix)
        ? row.name.slice(0, -suffix.length)
        : row.name;
    });
  return {
    race: race?.name ?? (races.selectedRaceId ? 'Unavailable' : 'Choose'),
    favored:
      favored.map((option) => option.name).join(', ') ||
      (favoredClassIds.length ? 'Unavailable' : 'Choose'),
    traits: traits.join(' · '),
  };
}

// A new sheet opens on the race picker. Choosing a race keeps the editor
// open for follow-up choices. Closing it keeps any drafts mounted.
function CharacterBlock({
  sheet,
  controller,
}: {
  sheet: ReadySheet;
  controller: Controller;
}) {
  const [initiallyOpen] = useState(
    !sheet.races.selectedRaceId &&
      !sheet.calculated.companionProgression &&
      !sheet.calculated.familiar &&
      !isAssociated(controller),
  );
  const { buildOut } = controller;
  const { race, favored, traits } = identitySummary(sheet);
  return (
    <Block
      title="Character"
      anchor="sheet-identity"
      className="group/character"
      aside={
        buildOut.available ? <BuildOutControl buildOut={buildOut} /> : null
      }
    >
      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm wrap-anywhere">
        <div>
          <dt className={fieldLabel}>Kind</dt>
          <dd>{formatCharacterKind(sheet.character.kind)}</dd>
        </div>
        <div className="group-has-[>details[open]]/character:hidden">
          <dt className={fieldLabel}>Race</dt>
          <dd>{race}</dd>
        </div>
        <div className="group-has-[>details[open]]/character:hidden">
          <dt className={fieldLabel}>Favored class</dt>
          <dd>{favored}</dd>
        </div>
        {sheet.character.description.trim() && (
          <div className="min-w-0">
            <dt className={fieldLabel}>Notes</dt>
            <dd>{sheet.character.description.trim()}</dd>
          </div>
        )}
      </dl>
      {traits ? (
        <p className="text-muted-foreground mt-1 text-xs wrap-anywhere group-has-[>details[open]]/character:hidden">
          {traits}
        </p>
      ) : null}
      <details className="group/identity" open={initiallyOpen}>
        <summary className="text-muted-foreground hover:text-foreground flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-1 font-mono text-sm md:min-h-7">
          <ChevronRight
            aria-hidden
            className="size-4 shrink-0 group-open/identity:rotate-90"
          />
          Race, racial traits &amp; favored class
          {hasIdentityWarning(sheet) ? (
            <span className="text-amber-300 group-open/identity:hidden">
              Review warnings
            </span>
          ) : null}
          {controller.races.hasRemoteChange ? (
            <span className="text-xs text-sky-300 group-open/identity:hidden">
              Updated by another player
            </span>
          ) : null}
        </summary>
        <div className="mt-2 space-y-2">
          <FavoredClassesEditor
            classChoices={sheet.classChoices}
            favoredClassIds={sheet.favoredClassIds}
            warnings={sheet.warnings}
            warningController={controller.warnings}
            save={controller.saveFavoredClasses}
          />
          <CharacterSheetRaces
            races={sheet.races}
            statistics={sheet.raceStatistics}
            raceNames={sheet.raceNames}
            calculated={sheet.calculated}
            actions={controller.races}
            grants={controller.grants}
            warnings={sheet.warnings}
            warningController={controller.warnings}
          />
        </div>
      </details>
    </Block>
  );
}

// Where the Character belongs. The sheet read carries no campaign name, so a
// campaign sheet opened without one states the fact instead of a stand-in.
function CampaignMembership({
  isPrivate,
  campaignName,
}: {
  isPrivate: boolean;
  campaignName?: string;
}) {
  if (isPrivate)
    return (
      <>
        <span>No campaign</span>
        <span className="text-muted-foreground text-xs">
          Only you can see this character.
        </span>
      </>
    );
  if (campaignName)
    return <span className="[overflow-wrap:anywhere]">{campaignName}</span>;
  return (
    <span className="text-muted-foreground text-xs">
      Shared with a campaign.
    </span>
  );
}

// The campaign row under the summary (approved variant B's membership
// strip): where the Character belongs on the left, its one lifecycle action
// on the right. It scrolls with the body.
function CampaignRow({
  character,
  campaignName,
  action,
}: {
  character: ReadySheet['character'];
  campaignName?: string;
  action: ReactNode;
}) {
  const wide = useBreakpoint('wide');
  return (
    <div
      data-sheet-campaign
      className="bg-sidebar/60 border-foreground/15 mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border px-3 py-2 text-sm"
    >
      <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className={fieldLabel}>Campaign</span>
        <CampaignMembership
          isPrivate={!character.campaignId}
          campaignName={campaignName}
        />
        {character.isActive ? null : <span className={chip}>Archived</span>}
      </p>
      {wide ? (
        action
      ) : (
        <details className="w-full">
          <summary className="flex min-h-11 cursor-pointer items-center underline underline-offset-4">
            Manage character
          </summary>
          {action}
        </details>
      )}
    </div>
  );
}

/**
 * The living sheet (approved variant B, #208): the pinned summary row, the
 * campaign row that scrolls with the body, the Situation picker whose
 * choices show alternate totals beside the numbers they change. Identity,
 * tracking, spellcasting and levels span the sheet above the two columns.
 * Each calculation warning sits by its
 * subject (unresolved HP under the Class Levels it is summed from, a
 * formula under its Modifier); only another player's acceptances are
 * announced for the sheet. A familiar's numbers that need its base creature
 * or its associated Character read Unresolved, never a partial sum.
 */
export function CharacterSheetView({
  scope,
  sheet,
  controller,
  back,
  campaignName,
  origin,
  lifecycle,
}: {
  /** The route's scope, carried by the catalog's reads and writes. */
  scope: CharacterScope;
  sheet: ReadySheet;
  controller: Controller;
  back: BackLink;
  campaignName?: string;
  /** Where the sheet was opened from; its Spells page keeps the same Back. */
  origin?: CharacterSheetOrigin;
  /** The Character's archive or delete control, bound to the route scope. */
  lifecycle: ReactNode;
}) {
  useEffect(() => {
    if (['#sheet-spells', '#sheet-companions'].includes(location.hash)) {
      const target = document.getElementById(location.hash.slice(1));
      target?.focus({ preventScroll: true });
      target?.scrollIntoView();
    }
  }, []);
  const resetSkillFilters = useRef<() => void>(null);
  const situations = useSituationSelection({
    groups: controller.situations,
    scopeKey: sheet.character._id,
  });
  const associated = isAssociated(controller);
  const companions = (
    <CharacterCompanions
      controller={controller.companions}
      warningController={controller.warnings}
      characterId={sheet.character._id}
      createNaturalAttack={controller.attacks.createNaturalAttack}
    />
  );
  const preview = buildSelectedSituations({
    groups: controller.situations,
    selection: situations,
    findPrerequisiteName: controller.findPrerequisiteName,
  });
  const conditions = sheet.sheetEntries.filter(
    (r) => r.active && r.detail.kind === 'condition',
  );
  // The next level's class panel, which asks for the classes on a sheet
  // with no level.
  const [isClassPanelOpen, setIsClassPanelOpen] = useState(false);
  // One class question for the sheet, handed to Class Levels and the
  // Archetypes: while a level shows, or while that panel is open.
  const classChoices = useCatalogChoices({
    scope,
    snapshot: controller.catalogSnapshot,
    request: { kind: 'byKind', definitionKind: 'class' },
    isOpen: sheet.levels.length > 0 || isClassPanelOpen,
  });
  return (
    <CharacterSheetFrame back={back}>
      <SheetCatalogProvider scope={scope} snapshot={controller.catalogSnapshot}>
        <RevealEntryRowProvider>
          <BreakdownResolverProvider
            previewSituation={controller.previewSituation}
            adjustments={sheet.adjustments}
            spellcastings={sheet.calculated.spellcastings}
            unresolved={describeSheetUnresolved(sheet, controller.familiar)}
            findPrerequisiteName={controller.findPrerequisiteName}
            selected={preview}
            entryNotes={sheet.calculated.entryNotes}
          >
            <SelectionOrderProvider
              controls={controller.selections}
              view={sheet.selections}
            >
              <SheetSummary
                navigation={
                  <nav
                    aria-label="Sheet sections"
                    className="order-last flex flex-wrap items-center justify-between gap-x-1 font-mono text-sm md:max-lg:basis-full md:max-lg:justify-start md:max-lg:gap-x-5 lg:order-none lg:gap-x-2"
                  >
                    {[
                      'Spells',
                      'Levels',
                      'Scores',
                      'Gear',
                      'Attacks',
                      'Skills',
                    ].map((label) => (
                      <a
                        className="text-muted-foreground hover:text-foreground inline-flex min-h-11 items-center underline decoration-dotted underline-offset-4 md:min-h-8"
                        key={label}
                        href={'#sheet-' + label.toLowerCase()}
                      >
                        {label}
                      </a>
                    ))}
                  </nav>
                }
                name={sheet.character.name}
                calculated={sheet.calculated}
                incompleteHpReason={describeIncompleteHp(sheet)}
              />
              {sheetTools({
                situations,
                preview: preview.text,
                conditions,
                resetSkillFilters: () => resetSkillFilters.current?.(),
              })}
              <CampaignRow
                character={sheet.character}
                campaignName={campaignName}
                action={lifecycle}
              />
              <RemoteNotice
                isShown={controller.warnings.hasRemoteChange}
                message="Warnings updated by another player."
                subject="warnings"
                onDismiss={controller.warnings.dismissRemoteChange}
              />
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                {controller.familiar.isAvailable ||
                (controller.familiar.isLoading && sheet.calculated.familiar) ? (
                  <div className="min-w-0 lg:col-span-12">
                    <CharacterSheetFamiliar controller={controller.familiar} />
                  </div>
                ) : null}
                {associated && (
                  <div className="min-w-0 lg:col-span-12">{companions}</div>
                )}
                {!associated && setupLinks(sheet)}
                <div className="min-w-0 lg:col-span-12">
                  <CharacterBlock
                    key={sheet.character._id}
                    sheet={sheet}
                    controller={controller}
                  />
                </div>
                <div className="min-w-0 space-y-2 lg:col-span-12">
                  <DailyTracking
                    key={sheet.character._id}
                    controller={controller}
                  />
                  <SpellcastingBlock
                    characterName={sheet.character.name}
                    spellcastings={sheet.calculated.spellcastings}
                    unresolved={sheet.calculated.spellcastingUnresolved}
                    spells={{
                      characterId: sheet.character._id,
                      origin,
                      collections: sheet.calculated.spellCollections,
                      warnings: sheet.warnings,
                      warningController: controller.warnings,
                      writes: controller.spells,
                    }}
                  />
                  <SituationPicker
                    groups={controller.situations}
                    selection={situations}
                    findPrerequisiteName={controller.findPrerequisiteName}
                  />
                </div>
                <div className="min-w-0 lg:col-span-12">
                  <ClassLevels
                    scope={scope}
                    snapshot={controller.catalogSnapshot}
                    classChoices={classChoices}
                    onClassPanelOpenChange={setIsClassPanelOpen}
                    rows={sheet.levels}
                    metadata={sheet.calculated.classLevels}
                    classes={controller.classes}
                    unplacedSelections={listUnplacedSelections(sheet)}
                    warnings={sheet.warnings}
                    advisory={sheet.warning}
                    showMissingChoices={sheet.showMissingChoices}
                    warningController={controller.warnings}
                    levels={controller.levels}
                    saveHitPoints={controller.saveHitPoints}
                    saveClassLevel={controller.saveClassLevel}
                  />
                </div>
                <div className="min-w-0 lg:col-span-12">
                  <CharacterSheetArchetypes
                    scope={scope}
                    snapshot={controller.catalogSnapshot}
                    classChoices={classChoices}
                    archetypes={controller.archetypes}
                    section={findArchetypeSection(sheet.grants)}
                    featureNames={sheet.classFeatureNames}
                    spellNames={sheet.spellNames}
                    grants={controller.grants}
                    warnings={sheet.warnings}
                    warningController={controller.warnings}
                  />
                </div>
                <div className="min-w-0 space-y-3 lg:col-span-5">
                  <BaseScoresEditor
                    scores={sheet.baseScores}
                    abilities={sheet.calculated.abilities}
                    creationSettings={sheet.calculated.creationSettings}
                    pointBuy={sheet.calculated.pointBuy}
                    warnings={sheet.warnings}
                    warningController={controller.warnings}
                    breakdowns={sheet.calculated.breakdowns}
                    modifierBreakdowns={
                      sheet.calculated.abilityModifierBreakdowns
                    }
                    permanent={sheet.permanentCalculated.abilities}
                    save={controller.saveBaseScores}
                  />
                  <DefensesBlock
                    statistics={sheet.calculated.derivedStatistics}
                    resistances={{
                      damageReduction: sheet.calculated.damageReduction,
                      spellResistance:
                        sheet.calculated.spellResistanceStatistic,
                    }}
                  />
                  <Equipment
                    equipment={controller.equipment}
                    spellEffects={sheet.calculated.spellEffects}
                    attacks={controller.attacks}
                    catalogEntries={controller.catalogSnapshot?.catalogEntries}
                    warnings={sheet.warnings}
                    warningController={controller.warnings}
                  />
                  <OffenseBlock
                    statistics={sheet.calculated.derivedStatistics}
                  />
                  <AttackRoutines
                    attacks={controller.attacks}
                    spellEffects={sheet.calculated.spellEffects}
                    warnings={sheet.warnings}
                    warningController={controller.warnings}
                    itemParts={sheet.calculated.itemParts}
                    catalogEntries={controller.catalogSnapshot?.catalogEntries}
                  />
                  <Proficiencies proficiencies={controller.proficiencies} />
                  <AbilityChanges
                    rows={sheet.abilityChanges}
                    actions={controller.abilityChanges}
                  />
                  {!associated && companions}
                  <CharacterSheetCatalog />
                  <CreationSettingsEditor
                    settings={sheet.calculated.creationSettings}
                    save={controller.saveCreationSettings}
                  />
                </div>
                <div className="flex min-w-0 flex-col gap-3 lg:col-span-7">
                  <Skills
                    controller={controller}
                    resetFiltersRef={resetSkillFilters}
                  />
                  <CharacterSheetSelections
                    key={sheet.character._id}
                    scope={scope}
                    snapshot={controller.catalogSnapshot}
                    view={sheet.selections}
                    controls={controller.selections}
                    warnings={controller.warnings}
                    grantSections={listSelectionSections(sheet.grants)}
                    grants={controller.grants}
                    sheetWarnings={sheet.warnings}
                  />
                  <PersonalAdjustments
                    rows={sheet.adjustments}
                    actions={controller.adjustments}
                    warnings={sheet.warnings}
                    warningController={controller.warnings}
                  />
                  <CharacterSheetEntries
                    rows={sheet.sheetEntries}
                    conditionEffects={sheet.calculated.conditionEffects}
                    actions={controller.sheetEntries}
                    warnings={sheet.warnings}
                    warningController={controller.warnings}
                  />
                  <CharacterSheetGrants
                    sections={listGrantBlockSections(sheet.grants)}
                    actions={controller.grants}
                    equipmentRowIds={
                      new Set(
                        controller.equipment.rows.map((row) => row.entryId),
                      )
                    }
                    renderExtra={(row) => {
                      const poolPicks = controller.poolPicks.featureFor(
                        row.rowId,
                      );
                      return (
                        <>
                          <SheetOppositionSchools
                            row={row}
                            choices={controller.spellcastingChoices}
                            warningController={controller.warnings}
                          />
                          {poolPicks ? (
                            <PoolPickChoices
                              feature={poolPicks}
                              writes={controller.poolPicks}
                              className="mt-1"
                            />
                          ) : null}
                        </>
                      );
                    }}
                    warnings={sheet.warnings}
                    warningController={controller.warnings}
                  />
                </div>
              </div>
            </SelectionOrderProvider>
          </BreakdownResolverProvider>
        </RevealEntryRowProvider>
      </SheetCatalogProvider>
    </CharacterSheetFrame>
  );
}

function setupLinks(sheet: ReadySheet) {
  const hasClass = sheet.levels.some((row) => row.state.classEntryId);
  if (hasClass && sheet.races.selectedRaceId) return null;
  return (
    <nav
      aria-label="Character setup"
      className="flex flex-wrap items-center gap-x-4 border px-3 text-sm lg:col-span-12"
    >
      <strong>Start here</strong>
      <a
        className="py-3 text-sky-300 underline underline-offset-4"
        href="#sheet-levels"
      >
        {hasClass ? 'Class levels' : 'Choose class'}
      </a>
      <a
        className="py-3 text-sky-300 underline underline-offset-4"
        href="#sheet-identity"
      >
        Race &amp; favored class
      </a>
      <a
        className="py-3 text-sky-300 underline underline-offset-4"
        href="#sheet-creation"
      >
        Rolled or point buy
      </a>
      <a
        className="py-3 text-sky-300 underline underline-offset-4"
        href="#sheet-scores"
      >
        Enter scores
      </a>
    </nav>
  );
}
function sheetTools({
  situations,
  preview,
  conditions,
  resetSkillFilters,
}: {
  situations: ReturnType<typeof useSituationSelection>;
  preview: string;
  conditions: ReadySheet['sheetEntries'];
  resetSkillFilters: () => void;
}) {
  return (
    <>
      <div
        data-sheet-tools
        className="bg-background sticky top-[var(--sheet-bar)] z-20 mb-2 flex flex-wrap items-center gap-x-3 border-b font-mono text-sm"
      >
        <SheetFinder resetSkillFilters={resetSkillFilters} />
        <a
          className="inline-flex min-h-11 items-center underline underline-offset-4"
          href="#sheet-tracking"
        >
          Tracking
        </a>
        <a
          className="inline-flex min-h-11 items-center underline underline-offset-4"
          href="#sheet-entries"
        >
          Conditions
        </a>
        {situations.selectedKeys.length > 0 && (
          <button
            type="button"
            className="min-h-11 max-w-full truncate text-sky-300"
            title={preview}
            onClick={situations.clear}
          >
            Clear preview · {preview}
          </button>
        )}
      </div>
      {conditions.length > 0 && (
        <a
          href="#sheet-entries"
          className="block py-2 text-sm wrap-anywhere text-amber-300 underline underline-offset-4"
        >
          Active conditions · {conditions.map((r) => r.name).join(', ')}
        </a>
      )}
    </>
  );
}

function isAssociated(controller: Controller) {
  return controller.companions.rows?.some(
    (row) => row.role === 'associated' && row.status === 'active',
  );
}
