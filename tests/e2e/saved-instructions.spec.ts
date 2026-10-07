import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { demos } from '../../shared/fixtures';

async function savedImages(page: Page) {
  return page.evaluate(async () => {
    const records = await new Promise<
      Array<{
        id: string;
        image: Blob;
        imageName: string;
        result: { debug: unknown; synthetic: boolean };
      }>
    >((resolve, reject) => {
      const open = indexedDB.open('notice-instructions-saved', 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('instructions', 'readonly');
        const request = tx.objectStore('instructions').getAll();
        tx.oncomplete = () => {
          db.close();
          resolve(request.result);
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      };
    });
    return Promise.all(
      records.map(async (record) => {
        const digest = await crypto.subtle.digest(
          'SHA-256',
          await record.image.arrayBuffer(),
        );
        return {
          id: record.id,
          imageName: record.imageName,
          imageType: record.image.type,
          hash: [...new Uint8Array(digest)]
            .map((value) => value.toString(16).padStart(2, '0'))
            .join(''),
          debug: record.result.debug,
          synthetic: record.result.synthetic,
        };
      }),
    );
  });
}

test('explicit save keeps the original photo and uncertain instructions through reload, then deletion persists', async ({
  page,
}, testInfo) => {
  const analysis = demos[1].analysis;
  const title = analysis.document.title_english;
  let analysisRequests = 0;
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), live_available: true },
    });
  });
  await page.route('**/api/analyze', (route) => {
    analysisRequests += 1;
    return route.fulfill({
      json: { analysis, debug: null, synthetic: false },
    });
  });
  await page.goto('/');
  await expect(page).toHaveTitle(/VisNotice/);
  await expect(
    page.getByRole('link', { name: 'VisNotice home' }),
  ).toBeVisible();
  await expect(
    page.getByText('Take a photo or upload a Korean notice.'),
  ).toHaveCount(0);
  await expect(page.getByText('See what to do, in English.')).toHaveCount(0);
  const photo = await sharp({
    create: { width: 640, height: 900, channels: 3, background: '#edf2fa' },
  })
    .jpeg()
    .toBuffer();
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  await page.getByLabel('Upload notice image').setInputFiles({
    name: 'my-original-photo.jpg',
    mimeType: 'image/jpeg',
    buffer: photo,
  });
  await page.getByRole('button', { name: 'Generate Instructions' }).click();
  await expect(
    page.getByRole('heading', { name: title, exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Saved instructions', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'No saved instructions yet.' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page
    .getByRole('button', { name: 'Save instructions', exact: true })
    .click();
  await expect(
    page.getByText('Saved on this device.', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Saved', exact: true }),
  ).toBeDisabled();
  const records = await savedImages(page);
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({
    imageName: 'my-original-photo.jpg',
    imageType: 'image/jpeg',
    debug: null,
    hash: createHash('sha256').update(photo).digest('hex'),
  });
  await page.reload();
  await page
    .getByRole('button', { name: 'Saved instructions', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: title, exact: true }),
  ).toBeVisible();
  const preview = page.getByAltText(`Original notice: ${title}`);
  await expect(preview).toBeVisible();
  await expect
    .poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(640);
  if (testInfo.project.name === 'mobile')
    await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('saved-library-dark.png'),
    fullPage: true,
  });
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await page.screenshot({
    path: testInfo.outputPath('saved-library-light.png'),
    fullPage: true,
  });
  await page
    .getByRole('button', { name: `Open instructions: ${title}`, exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Check these details' }),
  ).toBeVisible();
  await expect(page.locator('.deadline-card')).toHaveCount(0);
  await expect(
    page
      .getByRole('region', { name: 'How', exact: true })
      .getByRole('heading', { name: 'Contact', exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Extra', exact: true })
      .getByRole('heading', { name: 'Contact', exact: true }),
  ).toHaveCount(0);
  await page
    .locator('summary')
    .filter({ hasText: 'View original image' })
    .click();
  await expect
    .poll(() =>
      page
        .locator('.original-image-view img')
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBe(640);
  expect(analysisRequests).toBe(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole('button', { name: 'Saved instructions', exact: true })
    .click();
  await page
    .getByRole('button', {
      name: `Delete saved instructions: ${title}`,
      exact: true,
    })
    .click();
  await expect(
    page.getByRole('heading', { name: 'No saved instructions yet.' }),
  ).toBeVisible();
  await page.reload();
  await page
    .getByRole('button', { name: 'Saved instructions', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'No saved instructions yet.' }),
  ).toBeVisible();
  expect(await savedImages(page)).toHaveLength(0);
  expect(analysisRequests).toBe(1);
});

test('saved examples have readable PNG sources and corrupt entries can be deleted without losing healthy ones', async ({
  page,
}) => {
  const title = demos[0].analysis.document.title_english;
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await expect(
    page.getByRole('heading', { name: title, exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Save instructions', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Saved', exact: true }),
  ).toBeDisabled();
  expect((await savedImages(page))[0]).toMatchObject({
    imageType: 'image/png',
    synthetic: true,
  });
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('notice-instructions-saved', 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('instructions', 'readwrite');
          tx.objectStore('instructions').put({
            id: 'damaged-entry',
            schema_version: 1,
            result: { invalid: true },
          });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onabort = () => {
            db.close();
            reject(tx.error);
          };
        };
      }),
  );
  await page.reload();
  await page
    .getByRole('button', { name: 'Saved instructions', exact: true })
    .click();
  await expect(
    page.getByRole('region', { name: 'Unreadable saved items' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: `Open instructions: ${title}`,
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole('button', {
      name: 'Delete unreadable saved item 1',
      exact: true,
    })
    .click();
  await expect(
    page.getByRole('region', { name: 'Unreadable saved items' }),
  ).toHaveCount(0);
  await expect(page.locator('.saved-card')).toHaveCount(1);
  await page
    .getByRole('button', { name: `Open instructions: ${title}`, exact: true })
    .click();
  await expect(
    page.getByText('Sample notice · Made for this demo.'),
  ).toBeVisible();
  await page
    .locator('summary')
    .filter({ hasText: 'View original image' })
    .click();
  const original = page.locator('.original-image-view img');
  await expect(original).toHaveAttribute('src', /^blob:/);
  await expect
    .poll(() => original.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
});

test('blocked browser storage gives an actionable error and retains the current instructions', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw new DOMException(
          'Storage blocked for this test',
          'SecurityError',
        );
      },
    });
  });
  const title = demos[0].analysis.document.title_english;
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await expect(
    page.getByRole('heading', { name: title, exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Save instructions', exact: true })
    .click();
  await expect(page.getByRole('alert')).toContainText(
    'Your browser blocked device storage',
  );
  await expect(
    page.getByRole('button', { name: 'Save instructions', exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole('heading', { name: title, exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Saved instructions', exact: true })
    .click();
  await expect(page.getByRole('alert')).toContainText(
    'Your browser blocked device storage',
  );
  await expect(
    page.getByRole('button', { name: 'Try again', exact: true }),
  ).toBeVisible();
});
