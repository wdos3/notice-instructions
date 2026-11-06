import { type Page } from '@playwright/test';
import { overviewFixture } from '../overviewFixture';

/** Existing full-reading regressions explicitly pass through a synthetic overview. */
export async function openUploadedNotice(page: Page) {
  await page.route('**/api/overview', (route) =>
    route.fulfill({ json: { overview: overviewFixture(), timing_ms: 10 } }),
  );
  await page.getByRole('button', { name: 'Read notice', exact: true }).click();
  await page.getByRole('button', { name: 'View details', exact: true }).click();
}
