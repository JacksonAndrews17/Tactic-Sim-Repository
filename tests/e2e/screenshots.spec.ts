import { expect, test, type Page } from '@playwright/test';

/**
 * Screenshots of every screen in docs/07 section 3, taken from the running app for review.
 * Not part of `npm run verify`: run with SCREENSHOTS=1 npx playwright test screenshots.
 * Output: docs/screenshots/*.png
 */
test.skip(!process.env.SCREENSHOTS, 'Set SCREENSHOTS=1 to capture screenshots');

const OUT = 'docs/screenshots';

async function shot(page: Page, name: string) {
  // grow the viewport to the page height first so responsive charts measure once, then capture
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: 1440, height: Math.max(900, Math.min(h, 4000)) });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function primary(page: Page, label: RegExp) {
  const btn = page.getByTestId('primary-action');
  await expect(btn).toHaveText(label, { timeout: 120_000 });
  await expect(btn).toBeEnabled({ timeout: 120_000 });
  await btn.click();
}

async function nav(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click();
}

test('capture every screen', async ({ page }) => {
  test.setTimeout(1_200_000);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await shot(page, '00-landing');
  await page.getByTestId('landing-start').click();
  await page.getByTestId('seed').fill('SHOT-SEED-1');
  await page.getByTestId('tier').selectOption('Upper midtable');
  await shot(page, '01-new-career');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('club-name')).toBeVisible({ timeout: 120_000 });
  await shot(page, '02-club-brief');
  await nav(page, 'Squad');
  await shot(page, '03-squad-table');
  await page.getByRole('button', { name: 'Playing time', exact: true }).click();
  await shot(page, '04-squad-playing-time-projected');
  await page.getByRole('button', { name: 'Depth chart', exact: true }).click();
  await shot(page, '05-squad-depth-chart');
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await page.locator('table[aria-label="Squad"] tbody tr').first().click();
  await expect(page.getByTestId('player-drawer')).toBeVisible();
  await shot(page, '06-player-drawer');
  await page.keyboard.press('Escape');
  await nav(page, 'Tactics');
  await expect(page.getByTestId('readout')).toBeVisible({ timeout: 30_000 });
  await shot(page, '07-tactics');
  await page.getByTestId('slot-6').first().click();
  await shot(page, '08-tactics-slot-roles');
  await nav(page, 'Season');
  await shot(page, '09-season-fixtures');
  await primary(page, /Simulate to January/);
  await expect(page.getByTestId('ticker-continue')).toBeVisible({ timeout: 120_000 });
  await page.waitForTimeout(2500);
  await shot(page, '10-results-ticker');
  await page.getByTestId('ticker-continue').click();
  await expect(page.getByTestId('board-mood')).toBeVisible({ timeout: 60_000 });
  await shot(page, '11-january');
  await page.getByTestId('edit-tactic').click();
  await page.getByTestId('slider-engagement').fill('80');
  await page.getByTestId('shape-picker-open').click();
  await page.locator('[data-testid^="shape-ip-"]:not([disabled])').nth(1).click();
  await page.getByTestId('shape-picker-apply').click();
  await expect(page.getByTestId('change-cost')).toBeVisible({ timeout: 30_000 });
  await shot(page, '12-tactics-january-change-cost');
  await nav(page, 'Season');
  await page.getByRole('button', { name: 'Results', exact: true }).click();
  await shot(page, '13-season-results');
  await page.getByTestId('result-3').click();
  await expect(page.getByTestId('match-title')).toBeVisible();
  await shot(page, '14-match-view');
  await nav(page, 'Analysis');
  await shot(page, '15-analysis');
  await nav(page, 'Squad');
  await page.getByRole('button', { name: 'Playing time', exact: true }).click();
  await shot(page, '16-squad-playing-time-actual');
  await nav(page, 'Club');
  await page.getByTestId('keep-system').click();
  await expect(page.getByTestId('ticker-continue')).toBeVisible({ timeout: 120_000 });
  await page.getByTestId('ticker-continue').click();
  await expect(page.getByTestId('grade')).toBeVisible({ timeout: 60_000 });
  await shot(page, '17-season-review');
  await primary(page, /Continue to summer|See career summary/);
  await expect(page.locator('[data-testid^="board-"]').first()).toBeVisible({ timeout: 60_000 });
  await shot(page, '18-summer-board-pick');
  await page.locator('[data-testid="board-marquee"], [data-testid="board-two-squad"], [data-testid="board-coaching"], [data-testid="board-youth"]').first().click();
  await shot(page, '19-summer-board-pick-selected');
  await page.getByTestId('confirm-board-pick').click();
  await expect(page.getByRole('heading', { name: 'Academy intake (outside the 25)' })).toBeVisible({ timeout: 60_000 });
  await shot(page, '20-summer-arrivals-and-cap');
  await nav(page, 'History');
  await shot(page, '21-history');
  await page.emulateMedia({ colorScheme: 'dark' });
  await nav(page, 'Tactics');
  await shot(page, '22-tactics-dark');
  await page.emulateMedia({ colorScheme: 'light' });

  // career over: a survival-tier club played until the career ends
  await page.getByRole('button', { name: 'Saves and new career' }).click();
  await page.getByTestId('seed').fill('SHOT-SEED-OVER');
  await page.getByTestId('tier').selectOption('Struggle to survive');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('club-name')).toBeVisible({ timeout: 120_000 });
  for (let s = 0; s < 6; s++) {
    await primary(page, /Simulate to January/);
    await page.getByTestId('ticker-continue').click({ timeout: 120_000 });
    if (await page.getByTestId('career-over-reason').isVisible().catch(() => false)) break;
    for (const b of await page.locator('[data-testid^="release-"]').all()) { if (await b.isVisible()) { await b.click(); await page.waitForTimeout(500); } }
    await primary(page, /Continue to second half/);
    await page.getByTestId('ticker-continue').click({ timeout: 120_000 });
    await primary(page, /Continue to summer|See career summary/);
    if (await page.getByTestId('career-over-reason').isVisible({ timeout: 30_000 }).catch(() => false)) break;
    await page.locator('[data-testid^="board-"]').filter({ hasNotText: 'Keep your star' }).first().click();
    await page.getByTestId('confirm-board-pick').click();
    await page.waitForTimeout(1500);
    for (let i = 0; i < 10; i++) { const b = page.locator('[data-testid^="release-"]').first(); if (!(await b.count())) break; await b.click(); await page.waitForTimeout(600); }
    await primary(page, /Start next season/);
    await expect(page.getByTestId('club-name')).toBeVisible({ timeout: 120_000 });
  }
  await expect(page.getByTestId('career-over-reason')).toBeVisible({ timeout: 60_000 });
  await shot(page, '23-career-over');
});
