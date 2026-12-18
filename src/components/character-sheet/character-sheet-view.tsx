'use client';
import { ChevronRight } from 'lucide-react';
import { SheetActions } from './sheet-actions';
import { SheetTools } from './sheet-tools';
import { SheetEffects } from './sheet-effects';
import { useRef, useState, type ReactNode } from 'react';
import type { CharacterSheetOrigin } from '~/lib/campaign-routes';
import { SheetDetails } from './sheet-details';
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
import { Area, openChoices, useSheetAreas } from './sheet-areas';
import styles from './sheet-summary.module.css';
import { formatCharacterKind } from '~/lib/character-kind';
import { SheetSummary } from './sheet-summary';
import { buildSelectedSituations } from './situation-copy';
import { DailyTracking, tracking } from './daily-tracking';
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
          <div className="min-w-0 basis-full">
            <dt className={fieldLabel}>Notes</dt>
            <dd className="whitespace-pre-wrap">
              {sheet.character.description}
            </dd>
          </div>
        )}
      </dl>
      {traits ? (
        <p className="text-muted-foreground mt-1 text-xs wrap-anywhere group-has-[>details[open]]/character:hidden">
          {traits}
        </p>
      ) : null}
      <details
        data-find="Race, racial traits and favored class"
        className="group/identity"
        open={initiallyOpen}
      >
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
function CampaignRow({
  character,
  campaignName,
  action,
}: {
  character: ReadySheet['character'];
  campaignName?: string;
  action: ReactNode;
}) {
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
      {action}
    </div>
  );
}

export function CharacterSheetView({
  scope,
  sheet,
  controller,
  back,
  campaignName,
  origin,
  lifecycle,
  showMoveOnOpen,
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
  showMoveOnOpen: boolean;
}) {
  const resetSkillFilters = useRef<(levelId?: string) => void>(null);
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
  const [trackingExpanded, setTrackingExpanded] = useState(true);
  const { hasSpells, liveTracking, classes, catalogEntries, hasFamiliar } =
    sheetSummary(sheet, controller);
  const areas = useSheetAreas(
    initialArea(classes, associated),
    hasSpells,
    showMoveOnOpen,
  );
  const { active, jump, choose, navigation, back: backToArea } = areas;
  const choices = openChoices(sheet, Boolean(associated));
  const activeEffects = [
    ...conditions.map((c) => c.name),
    ...(situations.selectedKeys.length ? [preview.text] : []),
  ].join(' · ');
  return (
    <CharacterSheetFrame>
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
              <div className={styles.sheet}>
                <SheetSummary
                  back={back}
                  name={sheet.character.name}
                  classes={classes}
                  calculated={sheet.calculated}
                  incompleteHpReason={describeIncompleteHp(sheet)}
                  onEdit={(ability) =>
                    jump({
                      id: 'sheet-scores',
                      field: '[data-score="' + ability + '"]',
                    })
                  }
                  actions={
                    <SheetActions
                      associated={associated}
                      sheet={sheet}
                      controller={controller}
                      areas={areas}
                      canRest={liveTracking?.canRest}
                      showTracking={() => setTrackingExpanded(true)}
                      resetSkillFilters={() => resetSkillFilters.current?.()}
                    />
                  }
                  tools={
                    <SheetTools
                      areas={areas}
                      choices={choices}
                      selectSkillLevel={(id) => resetSkillFilters.current?.(id)}
                      activeEffects={activeEffects}
                    />
                  }
                  navigation={navigation}
                />
                <div className="min-w-0">
                  {backToArea}
                  <RemoteNotice
                    isShown={controller.warnings.hasRemoteChange}
                    message="Warnings updated by another player."
                    subject="warnings"
                    onDismiss={controller.warnings.dismissRemoteChange}
                  />
                  <Area name="Character" active={active}>
                    {hasFamiliar ? (
                      <div className="min-w-0 lg:col-span-12">
                        <CharacterSheetFamiliar
                          controller={controller.familiar}
                        />
                      </div>
                    ) : null}
                    {associated && (
                      <div className="min-w-0 lg:col-span-12">{companions}</div>
                    )}
                    <div className="grid gap-3 lg:grid-cols-2">
                      <div className="min-w-0 space-y-3">
                        <CharacterBlock
                          key={sheet.character._id}
                          sheet={sheet}
                          controller={controller}
                        />
                      </div>
                      <div className="min-w-0 space-y-3">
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
                      </div>
                    </div>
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
                  </Area>
                  <Area name="Combat" active={active}>
                    <div className="grid gap-3 lg:grid-cols-2">
                      <div className="min-w-0 space-y-3">
                        <AttackRoutines
                          attacks={controller.attacks}
                          spellEffects={sheet.calculated.spellEffects}
                          warnings={sheet.warnings}
                          warningController={controller.warnings}
                          itemParts={sheet.calculated.itemParts}
                          catalogEntries={catalogEntries}
                        />
                        <OffenseBlock
                          statistics={sheet.calculated.derivedStatistics}
                        />
                      </div>
                      <div className="min-w-0 space-y-3">
                        <DefensesBlock
                          statistics={sheet.calculated.derivedStatistics}
                          resistances={{
                            damageReduction: sheet.calculated.damageReduction,
                            spellResistance:
                              sheet.calculated.spellResistanceStatistic,
                          }}
                        />
                        <SheetEffects
                          controller={controller}
                          situations={situations}
                          activeEffects={activeEffects}
                          jump={jump}
                        />
                        <AbilityChanges
                          rows={sheet.abilityChanges}
                          actions={controller.abilityChanges}
                        />
                      </div>
                    </div>
                  </Area>
                  <Area name="Skills" active={active}>
                    <Skills
                      controller={controller}
                      resetFiltersRef={resetSkillFilters}
                    />
                  </Area>
                  {hasSpells && (
                    <Area name="Spells" active={active}>
                      <button
                        type="button"
                        className="min-h-10 text-sky-300 underline"
                        onClick={() => choose('Resources')}
                      >
                        {sheet.calculated.spellcastings.some(
                          (casting) => casting.type !== 'spontaneous',
                        )
                          ? 'Prepare and track spells'
                          : 'Track spell slots'}
                      </button>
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
                    </Area>
                  )}
                  <Area name="Equipment" active={active}>
                    <Equipment
                      equipment={controller.equipment}
                      spellEffects={sheet.calculated.spellEffects}
                      attacks={controller.attacks}
                      catalogEntries={catalogEntries}
                      warnings={sheet.warnings}
                      warningController={controller.warnings}
                    />
                  </Area>
                  <Area name="Features" active={active}>
                    <div className="grid gap-3 lg:grid-cols-2">
                      <div className="min-w-0 space-y-3">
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
                        <Proficiencies
                          proficiencies={controller.proficiencies}
                        />
                      </div>
                      <div className="min-w-0 space-y-3">
                        <CharacterSheetGrants
                          sections={listGrantBlockSections(sheet.grants)}
                          actions={controller.grants}
                          equipmentRowIds={
                            new Set(
                              controller.equipment.rows.map(
                                (row) => row.entryId,
                              ),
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
                    {!associated && companions}
                  </Area>
                  <Area name="Resources" active={active}>
                    {liveTracking && (
                      <DailyTracking
                        key={sheet.character._id}
                        controller={controller}
                        live={liveTracking}
                        expanded={trackingExpanded}
                        setExpanded={setTrackingExpanded}
                      />
                    )}
                  </Area>
                  <Area name="Settings" active={active}>
                    <CreationSettingsEditor
                      settings={sheet.calculated.creationSettings}
                      save={controller.saveCreationSettings}
                    />
                  </Area>
                  <Area name="Custom" active={active}>
                    <div className="grid gap-3 lg:grid-cols-2">
                      <div className="min-w-0 space-y-3">
                        <CharacterSheetCatalog />
                        <PersonalAdjustments
                          rows={sheet.adjustments}
                          actions={controller.adjustments}
                          warnings={sheet.warnings}
                          warningController={controller.warnings}
                        />
                      </div>
                      <div className="min-w-0 space-y-3">
                        <CharacterSheetEntries
                          rows={sheet.sheetEntries}
                          conditionEffects={sheet.calculated.conditionEffects}
                          actions={controller.sheetEntries}
                          warnings={sheet.warnings}
                          warningController={controller.warnings}
                        />
                      </div>
                    </div>
                  </Area>
                  <Area name="Management" active={active}>
                    <SheetDetails
                      key={sheet.character._id}
                      saved={{
                        name: sheet.character.name,
                        kind: sheet.character.kind,
                        description: sheet.character.description,
                      }}
                      save={controller.saveDetails}
                    />
                    <div
                      id="sheet-membership"
                      data-find="Campaign & ownership · Archive"
                    >
                      <CampaignRow
                        character={sheet.character}
                        campaignName={campaignName}
                        action={lifecycle}
                      />
                    </div>
                  </Area>
                </div>
              </div>
            </SelectionOrderProvider>
          </BreakdownResolverProvider>
        </RevealEntryRowProvider>
      </SheetCatalogProvider>
    </CharacterSheetFrame>
  );
}

function isAssociated(controller: Controller) {
  return controller.companions.rows?.some(
    (row) => row.role === 'associated' && row.status === 'active',
  );
}

function classLine(sheet: ReadySheet) {
  if (!sheet.levels.some((row) => row.state.classEntryId)) return undefined;
  const counts = new Map<string, number>();
  for (const level of sheet.levels)
    counts.set(level.className, (counts.get(level.className) ?? 0) + 1);

  return Array.from(counts, ([name, n]) => name + ' ' + n).join(' / ');
}
function sheetSummary(sheet: ReadySheet, controller: Controller) {
  const hasSpells =
    sheet.calculated.spellcastings.length > 0 ||
    sheet.calculated.spellCollections.spellsWithoutSpellcasting.length > 0;
  const liveTracking = controller.catalogSnapshot
    ? tracking(controller.catalogSnapshot)
    : null;
  const hasFamiliar =
    controller.familiar.isAvailable ||
    (controller.familiar.isLoading && sheet.calculated.familiar);
  return {
    hasSpells,
    liveTracking,
    hasFamiliar,
    classes: classLine(sheet),
    catalogEntries: controller.catalogSnapshot?.catalogEntries,
  };
}

function initialArea(
  classes: string | undefined,
  associated: boolean | undefined,
) {
  return classes || associated ? 'Combat' : 'Character';
}
