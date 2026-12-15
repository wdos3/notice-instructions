import { openNoticeDetails } from './noticeDetails';
import { expect, test } from '@playwright/test';
import { demos } from '../../shared/fixtures';

test('appearance settings persist and preserve the current notice and checklist', async ({
  page,
}, testInfo) => {
  if (testInfo.project.name === 'mobile')
    await page.setViewportSize({ width: 320, height: 760 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await openNoticeDetails(page);
  await page
    .getByRole('checkbox', { name: 'Research plan', exact: true })
    .check();
  const title = page.getByRole('heading', {
    name: demos[0].analysis.document.title_english,
    exact: true,
  });
  const initialTextSize = await page
    .locator('.notice-classification .classification-reason')
    .evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(
    page.getByRole('radio', { name: 'Dark', exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole('radio', { name: 'Standard', exact: true }),
  ).toBeChecked();
  await expect(title).not.toBeVisible();
  const saveSettings = page.getByRole('button', { name: 'Save settings' });
  await expect(
    page.getByRole('radio', { name: 'Green', exact: true }),
  ).toBeChecked();
  const priorityColor = await page
    .locator('html')
    .evaluate((root) =>
      getComputedStyle(root).getPropertyValue('--important-accent'),
    );
  await page.getByRole('radio', { name: 'Blue', exact: true }).check();
  await expect(saveSettings).toHaveCSS(
    'background-color',
    'rgb(164, 201, 255)',
  );
  expect(
    await page
      .locator('html')
      .evaluate((root) =>
        getComputedStyle(root).getPropertyValue('--important-accent'),
      ),
  ).toBe(priorityColor);
  await page.getByRole('radio', { name: 'Light', exact: true }).check();
  await expect(saveSettings).toHaveCSS('background-color', 'rgb(36, 91, 152)');
  for (const [name, size] of [
    ['Large', '18px'],
    ['Extra large', '20px'],
    ['Standard', '16px'],
    ['Extra large', '20px'],
  ]) {
    await page.getByRole('radio', { name, exact: true }).check();
    await expect(page.locator('html')).toHaveCSS('font-size', size);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Settings', exact: true }),
  ).toBeFocused();
  await expect(title).toBeVisible();
  const enlargedTextSize = await page
    .locator('.notice-classification .classification-reason')
    .evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(enlargedTextSize).toBeGreaterThan(initialTextSize);
  await expect(
    page.getByRole('checkbox', { name: 'Research plan', exact: true }),
  ).toBeChecked();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('extra-large-result.png'),
    fullPage: true,
  });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'blue');
  await expect(page.locator('html')).toHaveCSS('font-size', '20px');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(
    page.getByRole('radio', { name: 'Light', exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole('radio', { name: 'Blue', exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole('radio', { name: 'Extra large', exact: true }),
  ).toBeChecked();
});

test('settings return to the saved library without discarding the open notice', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await openNoticeDetails(page);
  await page
    .getByRole('button', { name: 'Save instructions', exact: true })
    .click();
  await expect(
    page.getByText('Saved on this device.', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Saved instructions', exact: true })
    .click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('radio', { name: 'Dark', exact: true }).check();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(
    page.getByRole('button', {
      name: `Open instructions: ${demos[0].analysis.document.title_english}`,
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole('button', {
      name: `Open instructions: ${demos[0].analysis.document.title_english}`,
      exact: true,
    })
    .click();
  await openNoticeDetails(page);
  await expect(
    page.getByRole('heading', {
      name: demos[0].analysis.document.title_english,
      exact: true,
    }),
  ).toBeVisible();
});
