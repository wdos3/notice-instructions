import { expect, type Page } from '@playwright/test';

export async function chooseTheme(page: Page, theme: 'Light' | 'Dark') {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Settings', exact: true }),
  ).toBeVisible();
  await page.getByRole('radio', { name: theme, exact: true }).check();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-theme',
    theme.toLowerCase(),
  );
}
