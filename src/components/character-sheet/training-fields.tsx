'use client';
import {
  abundantTactics,
  learnedGroups,
  tacticsChoice,
  trainingGroups,
  trainingLabel,
  trainingLevels,
  trainingOptions,
  trainingLevel,
  groupSlots,
} from '~/lib/character-sheet-training';
import { Picker } from './training-picker';
import type { CharacterSheetSnapshot } from './use-character-sheet';
import { fieldLabel } from './sheet-parts';

type Editor =
  | { kind: 'groups'; levels: number[]; taken: string[] }
  | { kind: 'tactics'; groups: string[]; feats: string[] };

export function trainingEditor(
  snapshot: CharacterSheetSnapshot | null | undefined,
  identity: string | undefined,
): Editor | undefined {
  if (!snapshot || !identity) return;
  const tier = trainingLevel(identity);
  if (!tier && identity !== abundantTactics) return;
  const catalog = new Map(
    snapshot.catalogEntries.map((row) => [String(row._id), row]),
  );
  const level = snapshot.calculated.classLevels.filter((row) => {
    const detail = row.classEntryId && catalog.get(row.classEntryId)?.detail;
    return (
      detail &&
      detail.kind === 'class' &&
      'tag' in detail &&
      detail.tag === 'fighter'
    );
  }).length;
  const available = snapshot.calculated.resolvedEntries.flatMap(
    ({ counting, entry }) => {
      if (!counting || !entry.active || !('catalogEntryId' in entry)) return [];
      const definition = catalog.get(entry.catalogEntryId);
      return definition ? [{ entry, catalog: definition }] : [];
    },
  );
  if (tier) {
    const others = available.flatMap(({ entry, catalog }) => {
      const other = trainingLevel(catalog.ruleIdentity);
      if (!other || other === tier || entry.kind !== 'classFeature') return [];
      return [...learnedGroups(entry.state.choice).values()];
    });
    const separate = available.some(
      ({ catalog }) => (trainingLevel(catalog.ruleIdentity) ?? 0) > 5,
    );
    return {
      kind: 'groups',
      levels: groupSlots(tier, level, separate),
      taken: others,
    };
  }
  const { groups, feats } = trainingOptions(available, level);
  return { kind: 'tactics', groups: [...groups.keys()], feats };
}

export function TrainingFields({
  editor,
  value,
  disabled,
  change,
}: {
  editor: Editor;
  value: string;
  disabled: boolean;
  change: (value: string) => void;
}) {
  if (editor.kind === 'groups') {
    const groups = learnedGroups(value);
    return (
      <fieldset className="min-w-0 space-y-2">
        <legend className={fieldLabel}>Weapon groups</legend>
        <p className="text-muted-foreground text-xs">
          Choose each group at the Fighter level when you learned it. Leave a
          level empty if you took advanced training instead.
        </p>
        {value && !groups.size && (
          <p className="text-sm wrap-anywhere">
            Saved choice “{value}” needs confirmation. Choose a group to replace
            it.
          </p>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          {editor.levels.map((level) => (
            <Picker
              key={level}
              label={'Fighter ' + level}
              value={groups.get(level) ?? ''}
              options={trainingGroups.filter(
                (group) =>
                  groups.get(level) === group ||
                  (!editor.taken.includes(group) &&
                    ![...groups.values()].includes(group)),
              )}
              disabled={disabled}
              change={(group) => {
                const updated = new Map(groups);
                if (group) updated.set(level, group);
                else updated.delete(level);
                change(
                  trainingLevels
                    .flatMap((tier) => {
                      const name = updated.get(tier);
                      return name ? [trainingLabel(tier, name)] : [];
                    })
                    .join('; '),
                );
              }}
            />
          ))}
        </div>
      </fieldset>
    );
  }
  const picked = tacticsChoice(value);
  function update(training: string, feat: string) {
    change(training || feat ? (training || '—') + ' · ' + (feat || '—') : '');
  }
  const group = picked.training === '—' ? '' : picked.training;
  const feat = picked.feat === '—' ? '' : picked.feat;
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className={fieldLabel}>Abundant Tactics</legend>
      <p className="text-muted-foreground text-xs">
        Choose a group you learned before taking Abundant Tactics. Extra uses
        apply only while wielding a weapon from that group.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Picker
          label="Associated group"
          options={editor.groups}
          value={group}
          disabled={disabled}
          change={(next) => update(next, feat)}
        />
        <Picker
          label="Combat feat"
          options={editor.feats}
          value={feat}
          disabled={disabled}
          change={(next) => update(group, next)}
        />
      </div>
      {!editor.groups.length && (
        <p className="text-sm">
          Record a group on Weapon Training from an earlier training level.
        </p>
      )}
      {!editor.feats.length && (
        <p className="text-sm">
          Add a limited-use combat feat to the sheet first.
        </p>
      )}
    </fieldset>
  );
}
