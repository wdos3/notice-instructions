import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { test, expect } from '@playwright/test';
import { demos } from '../../shared/fixtures';
import type { Calendar } from '../../shared/schema';
import { openNoticeDetails } from './noticeDetails';

test('month ranges and alternatives retain precision through display and saved reload', async ({
  page,
}, info) => {
  const analysis = structuredClone(demos[0].analysis);
  const base = analysis.deadlines[0];
  const periods: Array<{
    id: string;
    label: string;
    text: string;
    quote: string;
    calendar: Calendar;
  }> = [
    {
      id: 'interview-months',
      label: 'Practical interviews',
      text: 'During October–November',
      quote: '실무 면접 10월~11월 중',
      calendar: {
        kind: 'range',
        dates: [
          { year: null, month: 10, day: null },
          { year: null, month: 11, day: null },
        ],
        time_text: null,
        tentative: false,
      },
    },
    {
      id: 'joining-months',
      label: 'Joining period',
      text: 'December–January (printed years ’26 and ’27)',
      quote: '최종입사 ’26년 12월~’27년 1월',
      calendar: {
        kind: 'range',
        dates: [
          { year: null, month: 12, day: null },
          { year: null, month: 1, day: null },
        ],
        time_text: null,
        tentative: false,
      },
    },
    {
      id: 'mixed-period',
      label: 'Mixed precision',
      text: 'October 15 through October 2026',
      quote: '2026년 10월 15일부터 2026년 10월까지',
      calendar: {
        kind: 'range',
        dates: [
          { year: 2026, month: 10, day: 15 },
          { year: 2026, month: 10, day: null },
        ],
        time_text: null,
        tentative: false,
      },
    },
    {
      id: 'month-options',
      label: 'Briefing options',
      text: 'October or November',
      quote: '10월 또는 11월',
      calendar: {
        kind: 'alternatives',
        dates: [
          { year: null, month: 10, day: null },
          { year: null, month: 11, day: null },
        ],
        time_text: null,
        tentative: false,
      },
    },
  ];
  analysis.deadlines = periods.map((p) => ({
    ...base,
    id: p.id,
    label: p.label,
    display_text: p.text,
    source_quote: p.quote,
    calendar: p.calendar,
  }));
  analysis.action_links = [];
  analysis.priority_signals = [];
  await page.route('**/api/demo/research', (route) =>
    route.fulfill({ json: { analysis, debug: null, synthetic: true } }),
  );
  if (info.project.name === 'mobile')
    await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await openNoticeDetails(page);
  for (const period of periods) {
    const card = page.locator(`[id$="-fact-${period.id}"]`);
    await expect(card).toContainText(period.text);
    await expect(card.locator('.calendar-day')).toHaveCount(
      period.id === 'mixed-period' ? 1 : 0,
    );
    if (period.id !== 'mixed-period')
      await expect(card.locator('.calendar-year')).toHaveCount(0);
  }
  await expect(
    page.locator('[id$="-fact-month-options"] .calendar-or'),
  ).toHaveText('OR');
  await expect(
    page.locator('[id$="-fact-month-options"] .calendar-range-line'),
  ).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole('button', { name: 'Save instructions', exact: true })
    .click();
  await expect(
    page.getByText('Saved on this device.', { exact: true }),
  ).toBeVisible();
  await page.reload();
  await page
    .getByRole('button', { name: 'Saved instructions', exact: true })
    .click();
  await page
    .getByRole('button', {
      name: `Open instructions: ${analysis.document.title_english}`,
      exact: true,
    })
    .click();
  await openNoticeDetails(page);
  await expect(page.locator('[id$="-fact-joining-months"]')).toContainText(
    '’26 and ’27',
  );
  await expect(
    page.locator('[id$="-fact-joining-months"] .calendar-day'),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('radio', { name: 'Dark', exact: true }).check();
  await page.getByRole('radio', { name: 'Extra large', exact: true }).check();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath('month-precision-dark-large.png'),
    fullPage: true,
  });
});

test('a stalled examples request does not block selecting a notice', async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/demos', async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(
      page.getByRole('button', { name: 'Upload Image', exact: true }),
    ).toBeEnabled();
    await page.getByLabel('Upload notice image').setInputFiles({
      name: 'notice.png',
      mimeType: 'image/png',
      buffer: await sharp(await readFile(`public${demos[0].image_url}`))
        .png()
        .toBuffer(),
    });
    await expect(
      page.getByRole('button', { name: 'Read notice', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByAltText('Preview of the selected notice'),
    ).toBeVisible();
  } finally {
    release();
  }
});
