import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { useSheetAreas } from './sheet-areas';
import { SheetTools } from './sheet-tools';

function Actions({ count }: { count: number }) {
  const areas = useSheetAreas('Character', true, false);
  const choices = Array.from({ length: count }, (_, i) => ({
    id: String(i),
    label: 'Choice ' + i,
  }));
  return (
    <>
      <SheetTools
        areas={areas}
        choices={choices}
        activeEffects=""
        selectSkillLevel={() => undefined}
      />
      {areas.navigation}
    </>
  );
}

test('the name follows the visible choice count, including the last choice', () => {
  const view = render(<Actions count={2} />);
  expect(
    screen.getByRole('button', { name: '2 open choices' }),
  ).toHaveTextContent('2 open');
  view.rerender(<Actions count={1} />);
  fireEvent.click(screen.getByRole('button', { name: '1 open choice' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Choice 0');
  view.rerender(<Actions count={0} />);
  expect(screen.getByText('0 open')).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('the equipment button includes both responsive labels', () => {
  render(<Actions count={0} />);
  expect(screen.getByRole('button', { name: /Gear/ })).toHaveAccessibleName(
    /Equipment/,
  );
});
