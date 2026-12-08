import { test, expect } from '@playwright/test';
import sharp from 'sharp';
import { blankProfile } from '../../shared/profile';
import { demos } from '../../shared/fixtures';
import { overviewFixture } from '../overviewFixture';
import { posterFixture } from '../posterFixture';

test('home makes optional priority setup discoverable and restores saved choices', async ({
  page,
}, info) => {
  await page.goto('/');
  const setup = page.getByRole('button', {
    name: 'Set up priorities',
    exact: true,
  });
  await expect(setup).toBeVisible();
  if (info.project.name === 'mobile')
    await page.setViewportSize({ width: 320, height: 844 });
  const prompt = page.getByRole('region', {
    name: 'Your priorities',
    exact: true,
  });
  expect((await prompt.locator('h2').boundingBox())!.width).toBeGreaterThan(
    150,
  );
  await page.screenshot({ path: info.outputPath('first-time-priorities.png') });
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  await setup.click();
  await expect(
    page.getByLabel('Research opportunities', { exact: true }),
  ).toBeVisible();
  await page
    .getByLabel('Research opportunities', { exact: true })
    .selectOption('priority');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByText('Your priorities are ready')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Your priorities are ready')).toBeVisible();
  await expect(setup).toHaveCount(0);
  if (info.project.name === 'mobile')
    await page.setViewportSize({ width: 320, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath('home-priorities.png'),
    fullPage: true,
  });
});

test('detail summary stays visible while scrolling and its action link clears the pinned panel', async ({
  page,
}, info) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  const summary = page.getByRole('region', {
    name: 'Pinned notice summary',
    exact: true,
  });
  await expect(
    page.getByRole('region', { name: 'Notice summary', exact: true }),
  ).toBeVisible();
  await page
    .locator('.transparency-details > summary')
    .filter({ hasText: 'View extracted information' })
    .click();
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight * 0.65),
  );
  await expect(summary).toBeVisible();
  const bounds = (await summary.boundingBox())!;
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.y).toBeLessThan(20);
  expect(bounds.height).toBeLessThanOrEqual(
    (await page.evaluate(() => innerHeight)) * 0.4 + 2,
  );
  const next = summary.getByRole('link', { name: /^Next:/ });
  await expect(next).toBeVisible();
  const targetId = (await next.getAttribute('href'))!.slice(1);
  await next.click();
  const target = page.locator(`[id="${targetId}"]`);
  await expect(target).toBeFocused();
  await expect
    .poll(
      async () =>
        ((await target.boundingBox())?.y ?? -1) -
        ((await summary.boundingBox())?.y ?? 0) -
        ((await summary.boundingBox())?.height ?? 0),
    )
    .toBeGreaterThanOrEqual(0);
  await page.screenshot({ path: info.outputPath('pinned-summary.png') });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('radio', { name: 'Dark', exact: true }).check();
  await page.getByRole('radio', { name: 'Extra large', exact: true }).check();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.setViewportSize({
    width: info.project.name === 'mobile' ? 320 : 1440,
    height: 844,
  });
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight * 0.65),
  );
  await expect(summary).toBeVisible();
  await expect
    .poll(async () =>
      Math.abs(
        (await summary.boundingBox())!.x -
          (await page.locator('.instruction-result').boundingBox())!.x,
      ),
    )
    .toBeLessThan(2);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect((await summary.boundingBox())!.height).toBeLessThanOrEqual(
    (await page.evaluate(() => innerHeight)) * 0.4 + 2,
  );
  await page.screenshot({
    path: info.outputPath('pinned-summary-dark-large.png'),
  });
});

test('similar posters share priority and complementary details while keeping their own dates and progress', async ({
  page,
}, info) => {
  const profile = blankProfile();
  profile.categories.research = 'priority';
  profile.categories.funding = 'priority';
  profile.categories.events = 'avoid';
  await page.clock.setFixedTime(new Date('2026-12-07T03:00:00Z'));
  await page.addInitScript(
    (profile) =>
      localStorage.setItem(
        'visnotice-profile-v1',
        JSON.stringify({ version: 1, profile, feedback: [] }),
      ),
    profile,
  );
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), live_available: true },
    });
  });
  const scene = posterFixture();
  scene.scene.posters = Array.from({ length: 4 }, (_, index) => ({
    ...scene.scene.posters[0],
    label: `Poster ${index + 1}`,
    bounds: { left: index / 4, top: 0, right: (index + 1) / 4, bottom: 1 },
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
    const overview = overviewFixture(
      name.includes('poster-4') ? 'scholarship' : 'research',
    );
    overview.title = name.includes('poster-4')
      ? 'Community Scholarships'
      : '2027 Research Internships';
    if (name.includes('poster-2')) {
      overview.topics[0].category = 'events';
      overview.points.push({
        section: 'locations',
        text: 'Orientation takes place at the student hall.',
        source_quote: '학생회관에서 오리엔테이션 진행',
      });
    }
    if (name.includes('poster-3'))
      overview.points[1] = {
        section: 'deadlines',
        text: 'Apply September 1–21',
        source_quote: '신청 9월 1일~21일',
      };
    const hasDiscount = name.includes('poster-4');
    if (hasDiscount) {
      overview.points[1] = {
        section: 'deadlines',
        text: 'Discount through November 30',
        source_quote: '11월 30일까지 할인',
      };
      overview.compact_facts = [
        { kind: 'date', text: 'Discount through Nov 30', point: 1 },
      ];
    } else {
      overview.grouping_identity = {
        headline: '학생 연구팀 모집 안내',
        organizer: '학생연구지원실',
        edition: '2027 연구 프로그램',
        role: '학생 연구팀',
        application_window: null,
        event_schedule: null,
        location: null,
      };
    }
    await route.fulfill({
      json: {
        overview,
        timing_ms: 1,
        inferences: hasDiscount
          ? [
              {
                text: 'Likely discount year: 2026',
                basis: 'Recent posting assumption.',
                confidence: 0.99,
                date_year: { point: 1, year: 2026 },
              },
            ]
          : [],
        retake_reason: name.includes('poster-3')
          ? 'The closing time is blurred.'
          : null,
      },
    });
  });
  let analyses = 0;
  await page.route('**/api/analyze', (route) => {
    analyses++;
    return route.fulfill({
      json: { analysis: demos[0].analysis, debug: null, synthetic: false },
    });
  });
  const buffer = await sharp({
    create: { width: 1600, height: 800, channels: 3, background: '#e3eee8' },
  })
    .png()
    .toBuffer();
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  await page.getByLabel('Upload notice image').setInputFiles({
    name: 'similar-posters.png',
    mimeType: 'image/png',
    buffer,
  });
  await page.getByRole('button', { name: 'Read notice', exact: true }).click();
  await expect(page.getByText('4 of 4 overviews ready')).toBeVisible();
  const mainCards = page
    .locator('.inbox-list')
    .first()
    .locator(':scope > article');
  await expect(mainCards).toHaveCount(2);
  await expect(mainCards.locator('.inbox-badge')).toHaveCount(2);
  await expect(
    mainCards.getByRole('button', {
      name: 'Discount through Nov 30, 2026 Discount ended',
    }),
  ).toBeVisible();
  await expect(
    mainCards
      .getByRole('list', { name: 'Details from related posters' })
      .getByText('Orientation takes place at the student hall.'),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Photo overview' }).getByRole('button', {
      name: /^Show overview: 2027 Research Internships \(Important\)$/,
    }),
  ).toHaveCount(3);
  await mainCards
    .first()
    .screenshot({ path: info.outputPath('combined-poster.png') });
  const group = page.locator('.inbox-related');
  await expect(group.getByText('Readings differ · compare')).toBeVisible();
  await page
    .getByRole('region', { name: 'Photo overview' })
    .getByRole('button', { name: /^Show overview: 2027 Research Internships/ })
    .nth(2)
    .click();
  const members = group.getByRole('article');
  await expect(members).toHaveCount(3);
  await expect(
    members.locator('.inbox-badge').filter({ hasText: /^Important$/ }),
  ).toHaveCount(3);
  await expect(members.nth(2)).toBeFocused();
  await expect(members.nth(2)).toBeInViewport();
  await expect(
    members.nth(0).getByRole('button', { name: 'Apply September 1–20.' }),
  ).toBeVisible();
  await expect(
    members.nth(2).getByRole('button', { name: 'Apply September 1–21.' }),
  ).toBeVisible();
  await members
    .nth(1)
    .getByRole('button', { name: /^Enlarge photo:/ })
    .click();
  await expect(
    page.getByRole('dialog', { name: 'Photo preview' }).getByRole('img'),
  ).toHaveJSProperty('naturalWidth', 400);
  await page
    .getByRole('button', { name: 'Close photo preview', exact: true })
    .click();
  expect(analyses).toBe(0);
  await page.screenshot({
    path: info.outputPath('related-posters.png'),
    fullPage: true,
  });
  await members
    .nth(0)
    .getByRole('button', { name: 'View details', exact: true })
    .click();
  await page.locator('.requirements-details > summary').click();
  await page
    .getByRole('checkbox', { name: 'Research plan', exact: true })
    .check();
  await page
    .getByRole('button', { name: 'Back to notices', exact: true })
    .click();
  await members
    .nth(1)
    .getByRole('button', { name: 'View details', exact: true })
    .click();
  await page.locator('.requirements-details > summary').click();
  await expect(
    page.getByRole('checkbox', { name: 'Research plan', exact: true }),
  ).not.toBeChecked();
  await page
    .getByRole('button', { name: 'Back to notices', exact: true })
    .click();
  await members
    .nth(0)
    .getByRole('button', { name: 'View details', exact: true })
    .click();
  await page.locator('.requirements-details > summary').click();
  await expect(
    page.getByRole('checkbox', { name: 'Research plan', exact: true }),
  ).toBeChecked();
  expect(analyses).toBe(2);
  await page
    .getByRole('button', { name: 'Back to notices', exact: true })
    .click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('radio', { name: 'Dark', exact: true }).check();
  await page.getByRole('radio', { name: 'Extra large', exact: true }).check();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  if (info.project.name === 'mobile')
    await page.setViewportSize({ width: 320, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath('related-posters-dark-large.png'),
    fullPage: true,
  });
  await page.locator('.inbox-filter-panel > summary').click();
  await page
    .getByRole('combobox', { name: 'Show', exact: true })
    .selectOption('check');
  await expect(mainCards).toHaveCount(1);
  await expect(
    page.getByRole('button', { name: 'Retake poster', exact: true }),
  ).toBeVisible();
});
