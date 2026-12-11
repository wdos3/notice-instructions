import { openUploadedNotice } from './inbox-helpers';
import { openNoticeDetails } from './noticeDetails';
import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { randomBytes } from 'node:crypto';
import { demos } from '../../shared/fixtures';
import { chooseTheme } from './appearance-helpers';
import { posterFixture } from '../posterFixture';
import { overviewFixture } from '../overviewFixture';

test('system theme, saved choice, and dark result cards', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Settings', exact: true }),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({
    path: testInfo.outputPath('dark-landing.png'),
    fullPage: true,
  });
  await chooseTheme(page, 'Light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await chooseTheme(page, 'Dark');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await openNoticeDetails(page);
  await expect(
    page.getByRole('heading', {
      name: demos[0].analysis.document.title_english,
      exact: true,
    }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('dark-result.png'),
    fullPage: true,
  });
});

test('image upload previews the original and prepares a large photo below the host limit', async ({
  page,
}) => {
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), live_available: true },
    });
  });
  let uploadedBytes = 0;
  let jpegUpload = false;
  await page.route('**/api/analyze', (route) => {
    const body = route.request().postDataBuffer()!;
    uploadedBytes = body.length;
    jpegUpload = body
      .subarray(0, 500)
      .toString()
      .includes('Content-Type: image/jpeg');
    return route.fulfill({
      json: { analysis: demos[0].analysis, debug: null, synthetic: false },
    });
  });
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Take Photo', exact: true }),
  ).toBeEnabled();
  await expect(page.getByLabel('Take notice photo')).toHaveCount(0);
  await expect(page.getByLabel('Upload notice image')).not.toHaveAttribute(
    'capture',
  );
  const photo = await sharp(randomBytes(1500 * 1500 * 3), {
    raw: { width: 1500, height: 1500, channels: 3 },
  })
    .png()
    .toBuffer();
  expect(photo.length).toBeGreaterThan(4_000_000);
  await page.getByLabel('Upload notice image').setInputFiles({
    name: 'large-phone-photo.png',
    mimeType: 'image/png',
    buffer: photo,
  });
  await expect(
    page.getByAltText('Preview of the selected notice'),
  ).toBeVisible();
  expect(uploadedBytes).toBe(0);
  await openUploadedNotice(page);
  await expect(
    page.getByRole('heading', {
      name: demos[0].analysis.document.title_english,
      exact: true,
    }),
  ).toBeVisible();
  expect(uploadedBytes).toBeLessThan(4_065_536);
  expect(jpegUpload).toBe(true);
});

test('landing, three real demo API paths, source transparency, and responsive flow', async ({
  page,
  request,
}, testInfo) => {
  const health = await request.get('/api/health');
  expect(health.ok()).toBe(true);
  await page.goto('/');
  await expect(
    page.getByRole('heading', {
      name: 'Find the notices that matter to you',
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByText(
      'Photo analysis is unavailable. You can still try an example.',
    ),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('landing.png'),
    fullPage: true,
  });

  for (const demo of demos) {
    await page.getByRole('button', { name: new RegExp(demo.title) }).click();
    await openNoticeDetails(page);
    await expect(
      page.getByRole('heading', {
        name: demo.analysis.document.title_english,
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText('Sample notice · Made for this demo.'),
    ).toBeVisible();
    expect(await page.locator('.instruction-flow > li').count()).toBe(
      demo.analysis.action_flow.length,
    );
    expect(
      await page
        .locator('.instruction-result section[data-priority]')
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute('data-priority')),
        ),
    ).toEqual(['important', 'potential']);
    await expect(page.locator('[data-question]')).toHaveCount(0);
    await expect(page.locator('.notice-classification')).toBeVisible();
    await expect(
      page.locator('.notice-classification .classification-reason'),
    ).not.toBeEmpty();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);

    if (demo.id === 'research') {
      const first = await page
        .locator('.instruction-flow > li')
        .nth(0)
        .boundingBox();
      const second = await page
        .locator('.instruction-flow > li')
        .nth(1)
        .boundingBox();
      expect(first).not.toBeNull();
      expect(second).not.toBeNull();
      if (testInfo.project.name === 'mobile')
        expect(second!.y).toBeGreaterThan(first!.y);
      else {
        expect(second!.x).toBeGreaterThan(first!.x);
        expect(Math.abs(second!.y - first!.y)).toBeLessThan(5);
      }
      const checkbox = page.getByRole('checkbox', {
        name: 'Research plan',
        exact: true,
      });
      await checkbox.check();
      await expect(checkbox).toBeChecked();
    }
    if (demo.id === 'scholarship') {
      await expect(
        page.getByRole('heading', {
          name: 'Check these details',
        }),
      ).toBeVisible();
      await expect(page.locator('.deadline-card')).toHaveCount(0);
    }
    if (demo.id === 'event')
      await expect(page.locator('.document-checklist')).toHaveCount(0);

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: testInfo.outputPath(`${demo.id}-summary.png`),
    });

    await page
      .locator('summary')
      .filter({ hasText: 'View extracted information' })
      .click();
    await expect(
      page
        .locator('.metadata-list dd')
        .getByText(demo.analysis.document.title_original!, { exact: true }),
    ).toBeVisible();
    await page
      .locator('summary')
      .filter({ hasText: 'View original image' })
      .click();
    const original = page.locator('.original-image-view img');
    await expect(original).toBeVisible();
    expect(
      await original.evaluate(
        (element: HTMLImageElement) =>
          element.complete && element.naturalWidth > 0,
      ),
    ).toBe(true);
    await expect(
      page.getByText('Developer details', { exact: true }),
    ).toHaveCount(0);
    await page.screenshot({
      path: testInfo.outputPath(`${demo.id}.png`),
      fullPage: true,
    });
    await page.getByRole('button', { name: 'Try another notice' }).click();
  }
});

test('real uploaded image gets preview and understandable unavailable-server error', async ({
  page,
}) => {
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    const config = await response.json();
    await route.fulfill({
      response,
      json: { ...config, live_available: true },
    });
  });
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  const image = await sharp({
    create: { width: 420, height: 600, channels: 3, background: 'white' },
  })
    .png()
    .toBuffer();
  await page.getByLabel('Upload notice image').setInputFiles({
    name: 'phone-notice.png',
    mimeType: 'image/png',
    buffer: image,
  });
  await expect(
    page.getByAltText('Preview of the selected notice'),
  ).toBeVisible();
  await expect(page.getByText('phone-notice.png')).toBeVisible();
  await page.getByRole('button', { name: 'Read notice', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Live analysis is not configured yet',
  );
  await expect(
    page.getByRole('button', { name: 'Retry poster detection' }),
  ).toBeEnabled();
  await expect(
    page.getByAltText('Preview of the selected notice'),
  ).toBeVisible();
});

test('upload to instructions browser workflow with a clearly injected API fixture', async ({
  page,
}) => {
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    const config = await response.json();
    await route.fulfill({
      response,
      json: { ...config, live_available: true },
    });
  });
  await page.route('**/api/analyze', async (route) => {
    expect(route.request().headers()['content-type']).toContain(
      'multipart/form-data',
    );
    expect(
      route.request().postDataBuffer()?.includes(Buffer.from('name="image"')),
    ).toBe(true);
    await route.fulfill({
      json: { analysis: demos[0].analysis, debug: null, synthetic: true },
    });
  });
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  const image = await sharp({
    create: { width: 400, height: 600, channels: 3, background: 'white' },
  })
    .jpeg()
    .toBuffer();
  await page.getByLabel('Upload notice image').setInputFiles({
    name: 'notice.jpg',
    mimeType: 'image/jpeg',
    buffer: image,
  });
  await openUploadedNotice(page);
  await expect(
    page.getByRole('heading', {
      name: demos[0].analysis.document.title_english,
      exact: true,
    }),
  ).toBeVisible();
  await page
    .locator('summary')
    .filter({ hasText: 'View original image' })
    .click();
  await expect(page.locator('.original-image-view img')).toHaveAttribute(
    'src',
    /^blob:/,
  );
});

test('long model text wraps without horizontal page overflow', async ({
  page,
}) => {
  const analysis = structuredClone(demos[0].analysis);
  analysis.action_flow[0].instruction =
    'VeryLongInstructionWithoutSpaces'.repeat(40);
  await page.route('**/api/demo/research', (route) =>
    route.fulfill({ json: { analysis, debug: null, synthetic: true } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await openNoticeDetails(page);
  await expect(
    page.getByRole('heading', {
      name: analysis.document.title_english,
      exact: true,
    }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test('drag and drop accepts a real photo and unsupported uploads report an error', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  await page.getByLabel('Upload notice image').setInputFiles({
    name: 'notice.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('not an image'),
  });
  await expect(page.getByRole('alert')).toContainText(
    'Choose a JPG, JPEG, PNG, or WEBP',
  );
  const photo = await sharp({
    create: { width: 400, height: 600, channels: 3, background: 'white' },
  })
    .webp()
    .toBuffer();
  const transfer = await page.evaluateHandle(
    (bytes) => {
      const data = new DataTransfer();
      data.items.add(
        new File([new Uint8Array(bytes)], 'dropped-photo.webp', {
          type: 'image/webp',
        }),
      );
      return data;
    },
    [...photo],
  );
  await page
    .locator('.drop-zone')
    .dispatchEvent('drop', { dataTransfer: transfer });
  await expect(
    page.getByAltText('Preview of the selected notice'),
  ).toBeVisible();
  await expect(page.getByText('dropped-photo.webp')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('enabled developer comparison shows successful fixture usage and a partial model failure', async ({
  page,
}) => {
  await page.route('**/api/posters', (route) =>
    route.fulfill({ json: posterFixture() }),
  );
  await page.route('**/api/overview', (route) =>
    route.fulfill({ json: { overview: overviewFixture(), timing_ms: 1 } }),
  );
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    const config = await response.json();
    await route.fulfill({
      response,
      json: {
        ...config,
        live_available: true,
        debug_enabled: true,
        comparison_enabled: true,
        models: ['model-a', 'model-b'],
      },
    });
  });
  await page.route('**/api/compare', (route) =>
    route.fulfill({
      json: {
        results: [
          {
            model: 'model-a',
            error: null,
            result: {
              analysis: demos[0].analysis,
              synthetic: false,
              debug: {
                model: 'model-a',
                duration_ms: 1234,
                input_tokens: 1000,
                output_tokens: 500,
                cached_input_tokens: 0,
                estimated_cost_usd: null,
                schema_validation: 'valid',
                uncertainty_detected: false,
                returned_model: 'model-a',
                service_tier: 'default',
                reasoning_effort: 'low',
                reasoning_tokens: 0,
                cache_write_tokens: 0,
                prompt_version: 'fixture',
                schema_version: 'fixture',
              },
            },
          },
          {
            model: 'model-b',
            result: null,
            error: {
              code: 'API_TIMEOUT',
              message: 'This comparison model took too long. Please try again.',
            },
          },
        ],
      },
    }),
  );
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  const photo = await sharp({
    create: { width: 400, height: 600, channels: 3, background: 'white' },
  })
    .png()
    .toBuffer();
  await page.getByLabel('Upload notice image').setInputFiles({
    name: 'comparison.png',
    mimeType: 'image/png',
    buffer: photo,
  });
  await page.getByRole('button', { name: 'Read notice', exact: true }).click();
  await expect(page.getByText('1 of 1 overviews ready')).toBeVisible();
  await page
    .locator('summary')
    .filter({ hasText: 'Research controls' })
    .click();
  await page
    .getByRole('button', {
      name: 'Compare models: comparison.png',
      exact: true,
    })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Same notice. Different models.' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'model-a', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'model-b', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('alert')).toContainText(
    'This comparison model took too long',
  );
  await page
    .locator('summary')
    .filter({ hasText: 'Developer details' })
    .click();
  await expect(page.getByText('1,000', { exact: true })).toBeVisible();
  await expect(page.getByText('500', { exact: true })).toBeVisible();
  await expect(page.getByText('1.23 seconds', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Unavailable — configure model pricing and usage'),
  ).toBeVisible();
});
