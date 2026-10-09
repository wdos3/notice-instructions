import { expect, test } from '@playwright/test';
import { demos, fact } from '../../shared/fixtures';

test('empty questions are quiet while unreadable information stays visible', async ({
  page,
}) => {
  const analysis = structuredClone(demos[2].analysis);
  analysis.deadlines = [];
  analysis.locations = [];
  analysis.eligibility = [];
  analysis.action_flow = [];
  analysis.action_groups = [];
  analysis.action_links = [];
  analysis.benefits = [];
  analysis.warnings = [];
  analysis.contact = {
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
  for (const question of ['When', 'Who', 'Where', 'How']) {
    await expect(
      page.getByRole('region', { name: question, exact: true }),
    ).toContainText('No details found');
  }
  await expect(
    page.getByRole('region', { name: 'Extra', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('complementary', { name: 'Uncertainties' }),
  ).toContainText('The room number is unreadable.');
  await expect(page.locator('.instruction-step')).toHaveCount(0);
});

test('visual dates and linked context preserve amounts, conditions and documents in both themes', async ({
  page,
}, testInfo) => {
  const analysis = structuredClone(demos[0].analysis);
  analysis.document.title_english = 'Research support';
  analysis.summary = 'Apply for research funding.';
  analysis.action_groups = [
    { id: 'apply', title: 'Apply', relationship: 'sequence' },
  ];
  analysis.action_flow = [
    {
      ...analysis.action_flow[0],
      step: 1,
      group_id: 'apply',
      title: 'Prepare documents',
      instruction: 'Prepare documents',
      source_quotes: ['Prepare the application and research plan.'],
    },
    {
      ...analysis.action_flow[1],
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
      start: '2026-09-07',
      end: '2026-10-05',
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
      step: 1,
      section: 'documents_required',
      index: 0,
      source_quote: 'Prepare the application and research plan.',
      certainty: 'confirmed',
      reason: null,
    },
    {
      step: 1,
      section: 'documents_required',
      index: 1,
      source_quote: 'Prepare the application and research plan.',
      certainty: 'confirmed',
      reason: null,
    },
    {
      step: 2,
      section: 'deadlines',
      index: 0,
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
  const when = page.getByRole('region', { name: 'When', exact: true });
  await expect(when).toContainText(analysis.deadlines[0].display_text);
  await expect(when.locator('.calendar-visual')).toBeVisible();
  await expect(
    when.locator('time[data-calendar-date="2026-09-07"]'),
  ).toBeVisible();
  await expect(
    when.locator('time[data-calendar-date="2026-10-05"]'),
  ).toBeVisible();
  const how = page.getByRole('region', { name: 'How', exact: true });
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
  await expect(
    page.getByRole('region', { name: 'Extra', exact: true }),
  ).toContainText(analysis.benefits[0].text);
  await expect(
    page.locator('[data-question="extra"] mark[data-numeric-value]').first(),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Extra', exact: true }),
  ).toContainText(analysis.warnings[0].text);
  await expect(page.locator('.step-arrow')).toHaveCount(1);
  const additional = page.locator('.additional-details');
  await expect(additional.locator('.fact-list')).not.toBeVisible();
  await additional.locator('summary').click();
  await expect(additional.locator('.fact-list')).toBeVisible();
  await expect(additional).toContainText(
    analysis.additional_information[0].text,
  );
  await additional.locator('summary').click();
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
