import { test, expect, type Page } from '@playwright/test';
import sharp from 'sharp';
import { blankProfile } from '../../shared/profile';
import { overviewFixture } from '../overviewFixture';
import { demos } from '../../shared/fixtures';
import { posterFixture } from '../posterFixture';
import { chooseTheme } from './appearance-helpers';

function posterRegion(page: Page, title: string) {
  return page
    .locator('.inbox-poster-region')
    .and(page.getByRole('button', { name: ': ' + title }));
}

async function showPoster(page: Page, title: string) {
  await posterRegion(page, title).first().click();
  const dialog = page.getByRole('dialog', { name: ': ' + title });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function closeOverview(page: Page) {
  await page.getByRole('button', { name: 'Close overview' }).click();
}

test('shows the uploaded photo and Read action immediately, then distinguishes pending priority', async ({
  page,
}, info) => {
  if (info.project.name === 'mobile')
    await page.setViewportSize({ width: 320, height: 568 });
  const profile = blankProfile();
  profile.categories.events = 'avoid';
  await page.addInitScript((profile) => {
    localStorage.setItem(
      'visnotice-profile-v1',
      JSON.stringify({ version: 1, profile, feedback: [] }),
    );
  }, profile);
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), live_available: true },
    });
  });
  const scene = posterFixture();
  scene.scene.posters[0].outline = [
    { x: 0.06, y: 0.09 },
    { x: 0.93, y: 0.12 },
    { x: 0.9, y: 0.93 },
    { x: 0.08, y: 0.89 },
  ];
  let detections = 0;
  await page.route('**/api/posters', (route) => {
    detections++;
    return route.fulfill({ json: scene });
  });
  let releaseOverview!: () => void;
  const finishOverview = new Promise<void>((resolve) => {
    releaseOverview = resolve;
  });
  await page.route('**/api/overview', async (route) => {
    await finishOverview;
    await route.fulfill({
      json: { overview: overviewFixture('event'), timing_ms: 1 },
    });
  });
  await page.goto('/');
  const heading = page.getByRole('heading', {
    name: 'Find the notices that matter to you',
  });
  const upload = page.getByRole('button', {
    name: 'Upload Image',
    exact: true,
  });
  await expect(heading).toBeVisible();
  await expect(upload).toBeEnabled();
  await upload.scrollIntoViewIfNeeded();
  const buffer = await sharp({
    create: { width: 600, height: 800, channels: 3, background: '#e3eee8' },
  })
    .png()
    .toBuffer();
  await page
    .getByLabel('Upload notice image')
    .setInputFiles({ name: 'campus.png', mimeType: 'image/png', buffer });
  const read = page.getByRole('button', { name: 'Read notice', exact: true });
  const photo = page.getByRole('img', {
    name: 'Preview of the selected notice',
  });
  await expect(read).toBeEnabled();
  await expect(read).toBeInViewport({ ratio: 1 });
  await expect(photo).toBeInViewport({ ratio: 0.25 });
  await expect(heading).toBeHidden();
  await expect(page.getByText('1 photo added')).toBeVisible();
  await expect(upload).toHaveClass('secondary-button');
  if (info.project.name === 'mobile')
    expect((await upload.boundingBox())!.height).toBeLessThanOrEqual(49);
  expect(detections).toBe(0);

  await read.click();
  const region = page.locator('.inbox-poster-region');
  const legend = page.getByRole('list', { name: 'Poster priorities' });
  try {
    await expect(legend.getByText('Not yet rated')).toBeVisible();
    await expect(region).toHaveAccessibleName(/Not yet rated/);
    await expect(region.locator('polygon')).toHaveCSS(
      'stroke-dasharray',
      '8px, 5px',
    );
  } finally {
    releaseOverview();
  }
  await expect(region).toHaveAttribute('data-priority', 'skippable');
  await expect(region.locator('polygon')).toHaveCSS('stroke-dasharray', 'none');
  await expect(legend.getByText('Not yet rated')).toBeHidden();
  const marker = await region.locator('span').evaluate((number) => {
    const style = getComputedStyle(number);
    return {
      background: style.backgroundColor,
      ink: style.color,
      border: style.borderLeftColor,
    };
  });
  const title = overviewFixture('event').title;
  const card = (await showPoster(page, title)).getByRole('article');
  await expect(card).toHaveCSS('background-color', marker.background);
  await expect(card).toHaveCSS('border-left-color', marker.border);
  await expect(card.locator('.inbox-badge')).toHaveCSS('color', marker.ink);
  await expect(card.locator('.inbox-thumbnail img')).toHaveCSS(
    'filter',
    'grayscale(1)',
  );
  await closeOverview(page);
  await chooseTheme(page, 'Dark');
  const darkCard = (await showPoster(page, title)).getByRole('article');
  await expect(darkCard).toHaveCSS('background-color', 'rgb(41, 46, 51)');
  await expect(darkCard.locator('.inbox-badge')).toHaveCSS(
    'color',
    'rgb(210, 218, 226)',
  );
  await closeOverview(page);
  await page.getByRole('button', { name: 'Remove campus.png' }).click();
  await expect(heading).toBeVisible();
});

test('compact overview cards line up fact rows, distinguish deadlines and show bordered actions', async ({
  page,
}, info) => {
  let modelCalls = 0;
  await page.clock.setFixedTime(new Date('2026-09-12T15:10:00Z'));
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
  scene.scene.posters[0].bounds.right = 1 / 3;
  scene.scene.posters.push(
    {
      ...scene.scene.posters[0],
      bounds: { left: 1 / 3, top: 0, right: 2 / 3, bottom: 1 },
      label: 'Optional service',
    },
    {
      ...scene.scene.posters[0],
      bounds: { left: 2 / 3, top: 0, right: 1, bottom: 1 },
      label: 'Lab placement applications',
    },
  );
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
  const placement = overviewFixture();
  placement.title = 'Lab placement applications';
  placement.points[1] = {
    section: 'deadlines',
    text: 'Apply by September 20, 2026 at 18:00',
    source_quote: '신청 2026년 9월 20일 18:00까지',
  };
  placement.compact_facts = [
    { kind: 'date', text: 'Apply by Sep 20, 2026', point: 1 },
    { kind: 'time', text: '18:00', point: 1 },
  ];
  await page.route('**/api/overview', async (route) => {
    const request = route.request();
    const form = await new Request(request.url(), {
      method: 'POST',
      headers: request.headers(),
      body: new Uint8Array(request.postDataBuffer()!),
    }).formData();
    const fileName = (form.get('image') as File).name;
    await route.fulfill({
      json: {
        overview: fileName.includes('poster-2')
          ? service
          : fileName.includes('poster-3')
            ? placement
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
    name: 'three-synthetic-posters.png',
    mimeType: 'image/png',
    buffer: image,
  });
  const selectedPhoto = page.getByRole('button', {
    name: 'Enlarge photo: three-synthetic-posters.png',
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
  // The photo was added on Sep 13 in Seoul, even though it is read later.
  await page.clock.setFixedTime(new Date('2026-09-16T04:00:00Z'));
  await page.getByRole('button', { name: 'Read notice', exact: true }).click();
  await expect(page.getByText('3 of 3 overviews ready')).toBeVisible();
  const photoOverview = page.getByRole('region', { name: 'Photo overview' });
  const safetyRegion = posterRegion(page, safety.title);
  await expect(photoOverview.getByRole('img')).toHaveCount(1);
  await expect(safetyRegion).toHaveAttribute('data-priority', 'important');
  await safetyRegion.press('Enter');
  await expect(
    page.getByRole('button', { name: 'Close overview' }),
  ).toBeFocused();
  await expect(page.getByText(/New photo needed/)).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Retake poster', exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText('Why this level?', { exact: true })).toHaveCount(
    0,
  );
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
  ).toHaveCount(0);
  await expect(important.locator('.inbox-summary')).toHaveText(
    safety.points[0].text,
  );
  const icons = important
    .getByRole('list', { name: 'Key notice facts' })
    .locator('svg');
  await expect(icons).toHaveCount(2);
  await expect(icons.first()).toHaveClass(/lucide-calendar-days/);
  const [date, place] = await Promise.all(
    (await icons.all()).map((icon) => icon.boundingBox()),
  );
  expect(date!.x).toBe(place!.x);
  expect(date!.y).toBeLessThan(place!.y);
  await expect(
    important.getByRole('button', { name: 'Sep 19, 2026 · 9:00 AM–12:00 PM' }),
  ).toBeVisible();
  await expect(important.getByText(/days? left|Due today/)).toHaveCount(0);

  await closeOverview(page);
  await showPoster(page, placement.title);
  const application = page.getByRole('article', { name: placement.title });
  const applicationDate = application.getByRole('button', {
    name: 'Apply by Sep 20, 2026 · 18:00 7 days left',
    exact: true,
  });
  await expect(applicationDate.getByText('7 days left')).toBeVisible();
  await expect(applicationDate.locator('svg')).toHaveClass(
    /lucide-calendar-clock/,
  );
  const source = application.getByRole('button', { name: /^Source & checks/ });
  const details = application.getByRole('button', { name: 'View details' });
  expect((await source.boundingBox())!.y).toBe(
    (await details.boundingBox())!.y,
  );
  await expect(source).toHaveCSS('border-top-width', '1px');
  await expect(details).toHaveCSS('border-top-width', '1px');
  await source.click();
  await expect(source).toHaveAttribute('aria-expanded', 'true');
  await expect(
    application.getByText(placement.points[1].source_quote),
  ).toBeVisible();
  await source.click();
  await expect(source).toHaveAttribute('aria-expanded', 'false');
  await closeOverview(page);
  await showPoster(page, service.title);
  await expect(optional.locator('.inbox-facts')).toHaveCount(0);
  await expect(
    optional.getByText('Optional participation.', { exact: true }),
  ).toHaveCount(0);
  await closeOverview(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('radio', { name: 'Dark', exact: true }).check();
  await page.getByRole('radio', { name: 'Extra large', exact: true }).check();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.setViewportSize({ width: 320, height: 844 });
  const darkOverview = await showPoster(page, safety.title);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await darkOverview.screenshot({
    path: info.outputPath('compact-overview-dark-large.png'),
  });
  const previewButton = important.getByRole('button', {
    name: `Enlarge photo: ${safety.title}`,
    exact: true,
  });
  await page.context().setOffline(true);
  await previewButton.click();
  const preview = page.getByRole('dialog', { name: 'Photo preview' });
  await expect(preview).toBeVisible();
  const poster = preview.getByRole('img', { name: 'Enlarged notice photo' });
  await expect(poster).toHaveJSProperty('naturalWidth', 267);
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
  await expect(poster).toHaveJSProperty('naturalWidth', 267);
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
  expect(modelCalls).toBe(4);
  await page.context().setOffline(false);
});

test('a busy server keeps the photo queued and retries detection and overview', async ({
  page,
}) => {
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), live_available: true },
    });
  });
  const busy = {
    status: 503,
    json: {
      error: {
        code: 'SERVER_BUSY',
        message:
          'The server is analyzing other notices. Please try again shortly.',
      },
    },
  };
  let detections = 0;
  await page.route('**/api/posters', (route) => {
    detections++;
    return route.fulfill(detections === 1 ? busy : { json: posterFixture() });
  });
  let reads = 0;
  const overview = overviewFixture();
  await page.route('**/api/overview', (route) => {
    reads++;
    return route.fulfill(
      reads === 1 ? busy : { json: { overview, timing_ms: 1 } },
    );
  });
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  await page.getByLabel('Upload notice image').setInputFiles({
    name: 'notice.png',
    mimeType: 'image/png',
    buffer: await sharp({
      create: { width: 400, height: 600, channels: 3, background: '#eee' },
    })
      .png()
      .toBuffer(),
  });
  await page.getByRole('button', { name: 'Read notice', exact: true }).click();
  await expect(
    page.getByText('Waiting for the server to free up', { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Stop reading' }),
  ).toBeVisible();
  await expect(page.getByText('1 of 1 overviews ready')).toBeVisible({
    timeout: 15_000,
  });
  await showPoster(page, overview.title);
  await expect(page.getByText('Could not read', { exact: true })).toHaveCount(
    0,
  );
  await expect(
    page.getByText('Waiting for the server to free up', { exact: false }),
  ).toHaveCount(0);
  expect(detections).toBe(2);
  expect(reads).toBe(2);
});

test('expired posters share one appearance and skipped posters stay skipped at the cutoff', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-08T08:59:00Z'));
  const profile = blankProfile();
  profile.categories.events = 'avoid';
  await page.addInitScript((profile) => {
    localStorage.setItem(
      'visnotice-profile-v1',
      JSON.stringify({ version: 1, profile, feedback: [] }),
    );
  }, profile);
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), live_available: true },
    });
  });
  const notices = [
    {
      title: 'Ceramics exhibition',
      date: 'Event: Dec 5–7',
      priority: 'potential',
    },
    {
      title: 'Required exam accommodation requests',
      date: 'Apply by Dec 6',
      printed: '2차 모집: 2026. 11. 30 (월) ~ 12. 6 (일) 23:59 까지',
      priority: 'important',
    },
    {
      title: 'Public astronomy workshop',
      date: 'Event: Dec 7–9, 2026',
      priority: 'potential',
    },
    {
      title: 'Mandatory laboratory registration',
      date: 'Register by Dec 8, 2026',
      priority: 'important',
      time: '18:00',
    },
    {
      title: 'Evening film screening',
      date: 'Event: Nov 29, 2026',
      priority: 'skippable',
    },
  ];
  const scene = posterFixture();
  scene.scene.posters = notices.map(({ title }, index) => ({
    ...scene.scene.posters[0],
    label: title,
    bounds: {
      left: (index % 3) / 3,
      top: Math.floor(index / 3) / 2,
      right: ((index % 3) + 1) / 3,
      bottom: (Math.floor(index / 3) + 1) / 2,
    },
  }));
  await page.route('**/api/posters', (route) => route.fulfill({ json: scene }));
  await page.route('**/api/overview', async (route) => {
    const request = route.request();
    const form = await new Request(request.url(), {
      method: 'POST',
      headers: request.headers(),
      body: new Uint8Array(request.postDataBuffer()!),
    }).formData();
    const name = (form.get('image') as File).name;
    const match = /-poster-(\d+)-overview\.jpg$/u.exec(name);
    const notice = notices[Number(match?.[1]) - 1];
    expect(notice, `Expected a fixture for ${name}`).toBeDefined();
    const { title, date, priority, time, printed } = notice;
    const overview = overviewFixture(
      priority === 'skippable' ? 'event' : 'research',
    );
    overview.title = title;
    overview.language = 'en';
    overview.purpose = priority === 'important' ? 'obligation' : 'opportunity';
    overview.points[0] = {
      section: 'context',
      text: title,
      source_quote: title,
    };
    overview.points[1] = {
      section: 'deadlines',
      text: time ? `${date} at ${time}` : date,
      source_quote: printed ?? (time ? `${date} at ${time}` : date),
    };
    overview.compact_facts = [{ kind: 'date', text: date, point: 1 }];
    if (time)
      overview.compact_facts.push({ kind: 'time', text: time, point: 1 });
    if (priority === 'skippable') {
      overview.points[2] = {
        section: 'eligibility',
        text: 'Foreign applicants aged 18 or older may register with a film-club membership.',
        source_quote:
          'Foreign applicants aged 18 or older may register with a film-club membership.',
      };
      overview.audience = null;
      overview.eligibility_summary = {
        age: { text: '18+', point: 2 },
        citizenship: null,
        foreigners: { allowed: true, point: 2 },
        education_employment: null,
      };
    }
    if (title === notices[3].title) {
      expect(form.get('overview_format')).toBe('schedule_and_eligibility');
      overview.schedule = [
        {
          kind: 'application',
          label: 'First round',
          date: 'Dec 7, 2026',
          time: '12:00',
          source_quote: 'First round closes Dec 7, 2026 at 12:00',
        },
        {
          kind: 'application',
          label: 'Second round',
          date: 'Dec 8, 2026',
          time: '18:00',
          source_quote: 'Second round closes Dec 8, 2026 at 18:00',
        },
        {
          kind: 'event',
          label: 'Training period',
          date: 'Dec 14–18, 2026',
          time: '09:30–17:30',
          source_quote: 'Training: Dec 14–18, 2026, 09:30–17:30',
        },
      ];
    }
    await route.fulfill({ json: { overview, timing_ms: 1 } });
  });
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  await page.getByLabel('Upload notice image').setInputFiles({
    name: 'board.png',
    mimeType: 'image/png',
    buffer: await sharp({
      create: { width: 800, height: 800, channels: 3, background: '#eee' },
    })
      .png()
      .toBuffer(),
  });
  await page.getByRole('button', { name: 'Read notice', exact: true }).click();
  await expect(page.getByText('5 of 5 overviews ready')).toBeVisible();
  const numbers = page.getByRole('group', { name: 'Posters in this photo' });
  await expect(numbers.getByRole('button')).toHaveText([
    '1',
    '2',
    '3',
    '4',
    '5',
  ]);
  await expect(
    page.getByRole('list', { name: 'Poster priorities' }).getByText('Expired'),
  ).toBeVisible();
  const statuses = [
    'expired',
    'expired',
    'potential',
    'important',
    'skippable',
  ];
  for (const [index, status] of statuses.entries()) {
    const title = notices[index].title;
    await expect(posterRegion(page, title)).toHaveAttribute(
      'data-priority',
      status,
    );
    await expect(numbers.getByRole('button').nth(index)).toHaveAttribute(
      'data-priority',
      status,
    );
    const dialog = await showPoster(page, title);
    const article = dialog.getByRole('article');
    await expect(article).toHaveAttribute('data-priority', status);
    if (status === 'expired') {
      await expect(article.locator('.inbox-badge')).toHaveText('Expired');
      await expect(
        article.getByRole('button', { name: 'View details' }),
      ).toBeVisible();
    } else
      await expect(article.getByText('Expired', { exact: true })).toHaveCount(
        0,
      );
    if (status === 'skippable') {
      await expect(article.locator('.inbox-badge')).toHaveText(
        'Can be skipped',
      );
      await expect(
        article.getByRole('button', {
          name: 'Age 18+ · Foreigners: Yes',
        }),
      ).toBeVisible();
      await expect(article.getByText(/film-club membership/)).toHaveCount(0);
    }
    if (index === 1)
      await expect(
        dialog.getByText('Round 2 applications: Nov 30–Dec 6, 2026 · 23:59', {
          exact: true,
        }),
      ).toBeVisible();
    await closeOverview(page);
  }
  const strokes = await page
    .locator('.inbox-poster-region')
    .evaluateAll((items) =>
      items.map((item) => getComputedStyle(item).borderTopColor),
    );
  expect(strokes[0]).toBe(strokes[1]);
  expect(new Set([strokes[0], ...strokes.slice(2)]).size).toBe(4);

  const lastOpen = await showPoster(page, notices[3].title);
  const facts = lastOpen.getByRole('list', { name: 'Key notice facts' });
  await expect(facts.getByRole('listitem')).toHaveCount(3);
  await expect(
    facts.getByText('First round: Dec 7, 2026 · 12:00'),
  ).toBeVisible();
  await expect(
    facts.getByText('Second round: Dec 8, 2026 · 18:00'),
  ).toBeVisible();
  await expect(
    facts.getByText('Training period: Dec 14–18, 2026 · 09:30–17:30'),
  ).toBeVisible();
  await expect(facts.getByText('Deadline passed')).toBeVisible();
  const dueBadge = facts
    .locator('.inbox-deadline-badge')
    .filter({ hasText: 'Due today' });
  await expect(dueBadge).toBeVisible();
  expect(
    await dueBadge.evaluate((badge) => {
      const row = badge.closest('button')!;
      return Math.abs(
        row.getBoundingClientRect().right - badge.getBoundingClientRect().right,
      );
    }),
  ).toBeLessThan(1);
  await page.clock.setFixedTime(new Date('2026-12-08T09:01:00Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(lastOpen.locator('.inbox-badge')).toHaveText('Expired');
  await closeOverview(page);
  await expect(posterRegion(page, notices[3].title)).toHaveAttribute(
    'data-priority',
    'expired',
  );
});

test('numbered popups preserve photo navigation and restore focus when closed', async ({
  page,
}, info) => {
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), live_available: true },
    });
  });
  await page.route('**/api/posters', (route) =>
    route.fulfill({ json: posterFixture() }),
  );
  const kinds = ['research', 'scholarship', 'event'] as const;
  const overviews = kinds.map((kind) => overviewFixture(kind));
  await page.route('**/api/overview', async (route) => {
    const request = route.request();
    const form = await new Request(request.url(), {
      method: 'POST',
      headers: request.headers(),
      body: new Uint8Array(request.postDataBuffer()!),
    }).formData();
    const name = (form.get('image') as File).name;
    const index = kinds.findIndex((kind) => name.startsWith(kind));
    expect(index).toBeGreaterThanOrEqual(0);
    await route.fulfill({ json: { overview: overviews[index], timing_ms: 1 } });
  });
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  await page.getByLabel('Upload notice image').setInputFiles(
    await Promise.all(
      kinds.map(async (kind, index) => ({
        name: `${kind}.png`,
        mimeType: 'image/png',
        buffer: await sharp({
          create: {
            width: 600,
            height: 800,
            channels: 3,
            background: { r: 210 - index * 20, g: 225, b: 235 },
          },
        })
          .png()
          .toBuffer(),
      })),
    ),
  );
  const overview = page.getByRole('region', { name: 'Photo overview' });
  const disclosure = page
    .locator('summary')
    .filter({ hasText: /^Photo overview$/ });
  await expect(overview).toBeVisible();
  await disclosure.click();
  await expect(overview).toBeHidden();
  await page
    .getByRole('button', { name: 'Read 3 notices', exact: true })
    .click();
  await expect(page.getByText('3 of 3 overviews ready')).toBeVisible();
  await expect(overview).toBeHidden();
  await expect(
    page.getByRole('heading', { name: 'Your notices', exact: true }),
  ).toHaveCount(0);
  await disclosure.press('Enter');
  await expect(overview).toBeVisible();
  const rail = overview.locator('.inbox-boards');
  const boards = rail.locator(':scope > .inbox-board');
  await expect(boards).toHaveCount(3);
  const nav = overview.getByRole('group', { name: 'Browse board photos' });
  const openPoster = async (position: number) => {
    const { title } = overviews[position];
    const overlay = posterRegion(page, title);
    if (info.project.name === 'mobile') await overlay.tap();
    else await overlay.click();
    await expect(
      page.getByRole('dialog', { name: 'Poster 1: ' + title }),
    ).toBeVisible();
    await closeOverview(page);
    await expect(overlay).toBeFocused();
  };
  if (info.project.name === 'desktop') {
    await expect(nav).toBeHidden();
    await expect(boards.filter({ visible: true })).toHaveCount(3);
    expect(
      await rail.evaluate(
        (element) => element.scrollWidth - element.clientWidth,
      ),
    ).toBe(0);
    await openPoster(2);
    await openPoster(0);
    await showPoster(page, overviews[0].title);
    await page.mouse.click(2, 2);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    return;
  }

  const cdp = await page.context().newCDPSession(page);
  const swipe = async (direction: 'left' | 'right') => {
    await rail.scrollIntoViewIfNeeded();
    const rect = (await rail.boundingBox())!;
    const width = rect.width;
    const y = Math.max(
      32,
      Math.min(page.viewportSize()!.height - 32, rect.y + 140),
    );
    const x = rect.x + width * (direction === 'left' ? 0.85 : 0.15);
    await cdp.send('Input.synthesizeScrollGesture', {
      x,
      y,
      xDistance: width * (direction === 'left' ? -0.7 : 0.7),
      gestureSourceType: 'touch',
    });
  };
  const expectPhoto = async (number: number) => {
    await expect(
      nav.getByText(`Photo ${number} of 3`, { exact: true }),
    ).toBeVisible();
    await expect(boards.filter({ visible: true })).toHaveCount(1);
    await expect(boards.nth(number - 1)).toBeVisible();
  };
  await expectPhoto(1);
  await expect(
    nav.getByRole('button', { name: 'Previous photo' }),
  ).toBeDisabled();
  await openPoster(0);
  await swipe('left');
  await expectPhoto(2);
  await disclosure.tap();
  await expect(overview).toBeHidden();
  await disclosure.tap();
  await expectPhoto(2);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const number = boards
    .nth(1)
    .getByRole('group', { name: 'Posters in this photo' })
    .getByRole('button');
  await number.tap();
  await expect(
    page.getByRole('dialog', { name: 'Poster 1: ' + overviews[1].title }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(number).toBeFocused();
  await expectPhoto(2);
  await nav.getByRole('button', { name: 'Next photo' }).tap();
  await expectPhoto(3);
  await openPoster(2);
  await expect(nav.getByRole('button', { name: 'Next photo' })).toBeDisabled();
  await swipe('right');
  await expectPhoto(2);
  await nav.getByRole('button', { name: 'Previous photo' }).tap();
  await expectPhoto(1);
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
    const replacement = file.name.startsWith('close');
    const overview = overviewFixture(replacement ? 'scholarship' : 'research');
    overview.title = replacement ? 'Replacement poster' : 'Left poster';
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
  await expect(
    page.getByText('1 of 2 overviews ready · 1 need a new photo'),
  ).toBeVisible();
  await showPoster(page, 'Right poster');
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
  await closeOverview(page);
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
  await showPoster(page, 'Right poster');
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
  const [replacementChooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page
      .getByRole('button', { name: 'Upload replacement poster', exact: true })
      .click(),
  ]);
  await replacementChooser.setFiles({
    name: 'close.jpg',
    mimeType: 'image/jpeg',
    buffer: board,
  });
  await expect(page.getByText('2 of 2 overviews ready')).toBeVisible();
  const replacement = page.getByRole('dialog', {
    name: 'Poster 2: Replacement poster',
  });
  await expect(replacement).toBeVisible();
  await closeOverview(page);
  const replacementRegion = posterRegion(page, 'Replacement poster');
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
  await expect(replacement.getByRole('article')).toBeVisible();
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

test('independent photos show linked overviews and title-only skipped notices, then reuse full details', async ({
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
  expect(maximum).toBeLessThanOrEqual(2);
  expect(overviews).toBe(4);
  expect(details).toBe(0);
  const browse = page.getByRole('button', { name: 'Next photo' });
  if (info.project.name === 'mobile') {
    const skipped = await showPoster(page, overviewFixture('event').title);
    await expect(skipped.getByRole('article')).toHaveAttribute(
      'data-priority',
      'skippable',
    );
    await expect(
      skipped.getByRole('list', { name: 'Key notice facts' }),
    ).toHaveCount(0);
    await closeOverview(page);
    await browse.tap();
    await browse.tap();
  }
  await showPoster(page, 'Student research recruitment');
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
  await expect(research).toBeVisible();
  await research
    .getByRole('button', { name: 'View details', exact: true })
    .click();
  await expect(page.locator('.instruction-result')).toBeVisible();
  expect(details).toBe(1);
  await page
    .getByRole('button', { name: 'Back to notices', exact: true })
    .click();
  await expect(research).toBeVisible();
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
