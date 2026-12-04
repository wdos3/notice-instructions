import { test, expect } from '@playwright/test';
import sharp from 'sharp';
import { blankProfile } from '../../shared/profile';
import { overviewFixture } from '../overviewFixture';
import { demos } from '../../shared/fixtures';
import { posterFixture } from '../posterFixture';

test('compact overview cards use icon facts, inline priority and collapsed filters without empty fields', async ({
  page,
}, info) => {
  let modelCalls = 0;
  page.on('request', (request) => {
    if (/\/api\/(posters|overview|analyze|compare)$/.test(request.url()))
      modelCalls++;
  });
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), live_available: true },
    });
  });
  const scene = posterFixture();
  scene.scene.posters[0].confidence = 0.91;
  scene.scene.posters[0].retake_reason = 'A small right margin is covered.';
  scene.scene.posters[0].bounds.right = 0.5;
  scene.scene.posters.push({
    ...scene.scene.posters[0],
    bounds: { left: 0.5, top: 0, right: 1, bottom: 1 },
    label: 'Optional service',
  });
  await page.route('**/api/posters', (route) => route.fulfill({ json: scene }));
  const safety = overviewFixture();
  safety.title = 'Fire Safety System Construction';
  safety.language = 'en';
  safety.points = [
    {
      section: 'context',
      text: 'Fire alarms may sound during construction at Adam Hall.',
      source_quote: 'Fire alarms may sound during construction at Adam Hall.',
    },
    {
      section: 'deadlines',
      text: 'Construction is on September 19, 2026, from 9:00 AM to 12:00 PM.',
      source_quote: 'September 19, 2026, 9:00 AM–12:00 PM',
    },
    {
      section: 'locations',
      text: 'The construction affects Adam Hall.',
      source_quote: 'Adam Hall',
    },
  ];
  safety.topics = [{ category: 'support', point: 0 }];
  safety.purpose = 'change';
  safety.purpose_point = 0;
  safety.audience = null;
  safety.compact_facts = [
    { kind: 'date', text: 'Sep 19, 2026', point: 1 },
    { kind: 'time', text: '9:00 AM–12:00 PM', point: 1 },
    { kind: 'location', text: 'Adam Hall', point: 2 },
  ];
  const service = overviewFixture();
  service.title = 'Sogam Bot Beta Service';
  service.language = 'en';
  service.points = [
    {
      section: 'context',
      text: 'Try the university’s new chatbot service.',
      source_quote: 'Try the university’s new chatbot service.',
    },
  ];
  service.topics = [{ category: 'support', point: 0 }];
  service.audience = null;
  service.purpose_point = 0;
  service.follow_up = 'optional_steps';
  service.compact_facts = [];
  await page.route('**/api/overview', async (route) => {
    const request = route.request();
    const form = await new Request(request.url(), {
      method: 'POST',
      headers: request.headers(),
      body: new Uint8Array(request.postDataBuffer()!),
    }).formData();
    await route.fulfill({
      json: {
        overview: (form.get('image') as File).name.includes('poster-2')
          ? service
          : safety,
        timing_ms: 1,
        retake_reason: null,
      },
    });
  });
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  const image = await sharp({
    create: { width: 800, height: 600, channels: 3, background: '#eee' },
  })
    .png()
    .toBuffer();
  await page.getByLabel('Upload notice image').setInputFiles({
    name: 'two-synthetic-posters.png',
    mimeType: 'image/png',
    buffer: image,
  });
  const selectedPhoto = page.getByRole('button', {
    name: 'Enlarge photo: two-synthetic-posters.png',
    exact: true,
  });
  await selectedPhoto.click();
  await expect(
    page.getByRole('dialog', { name: 'Photo preview' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Show original photo' }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Close photo preview' }).click();
  await expect(selectedPhoto).toBeFocused();
  expect(modelCalls).toBe(0);
  await page.getByRole('button', { name: 'Read notice', exact: true }).click();
  await expect(page.getByText('2 of 2 overviews ready')).toBeVisible();
  const photoOverview = page.getByRole('region', { name: 'Photo overview' });
  const safetyRegion = photoOverview.getByRole('button', {
    name: `Show overview: ${safety.title} (Important)`,
    exact: true,
  });
  await expect(photoOverview.getByRole('img')).toHaveCount(1);
  await expect(safetyRegion).toHaveAttribute('data-priority', 'important');
  await safetyRegion.focus();
  await safetyRegion.press('Enter');
  const safetyCard = page.getByRole('article', {
    name: safety.title,
    exact: true,
  });
  await expect(safetyCard).toBeFocused();
  await expect(safetyCard).toBeInViewport();
  await expect(page.getByText(/New photo needed/)).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Retake poster', exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText('Why this level?', { exact: true })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole('combobox', { name: 'Show', exact: true }),
  ).toBeHidden();
  const important = page.getByRole('article', {
    name: safety.title,
    exact: true,
  });
  const optional = page.getByRole('article', {
    name: service.title,
    exact: true,
  });
  await expect(important.getByText('Important', { exact: true })).toBeVisible();
  await expect(
    important.getByText('Requirement or change.', { exact: true }),
  ).toBeVisible();
  await expect(important.locator('.inbox-summary')).toHaveText(
    safety.points[0].text,
  );
  for (const text of ['Sep 19, 2026', '9:00 AM–12:00 PM', 'Adam Hall'])
    await expect(
      important.getByRole('button', { name: text, exact: true }).locator('svg'),
    ).toBeVisible();
  await expect(optional.locator('.inbox-facts')).toHaveCount(0);
  await expect(
    optional.getByText('Optional participation.', { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .locator('.inbox-results')
    .screenshot({ path: info.outputPath('compact-overviews.png') });
  await page.getByText('Filters', { exact: true }).click();
  await page
    .getByRole('combobox', { name: 'Show', exact: true })
    .selectOption('important');
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(important).toBeVisible();
  await page
    .getByRole('combobox', { name: 'Show', exact: true })
    .selectOption('all');
  await page.getByText('Filters', { exact: true }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('radio', { name: 'Dark', exact: true }).check();
  await page.getByRole('radio', { name: 'Extra large', exact: true }).check();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.setViewportSize({ width: 320, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .locator('.inbox-results')
    .screenshot({ path: info.outputPath('compact-overviews-dark-large.png') });
  const previewButton = important.getByRole('button', {
    name: `Enlarge photo: ${safety.title}`,
    exact: true,
  });
  await page.context().setOffline(true);
  await previewButton.click();
  const preview = page.getByRole('dialog', { name: 'Photo preview' });
  await expect(preview).toBeVisible();
  const poster = preview.getByRole('img', { name: 'Enlarged notice photo' });
  await expect(poster).toHaveJSProperty('naturalWidth', 400);
  await expect(poster).toHaveJSProperty('naturalHeight', 600);
  await expect(
    preview.getByRole('button', { name: 'Close photo preview' }),
  ).toBeFocused();
  await preview.getByRole('slider', { name: 'Zoom' }).fill('250');
  await expect(preview.getByText('250%', { exact: true })).toBeVisible();
  expect(
    await preview
      .locator('.source-image-viewport')
      .evaluate((element) => element.scrollWidth > element.clientWidth),
  ).toBe(true);
  await preview.getByRole('button', { name: 'Show original photo' }).click();
  await expect(
    preview.getByRole('img', { name: 'Original board photo' }),
  ).toHaveJSProperty('naturalWidth', 800);
  await expect(preview.getByText('100%', { exact: true })).toBeVisible();
  await preview.getByRole('button', { name: 'Show poster crop' }).click();
  await expect(poster).toHaveJSProperty('naturalWidth', 400);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await preview.screenshot({
    path: info.outputPath('photo-preview-dark-large.png'),
  });
  await page.keyboard.press('Escape');
  await expect(preview).toHaveCount(0);
  await expect(previewButton).toBeFocused();
  expect(modelCalls).toBe(3);
  await page.context().setOffline(false);
});

test('one board produces separate original-resolution crops and a targeted retake preserves its neighbor', async ({
  page,
}, info) => {
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), live_available: true },
    });
  });
  let detections = 0;
  await page.route('**/api/posters', (route) => {
    detections++;
    const scene = posterFixture();
    scene.scene.posters[0].bounds.right = 0.5;
    scene.scene.posters.push({
      ...scene.scene.posters[0],
      label: 'Right poster',
      bounds: { left: 0.5, top: 0, right: 1, bottom: 1 },
      retake_reason: 'Small print is blurred.',
    });
    return route.fulfill({ json: scene });
  });
  const uploaded: Array<{ name: string; width?: number; height?: number }> = [];
  await page.route('**/api/overview', async (route) => {
    const request = route.request();
    const form = await new Request(request.url(), {
      method: 'POST',
      headers: request.headers(),
      body: new Uint8Array(request.postDataBuffer()!),
    }).formData();
    const file = form.get('image') as File;
    const meta = await sharp(Buffer.from(await file.arrayBuffer())).metadata();
    uploaded.push({ name: file.name, width: meta.width, height: meta.height });
    if (file.name.includes('poster-2'))
      return route.fulfill({
        status: 422,
        json: {
          error: {
            code: 'UNREADABLE_DOCUMENT',
            message: 'Blur covers the right poster. Please retake it.',
          },
        },
      });
    const overview = overviewFixture();
    overview.title = file.name.startsWith('close')
      ? 'Replacement poster'
      : 'Left poster';
    return route.fulfill({ json: { overview, timing_ms: 10 } });
  });
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  const board = await sharp({
    create: { width: 800, height: 600, channels: 3, background: '#7cabab' },
  })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
  await page.getByLabel('Upload notice image').setInputFiles({
    name: 'board.jpg',
    mimeType: 'image/jpeg',
    buffer: board,
  });
  await page.getByRole('button', { name: 'Read notice', exact: true }).click();
  await expect(page.locator('article[aria-label="Left poster"]')).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: 'Upload replacement poster',
      exact: true,
    }),
  ).toBeVisible();
  expect(uploaded).toHaveLength(2);
  expect(
    uploaded.every((file) => file.width === 300 && file.height === 800),
  ).toBe(true);
  if (info.project.name === 'mobile') {
    await page.setViewportSize({ width: 320, height: 760 });
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('radio', { name: 'Dark', exact: true }).check();
    await page.getByRole('radio', { name: 'Extra large', exact: true }).check();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath('poster-retake-needed.png'),
    fullPage: true,
  });
  await page
    .getByRole('button', { name: 'Enlarge photo: Right poster', exact: true })
    .click();
  const preview = page.getByRole('dialog', { name: 'Photo preview' });
  await expect(
    preview.getByText('Blur covers the right poster. Please retake it.'),
  ).toBeVisible();
  await expect(
    preview.getByRole('img', { name: 'Enlarged notice photo' }),
  ).toHaveJSProperty('naturalWidth', 300);
  await expect(
    preview.getByRole('img', { name: 'Enlarged notice photo' }),
  ).toHaveJSProperty('naturalHeight', 800);
  await preview.getByRole('button', { name: 'Show original photo' }).click();
  await expect(
    preview.getByRole('img', { name: 'Original board photo' }),
  ).toHaveJSProperty('naturalWidth', 600);
  await preview.getByRole('button', { name: 'Close photo preview' }).click();
  await expect(preview).toHaveCount(0);
  expect(uploaded).toHaveLength(2);
  await page
    .getByRole('button', { name: 'Upload replacement poster', exact: true })
    .click();
  await page.getByLabel('Upload replacement photo').setInputFiles({
    name: 'close.jpg',
    mimeType: 'image/jpeg',
    buffer: board,
  });
  await expect(page.getByText('2 of 2 overviews ready')).toBeVisible();
  await expect(page.locator('article[aria-label="Left poster"]')).toBeVisible();
  const replacementRegion = page.getByRole('button', {
    name: /^Show overview: Replacement poster/,
  });
  const sourcePhoto = page
    .getByRole('region', { name: 'Photo overview' })
    .getByRole('img');
  const originalBox = (await sourcePhoto.boundingBox())!;
  const replacementBox = (await replacementRegion.boundingBox())!;
  expect(replacementBox.x - originalBox.x).toBeCloseTo(
    originalBox.width / 2,
    0,
  );
  expect(replacementBox.width).toBeCloseTo(originalBox.width / 2, 0);
  expect(replacementBox.height).toBeCloseTo(originalBox.height, 0);
  await replacementRegion.click();
  const replacementCard = page.locator(
    '.inbox-related article[aria-label="Replacement poster"]',
  );
  await expect(replacementCard).toBeFocused();
  await expect(replacementCard).toBeInViewport();
  expect(detections).toBe(1);
  expect(uploaded).toHaveLength(3);
  if (info.project.name === 'mobile')
    await page.setViewportSize({ width: 320, height: 760 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath('poster-retake.png'),
    fullPage: true,
  });
});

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
  let detections = 0;
  await page.route('**/api/posters', (route) => {
    const scene = posterFixture();
    if (++detections === 3) {
      scene.scene.posters[0].bounds.right = 0.5;
      scene.scene.posters.push({
        ...scene.scene.posters[0],
        label: 'Uncertain poster',
        bounds: { left: 0.5, top: 0, right: 1, bottom: 1 },
      });
    }
    return route.fulfill({ json: scene });
  });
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
    if (file.name.includes('poster-2')) {
      overview.title = 'Unclear research notice';
      overview.coverage = 'limited';
      overview.uncertainties = ['The eligibility line is blurry'];
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
    active--;
    await route.fulfill({
      json: {
        overview,
        timing_ms: 100,
        retake_reason: file.name.includes('poster-2')
          ? 'The eligibility line is unreadable.'
          : null,
      },
    });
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
  const names = ['event', 'scholarship', 'research'];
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
    page.getByRole('button', { name: 'Read 3 notices' }),
  ).toBeEnabled();
  expect(overviews).toBe(0);
  expect(details).toBe(0);
  await page.getByRole('button', { name: 'Read 3 notices' }).click();
  await expect(page.getByText('4 of 4 overviews ready')).toBeVisible();
  const bundle = page.locator('.inbox-related > summary');
  await expect(bundle).toContainText('1 photo needs checking');
  await bundle.click();
  const partial = page.getByRole('article', {
    name: 'Unclear research notice',
    exact: true,
  });
  await expect(
    partial.getByText(
      'A clearer photo may help: The eligibility line is unreadable.',
    ),
  ).toBeVisible();
  await expect(
    partial.getByRole('button', { name: 'View details', exact: true }),
  ).toBeEnabled();
  await bundle.click();
  await expect(page.getByText(/New photo needed/)).toHaveCount(0);
  expect(maximum).toBeLessThanOrEqual(2);
  expect(overviews).toBe(4);
  expect(details).toBe(0);
  await expect(page.locator('.inbox-list > article').first()).toHaveAttribute(
    'data-priority',
    'important',
  );
  await expect(
    page.locator('.inbox-important .inbox-facts button'),
  ).toHaveCount(1);
  await expect(page.locator('.inbox-potential .inbox-facts')).toHaveCount(1);
  await expect(page.locator('.inbox-skippable .inbox-facts')).toHaveCount(0);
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
  await page.getByText('Filters', { exact: true }).click();
  await page
    .getByRole('combobox', { name: 'Show', exact: true })
    .selectOption('important');
  await expect(page.locator('.inbox-list > article')).toHaveCount(1);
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
  const skippedRegion = page.getByRole('button', {
    name: /Show overview: .*\(Can be skipped\)/,
  });
  await expect(skippedRegion).toHaveAttribute('data-priority', 'skippable');
  await skippedRegion.click();
  const skippedCard = page.locator('.inbox-skipped > article');
  await expect(skippedCard).toBeFocused();
  await expect(skippedCard).toBeInViewport();
  await expect(
    page.getByRole('combobox', { name: 'Show', exact: true }),
  ).toHaveValue('all');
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
