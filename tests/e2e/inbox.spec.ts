import { test, expect } from '@playwright/test';
import sharp from 'sharp';
import { blankProfile } from '../../shared/profile';
import { overviewFixture } from '../overviewFixture';
import { demos } from '../../shared/fixtures';

test('a ranked multi-image inbox shows linked overviews and title-only skipped notices, then reuses full details', async ({
  page,
}, info) => {
  const profile = blankProfile();
  profile.categories.research = 'priority';
  profile.categories.events = 'avoid';
  await page.addInitScript(
    (profile) =>
      localStorage.setItem(
        'visnotice-profile-v1',
        JSON.stringify({ version: 1, profile, feedback: [] }),
      ),
    profile,
  );
  let active = 0,
    maximum = 0,
    overviews = 0,
    details = 0;
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), live_available: true },
    });
  });
  await page.route('**/api/overview', async (route) => {
    overviews++;
    active++;
    maximum = Math.max(maximum, active);
    const request = route.request();
    const form = await new Request(request.url(), {
      method: 'POST',
      headers: request.headers(),
      body: new Uint8Array(request.postDataBuffer()!),
    }).formData();
    const file = form.get('image') as File;
    const kind = file.name.startsWith('event')
      ? 'event'
      : file.name.startsWith('scholarship')
        ? 'scholarship'
        : 'research';
    const overview = overviewFixture(kind);
    if (file.name.startsWith('uncertain')) {
      overview.title = 'Unclear research notice';
      overview.coverage = 'limited';
      overview.uncertainties = ['The eligibility line is blurry'];
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
    active--;
    await route.fulfill({ json: { overview, timing_ms: 100 } });
  });
  await page.route('**/api/analyze', (route) => {
    details++;
    return route.fulfill({
      json: { analysis: demos[0].analysis, debug: null, synthetic: false },
    });
  });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  const names = ['event', 'scholarship', 'research', 'uncertain'];
  const files = await Promise.all(
    names.map(async (name, index) => ({
      name: `${name}.png`,
      mimeType: 'image/png',
      buffer: await sharp({
        create: {
          width: 500,
          height: 800,
          channels: 3,
          background: { r: 200 + index * 10, g: 220, b: 230 },
        },
      })
        .png()
        .toBuffer(),
    })),
  );
  await page.getByLabel('Upload notice image').setInputFiles(files);
  await expect(
    page.getByRole('button', { name: 'Read 4 notices' }),
  ).toBeEnabled();
  expect(overviews).toBe(0);
  expect(details).toBe(0);
  await page.getByRole('button', { name: 'Read 4 notices' }).click();
  await expect(page.getByText('4 of 4 overviews ready')).toBeVisible();
  expect(maximum).toBeLessThanOrEqual(2);
  expect(overviews).toBe(4);
  expect(details).toBe(0);
  await expect(page.locator('.inbox-list > article').first()).toHaveAttribute(
    'data-priority',
    'important',
  );
  await expect(
    page.locator('.inbox-important .inbox-overview button'),
  ).toHaveCount(6);
  await expect(page.locator('.inbox-potential .inbox-overview')).toHaveCount(1);
  await expect(page.locator('.inbox-skippable .inbox-overview')).toHaveCount(0);
  await expect(page.locator('.inbox-skipped')).not.toHaveAttribute('open');
  await expect(
    page.locator('span.inbox-check').filter({ hasText: 'Needs checking' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('radio', { name: 'Dark', exact: true }).check();
  await page.getByRole('radio', { name: 'Extra large', exact: true }).check();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  if (info.project.name === 'mobile')
    await page.setViewportSize({ width: 320, height: 760 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath('ranked-inbox-dark-large.png'),
    fullPage: true,
  });
  const research = page.locator(
    'article[aria-label="Student research recruitment"]',
  );
  await research.getByRole('button', { name: 'Apply September 1–20.' }).click();
  const date = page.locator(
    `[id$="-fact-${demos[0].analysis.deadlines[0].id}"]`,
  );
  await expect(date).toBeFocused();
  expect(details).toBe(1);
  await page
    .getByRole('button', { name: 'Back to notices', exact: true })
    .click();
  await page
    .getByRole('combobox', { name: 'Show', exact: true })
    .selectOption('important');
  await expect(page.locator('.inbox-list > article')).toHaveCount(2);
  await page
    .locator('article[aria-label="Student research recruitment"]')
    .getByRole('button', { name: 'View details', exact: true })
    .click();
  await expect(page.locator('.instruction-result')).toBeVisible();
  expect(details).toBe(1);
  await page
    .getByRole('button', { name: 'Back to notices', exact: true })
    .click();
  await expect(
    page.getByRole('combobox', { name: 'Show', exact: true }),
  ).toHaveValue('important');
  expect(overviews).toBe(4);
  expect(errors).toEqual([]);
});

test('a broken image in a selection does not prevent a valid neighbor from being added', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  const good = await sharp({
    create: { width: 300, height: 450, channels: 3, background: 'white' },
  })
    .png()
    .toBuffer();
  await page.getByLabel('Upload notice image').setInputFiles([
    {
      name: 'bad.png',
      mimeType: 'image/png',
      buffer: Buffer.from('not an image'),
    },
    { name: 'good.png', mimeType: 'image/png', buffer: good },
  ]);
  await expect(page.getByRole('alert')).toContainText('could not be added');
  await expect(
    page.getByRole('button', { name: 'Remove good.png' }),
  ).toBeVisible();
});
