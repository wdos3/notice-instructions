import { expect, type Page } from '@playwright/test';

/** Full-reading regression tests explicitly use the same disclosures as readers. */
export async function openNoticeDetails(page: Page) {
  await expect(page.locator('.instruction-result')).toBeVisible();
  const disclosures = page.locator(
    '.instruction-result details.notice-details, .compact-uncertainty > details',
  );
  for (const disclosure of await disclosures.all()) {
    if (!(await disclosure.evaluate((node: HTMLDetailsElement) => node.open)))
      await disclosure.locator(':scope > summary').click();
  }
}
