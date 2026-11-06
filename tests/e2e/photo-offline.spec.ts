import { openUploadedNotice } from './inbox-helpers';
import { openNoticeDetails } from './noticeDetails';
import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { demos } from '../../shared/fixtures';

test('local crop and rotation change the analysis copy but save original bytes', async ({
  page,
}) => {
  const photo = await sharp({
    create: { width: 800, height: 1200, channels: 3, background: '#f2eedd' },
  })
    .png()
    .toBuffer();
  let uploaded: Buffer | null = null;
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), live_available: true },
    });
  });
  await page.route('**/api/analyze', async (route) => {
    const request = route.request();
    const form = await new Request(request.url(), {
      method: 'POST',
      headers: request.headers(),
      body: new Uint8Array(request.postDataBuffer()!),
    }).formData();
    const image = form.get('image') as File;
    expect(image.name).toContain('-edited.jpg');
    uploaded = Buffer.from(await image.arrayBuffer());
    await route.fulfill({
      json: { analysis: demos[0].analysis, synthetic: false, debug: null },
    });
  });
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  await page.getByLabel('Upload notice image').setInputFiles({
    name: 'phone-original.png',
    mimeType: 'image/png',
    buffer: photo,
  });
  await page.getByRole('button', { name: 'Adjust photo' }).click();
  const editor = page.getByRole('dialog', { name: 'Adjust photo' });
  await expect(
    editor.getByRole('button', { name: 'Use adjusted photo' }),
  ).toBeEnabled();
  await editor.getByRole('button', { name: 'Rotate', exact: true }).click();
  await editor.getByLabel('Left edge').press('Home');
  for (let i = 0; i < 10; i++)
    await editor.getByLabel('Left edge').press('ArrowRight');
  await editor.getByLabel('Right edge').press('End');
  for (let i = 0; i < 10; i++)
    await editor.getByLabel('Right edge').press('ArrowLeft');
  await editor.getByRole('button', { name: 'Use adjusted photo' }).click();
  await expect(editor).not.toBeVisible();
  await expect(
    page.getByText(
      'Adjusted copy for analysis. Saving keeps the original photo.',
    ),
  ).toBeVisible();
  await openUploadedNotice(page);
  await expect(
    page.getByRole('heading', {
      name: demos[0].analysis.document.title_english,
      exact: true,
    }),
  ).toBeVisible();
  const dimensions = await sharp(uploaded!).metadata();
  expect(dimensions.width).toBe(960);
  expect(dimensions.height).toBe(800);
  await page
    .getByRole('button', { name: 'Save instructions', exact: true })
    .click();
  await expect(
    page.getByText('Saved on this device.', { exact: true }),
  ).toBeVisible();
  const hash = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('notice-instructions-saved');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const rows = await new Promise<Array<{ image: Blob }>>(
      (resolve, reject) => {
        const tx = db.transaction('instructions');
        const request = tx.objectStore('instructions').getAll();
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      },
    );
    db.close();
    return [
      ...new Uint8Array(
        await crypto.subtle.digest(
          'SHA-256',
          await rows[0].image.arrayBuffer(),
        ),
      ),
    ]
      .map((value) => value.toString(16).padStart(2, '0'))
      .join('');
  });
  expect(hash).toBe(createHash('sha256').update(photo).digest('hex'));
});

test('offline reload opens a saved notice and worker caches no API or source content', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await openNoticeDetails(page);
  await page.getByRole('checkbox', { name: 'Application form' }).check();
  await page
    .getByRole('button', { name: 'Save instructions', exact: true })
    .click();
  await expect(
    page.getByText('Saved on this device.', { exact: true }),
  ).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener(
          'controllerchange',
          () => resolve(),
          { once: true },
        ),
      );
  });
  const cached = await page.evaluate(async () => {
    const keys = await caches.keys();
    return (
      await Promise.all(
        keys.map(async (key) =>
          (await (await caches.open(key)).keys()).map(
            (request) => new URL(request.url).pathname,
          ),
        ),
      )
    ).flat();
  });
  expect(cached).toContain('/index.html');
  expect(
    cached.every(
      (path) =>
        path === '/index.html' ||
        path === '/favicon.svg' ||
        path.startsWith('/assets/'),
    ),
  ).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page
    .getByRole('button', { name: 'Saved instructions', exact: true })
    .click();
  await page.getByRole('button', { name: /Open instructions/ }).click();
  await openNoticeDetails(page);
  await expect(
    page.getByRole('heading', {
      name: demos[0].analysis.document.title_english,
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('checkbox', { name: 'Application form' }),
  ).toBeChecked();
  await expect(
    page.getByText(/Offline · Open your saved notices/),
  ).toBeVisible();
  await page.locator('.original-details > summary').click();
  await expect(page.locator('.original-image-view img')).toBeVisible();
});
