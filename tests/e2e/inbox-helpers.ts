import { expect, type Page } from '@playwright/test';
import { overviewFixture } from '../overviewFixture';
import { posterFixture } from '../posterFixture';

/** Existing full-reading regressions explicitly pass through a synthetic overview. */
export async function openUploadedNotice(page: Page) {
  await page.route('**/api/posters', (route) =>
    route.fulfill({ json: posterFixture() }),
  );
  await page.route('**/api/overview', (route) =>
    route.fulfill({ json: { overview: overviewFixture(), timing_ms: 10 } }),
  );
  await page.getByRole('button', { name: 'Read notice', exact: true }).click();
  await expect(page.getByText('1 of 1 overviews ready')).toBeVisible();
  await page.getByRole('button', { name: /^Show overview: Poster 1:/ }).click();
  await page.getByRole('button', { name: 'View details', exact: true }).click();
}
