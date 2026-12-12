import { expect, test } from 'vitest';
import {
  describeRetiredChoice,
  retiredChoiceReason,
} from './retired-catalog-choices';

const fighter = {
  _id: 'fighter',
  ruleIdentity: 'fighter',
  detail: { kind: 'class' },
};
const rogue = {
  _id: 'rogue',
  ruleIdentity: 'rogue',
  detail: { kind: 'class' },
};
// A Fighter level; the sheet's own list holds the Rogue as retired.
const sheet = {
  entries: [{ kind: 'classLevel', state: { classEntryId: 'fighter' } }],
  catalogEntries: [fighter],
  catalogView: { heldDefinitionIds: ['rogue'] },
};

test('a loaded answer’s held IDs mark a choice retired in place of the sheet list’s', () => {
  expect(describeRetiredChoice(sheet, rogue)).toBe(retiredChoiceReason);
  expect(describeRetiredChoice(sheet, rogue, [])).toBeNull();
  expect(describeRetiredChoice(sheet, fighter, ['fighter'])).toBeNull();
  expect(
    describeRetiredChoice({ ...sheet, catalogView: undefined }, rogue, [
      'rogue',
    ]),
  ).toBe(retiredChoiceReason);
});
