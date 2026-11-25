import { expect, test, type Page } from '@playwright/test';

/**
 * Phase F gate: two full seasons through the real UI, including a January tactic change (with its
 * familiarity cost), a player dragged to a custom position (sandbox positions) and a summer board
 * pick, with no dev tools.
 */

async function primary(page: Page, label: RegExp) {
  const btn = page.getByTestId('primary-action');
  await expect(btn).toHaveText(label, { timeout: 120_000 });
  await expect(btn).toBeEnabled({ timeout: 120_000 });
  await btn.click();
}

async function finishTicker(page: Page) {
  const cont = page.getByTestId('ticker-continue');
  await expect(cont).toBeVisible({ timeout: 180_000 });
  await cont.click();
}

/** Set a range input to a value different from its current one (so there is always a change to save). */
async function changeRange(page: Page, testid: string, a: string, b: string) {
  const input = page.getByTestId(testid);
  const current = await input.inputValue();
  await input.fill(current === a ? b : a);
}

async function releaseToCap(page: Page) {
  for (let i = 0; i < 12; i++) {
    const buttons = page.locator('[data-testid^="release-"]');
    const n = await buttons.count();
    if (n === 0) return;
    await buttons.first().click();
    await expect(page.locator('[data-testid^="release-"]')).not.toHaveCount(n, { timeout: 30_000 }).catch(() => {});
  }
}

test('two full seasons with a January change and a summer board pick', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/');
  await page.getByTestId('landing-start').click();
  await page.getByTestId('seed').fill('E2E-SEED-01');
  await page.getByTestId('tier').selectOption('Title contenders');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('club-name')).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId('tier')).toHaveText('Title contenders');
  await expect(page.getByTestId('par')).toContainText(' to ');

  // pre-season: set a playing-time role in the squad table
  await page.getByTestId('setup-squad').click();
  const roleSelect = page.locator('[data-testid^="role-"]').first();
  await roleSelect.selectOption('important');
  await expect(page.getByTestId('squad-count')).toContainText('of 25 registered');

  // tactics: an in-game situation slider (free) and save
  await page.getByRole('button', { name: 'Tactics', exact: true }).click();
  await expect(page.getByTestId('readout')).toBeVisible({ timeout: 30_000 });
  await changeRange(page, 'situation-lead', '-100', '-50');
  // sandbox positions: drag a centre-back into midfield on the in-possession pitch
  const chip = page.getByTestId('pitch-ip').getByTestId('slot-3');
  await chip.scrollIntoViewIfNeeded();
  const box = (await chip.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + box.width / 2 - 2 * i, box.y + box.height / 2 - 10 * i);
  await page.mouse.up();
  await expect(page.getByTestId('custom-positions')).toContainText('1 moved in possession');
  await page.getByTestId('save-tactic').click();
  await expect(page.getByTestId('save-tactic')).toBeDisabled({ timeout: 30_000 });

  for (let season = 1; season <= 2; season++) {
    await primary(page, /Simulate to January/);
    await finishTicker(page);
    await expect(page.getByTestId('board-mood')).toBeVisible({ timeout: 60_000 });
    await releaseToCap(page);

    if (season === 1) {
      // open a result in the match visualiser
      await page.getByRole('button', { name: 'Season', exact: true }).click();
      await page.getByTestId('result-1').click();
      await expect(page.getByTestId('match-title')).toBeVisible();
      await expect(page.getByText('xG timeline')).toBeVisible();
      await expect(page.getByText('Shot list')).toBeVisible();
      await page.getByRole('button', { name: 'Club', exact: true }).click();

      // January change: edit the tactic, see the cost, confirm
      await page.getByTestId('edit-tactic').click();
      await changeRange(page, 'slider-directness', '85', '20');
      await changeRange(page, 'slider-tempo', '75', '30');
      await expect(page.getByTestId('change-cost')).toContainText('Tactic distance', { timeout: 30_000 });
      await page.getByTestId('save-tactic').click();
      await expect(page.getByTestId('save-tactic')).toBeDisabled({ timeout: 30_000 });
      await page.getByRole('button', { name: 'Club', exact: true }).click();
      await expect(page.getByTestId('january-applied')).toContainText('familiarity now');
    }

    await primary(page, /Continue to second half/);
    await finishTicker(page);
    await expect(page.getByTestId('grade')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('verdict')).toContainText('Points vs par');

    if (season === 2) break;
    await primary(page, /Continue to summer|See career summary/);
    await expect(page.locator('[data-testid^="board-"]').first()).toBeVisible({ timeout: 60_000 });
    const option = page.locator('[data-testid^="board-"]').filter({ hasNotText: 'Keep your star' }).first();
    await option.click();
    await page.getByTestId('confirm-board-pick').click();
    await expect(page.getByRole('heading', { name: 'Arrivals' })).toBeVisible({ timeout: 60_000 });
    await releaseToCap(page);
    await primary(page, /Start next season/);
    await expect(page.getByTestId('club-name')).toBeVisible({ timeout: 120_000 });
  }

  await page.getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.getByTestId('history-table').locator('tbody tr')).toHaveCount(2);
  expect(errors).toEqual([]);
});
