import { openUploadedNotice } from './inbox-helpers';
import { openNoticeDetails } from './noticeDetails';
import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { demos } from '../../shared/fixtures';
import { chooseTheme } from './appearance-helpers';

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
      const open = indexedDB.open('notice-instructions-saved');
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
  await expect(page).toHaveTitle(/UniVis/);
  await expect(page.getByRole('link', { name: 'UniVis home' })).toBeVisible();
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
  await openUploadedNotice(page);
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
    .toBeLessThanOrEqual(320);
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
  await chooseTheme(page, 'Light');
  await page.screenshot({
    path: testInfo.outputPath('saved-library-light.png'),
    fullPage: true,
  });
  await page
    .getByRole('button', { name: `Open instructions: ${title}`, exact: true })
    .click();
  await openNoticeDetails(page);
  await expect(
    page.getByRole('heading', { name: 'Check these details' }),
  ).toBeVisible();
  await expect(page.locator('.deadline-card')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Contact', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.contact-list')).toHaveCount(1);
  await expect(page.locator('[data-question]')).toHaveCount(0);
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
  await openNoticeDetails(page);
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
        const request = indexedDB.open('notice-instructions-saved');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction(['instructions', 'summaries'], 'readwrite');
          tx.objectStore('instructions').put({
            id: 'damaged-entry',
            schema_version: 1,
            result: { invalid: true },
          });
          tx.objectStore('summaries').put({
            id: 'damaged-entry',
            createdAt: '',
            title: 'Unreadable saved notice',
            synthetic: false,
            imageName: '',
            thumbnail: null,
            unreadableMessage: 'This saved notice could not be opened safely.',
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
  await openNoticeDetails(page);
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
  await openNoticeDetails(page);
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

test('document progress survives save, rapid taps, reload, and local backup restoration', async ({
  page,
}) => {
  const title = demos[0].analysis.document.title_english;
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await openNoticeDetails(page);
  const checkboxes = page.getByRole('checkbox');
  await checkboxes.first().check();
  await page
    .getByRole('button', { name: 'Save instructions', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Saved', exact: true }),
  ).toBeDisabled();
  // A quick check/uncheck/check must end with the final state committed.
  await checkboxes.nth(1).check();
  await checkboxes.nth(1).uncheck();
  await checkboxes.nth(1).check();
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const request = indexedDB.open('notice-instructions-saved');
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        try {
          const records = await new Promise<
            Array<{ checkedDocumentIds: string[] }>
          >((resolve, reject) => {
            const tx = db.transaction('instructions');
            const read = tx.objectStore('instructions').getAll();
            tx.oncomplete = () => resolve(read.result);
            tx.onabort = () => reject(tx.error);
          });
          return records[0].checkedDocumentIds.length;
        } finally {
          db.close();
        }
      }),
    )
    .toBe(2);
  const original = (await savedImages(page))[0];
  await page.reload();
  await page
    .getByRole('button', { name: 'Saved instructions', exact: true })
    .click();
  await page
    .getByRole('button', { name: `Open instructions: ${title}`, exact: true })
    .click();
  await openNoticeDetails(page);
  await expect(page.getByRole('checkbox').first()).toBeChecked();
  await expect(page.getByRole('checkbox').nth(1)).toBeChecked();
  await page
    .getByRole('button', { name: 'Saved instructions', exact: true })
    .click();
  const downloading = page.waitForEvent('download');
  await page
    .getByRole('button', { name: 'Export backup', exact: true })
    .click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(
    /^univis-backup-\d{4}-\d{2}-\d{2}\.json$/,
  );
  const path = await download.path();
  expect(path).not.toBeNull();
  const bytes = await readFile(path!);
  const backup = JSON.parse(bytes.toString('utf8'));
  expect(backup.entries[0].checkedDocumentIds).toHaveLength(2);
  expect(backup.entries[0].result.debug).toBeNull();
  await page
    .getByRole('button', {
      name: `Delete saved instructions: ${title}`,
      exact: true,
    })
    .click();
  await expect(
    page.getByRole('heading', { name: 'No saved instructions yet.' }),
  ).toBeVisible();
  await page.getByLabel('Import UniVis backup').setInputFiles({
    name: download.suggestedFilename(),
    mimeType: 'application/json',
    buffer: bytes,
  });
  await expect(
    page.getByText('1 notice imported on this device.', { exact: true }),
  ).toBeVisible();
  expect((await savedImages(page))[0].hash).toBe(original.hash);
  await page
    .getByRole('button', { name: `Open instructions: ${title}`, exact: true })
    .click();
  await openNoticeDetails(page);
  await expect(page.getByRole('checkbox').first()).toBeChecked();
  await expect(page.getByRole('checkbox').nth(1)).toBeChecked();
});

test('a duplicate in a backup aborts every imported record and metadata entry', async ({
  page,
}) => {
  const title = demos[0].analysis.document.title_english;
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await openNoticeDetails(page);
  await page
    .getByRole('button', { name: 'Save instructions', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Saved', exact: true }),
  ).toBeDisabled();
  await page
    .getByRole('button', { name: 'Saved instructions', exact: true })
    .click();
  const downloading = page.waitForEvent('download');
  await page
    .getByRole('button', { name: 'Export backup', exact: true })
    .click();
  const download = await downloading;
  const backup = JSON.parse(await readFile((await download.path())!, 'utf8'));
  const newId = '00000000-0000-4000-8000-000000000077';
  backup.entries = [{ ...backup.entries[0], id: newId }, backup.entries[0]];
  await page.getByLabel('Import UniVis backup').setInputFiles({
    name: 'duplicate-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await expect(page.getByRole('alert')).toContainText(
    'No notices were imported',
  );
  const entries = await savedImages(page);
  expect(entries).toHaveLength(1);
  expect(entries.some((entry) => entry.id === newId)).toBe(false);
  expect(
    await page.evaluate(async () => {
      const open = indexedDB.open('notice-instructions-saved');
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      try {
        return await new Promise<number>((resolve, reject) => {
          const tx = db.transaction('summaries');
          const count = tx.objectStore('summaries').count();
          tx.oncomplete = () => resolve(count.result);
          tx.onabort = () => reject(tx.error);
        });
      } finally {
        db.close();
      }
    }),
  ).toBe(1);
  await expect(
    page.getByRole('button', {
      name: `Open instructions: ${title}`,
      exact: true,
    }),
  ).toBeVisible();
});

test('version-one originals migrate without rewriting and the library pages metadata before loading a photo', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const getAll = IDBObjectStore.prototype.getAll;
    const reads: string[] = [];
    Reflect.set(window, '__savedGetAllReads', reads);
    IDBObjectStore.prototype.getAll = function (...args) {
      reads.push(this.name);
      return getAll.apply(this, args);
    };
  });
  await page.goto('/');
  const original = await sharp({
    create: { width: 640, height: 900, channels: 3, background: '#eff7f0' },
  })
    .png()
    .toBuffer();
  // Reconstruct the exact previously published schema, not a partial hybrid
  // of old metadata with current action/fact/contact fields.
  const previous = structuredClone(demos[0].analysis);
  Reflect.deleteProperty(previous, 'priority_signals');
  previous.action_links = previous.action_links.flatMap((link) => {
    if (link.section === 'contact') return [];
    const value = {
      ...link,
      step: previous.action_flow.find((action) => action.id === link.action_id)!
        .step,
      index: previous[link.section].findIndex(
        (fact) => fact.id === link.fact_id,
      ),
    };
    Reflect.deleteProperty(value, 'action_id');
    Reflect.deleteProperty(value, 'fact_id');
    return [value];
  });
  for (const section of [
    'eligibility',
    'requirements',
    'documents_required',
    'benefits',
    'warnings',
    'additional_information',
    'locations',
    'extracted_information',
  ] as const) {
    for (const fact of previous[section])
      for (const field of ['id', 'stage', 'visual'])
        Reflect.deleteProperty(fact, field);
  }
  Reflect.deleteProperty(previous.contact, 'method');
  for (const fact of Object.values(previous.contact))
    if (fact)
      for (const field of ['id', 'stage', 'visual'])
        Reflect.deleteProperty(fact, field);
  for (const action of previous.action_flow)
    for (const field of [
      'id',
      'stage',
      'participation',
      'condition',
      'attach_to_action_id',
      'attachment_source_quote',
    ])
      Reflect.deleteProperty(action, field);
  for (const deadline of previous.deadlines) {
    Reflect.deleteProperty(deadline, 'id');
    Reflect.deleteProperty(deadline, 'calendar');
    Reflect.set(deadline, 'start', null);
    Reflect.set(deadline, 'end', null);
  }
  await page.evaluate(
    async ({ analysis, base64 }) => {
      const request = indexedDB.open('notice-instructions-saved', 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore('instructions', { keyPath: 'id' });
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const image = new Blob(
        [Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))],
        { type: 'image/png' },
      );
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('instructions', 'readwrite');
          for (let number = 1; number <= 13; number++) {
            const id = `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
            tx.objectStore('instructions').add({
              id,
              createdAt: new Date(Date.UTC(2026, 9, number)).toISOString(),
              schema_version: 1,
              imageName: `phone-${number}.png`,
              image,
              result: {
                analysis: {
                  ...analysis,
                  document: {
                    ...analysis.document,
                    title_english: `Legacy notice ${number}`,
                  },
                },
                synthetic: false,
                debug: null,
              },
            });
          }
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
        });
      } finally {
        db.close();
      }
    },
    { analysis: previous, base64: original.toString('base64') },
  );
  await page
    .getByRole('button', { name: 'Saved instructions', exact: true })
    .click();
  await expect(page.locator('.saved-card')).toHaveCount(12);
  await expect(page.getByText('13 saved', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Legacy notice 13', exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => Reflect.get(window, '__savedGetAllReads')),
  ).toEqual([]);
  await page.getByRole('button', { name: 'Load more', exact: true }).click();
  await expect(page.locator('.saved-card')).toHaveCount(13);
  await expect(
    page.getByRole('button', { name: 'Load more', exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole('button', {
      name: 'Open instructions: Legacy notice 13',
      exact: true,
    })
    .click();
  await openNoticeDetails(page);
  await expect(page.getByRole('checkbox').first()).not.toBeChecked();
  await page
    .locator('summary')
    .filter({ hasText: 'View original image' })
    .click();
  await expect
    .poll(() =>
      page
        .locator('.original-image-view img')
        .evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBe(640);
  const migrated = await savedImages(page);
  expect(migrated).toHaveLength(13);
  expect(
    migrated.every(
      (entry) =>
        entry.hash === createHash('sha256').update(original).digest('hex'),
    ),
  ).toBe(true);
});
