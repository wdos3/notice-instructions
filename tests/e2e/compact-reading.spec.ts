import { expect, test } from '@playwright/test';
import { demos, fact } from '../../shared/fixtures';

test('compact view stays short with expandable requirements in both themes and all font sizes', async ({
  page,
}, testInfo) => {
  await page.clock.setFixedTime(new Date('2026-09-01T12:00:00+09:00'));
  if (testInfo.project.name === 'mobile')
    await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  const result = page.locator('.instruction-result');
  await expect(result).toBeVisible();
  await expect(
    result.locator('.notice-classification .importance-badge'),
  ).toHaveCount(1);
  await expect(result.locator('details.notice-details[open]')).toHaveCount(0);
  await expect(result.locator('.priority-groups')).toHaveCount(0);
  await expect(
    page.getByRole('checkbox', { name: 'Research plan', exact: true }),
  ).not.toBeVisible();
  for (const theme of ['Light', 'Dark']) {
    for (const size of ['Standard', 'Large', 'Extra large']) {
      await page.getByRole('button', { name: 'Settings', exact: true }).click();
      await page.getByRole('radio', { name: theme, exact: true }).check();
      await page.getByRole('radio', { name: size, exact: true }).check();
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await expect(result.locator('details.notice-details[open]')).toHaveCount(
        0,
      );
    }
  }
  await page.screenshot({
    path: testInfo.outputPath('compact-extra-large-dark.png'),
    fullPage: true,
  });
  await result
    .locator('summary')
    .filter({ hasText: /^Check requirements/ })
    .click();
  await page
    .getByRole('checkbox', { name: 'Research plan', exact: true })
    .check();
  await result
    .locator('summary')
    .filter({ hasText: /^Check requirements/ })
    .click();
  await result.locator('.next-action').click();
  await expect(result.locator('.notice-details[open]')).toHaveCount(2);
  await result
    .getByRole('link', { name: 'Check requirements before applying' })
    .click();
  await expect(
    page.getByRole('checkbox', { name: 'Research plan', exact: true }),
  ).toBeChecked();
  await expect(result.locator('.classification-details')).not.toHaveAttribute(
    'open',
  );
});

test('a closed opportunity shows who qualifies and how to review the application on the first screen', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-15T12:00:00+09:00'));
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  const summary = page.getByRole('region', { name: 'At a glance' });
  await expect(
    summary.getByText('Enrolled undergraduate students'),
  ).toBeInViewport();
  await expect(summary.getByText('2–5 students per team')).toBeInViewport();
  await expect(
    summary.getByText(/KRW 500,000.*per selected team/),
  ).toBeInViewport();
  await expect(summary.getByText('Applications closed')).toBeInViewport();
  await expect(summary.getByText(/September 20, 2026.*17:00/)).toBeInViewport();
  await expect(summary.getByText('Next action')).toHaveCount(0);
  const steps = summary.getByRole('link', { name: 'Steps & contact' });
  await expect(steps).toBeInViewport();
  await steps.click();
  const target = (await steps.getAttribute('href'))!.slice(1);
  await expect(page.locator(`[id="${target}"]`)).toBeFocused();
  await expect(page.locator('.application-details')).toHaveAttribute(
    'open',
    '',
  );
  await expect(
    page.getByText('Submit through S Plus by September 20 at 17:00.').first(),
  ).toBeVisible();
});

test('warnings, uncertainty, and background remain accessible without expanding the whole notice', async ({
  page,
}) => {
  const analysis = structuredClone(demos[2].analysis);
  const background = fact('The programme was founded in 1995.', '1995년 설립');
  analysis.additional_information = [background];
  analysis.warnings = [
    fact('Payments stop when the budget runs out.', '예산 소진 시 종료'),
  ];
  analysis.uncertainties = [
    {
      field: 'Deadline',
      reason: 'The closing time is unreadable.',
      source_quote: null,
    },
  ];
  analysis.priority_signals = [
    {
      kind: 'background',
      fact_ids: [background.id],
      action_ids: [],
      source_quote: background.source_quote,
      certainty: 'confirmed',
      reason: null,
    },
  ];
  await page.route('**/api/demo/event', (route) =>
    route.fulfill({ json: { analysis, debug: null, synthetic: true } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: /Welcome event/ }).click();
  const result = page.locator('.instruction-result');
  await expect(result.locator('.notice-classification')).toContainText(
    'Needs check',
  );
  await expect(result.locator('.warning-details > summary')).toBeVisible();
  await expect(result.locator('.compact-uncertainty summary')).toContainText(
    'need checking',
  );
  await result.locator('.warning-details > summary').click();
  await expect(result.locator('.warning-details .fact-text')).toHaveText(
    analysis.warnings[0].text,
  );
  await result.locator('.compact-uncertainty summary').click();
  await expect(
    page.getByRole('complementary', { name: 'Uncertainties' }),
  ).toContainText('The closing time is unreadable.');
  await expect(
    result.locator('details.importance-skippable'),
  ).not.toHaveAttribute('open');
  await result.locator('.classification-details > summary').click();
  await result
    .locator(`[data-decision-key="fact:${background.id}"] button`)
    .click();
  await expect(result.locator('details.importance-skippable')).toHaveAttribute(
    'open',
    '',
  );
  await expect(
    result.locator('details.importance-skippable .fact-text'),
  ).toHaveText(background.text);
  await expect(
    result
      .locator('summary')
      .filter({ hasText: /^Check requirements/ })
      .locator('..'),
  ).not.toHaveAttribute('open');
});
