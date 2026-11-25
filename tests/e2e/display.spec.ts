import { expect, test, type Page } from '@playwright/test';

/**
 * Display gate (docs/DEVIATIONS.md D19): the landing page, three tactics compared side by side with
 * every header over its values, and every screen at phone width without sideways scrolling.
 */

async function nav(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click();
}

/**
 * Largest horizontal gap, in pixels, between where a tactic's header text sits and where the values
 * in its column sit (text centres, not cell boxes: the cells of a column always share a box, and the
 * old table's fault was a left-aligned header over right-aligned values).
 */
async function misalignment(page: Page): Promise<number> {
  return page.getByTestId('compare-table').evaluate((t) => {
    const centre = (el: Element) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      const b = r.getBoundingClientRect();
      return (b.left + b.right) / 2;
    };
    const heads = [...t.querySelectorAll('thead th')];
    let worst = 0;
    for (const tr of t.querySelectorAll('tbody tr')) {
      const cells = [...tr.children];
      if (cells.length !== heads.length) continue;
      cells.forEach((c, j) => { if (j > 0 && c.textContent) worst = Math.max(worst, Math.abs(centre(heads[j]) - centre(c))); });
    }
    return worst;
  });
}

const pageOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('landing page, tactic comparison and phone layout', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // landing: says what this is, then hands over to the new-career form
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Test a tactical idea in minutes.');
  await expect(page.getByText(/Football Manager players/)).toBeVisible();
  await page.getByTestId('landing-start').click();
  await page.getByTestId('seed').fill('E2E-DISPLAY-1');
  await page.getByTestId('start').click();
  await expect(page.getByTestId('club-name')).toBeVisible({ timeout: 120_000 });

  // three tactics, the active one changed, compared side by side
  await nav(page, 'Tactics');
  await expect(page.getByTestId('readout')).toBeVisible({ timeout: 30_000 });
  for (const letter of ['B', 'C']) {
    await page.getByRole('button', { name: 'Copy current tactic' }).click();
    await expect(page.getByTestId(`tactic-card-${letter}`)).toBeVisible({ timeout: 30_000 });
  }
  const directness = page.getByTestId('slider-directness');
  await directness.fill((await directness.inputValue()) === '90' ? '10' : '90');
  await page.getByTestId('save-tactic').click();
  await expect(page.getByTestId('save-tactic')).toBeDisabled({ timeout: 30_000 });

  await page.getByTestId('compare-tactics').click();
  const table = page.getByTestId('compare-table');
  await expect(table).toBeVisible();
  await expect(page.getByTestId('compare-col-2')).toContainText('Tactic C');
  await expect(table.locator('td.c-val').first()).not.toHaveText('...', { timeout: 30_000 });
  // differences only: directness is shown, B and C both differ from the active A
  const row = table.locator('tr', { has: page.locator('th', { hasText: /^Directness$/ }) });
  await expect(row.locator('td.changed')).toHaveCount(2);
  await expect(page.getByTestId('compare-summary')).toContainText('settings differ');
  expect(await misalignment(page)).toBeLessThanOrEqual(1.5);
  await page.getByTestId('compare-diff-only').uncheck();
  await expect(table.locator('tr', { has: page.locator('th', { hasText: /^Tempo$/ }) })).toHaveCount(1);
  expect(await misalignment(page)).toBeLessThanOrEqual(1.5);

  // phone: bottom tab bar, no sideways scrolling anywhere, comparison still fits
  await page.setViewportSize({ width: 375, height: 812 });
  const tab = await page.getByRole('button', { name: 'Squad', exact: true }).boundingBox();
  expect(tab!.y).toBeGreaterThan(700);
  for (const name of ['Club', 'Squad', 'Tactics', 'Season', 'Analysis', 'History']) {
    await nav(page, name);
    await page.waitForTimeout(300);
    expect(await pageOverflow(page), `${name} at 375 px`).toBeLessThanOrEqual(0);
  }
  await nav(page, 'Tactics');
  await page.getByTestId('compare-tactics').click();
  await expect(table).toBeVisible();
  expect(await table.evaluate((t) => t.getBoundingClientRect().width - t.parentElement!.clientWidth)).toBeLessThanOrEqual(0);
  expect(await misalignment(page)).toBeLessThanOrEqual(1.5);
  expect(await pageOverflow(page)).toBeLessThanOrEqual(0);

  // the landing page at phone width
  await page.goto('/');
  await expect(page.getByTestId('landing-start')).toBeVisible();
  expect(await pageOverflow(page)).toBeLessThanOrEqual(0);

  expect(errors).toEqual([]);
});
