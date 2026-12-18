import { join } from 'node:path';
import { expect, type Locator, type Page } from '@playwright/test';
import { controlSheetWrites } from './support/character-sheet-transport';
import {
  openSheetArea,
  openSheetMenuItem,
  resolveCaseSheetPath,
} from './support/case-sheet';
import { test } from './support/fixtures';
import { loadRun, savePrivate } from './support/process';
import {
  expectBottomBarPinned,
  expectControlsReachable,
  expectNoHorizontalOverflow,
  expectReachable,
} from './support/responsive-shell';

// The living Character Sheet (#256): two members edit one Character's base
// scores and Class Levels at the same time on the fixture campaign.
// Every expectation is what each browser shows; the authorized read behind
// it is the same subscription both sheets render. Attack Routines are their
// own journey (character-attacks.spec.ts, #752).

// Keep one event history through both attempts, including the time
// between feedback and retry and the other player's subscription update.
async function watchRankFocus(rank: Locator) {
  const watch = await rank.evaluateHandle((field) => {
    const events: string[] = [];
    const record = (event: Event) => events.push(event.type);
    field.addEventListener('focus', record);
    field.addEventListener('blur', record);
    return (finish: boolean) => {
      if (finish) {
        field.removeEventListener('focus', record);
        field.removeEventListener('blur', record);
      }
      return {
        events,
        focused: document.activeElement === field,
        connected: field.isConnected,
      };
    };
  });
  return async (expected: string[], final = false) => {
    const result = await watch.evaluate(async (read, finish) => {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      return read(finish);
    }, final);
    if (final) await watch.dispose();
    expect(result).toEqual({
      events: expected,
      focused: expected.at(-1) === 'focus',
      connected: true,
    });
  };
}

const tablet = { width: 1024, height: 768 };
const phone = { width: 390, height: 844 };

function findSheet(page: Page) {
  return page.getByRole('main');
}
function findLevels(page: Page) {
  return findSheet(page).getByRole('region', {
    name: 'Class Levels',
    exact: true,
  });
}
function findLevel(page: Page, n: number) {
  return findLevels(page).getByRole('listitem', {
    name: `Level ${n}`,
    exact: true,
  });
}
function findHitPoints(page: Page, n: number) {
  return findLevel(page, n).getByRole('textbox', {
    name: `Hit points gained at level ${n}`,
    exact: true,
  });
}
function findDeleteQuestion(page: Page, n: number) {
  return findLevel(page, n).getByRole('group', {
    name: `Delete Unspecified (level ${n})?`,
    exact: true,
  });
}
function findScores(page: Page) {
  return findSheet(page).getByRole('region', {
    name: 'Ability scores',
    exact: true,
  });
}
function findScore(page: Page, name: string) {
  return findScores(page).getByRole('textbox', { name, exact: true });
}
function findSummary(page: Page) {
  return findSheet(page).locator('[data-sheet-summary]');
}
function findSummaryValue(page: Page, label: string) {
  return findSummary(page)
    .getByText(label, { exact: true })
    .locator('xpath=following-sibling::dd[1]');
}
async function saveScores(page: Page) {
  await findScores(page)
    .getByRole('button', { name: 'Save scores', exact: true })
    .click();
}
async function saveHp(page: Page, n: number) {
  await findLevel(page, n)
    .getByRole('button', { name: 'Save hit points', exact: true })
    .click();
}
async function expectScore(
  page: Page,
  name: string,
  value: string,
  modifier: string,
) {
  await expect(findScore(page, name)).toHaveValue(value);
  await expect(
    findScores(page).getByRole('button', {
      name: `${name} modifier ${modifier}, breakdown`,
      exact: true,
    }),
  ).toBeAttached();
}
async function readRowId(row: Locator) {
  return (await row.getAttribute('id'))!;
}
// The shell scrolls away. Sheet controls, stats and tabs stay in reach.
async function expectSummaryPinned(page: Page) {
  const summary = findSummary(page);
  const controls = summary.locator('[data-sheet-controls]');
  const sections = summary.getByRole('navigation', { name: 'Sheet sections' });
  for (const y of [0, 400, 100_000]) {
    await page.evaluate((to) => window.scrollTo(0, to), y);
    // Sticky positioning rounds the measured name height to CSS pixels.
    // Allow a fractional edge at the top and check its actual offset below.
    await expect(controls).toBeInViewport({ ratio: 0.99 });
    await expect(sections).toBeInViewport({ ratio: 1 });
    if (y === 0) {
      const header = (await page
        .locator('[data-shell-frame] > header')
        .boundingBox())!;
      expect((await summary.boundingBox())!.y).toBeGreaterThanOrEqual(
        header.y + header.height - 1,
      );
    } else {
      await expect
        .poll(async () => Math.abs((await controls.boundingBox())!.y))
        .toBeLessThanOrEqual(1);
    }
    await expect(
      summary.getByRole('button', { name: /^Strength .*edit scores$/ }),
    ).toBeInViewport();
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForFunction(() => window.scrollY === 0);
}

test.use({ caseKey: 'characterSheet', viewport: tablet });
test('two players edit one living sheet; failures stay local and rows keep their identity', async ({
  players,
  ownedCase,
}, info) => {
  test.setTimeout(240_000);
  const run = await loadRun();
  const convexUrl = run.fixture!.convexUrl;
  const url = await resolveCaseSheetPath(ownedCase);
  const a = players.gm;
  const b = players.player;
  const bWrites = await controlSheetWrites(b, convexUrl);
  const shot = async (page: Page, name: string) =>
    savePrivate(
      join(
        run.artifactDirectory,
        `${info.project.name}-character-sheet-${name}.png`,
      ),
      await page.screenshot({ fullPage: true }),
    );

  await test.step('both members open the fresh sheet', async () => {
    for (const page of [a, b]) {
      await page.goto(url);
      await expect(
        findSummary(page).getByRole('heading', {
          level: 1,
          name: 'E2E character-sheet-character',
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        page.getByText('E2E character-sheet-character', { exact: true }),
      ).toHaveCount(1);
      await openSheetMenuItem(page, /Edit character/);
      await expect(
        findSheet(page)
          .getByRole('region', { name: 'Character details' })
          .getByRole('combobox', { name: 'Kind' }),
      ).toHaveValue('pc');
      await openSheetArea(page, 'Character');
      await expect(findSummary(page)).not.toContainText('PC');
      await expect(findSummaryValue(page, 'Level')).toHaveText('1');
      await expect(findSummaryValue(page, 'Max HP')).toContainText(
        'not complete',
      );
      await expect(findHitPoints(page, 1)).toHaveValue('');
      for (const name of [
        'Strength',
        'Dexterity',
        'Constitution',
        'Intelligence',
        'Wisdom',
        'Charisma',
      ])
        await expect(findScore(page, name)).toHaveValue('10');
      await expect(
        page.getByRole('button', { name: /roll|average|maximum|default/i }),
      ).toHaveCount(0);
      await expect(
        findScores(page).getByRole('button', {
          name: /delete|remove|disable/i,
        }),
      ).toHaveCount(0);
      await expect(
        findSheet(page).getByRole('link', {
          name: 'Characters',
          exact: true,
        }),
      ).toBeVisible();
    }
    await shot(a, 'tablet-fresh');
  });
  const firstRow = await readRowId(findLevel(a, 1));

  await test.step('a saved score reaches the other sheet, never announced to its author', async () => {
    await findScore(a, 'Strength').fill('14');
    await saveScores(a);
    await expect(
      findScores(a).getByRole('status').filter({ hasText: 'Scores saved.' }),
    ).toBeVisible();
    await expectScore(b, 'Strength', '14', '+2');
    await expect(
      findScores(b).getByText('Updated by another player.', { exact: true }),
    ).toBeVisible();
    await expect(
      findScores(a).getByText(/Updated by another player/),
    ).toHaveCount(0);
    await findScores(b)
      .getByRole('button', {
        name: 'Dismiss ability scores update',
        exact: true,
      })
      .click();
  });

  await test.step('a dirty, invalid field survives a remote change while pristine fields follow it', async () => {
    await findScore(b, 'Strength').fill('oops');
    await saveScores(b);
    await expect(
      findScores(b).getByText('Strength must be a number'),
    ).toBeVisible();
    await findScore(a, 'Dexterity').fill('16');
    await findScore(a, 'Strength').fill('18');
    await saveScores(a);
    await expect(
      findScores(a).getByRole('status').filter({ hasText: 'Scores saved.' }),
    ).toBeVisible();
    await expect(findScore(b, 'Dexterity')).toHaveValue('16');
    await expect(findScore(b, 'Strength')).toHaveValue('oops');
    await expect(
      findScores(b).getByText('Strength must be a number'),
    ).toBeVisible();
    await expect(
      findScores(b).getByText(
        'Updated by another player. Your edits are kept.',
      ),
    ).toBeVisible();
    await findScore(b, 'Strength').fill('12');
    await saveScores(b);
    await expect(
      findScores(b).getByText('Strength must be a number'),
    ).toHaveCount(0);
    for (const page of [a, b]) {
      await expectScore(page, 'Strength', '12', '+1');
      await expectScore(page, 'Dexterity', '16', '+3');
    }
  });

  await test.step('zero, blank and fractional hit points are recorded as typed; a second level is appended', async () => {
    await findHitPoints(a, 1).fill('0');
    await saveHp(a, 1);
    for (const page of [a, b]) {
      await expect(findHitPoints(page, 1)).toHaveValue('0');
      await expect(findSummaryValue(page, 'Max HP')).toHaveText('0');
    }
    await findHitPoints(a, 1).fill('');
    await saveHp(a, 1);
    for (const page of [a, b]) {
      await expect(findHitPoints(page, 1)).toHaveValue('');
      await expect(findSummaryValue(page, 'Max HP')).toContainText(
        'not complete',
      );
    }
    await findHitPoints(a, 1).fill('8');
    await saveHp(a, 1);
    await expect(findLevel(a, 1).getByText('Hit points saved.')).toBeVisible();
    await findLevels(a)
      .getByRole('button', { name: 'Level up', exact: true })
      .click();
    await expect(findHitPoints(a, 2)).toBeFocused();
    await expect(findHitPoints(a, 2)).toHaveValue('');
    await findHitPoints(a, 2).fill('5');
    await saveHp(a, 2);
    for (const page of [a, b]) {
      await expect(findSummaryValue(page, 'Level')).toHaveText('2');
      await expect(findSummaryValue(page, 'Hit Dice')).toHaveCount(0);
      await expect(findSummaryValue(page, 'Max HP')).toHaveText('13');
      await expect(findLevels(page).getByRole('listitem')).toHaveCount(2);
    }
    await expect(
      findLevels(b).getByText('Class Levels updated by another player.', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(findHitPoints(b, 2)).not.toBeFocused();
    await findLevels(b)
      .getByRole('button', {
        name: 'Dismiss Class Levels update',
        exact: true,
      })
      .click();
  });

  await test.step('a draft and its focus travel with the row through a reorder and save to that row', async () => {
    await findHitPoints(b, 1).fill('7');
    await expect(findHitPoints(b, 1)).toBeFocused();
    await findLevel(a, 1)
      .getByRole('button', { name: 'Move level 1 down', exact: true })
      .click();
    const moved = findLevel(b, 2);
    await expect(moved).toHaveAttribute('id', firstRow);
    await expect(findHitPoints(b, 2)).toHaveValue('7');
    await expect(findHitPoints(b, 2)).toBeFocused();
    await expect(findHitPoints(b, 1)).toHaveValue('5');
    await saveHp(b, 2);
    for (const page of [a, b]) {
      await expect(findLevel(page, 2)).toHaveAttribute('id', firstRow);
      await expect(findHitPoints(page, 2)).toHaveValue('7');
      await expect(findHitPoints(page, 1)).toHaveValue('5');
      await expect(findSummaryValue(page, 'Max HP')).toHaveText('12');
    }
  });

  await test.step('a definite refusal stays beside its editor and retains the draft; a lost reply needs review unless already observed', async () => {
    bWrites.refuseNext('characterSheet:editClassLevel');
    await findHitPoints(b, 1).fill('11');
    await saveHp(b, 1);
    await expect(findLevel(b, 1).getByRole('alert')).toHaveText(
      "Changes weren't saved: Sheet writes are refused (test). Your edits are kept. Save to try again.",
    );
    await expect(findHitPoints(b, 1)).toHaveValue('11');
    await expect(findHitPoints(a, 1)).toHaveValue('5');
    await findScore(a, 'Wisdom').fill('13');
    await saveScores(a);
    await expectScore(b, 'Wisdom', '13', '+1');
    expect(bWrites.isArmed()).toBe(false);
    await saveHp(b, 1);
    await expect(findLevel(b, 1).getByText('Hit points saved.')).toBeVisible();
    for (const page of [a, b]) {
      await expect(findHitPoints(page, 1)).toHaveValue('11');
      await expect(findLevels(page).getByRole('listitem')).toHaveCount(2);
    }
    bWrites.obscureNext('characterSheet:editClassLevel');
    await findHitPoints(b, 1).fill('9');
    await saveHp(b, 1);
    // A matching update observed before the failure acknowledges the write.
    // If the failure arrives first, the editor conservatively asks for review.
    await expect(findHitPoints(a, 1)).toHaveValue('9');
    await expect(
      findLevel(b, 1).getByText(
        /^(Hit points saved\.|Changes may not have been saved\.)/,
      ),
    ).toBeVisible();
    await expect(findHitPoints(b, 1)).toHaveValue('9');
  });

  await test.step('deleting asks first and keeps the survivor; deleting the last level leaves the advisory and Level up', async () => {
    await findLevel(a, 2)
      .getByRole('button', { name: 'Delete level 2', exact: true })
      .click();
    await findDeleteQuestion(a, 2)
      .getByRole('button', { name: 'Delete level 2', exact: true })
      .click();
    for (const page of [a, b]) {
      await expect(findLevels(page).getByRole('listitem')).toHaveCount(1);
      await expect(findLevel(page, 1)).not.toHaveAttribute('id', firstRow);
      await expect(findHitPoints(page, 1)).toHaveValue('9');
    }
    const trash = findLevel(a, 1).getByRole('button', {
      name: 'Delete level 1',
      exact: true,
    });
    await expect(trash).toBeFocused();
    // By keyboard: Enter asks, Keep has focus and hands it back to the
    // trash; asking again, Shift+Tab reaches Delete.
    await a.keyboard.press('Enter');
    await expect(
      findDeleteQuestion(a, 1).getByRole('button', {
        name: 'Keep level 1',
        exact: true,
      }),
    ).toBeFocused();
    await a.keyboard.press('Enter');
    await expect(findDeleteQuestion(a, 1)).toHaveCount(0);
    await expect(trash).toBeFocused();
    await expect(findLevels(a).getByRole('listitem')).toHaveCount(1);
    await a.keyboard.press('Enter');
    await a.keyboard.press('Shift+Tab');
    await expect(
      findDeleteQuestion(a, 1).getByRole('button', {
        name: 'Delete level 1',
        exact: true,
      }),
    ).toBeFocused();
    await a.keyboard.press('Enter');
    for (const page of [a, b]) {
      await expect(findLevels(page).getByRole('listitem')).toHaveCount(0);
      await expect(findSummaryValue(page, 'Level')).toHaveText('0');
      await expect(findSummaryValue(page, 'Max HP')).toHaveText('0');
      await expect(
        findLevels(page).getByText('A PC has no Class Levels.', {
          exact: true,
        }),
      ).toBeVisible();
    }
    const levelUp = findLevels(a).getByRole('button', {
      name: 'Level up',
      exact: true,
    });
    await expect(levelUp).toBeFocused();
    await a.keyboard.press('Enter');
    await expect(findHitPoints(a, 1)).toBeFocused();
    await expect(findHitPoints(a, 1)).toHaveValue('');
    await expect(findLevel(a, 1)).not.toHaveAttribute('id', firstRow);
    await expect(findHitPoints(b, 1)).toHaveValue('');
    await expect(findHitPoints(b, 1)).not.toBeFocused();
  });

  await test.step('the final values persist across a reload; an outsider sees no sheet', async () => {
    for (const page of [a, b]) {
      await page.reload();
      await expectScore(page, 'Strength', '12', '+1');
      await expectScore(page, 'Dexterity', '16', '+3');
      await expectScore(page, 'Wisdom', '13', '+1');
      await expect(findLevels(page).getByRole('listitem')).toHaveCount(1);
      await expect(findHitPoints(page, 1)).toHaveValue('');
    }
    await players.outsider.goto(url);
    await expect(
      players.outsider
        .getByRole('main')
        .getByRole('status')
        .filter({ hasText: 'This character isn’t available.' }),
    ).toBeVisible();
    await expect(
      players.outsider.getByText('E2E character-sheet-character'),
    ).toHaveCount(0);
    await expect(
      players.outsider.getByRole('textbox', { name: 'Strength' }),
    ).toHaveCount(0);
  });

  await test.step('tablet: sheet controls pin at the top and focused controls stay clear of it', async () => {
    await expectNoHorizontalOverflow(a);
    await expectSummaryPinned(a);
    await expectControlsReachable(
      a,
      findLevels(a),
      'tablet Class Levels',
      'focus',
    );
    await expectControlsReachable(
      a,
      findScores(a),
      'tablet Ability scores',
      'focus',
    );
    // A focused control is never under the pinned rows.
    await findScore(a, 'Charisma').focus();
    await expect(findScore(a, 'Charisma')).toBeFocused();
    const pinned = (await findSummary(a).boundingBox())!;
    const focused = (await findScore(a, 'Charisma').boundingBox())!;
    expect(focused.y).toBeGreaterThanOrEqual(pinned.y + pinned.height - 1);
    await shot(a, 'tablet-final');
  });

  await test.step('phone: the sheet controls stay pinned and the last Save stays above the tabs', async () => {
    await a.setViewportSize(phone);
    await a.evaluate(() => window.scrollTo(0, 0));
    await a.waitForFunction(() => window.scrollY === 0);
    await expectNoHorizontalOverflow(a);
    await expectBottomBarPinned(a, true);
    await expectSummaryPinned(a);
    await expectReachable(
      a,
      findScores(a).getByRole('button', { name: 'Save scores', exact: true }),
    );
    await expectReachable(
      a,
      findLevels(a).getByRole('button', { name: 'Level up', exact: true }),
    );
    await expectControlsReachable(
      a,
      findLevels(a),
      'phone Class Levels',
      'focus',
    );
    await expect(
      a
        .getByRole('navigation', { name: 'Areas', exact: true })
        .locator('visible=true'),
    ).toHaveCount(1);
    await shot(a, 'phone-final');
  });

  await test.step('short screens and tablet keep navigation and skill ranks reachable', async () => {
    for (const size of [
      { width: 320, height: 256 },
      { width: 740, height: 360 },
      tablet,
    ]) {
      // Leave the pointer off the statistics while rotating. Hovering a
      // statistic opens its breakdown over the links below it.
      await a.mouse.move(1, 1);
      await a.setViewportSize(size);
      const summary = findSummary(a);
      await expect(summary).toHaveCSS(
        'position',
        size.width === 320 ? 'static' : 'sticky',
      );
      await expectNoHorizontalOverflow(a);
      const targets = await summary
        .locator('button:visible')
        .evaluateAll((buttons) =>
          buttons.map((button) => {
            const { width, height } = button.getBoundingClientRect();
            return [
              button.getAttribute('aria-label') ?? button.textContent,
              width,
              height,
            ] as const;
          }),
        );
      for (const [name, width, height] of targets) {
        expect(width, name ?? '').toBeGreaterThanOrEqual(44);
        expect(height, name ?? '').toBeGreaterThanOrEqual(44);
      }
      const gear = summary.getByRole('button', { name: /Gear/ });
      await expect(gear).toHaveAccessibleName(/Equipment/);
      await gear.tap();
      await expect(a.locator('#area-Equipment')).toBeFocused();
      await openSheetArea(a, 'Skills');
      const skills = a.getByRole('table', { name: 'Skills' });
      await expect(
        skills.getByRole('columnheader', { name: 'Ranks' }),
      ).toBeAttached();
      await expect(skills.getByRole('rowheader').first()).toBeVisible();
      const search = a.getByRole('searchbox', { name: 'Find a skill' });
      await search.press('Enter');
      const rank = skills.getByRole('spinbutton').first();
      await expect(rank).toBeFocused();
      await expect(rank).toBeInViewport({ ratio: 1 });
      await expectNoHorizontalOverflow(a);
      if (size.width === 320) await expect(summary).not.toBeInViewport();
      await openSheetArea(a, 'Character');
      await summary
        .getByRole('button', { name: /^Strength .*edit scores$/ })
        .click();
      await expect(findScore(a, 'Strength')).toBeFocused();
      await expect(findScore(a, 'Strength')).toBeInViewport({ ratio: 1 });
    }
  });

  await test.step('a failed rank edit keeps room for the error and retry on a phone', async () => {
    await b.setViewportSize({ width: 320, height: 676 });
    await openSheetArea(b, 'Skills');
    const rank = b.getByRole('spinbutton', {
      name: 'Acrobatics ranks at level 1',
    });
    const row = b.getByRole('row').filter({ has: rank });
    bWrites.refuseNext('characterSheet:editClassLevel');
    await rank.fill('1');
    await rank.press('Enter');
    const alert = row.getByRole('alert');
    await expect(alert).toContainText('Your edits are kept.');
    await expect(rank).toHaveValue('1');
    const retry = row.getByRole('button', {
      name: 'Save Acrobatics ranks at level 1',
    });
    await expect(retry).toBeVisible();
    await expectNoHorizontalOverflow(b);
    expect((await alert.boundingBox())!.width).toBeGreaterThanOrEqual(
      (await row.boundingBox())!.width - 10,
    );
    const message = (await alert.boundingBox())!;
    expect(message.y + message.height).toBeLessThanOrEqual(
      (await retry.boundingBox())!.y,
    );
    await rank.press('Tab');
    await expect(retry).toBeFocused();
    bWrites.refuseNext('characterSheet:editClassLevel');
    await openSheetArea(a, 'Skills');
    const other = a.getByRole('spinbutton', {
      name: 'Acrobatics ranks at level 1',
    });
    const keyboardFocus = await watchRankFocus(rank);
    await retry.press('Enter');
    await expect(rank).toBeFocused();
    await expect.poll(() => bWrites.isArmed()).toBe(false);
    await expect(alert).toContainText('Your edits are kept.');
    await expect(rank).toHaveValue('1');
    await keyboardFocus(['focus']);
    await rank.press('Tab');
    await expect(retry).toBeFocused();
    await retry.press('Enter');
    await expect(row.getByText('Ranks saved.')).toBeVisible();
    await expect(other).toHaveValue('1');
    await expect(rank).toBeFocused();
    await keyboardFocus(['focus', 'blur', 'focus'], true);
    await b.reload();
    await openSheetArea(b, 'Skills');
    await expect(rank).toHaveValue('1');
    for (const [action, value] of [
      ['click', '0'],
      ['tap', '1'],
    ] as const) {
      bWrites.refuseNext('characterSheet:editClassLevel');
      await rank.fill(value);
      await rank.press('Enter');
      await expect(alert).toContainText('Your edits are kept.');
      await rank.press('Tab');
      await expect(retry).toBeFocused();
      await alert.scrollIntoViewIfNeeded();
      await expect(alert).toBeInViewport({ ratio: 1 });
      await retry.scrollIntoViewIfNeeded();
      await expect(retry).toBeInViewport({ ratio: 1 });
      bWrites.refuseNext('characterSheet:editClassLevel');
      const pointerFocus = await watchRankFocus(rank);
      await retry[action]();
      await expect.poll(() => bWrites.isArmed()).toBe(false);
      await expect(alert).toContainText('Your edits are kept.');
      await expect(rank).toHaveValue(value);
      await pointerFocus([]);
      await retry[action]();
      await expect(row.getByText('Ranks saved.')).toBeVisible();
      await expect(other).toHaveValue(value);
      await pointerFocus([], true);
      await b.reload();
      await openSheetArea(b, 'Skills');
      await expect(rank).toHaveValue(value);
    }
    await expect(other).toHaveValue('1');
    await other.fill('2');
    await other.press('Enter');
    await expect(rank).toHaveValue('2');
    await expect(rank).toHaveAccessibleDescription('Above limit of 1');
    await expect(row.getByText('Updated by another player.')).toBeVisible();
    await expectNoHorizontalOverflow(b);
    await row.getByRole('button', { name: /Dismiss Acrobatics ranks/ }).click();
    await expect(row.getByText('Updated by another player.')).toHaveCount(0);
    await rank.fill('3');
    await other.fill('1');
    await other.press('Enter');
    await expect(
      row.getByText('Updated by another player. Your edits are kept.'),
    ).toBeVisible();
    await expect(rank).toHaveValue('3');
    const next = b.getByRole('spinbutton', { name: 'Climb ranks at level 1' });
    await next.focus();
    await expect(other).toHaveValue('3');
    await expect(next).toBeFocused();
    await expectNoHorizontalOverflow(b);
  });
});
