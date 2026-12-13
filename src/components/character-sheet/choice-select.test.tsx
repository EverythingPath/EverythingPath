import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { ChoiceSelect } from './choice-select';

// pool-pick-screen: a dimmed choice dims its empty choice, as every caller
// has it, and its chosen value too only when the caller asks for that.

const options = [{ value: 'acid', label: 'Acid Jet' }];
const renderChoice = (props: {
  value: string;
  isDim?: boolean;
  isDimWhenFilled?: boolean;
}) =>
  render(
    <ChoiceSelect
      label="Exploit"
      options={options}
      emptyLabel="None"
      onValueChange={() => undefined}
      {...props}
    />,
  );
const choice = () => screen.getByRole('combobox', { name: 'Exploit' });

test('a dimmed choice dims its empty choice, and its chosen value only when asked to', () => {
  const { rerender } = renderChoice({ value: '', isDim: true });
  expect(choice()).toHaveClass('text-muted-foreground');

  rerender(
    <ChoiceSelect
      label="Exploit"
      value="acid"
      options={options}
      emptyLabel="None"
      isDim
      onValueChange={() => undefined}
    />,
  );
  expect(choice()).toHaveTextContent('Acid Jet');
  expect(choice()).not.toHaveClass('text-muted-foreground');

  rerender(
    <ChoiceSelect
      label="Exploit"
      value="acid"
      options={options}
      emptyLabel="None"
      isDim
      isDimWhenFilled
      onValueChange={() => undefined}
    />,
  );
  expect(choice()).toHaveClass('text-muted-foreground');

  rerender(
    <ChoiceSelect
      label="Exploit"
      value="acid"
      options={options}
      emptyLabel="None"
      isDimWhenFilled
      onValueChange={() => undefined}
    />,
  );
  expect(choice()).not.toHaveClass('text-muted-foreground');
});
