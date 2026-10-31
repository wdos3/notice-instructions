import { test, expect, type Page } from '@playwright/test';
import { demos } from '../../shared/fixtures';
import { blankProfile } from '../../shared/profile';
import { openNoticeDetails } from './noticeDetails';

async function openProfile(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.locator('.settings-profile > summary').click();
}
test('profile starts blank, manual drafts require Apply, and all fields wrap on phones', async ({
  page,
}, info) => {
  if (info.project.name === 'mobile')
    await page.setViewportSize({ width: 320, height: 760 });
  await page.goto('/');
  await openProfile(page);
  await expect(page.getByLabel('Research opportunities')).toHaveValue('unset');
  await expect(page.getByLabel('Current study level (optional)')).toHaveValue(
    '',
  );
  await page.getByRole('button', { name: 'Add a goal manually' }).click();
  await page
    .getByLabel('Goal name')
    .fill('Research opportunities in artificial intelligence');
  await page
    .getByRole('combobox', { name: 'Category', exact: true })
    .selectOption('research');
  await page.getByLabel('Matching words').fill('AI');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('visnotice-profile-v1')!).profile
            .goals.length,
      ),
    )
    .toBe(0);
  await page.getByRole('button', { name: 'Apply reviewed goals' }).click();
  await expect(
    page.getByRole('heading', { name: 'Applied goals' }),
  ).toBeVisible();
  await page.getByRole('radio', { name: 'Extra large', exact: true }).check();
  for (const theme of ['Dark', 'Light']) {
    await page.getByRole('radio', { name: theme, exact: true }).check();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: info.outputPath(`profile-${theme}.png`),
      fullPage: true,
    });
  }
  await page.reload();
  await openProfile(page);
  await expect(page.locator('.profile-applied')).toContainText(
    'Research opportunities in artificial intelligence',
  );
  await expect(
    page.getByRole('radio', { name: 'Extra large', exact: true }),
  ).toBeChecked();
});
test('free text produces editable drafts and only confirmed goals reclassify the current result', async ({
  page,
}) => {
  let calls = 0;
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), live_available: true },
    });
  });
  await page.route('**/api/profile/interpret', (route) => {
    calls++;
    expect(route.request().postDataJSON()).toEqual({
      text: 'I need paid AI research.',
    });
    return route.fulfill({
      json: {
        suggestions: [
          {
            label: 'AI research',
            category: 'research',
            preference: 'priority',
            keywords: ['AI'],
            requires_funding: true,
            source_text: 'paid AI research',
          },
        ],
        unresolved: [],
      },
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await page
    .getByRole('button', { name: 'Add priorities', exact: true })
    .click();
  await page
    .getByLabel('Anything else we should consider?')
    .fill('I need paid AI research.');
  expect(calls).toBe(0);
  await page
    .getByRole('button', { name: 'Interpret text', exact: true })
    .click();
  await expect(page.getByLabel('Goal name')).toHaveValue('AI research');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('visnotice-profile-v1')!).profile
            .goals.length,
      ),
    )
    .toBe(0);
  await page.getByLabel('Goal name').fill('Research funding');
  await page.getByLabel('Matching words').fill('');
  await page.getByRole('button', { name: 'Apply reviewed goals' }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.locator('.notice-classification')).toHaveClass(
    /importance-potential/,
  );
  await expect(page.locator('.classification-reason').first()).toContainText(
    'Research funding',
  );
  await expect(page.locator('.notice-classification')).toContainText(
    'Needs check',
  );
  expect(calls).toBe(1);
});
test('confirmed audience exclusion changes overall relevance without losing source facts or checklist progress', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await openNoticeDetails(page);
  await page
    .getByRole('checkbox', { name: 'Research plan', exact: true })
    .check();
  await page
    .getByRole('button', { name: 'Add priorities', exact: true })
    .click();
  await page
    .getByLabel('Current study level (optional)')
    .selectOption('masters');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.locator('.notice-classification')).toHaveClass(
    /importance-skippable/,
  );
  await expect(page.locator('.notice-classification')).toContainText(
    'study level',
  );
  await expect(page.locator('.decision-highlights')).toHaveCount(0);
  await openNoticeDetails(page);
  await expect(
    page.getByRole('checkbox', { name: 'Research plan', exact: true }),
  ).toBeChecked();
  const a = demos[0].analysis;
  for (const fact of [...a.deadlines, ...a.benefits, ...a.eligibility])
    await expect(page.locator(`[id$="-fact-${fact.id}"]`)).toContainText(
      'display_text' in fact ? fact.display_text : fact.text,
    );
});
test('feedback applies to one notice and similar-category changes require explicit confirmation', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  const more = page.getByRole('button', { name: 'More relevant', exact: true });
  await expect(more).toBeEnabled();
  await more.click();
  await expect(page.locator('.classification-reason').first()).toContainText(
    'You marked',
  );
  expect(
    await page.evaluate(() =>
      Object.values(
        JSON.parse(localStorage.getItem('visnotice-profile-v1')!).profile
          .categories,
      ).every((value) => value === 'unset'),
    ),
  ).toBe(true);
  await page.getByRole('button', { name: 'Update similar notices' }).click();
  await expect(
    page.getByRole('button', { name: 'Apply category preference' }),
  ).toBeDisabled();
  await page
    .getByLabel('Category for similar notices')
    .selectOption('research');
  await page.getByRole('button', { name: 'Apply category preference' }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('visnotice-profile-v1')!).profile
            .categories.research,
      ),
    )
    .toBe('priority');
  await page.getByRole('button', { name: 'Clear notice feedback' }).click();
  await expect(more).toHaveAttribute('aria-pressed', 'false');
  await more.click();
  await page.getByRole('button', { name: 'Try another notice' }).click();
  await page.getByRole('button', { name: /Welcome event/ }).click();
  await expect(
    page.getByRole('button', { name: 'More relevant', exact: true }),
  ).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await expect(
    page.getByRole('button', { name: 'More relevant', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
});
test('uncertain information cannot become green under an otherwise excluding profile', async ({
  page,
}) => {
  const profile = blankProfile();
  profile.study_level = 'masters';
  profile.categories.research = 'avoid';
  profile.categories.funding = 'avoid';
  await page.addInitScript(
    (value) =>
      localStorage.setItem(
        'visnotice-profile-v1',
        JSON.stringify({ version: 1, profile: value, feedback: [] }),
      ),
    profile,
  );
  const analysis = structuredClone(demos[0].analysis);
  analysis.uncertainties.push({
    field: 'Submission details',
    reason: 'The source is covered by glare.',
    source_quote: null,
  });
  await page.route('**/api/demo/research', (route) =>
    route.fulfill({ json: { analysis, debug: null, synthetic: true } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await expect(page.locator('.notice-classification')).not.toHaveClass(
    /importance-skippable/,
  );
  await expect(page.locator('.notice-classification')).toContainText(
    'Needs check',
  );
  await openNoticeDetails(page);
  await expect(
    page.getByRole('complementary', { name: 'Uncertainties', exact: true }),
  ).toContainText('glare');
});
test('a saved notice reclassifies with the current profile without another analysis request', async ({
  page,
}) => {
  let analyzes = 0;
  await page.route('**/api/analyze', () => {
    analyzes++;
    throw new Error('No analysis request is expected');
  });
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await page
    .getByRole('button', { name: 'Save instructions', exact: true })
    .click();
  await expect(
    page.getByText('Saved on this device.', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Add priorities', exact: true })
    .click();
  await page
    .getByLabel('Current study level (optional)')
    .selectOption('masters');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page
    .getByRole('button', { name: 'Saved instructions', exact: true })
    .click();
  await page
    .getByRole('button', {
      name: `Open instructions: ${demos[0].analysis.document.title_english}`,
    })
    .click();
  await expect(page.locator('.notice-classification')).toHaveClass(
    /importance-skippable/,
  );
  expect(analyzes).toBe(0);
});
