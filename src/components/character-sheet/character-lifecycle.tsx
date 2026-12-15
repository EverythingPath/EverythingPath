'use client';
import type { ReactNode } from 'react';
import type { CharacterSheetOrigin } from '~/lib/campaign-routes';
import { CharacterSheetSkeleton, type BackLink } from './character-sheet-frame';
import { CharacterSheetView } from './character-sheet-view';
import type { useCharacterSheet } from './use-character-sheet';
import { CharacterMoveControl } from './character-move-control';
import { isMoveUnfinished } from './character-move-state';
import { useCharacterMove } from './use-character-move';
import { useMoveOutcome } from './use-move-outcome';
import type { CharacterOwner } from '~/lib/character-ownership';
import type { Doc, Id } from '@convex/_generated/dataModel';
import { ArchiveControl } from './archive-control';
import { useCharacterOwnership } from './use-character-ownership';
import { CharacterOwnerControl } from './character-owner-control';
import type { CharacterScope } from './character-scope';
import { DeleteCharacterControl } from './delete-character-control';
import {
  useCharacterLifecycle,
  type Deletion,
} from './use-character-lifecycle';

/**
 * What a Character's campaign row offers: a campaign Character names its
 * owner, reassignable to any current member, and is archived or restored;
 * a private one is deleted. A private sheet is readable only by its owner,
 * so whoever sees it may delete it; the server still decides. The owner
 * control reads the persisted campaign, so an independent campaign sheet
 * offers it without a selected organization. The owner's Add, Move and
 * Leave campaign come first, once, in the page body.
 */
function CharacterLifecycle({
  character,
  membership,
  owner,
  organizationId,
  campaignId,
  ownershipAvailable,
  onDeletion,
}: Omit<CharacterScope, 'characterId'> & {
  character: Doc<'character'>;
  membership: ReactNode;
  owner: CharacterOwner | null;
  ownershipAvailable: boolean;
  onDeletion: (deletion: Deletion) => void;
}) {
  const lifecycle = useCharacterLifecycle({
    organizationId,
    campaignId,
    characterId: character._id,
    characterName: character.name,
    onDeletion,
  });
  const ownership = useCharacterOwnership(
    {
      characterId: character._id,
      campaignId: character.campaignId,
      organizationId,
    },
    owner,
    character.ownerLastOperationId,
    ownershipAvailable,
  );
  if (!character.campaignId)
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-2 md:gap-x-3">
        {membership}
        <DeleteCharacterControl name={character.name} lifecycle={lifecycle} />
      </div>
    );
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-2 md:gap-x-3">
      {membership}
      <CharacterOwnerControl
        characterName={character.name}
        ownership={ownership}
      />
      <ArchiveControl character={character} lifecycle={lifecycle} />
    </div>
  );
}

export function SheetWithMovement({
  organizationId,
  campaignId,
  characterId,
  back,
  campaignName,
  origin,
  onDeletion,
  controller,
}: CharacterScope<Id<'character'>> & {
  back: BackLink;
  campaignName?: string;
  origin?: CharacterSheetOrigin;
  onDeletion: (deletion: Deletion) => void;
  controller: ReturnType<typeof useCharacterSheet>;
}) {
  const movement = useCharacterMove({ characterId });
  const outcome = useMoveOutcome(movement);
  if (!controller.sheet) return <CharacterSheetSkeleton back={back} />;
  return (
    <CharacterSheetView
      scope={{ organizationId, campaignId, characterId }}
      sheet={controller.sheet}
      controller={controller}
      back={back}
      campaignName={campaignName}
      origin={origin}
      showMoveOnOpen={
        movement.isBusy ||
        isMoveUnfinished(movement.progress) ||
        outcome !== null
      }
      lifecycle={
        <CharacterLifecycle
          character={controller.sheet.character}
          membership={
            <CharacterMoveControl
              movement={movement}
              outcome={outcome}
              characterName={controller.sheet.character.name}
              campaignName={controller.sheet.campaign?.campaignName}
              isMilitiaOnly={
                controller.sheet.character.sheetMode === 'militiaOnly'
              }
            />
          }
          owner={controller.sheet.owner}
          ownershipAvailable={
            controller.sheet.campaign?.ownershipAvailable ?? false
          }
          organizationId={organizationId}
          campaignId={campaignId}
          onDeletion={onDeletion}
        />
      }
    />
  );
}
