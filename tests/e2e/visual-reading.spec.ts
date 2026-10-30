import { openNoticeDetails } from './noticeDetails';
import { expect, test } from '@playwright/test';
import { demos, fact } from '../../shared/fixtures';
import { normalizeAnalysis } from '../../shared/schema';

test('typed alternatives, conditional stages and source zoom work at phone width', async ({
  page,
}, testInfo) => {
  const analysis = structuredClone(demos[0].analysis);
  analysis.priority_signals = [];
  analysis.deadlines = [
    {
      ...analysis.deadlines[0],
      id: 'interview-dates',
      label: 'Interview date',
      display_text: 'November 19 or 20; year not stated.',
      source_quote: '면접: 11월 19일 또는 20일',
      calendar: {
        kind: 'alternatives',
        dates: [
          { year: null, month: 11, day: 19 },
          { year: null, month: 11, day: 20 },
        ],
        time_text: null,
        tentative: false,
      },
    },
  ];
  analysis.action_flow = analysis.action_flow.slice(0, 3);
  analysis.action_flow[1].participation = 'optional';
  analysis.action_flow[1].title = 'Attend a briefing';
  analysis.action_flow[2].participation = 'conditional';
  analysis.action_flow[2].condition = 'If selected after application review';
  analysis.action_flow[2].stage = 'Interview';
  analysis.documents_required = [
    {
      ...fact(
        'Bring the original certificate to the interview.',
        '면접 시 원본 증명서 지참',
      ),
      stage: 'Interview',
    },
  ];
  analysis.requirements = [
    {
      ...fact(
        'Meet any one language threshold; the certificate must still be valid.',
        '어학 기준 중 하나 충족\nTOEIC 700점 이상\nTOEFL 79점 이상',
      ),
      visual: {
        kind: 'thresholds',
        match: 'any',
        items: [
          { label: 'TOEIC', value: 700, unit: 'points', operator: 'minimum' },
          { label: 'TOEFL', value: 79, unit: 'points', operator: 'minimum' },
        ],
      },
    },
  ];
  analysis.action_links = [
    {
      action_id: analysis.action_flow[2].id,
      fact_id: analysis.documents_required[0].id,
      section: 'documents_required',
      source_quote: '면접 시 원본 증명서 지참',
      certainty: 'confirmed',
      reason: null,
    },
  ];
  await page.route('**/api/demo/research', (route) =>
    route.fulfill({
      json: {
        analysis: normalizeAnalysis(analysis),
        debug: null,
        synthetic: true,
      },
    }),
  );
  if (testInfo.project.name === 'mobile')
    await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await openNoticeDetails(page);
  const overview = page.locator('.notice-classification');
  expect((await overview.boundingBox())!.height).toBeLessThan(500);
  await expect(overview.locator('.classification-reason')).not.toBeEmpty();
  await expect(page.locator('.classification-details')).toHaveAttribute(
    'open',
    '',
  );
  await expect(page.locator('.step-branch .step-arrow')).toHaveCount(0);
  await expect(page.locator('.step-arrow')).toHaveCount(0);
  await expect(page.locator('[data-participation="optional"]')).toContainText(
    'Optional',
  );
  await expect(
    page.locator('[data-participation="conditional"]'),
  ).toContainText('If selected after application review');
  await expect(page.locator('.threshold-visual')).toContainText('Any one');
  await expect(page.locator('.document-checklist')).toContainText('Interview');
  const when = page.locator('.deadline-card');
  await expect(when.locator('.calendar-or')).toHaveText('OR');
  await expect(when.locator('.calendar-range-line')).toHaveCount(0);
  await expect(when.locator('.calendar-year')).toHaveCount(0);
  await when
    .getByRole('button', { name: 'Check source: Interview date' })
    .click();
  const source = page.getByRole('dialog', { name: 'Interview date' });
  await expect(source).toContainText('면접: 11월 19일 또는 20일');
  const photo = source.getByRole('img', {
    name: 'Original notice for checking source text',
  });
  await expect(photo).toBeVisible();
  await source.getByRole('slider').focus();
  await page.keyboard.press('End');
  await expect(photo).toHaveCSS('width', /px$/);
  await expect(source.locator('output')).toHaveText('400%');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.keyboard.press('Escape');
  await expect(source).toHaveCount(0);
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`typed-visual-${theme}.png`),
      fullPage: true,
    });
  }
});

test('unsupported years and incomplete quotations remain visibly reviewable', async ({
  page,
}) => {
  const analysis = structuredClone(demos[0].analysis);
  analysis.priority_signals = [];
  analysis.action_flow = [];
  analysis.action_links = [];
  analysis.deadlines = [
    {
      ...analysis.deadlines[0],
      source_quote: '9.7~10.5 17:00',
      display_text: 'September 7 to October 5, 2026, at 17:00.',
      calendar: {
        kind: 'range',
        dates: [
          { year: 2026, month: 9, day: 7 },
          { year: 2026, month: 10, day: 5 },
        ],
        time_text: '17:00',
        tentative: false,
      },
    },
  ];
  analysis.requirements = [
    fact('Submit the complete topic proposal.', '주제 ... 계획서 제출'),
    {
      ...fact('Meet either score threshold.', '어학 성적 기준'),
      visual: {
        kind: 'thresholds',
        match: 'any',
        items: [
          { label: 'TOEIC', value: 800, unit: 'points', operator: 'minimum' },
        ],
      },
    },
  ];
  await page.route('**/api/demo/research', (route) =>
    route.fulfill({
      json: {
        analysis: normalizeAnalysis(analysis),
        debug: null,
        synthetic: true,
      },
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await expect(page.locator('.notice-classification')).toContainText(
    'Needs check',
  );
  await openNoticeDetails(page);
  const date = page.locator('.deadline-card');
  await expect(date).not.toContainText('2026');
  await expect(date).toContainText('17:00');
  await expect(date.locator('.calendar-year')).toHaveCount(0);
  await expect(page.locator('.threshold-visual')).toHaveCount(0);
  const review = page.getByRole('complementary', {
    name: 'Uncertainties',
    exact: true,
  });
  await expect(review).toContainText('year absent');
  await expect(review).toContainText('ellipses');
  await expect(review).toContainText('every score-table label and value');
  await expect(review).toContainText('주제 ... 계획서 제출');
  await expect(page.locator('[data-priority="skippable"]')).toHaveCount(0);
});

test('blank-evidence dates cannot enter the confirmed cards or overview', async ({
  page,
}) => {
  const analysis = structuredClone(demos[0].analysis);
  analysis.priority_signals = [];
  analysis.deadlines[0].source_quote = '   ';
  const normalized = normalizeAnalysis(analysis);
  await page.route('**/api/demo/research', (route) =>
    route.fulfill({
      json: { analysis: normalized, debug: null, synthetic: true },
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await openNoticeDetails(page);
  await expect(page.locator('.deadline-card')).toHaveCount(0);
  await expect(page.locator('.notice-classification')).toContainText(
    'Needs check',
  );
  await expect(
    page.getByRole('complementary', { name: 'Details to check' }),
  ).toContainText('No readable source text');
});

test('literal grades and interview documents remain intact beside their correct stage', async ({
  page,
}, testInfo) => {
  const analysis = structuredClone(demos[0].analysis);
  analysis.priority_signals = [];
  analysis.eligibility = [
    {
      ...fact(
        'Meet any one language threshold: FLEX 2B or higher, or OPIc IM3 or higher.',
        'FLEX 2B 이상 또는 OPIc IM3 이상',
      ),
      visual: {
        kind: 'thresholds',
        match: 'any',
        items: [
          { label: 'FLEX', value: '2B', unit: 'grade', operator: 'minimum' },
          { label: 'OPIc', value: 'IM3', unit: 'grade', operator: 'minimum' },
        ],
      },
    },
  ];
  analysis.documents_required = [
    {
      ...fact('Bring the original certificate.', '면접 시 원본 증명서 지참'),
      stage: 'Interview',
    },
  ];
  const source = analysis.action_flow;
  analysis.action_flow = [
    {
      ...source[0],
      id: 'apply',
      title: 'Apply online',
      instruction: 'Submit the application.',
    },
    {
      ...source[1],
      id: 'interview',
      title: 'Attend interview',
      instruction: 'Discuss your experience with the interviewers.',
      participation: 'conditional',
      condition: 'If selected after the written test',
      stage: 'Interview',
    },
    {
      ...source[2],
      id: 'health',
      title: 'Complete health check',
      instruction: 'Follow the health-check instructions if selected.',
      participation: 'conditional',
      condition: 'If selected after interview',
      stage: 'Health check',
    },
    {
      ...source[3],
      id: 'interview-documents',
      title: 'Bring interview documents',
      instruction: analysis.documents_required[0].text,
      stage: 'Interview',
      attach_to_action_id: 'interview',
      attachment_source_quote: '면접 시 원본 증명서 지참',
    },
  ];
  analysis.action_links = [
    {
      action_id: 'interview-documents',
      fact_id: analysis.documents_required[0].id,
      section: 'documents_required',
      source_quote: '면접 시 원본 증명서 지참',
      certainty: 'confirmed',
      reason: null,
    },
  ];
  await page.route('**/api/demo/research', (route) =>
    route.fulfill({
      json: {
        analysis: normalizeAnalysis(analysis),
        debug: null,
        synthetic: true,
      },
    }),
  );
  if (testInfo.project.name === 'mobile')
    await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await openNoticeDetails(page);
  const who = page.locator('.instruction-result');
  await expect(who.getByRole('row', { name: /FLEX/ })).toContainText(
    'At least 2B grade',
  );
  await expect(who.getByRole('row', { name: /OPIc/ })).toContainText(
    'At least IM3 grade',
  );
  const interview = page.locator('[data-action-id="interview"]');
  await expect(
    interview.locator('[data-action-id="interview-documents"]'),
  ).toHaveCount(1);
  await expect(
    page.locator(
      '[data-action-id="health"] [data-action-id="interview-documents"]',
    ),
  ).toHaveCount(0);
  await expect(page.locator('.instruction-flow > li')).toHaveCount(3);
  await expect(
    page.locator(
      '.attached-actions .step-arrow,.attached-actions .step-number',
    ),
  ).toHaveCount(0);
  const futureDetails = interview.locator(':scope > .stage-description');
  await expect(futureDetails.locator('p')).not.toBeVisible();
  await expect(interview.locator(':scope > .action-condition')).toBeVisible();
  await futureDetails.locator('summary').click();
  await expect(futureDetails.locator('p')).toHaveText(
    'Discuss your experience with the interviewers.',
  );
  await expect(futureDetails.locator('p')).toBeVisible();
  const documentLink = interview.locator(
    '.action-context a[data-context-section="documents_required"]',
  );
  await documentLink.click();
  await expect(
    page.getByRole('checkbox', {
      name: 'Interview Bring the original certificate.',
    }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('literal-stage-instructions.png'),
    fullPage: true,
  });
});

test('empty importance levels stay quiet while unreadable information stays visible', async ({
  page,
}) => {
  const analysis = structuredClone(demos[2].analysis);
  analysis.priority_signals = [];
  analysis.deadlines = [];
  analysis.locations = [];
  analysis.eligibility = [];
  analysis.action_flow = [];
  analysis.action_groups = [];
  analysis.action_links = [];
  analysis.benefits = [];
  analysis.warnings = [];
  analysis.contact = {
    method: null,
    department: null,
    phone: null,
    email: null,
    website: null,
  };
  analysis.uncertainties = [
    {
      field: 'Location',
      reason: 'The room number is unreadable.',
      source_quote: null,
    },
  ];
  await page.route('**/api/demo/event', (route) =>
    route.fulfill({ json: { analysis, debug: null, synthetic: true } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: /Welcome event/ }).click();
  await openNoticeDetails(page);
  await expect(page.locator('[data-question]')).toHaveCount(0);
  await expect(page.locator('section[data-priority]')).toHaveCount(0);
  await expect(page.locator('.notice-classification')).toContainText(
    'Needs check',
  );
  await expect(
    page.getByRole('complementary', { name: 'Uncertainties' }),
  ).toContainText('The room number is unreadable.');
  await expect(page.locator('.instruction-step')).toHaveCount(0);
});

test('visual dates and linked context preserve amounts, conditions and documents in both themes', async ({
  page,
}, testInfo) => {
  const analysis = structuredClone(demos[0].analysis);
  analysis.priority_signals = [];
  analysis.document.title_english = 'Research support';
  analysis.summary = 'Apply for research funding.';
  analysis.action_groups = [
    { id: 'apply', title: 'Apply', relationship: 'sequence' },
  ];
  analysis.action_flow = [
    {
      ...analysis.action_flow[0],
      id: 'prepare-documents',
      step: 1,
      group_id: 'apply',
      title: 'Prepare documents',
      instruction: 'Prepare documents',
      source_quotes: ['Prepare the application and research plan.'],
    },
    {
      ...analysis.action_flow[1],
      id: 'submit-online',
      step: 2,
      group_id: 'apply',
      title: 'Submit online',
      instruction: 'Submit through S Plus.',
      source_quotes: ['Submit through S Plus by October 5.'],
    },
  ];
  analysis.deadlines = [
    {
      ...analysis.deadlines[0],
      label: 'Application period',
      calendar: {
        kind: 'range',
        dates: [
          { year: 2026, month: 9, day: 7 },
          { year: 2026, month: 10, day: 5 },
        ],
        time_text: '17:00 KST',
        tentative: false,
      },
      display_text: 'September 7–October 5, 2026 · 17:00 KST',
      source_quote: 'Applications: September 7 to October 5, 2026, 17:00 KST.',
    },
  ];
  analysis.documents_required = [
    fact('Application', 'Application'),
    fact('Research plan', 'Research plan'),
  ];
  analysis.requirements = [];
  analysis.benefits = [
    fact(
      'Up to ₩300,000 per person. Two installments; second payment requires a results report.',
      'Up to 300,000 won per person in two installments; a results report is required for the second payment.',
    ),
  ];
  analysis.warnings = [
    fact(
      'Funding and participation restricted for the same research already supported by this programme.',
      'Funding and participation restricted for the same research already supported by this programme.',
    ),
  ];
  analysis.additional_information = [
    fact(
      'The programme is organized by the university research office.',
      'The university research office organizes the programme.',
    ),
  ];
  analysis.action_links = [
    {
      action_id: 'prepare-documents',
      section: 'documents_required',
      fact_id: analysis.documents_required[0].id,
      source_quote: 'Prepare the application and research plan.',
      certainty: 'confirmed',
      reason: null,
    },
    {
      action_id: 'prepare-documents',
      section: 'documents_required',
      fact_id: analysis.documents_required[1].id,
      source_quote: 'Prepare the application and research plan.',
      certainty: 'confirmed',
      reason: null,
    },
    {
      action_id: 'submit-online',
      section: 'deadlines',
      fact_id: analysis.deadlines[0].id,
      source_quote: 'Submit through S Plus by October 5.',
      certainty: 'confirmed',
      reason: null,
    },
  ];
  await page.route('**/api/demo/research', (route) =>
    route.fulfill({ json: { analysis, debug: null, synthetic: true } }),
  );
  if (testInfo.project.name === 'mobile')
    await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await openNoticeDetails(page);
  const when = page.locator('.deadline-card');
  await expect(when).toContainText(analysis.deadlines[0].display_text);
  await expect(when.locator('.calendar-visual')).toBeVisible();
  await expect(
    when.locator('time[data-calendar-date="2026-09-07"]'),
  ).toBeVisible();
  await expect(
    when.locator('time[data-calendar-date="2026-10-05"]'),
  ).toBeVisible();
  const how = page.locator('.instruction-result');
  await expect(
    how.locator('.action-context a[data-context-section="documents_required"]'),
  ).toHaveCount(1);
  await expect(
    how.locator('.action-context a[data-context-section="deadlines"]'),
  ).toHaveCount(1);
  await expect(
    how.getByRole('checkbox', { name: 'Application', exact: true }),
  ).toBeVisible();
  await expect(
    how.getByRole('checkbox', { name: 'Research plan', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.instruction-result')).toContainText(
    analysis.benefits[0].text,
  );
  await expect(
    page.locator('.instruction-result mark[data-numeric-value]').first(),
  ).toBeVisible();
  await expect(page.locator('.instruction-result')).toContainText(
    analysis.warnings[0].text,
  );
  await expect(page.locator('.step-arrow')).toHaveCount(1);
  await expect(
    page
      .locator('.instruction-result')
      .getByText(analysis.additional_information[0].text, { exact: true })
      .first(),
  ).toBeVisible();
  await expect(page.locator('[data-priority="skippable"]')).toHaveCount(0);
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`visual-reading-${theme}.png`),
      fullPage: true,
    });
  }
  await page
    .locator('summary')
    .filter({ hasText: 'View extracted information' })
    .click();
  await expect(page.locator('.extracted-content')).toContainText(
    analysis.benefits[0].source_quote,
  );
  await expect(page.locator('.extracted-content')).toContainText(
    analysis.deadlines[0].source_quote,
  );
});
