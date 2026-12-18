import { ChoiceSelect, type ChoiceOption } from './choice-select';
import { fieldLabel } from './sheet-parts';
export function Picker({
  label,
  value,
  options,
  disabled,
  change,
}: {
  label: string;
  value: string;
  options: readonly string[];
  disabled: boolean;
  change: (value: string) => void;
}) {
  const choices: ChoiceOption[] = options.map((item) => ({
    label: item,
    value: item,
  }));
  const stale = Boolean(value && !options.includes(value));
  if (stale)
    choices.unshift({ value, label: value + ' (unavailable)', disabled: true });
  return (
    <div className="min-w-0 space-y-1">
      <span className={fieldLabel}>{label}</span>
      <ChoiceSelect
        label={label}
        options={choices}
        value={value}
        emptyLabel="Choose…"
        disabled={disabled}
        isMissing={stale}
        onValueChange={change}
      />
    </div>
  );
}
