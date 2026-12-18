import { expect, type Locator, type Page } from '@playwright/test';
import { chooseClass } from './support/class-picker';
import { seededClassVersionLabel } from './support/class-rules';
import { openSheetArea, resolveCaseSheetPath } from './support/case-sheet';
import { test } from './support/fixtures';
import {
  expectControlsReachable,
  expectNoHorizontalOverflow,
} from './support/responsive-shell';

// Class-dependent sheet pages. A Wizard's Spells page records a cantrip in
// the spellbook and stays usable at phone, tablet and desktop widths (#315).
// A two-level Rogue's "Rules used" chooser previews and switches both Rogue
// levels to Rogue (Unchained) only when asked, and another member's sheet
// follows (#583).
// Both classes are the representative definitions every prepared sheet
// carries, seeded on the Character itself: "Rules used" and the chooser name
// each version with that scope.

const phone = { width: 390, height: 844 };
const tablet = { width: 1024, height: 768 };
const desktop = { width: 1440, height: 900 };

function findLevels(page: Page) {
  return page
    .getByRole('main')
    .getByRole('region', { name: 'Class Levels', exact: true });
}
function findRulesUsed({ page, version }: { page: Page; version: string }) {
  return findLevels(page).getByRole('button', {
    name: `Rules used: ${seededClassVersionLabel(version)}`,
    exact: true,
  });
}
function findVersion({ panel, version }: { panel: Locator; version: string }) {
  return panel
    .getByRole('radiogroup', { name: 'Rules of Rogue', exact: true })
    .getByRole('radio', {
      name: seededClassVersionLabel(version),
      exact: true,
    });
}
// Both Rogue levels show the version in use, and neither shows the other.
async function expectRogueLevels({
  page,
  version,
}: {
  page: Page;
  version: 'Rogue' | 'Rogue (Unchained)';
}) {
  const other = version === 'Rogue' ? 'Rogue (Unchained)' : 'Rogue';
  for (const level of [1, 2]) {
    await expect(
      findLevels(page).getByText(`${version} ${level}`, { exact: true }),
    ).toBeVisible();
    await expect(
      findLevels(page).getByText(`${other} ${level}`, { exact: true }),
    ).toHaveCount(0);
  }
}
// Measure on entry. Clicking, focusing or scrolling to a target first would
// conceal a clipped row of buttons in the landscape rail.
async function expectInitialSections(page: Page) {
  const sections = page.getByRole('navigation', { name: 'Sheet sections' });
  const buttons = sections.getByRole('button');
  await expect(buttons).toHaveCount(6);
  const names = [
    'Character',
    'Combat',
    'Skills',
    'Spells',
    'Equipment (Gear)',
    'Features',
  ];
  const overview = page.locator('[data-sheet-overview]');
  const scores = overview.getByRole('button', {
    name: /^(Wisdom|Charisma) .*edit scores$/,
  });
  await expect(scores).toHaveCount(2);
  const read = () =>
    overview.evaluate((el) => {
      const { top, bottom, left, right } = el.getBoundingClientRect();
      const header = document.querySelector('[data-shell-frame] > header')!;
      return {
        top,
        bottom,
        left,
        right,
        headerBottom: header.getBoundingClientRect().bottom,
        scrollTop: el.scrollTop,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        more: el.hasAttribute('data-more'),
        shadow: getComputedStyle(el.nextElementSibling!).boxShadow !== 'none',
        marker: getComputedStyle(el.nextElementSibling!, '::before').content,
      };
    });
  const visibleSections = () =>
    buttons.evaluateAll((items) =>
      items.map((button) => {
        const { left, right, top, bottom, width, height } =
          button.getBoundingClientRect();
        const visible =
          window.scrollY === 0 &&
          top >= 0 &&
          bottom <= innerHeight &&
          left >= 0 &&
          right <= innerWidth &&
          width >= 44 &&
          height >= 44 &&
          [left + 1, left + width / 2, right - 1].every((x) =>
            [top + 1, top + height / 2, bottom - 1].every((y) =>
              button.contains(document.elementFromPoint(x, y)),
            ),
          );
        return visible
          ? button.getAttribute('aria-label')
          : { left, right, top, bottom };
      }),
    );
  async function checkRail(stage: string) {
    await expect
      .poll(visibleSections, { message: stage + ' section buttons' })
      .toEqual(names);
    await expect
      .poll(
        async () => {
          const bounds = await read();
          const overflowing =
            bounds.scrollHeight - bounds.clientHeight - bounds.scrollTop > 2;
          const checks = {
            headerVisible: bounds.headerBottom > 0,
            belowHeader: bounds.top >= bounds.headerBottom,
            overviewVisible: bounds.clientHeight > 0,
            scrollState: bounds.more === overflowing,
            shadow: bounds.shadow === overflowing,
            noScoreOverlay: bounds.marker === 'none',
          };
          const failed = Object.entries(checks).flatMap(([key, passed]) =>
            passed ? [] : [key],
          );
          return failed.length ? { failed, overflowing, bounds } : null;
        },
        { message: stage + ' sheet overview' },
      )
      .toBeNull();
    const bounds = await read();
    test.info().annotations.push({
      type: 'observation',
      description: JSON.stringify({
        stage,
        viewport: page.viewportSize(),
        ...bounds,
      }),
    });
    return bounds;
  }
  async function checkForcedColors(more: boolean) {
    await page.emulateMedia({ forcedColors: 'active' });
    try {
      await expect
        .poll(() =>
          sections.evaluate((nav) => {
            const cue = getComputedStyle(nav, '::after');
            const active = matchMedia('(forced-colors: active)').matches;
            if (cue.content === 'none') return { active, arrow: false };
            const box = nav.getBoundingClientRect();
            const labels = Array.from(
              nav.querySelectorAll('button'),
              (button) => {
                const range = document.createRange();
                range.selectNodeContents(button);
                return range.getBoundingClientRect().top - box.top;
              },
            );
            // The rotated square must fit above the first line of text.
            const width = parseFloat(cue.width);
            const height = parseFloat(cue.height);
            const transform = new DOMMatrix(cue.transform);
            const center = parseFloat(cue.top) + height / 2 + transform.f;
            const radius =
              (Math.abs(transform.b) * width + Math.abs(transform.d) * height) /
              2;
            if (
              cue.position !== 'absolute' ||
              cue.boxSizing !== 'border-box' ||
              cue.borderBottomWidth !== '2px' ||
              cue.borderRightWidth !== '2px' ||
              cue.pointerEvents !== 'none' ||
              !(center - radius >= 0 && center + radius < Math.min(...labels))
            ) {
              return {
                active,
                misplaced: {
                  center,
                  radius,
                  labels,
                  edge: cue.borderBottomWidth,
                  pointerEvents: cue.pointerEvents,
                },
              };
            }
            return { active, arrow: true };
          }),
        )
        .toEqual({ active: true, arrow: more });
      await expect.poll(visibleSections).toEqual(names);
    } finally {
      await page.emulateMedia({ forcedColors: null });
    }
  }
  const initial = await checkRail('initial');
  expect(initial.scrollTop).toBe(0);
  await checkForcedColors(initial.more);
  // A shorter sheet may fit. Check it as rendered, then exercise the cue
  // with a reduced overview height, leaving the navigation untouched.
  if (initial.scrollHeight - initial.clientHeight <= 6) {
    await overview.evaluate((el) => {
      el.style.maxHeight = el.clientHeight - 12 + 'px';
    });
    await expect(overview).toHaveAttribute('data-more', '');
  }
  await overview.evaluate((el) => {
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  });
  const middle = await checkRail('middle');
  expect(middle.scrollTop).toBeGreaterThan(0);
  expect(middle.more).toBe(true);
  await checkForcedColors(middle.more);
  await overview.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  const end = await checkRail('scrolled');
  expect(end.scrollTop).toBeGreaterThan(0);
  expect(end.more).toBe(false);
  await checkForcedColors(false);
  for (const score of await scores.all()) {
    await expect(score).toBeInViewport({ ratio: 1 });
    await expect
      .poll(() =>
        score.evaluate((el) => {
          const { left, right, top, bottom, width, height } =
            el.getBoundingClientRect();
          return (
            width >= 44 &&
            height >= 44 &&
            [left + 1, left + width / 2, right - 1].every((x) =>
              [top + 1, top + height / 2, bottom - 1].every((y) =>
                el.contains(document.elementFromPoint(x, y)),
              ),
            )
          );
        }),
      )
      .toBe(true);
  }
  await expect.poll(visibleSections).toEqual(names);
  if (initial.scrollHeight - initial.clientHeight <= 6)
    await overview.evaluate((el) => el.style.removeProperty('max-height'));
}

async function openRules(page: Page) {
  await findRulesUsed({ page, version: 'Rogue' }).click();
  const panel = page.getByRole('dialog', {
    name: 'Rules of Rogue',
    exact: true,
  });
  await expect(panel).toBeVisible();
  return panel;
}

test.use({ caseKey: 'sheetClasses', viewport: tablet });
test('a Wizard records a cantrip on the Spells page at every width, and a Rogue switches to Unchained rules only when asked while another member follows', async ({
  players,
  ownedCase,
}) => {
  test.setTimeout(240_000);
  const url = await resolveCaseSheetPath(ownedCase);
  const owner = players.gm;
  const member = players.player;

  await test.step('a Wizard opens the Spells page from the sheet’s Spellcasting', async () => {
    await owner.goto(url);
    await chooseClass({ page: owner, level: 1, name: 'Wizard' });
    await expect(
      findLevels(owner).getByText('Wizard 1', { exact: true }),
    ).toBeVisible();
    await member.addInitScript(() => {
      if (window !== window.top || innerHeight > 500) return;
      const firstFrame = () => {
        const rail = document.querySelector<HTMLElement>(
          '[data-sheet-summary]',
        );
        const buttons = rail?.querySelectorAll('nav button');
        if (!rail || buttons?.length !== 6) {
          requestAnimationFrame(firstFrame);
          return;
        }
        performance.mark('sheet-sections', {
          detail: {
            offset: rail.style.getPropertyValue('--rail-offset'),
            top: rail.getBoundingClientRect().top,
            buttons: Array.from(buttons, (button) => {
              const { top, bottom, left, right, width, height } =
                button.getBoundingClientRect();
              return (
                top >= 0 &&
                bottom <= innerHeight &&
                left >= 0 &&
                right <= innerWidth &&
                width >= 44 &&
                height >= 44
              );
            }),
            bottom: Math.max(
              ...Array.from(buttons, (b) => b.getBoundingClientRect().bottom),
            ),
          },
        });
      };
      requestAnimationFrame(firstFrame);
    });
    for (const size of [
      { width: 740, height: 360 },
      { width: 844, height: 390 },
      { width: 844, height: 500 },
    ]) {
      await member.setViewportSize(size);
      await member.goto(url);
      await member.waitForFunction(
        () => performance.getEntriesByName('sheet-sections').length > 0,
      );
      const frame = await member.evaluate(
        () =>
          (performance.getEntriesByName('sheet-sections')[0] as PerformanceMark)
            .detail as {
            offset: string;
            top: number;
            bottom: number;
            buttons: boolean[];
          },
      );
      test.info().annotations.push({
        type: 'observation',
        description: JSON.stringify({ size, frame }),
      });
      expect(frame.offset).toBe(Math.ceil(frame.top) + 'px');
      expect(frame.bottom).toBeLessThanOrEqual(size.height);
      expect(frame.buttons).toEqual(Array(6).fill(true));
      await expectInitialSections(member);
      await expectNoHorizontalOverflow(member);
    }
    await member.setViewportSize(tablet);
    await openSheetArea(owner, 'Spells');
    await owner
      .getByRole('main')
      .getByRole('region', { name: 'Spellcasting', exact: true })
      .getByRole('link', { name: /^Open spells for Wizard/ })
      .click();
    await expect(owner).toHaveURL(/\/characters\/[^/?]+\/spells/);
    await expect(
      owner.getByRole('heading', { level: 1, name: 'Spells', exact: true }),
    ).toBeVisible();
    await expect(
      owner
        .getByRole('region', { name: 'Spellbook', exact: true })
        .getByText('Nothing in the spellbook yet.', { exact: true }),
    ).toBeVisible();
  });

  await test.step('a cantrip goes into the spellbook from the Wizard list', async () => {
    await owner
      .getByRole('region', { name: 'Spellbook', exact: true })
      .getByRole('button', { name: 'Add Spells', exact: true })
      .first()
      .click();
    const browser = owner.getByRole('region', {
      name: 'Add to the spellbook',
      exact: true,
    });
    await expect(browser).toBeVisible();
    await browser
      .getByRole('tablist', { name: 'Spell level', exact: true })
      .getByRole('tab', { name: '0', exact: true })
      .click();
    const breeze = browser.getByRole('checkbox', {
      name: 'Record Breeze',
      exact: true,
    });
    // The box follows the server: it is checked once the record is saved.
    await breeze.click();
    await expect(breeze).toBeChecked();
    await expect(browser.getByText('Saved.').first()).toBeVisible();
    await expectNoHorizontalOverflow(owner);
    await browser.getByRole('button', { name: 'Done', exact: true }).click();
    // Done leaves Add mode at once, but clears `add=1` from the URL only
    // after a server round trip; a reload before then would reopen it.
    await expect(owner).not.toHaveURL(/[?&]add=1(&|$)/);
    await expect(
      owner.getByRole('region', { name: 'Spellbook', exact: true }),
    ).toContainText('Breeze');
  });

  await test.step('the Spells page fits phone, tablet and desktop widths with its controls reachable', async () => {
    for (const [name, size] of [
      ['phone', phone],
      ['desktop', desktop],
      ['tablet', tablet],
    ] as const) {
      await owner.setViewportSize(size);
      await owner.reload();
      const spellbook = owner.getByRole('region', {
        name: 'Spellbook',
        exact: true,
      });
      await expect(spellbook).toContainText('Breeze');
      await expectNoHorizontalOverflow(owner);
      await expectControlsReachable(
        owner,
        spellbook,
        `${name} Spellbook`,
        'focus',
      );
    }
  });

  await test.step('a two-level Rogue offers its rules; closing the chooser changes nothing', async () => {
    for (const page of [owner, member]) {
      await page.goto(url);
      await openSheetArea(page, 'Character');
    }
    await chooseClass({ page: owner, level: 1, name: 'Rogue' });
    // Level up repeats the saved class, so Rogue must be saved first: the
    // other session shows it only once it is.
    for (const page of [owner, member])
      await expect(
        findLevels(page).getByText('Rogue 1', { exact: true }),
      ).toBeVisible();
    await findLevels(owner)
      .getByRole('button', { name: 'Level up', exact: true })
      .click();
    for (const page of [owner, member]) {
      await expectRogueLevels({ page, version: 'Rogue' });
      await expect(findRulesUsed({ page, version: 'Rogue' })).toBeVisible();
    }
    const panel = await openRules(owner);
    await expect(findVersion({ panel, version: 'Rogue' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await findVersion({ panel, version: 'Rogue (Unchained)' }).click();
    // The preview covers both levels, as the switch does.
    await expect(panel).toContainText(
      'All 2 Rogue levels keep their hit points, skill ranks, favored class bonuses, ability increases and choices.',
    );
    await expect(
      panel.getByRole('button', { name: 'Switch all Rogue levels' }),
    ).toBeVisible();
    await owner.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expectRogueLevels({ page: owner, version: 'Rogue' });
  });

  await test.step('switching every Rogue level to Unchained changes both levels together, in both sessions', async () => {
    const panel = await openRules(owner);
    await findVersion({ panel, version: 'Rogue (Unchained)' }).click();
    await expect(panel).toContainText('All 2 Rogue levels keep');
    await panel
      .getByRole('button', { name: 'Switch all Rogue levels', exact: true })
      .click();
    await expect(panel).toHaveCount(0);
    await expect(
      findLevels(owner)
        .getByRole('status')
        .filter({ hasText: 'Class version saved.' }),
    ).toBeVisible();
    for (const page of [owner, member]) {
      await expect(
        findRulesUsed({ page, version: 'Rogue (Unchained)' }),
      ).toBeVisible();
      await expectRogueLevels({ page, version: 'Rogue (Unchained)' });
    }
  });
});
