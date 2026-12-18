import { test, expect, type Page } from '@playwright/test';
import sharp from 'sharp';
import { demos, fact } from '../../shared/fixtures';
import { blankProfile } from '../../shared/profile';
import { overviewFixture } from '../overviewFixture';
import { posterFixture } from '../posterFixture';
import { openNoticeDetails } from './noticeDetails';

async function openProfile(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.locator('.settings-profile > summary').click();
}

test('loading a saved priority preset updates the badge of a scanned poster', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-08-15T12:00:00Z'));
  let readings = 0;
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
  await page.route('**/api/overview', (route) => {
    readings++;
    return route.fulfill({
      json: { overview: overviewFixture('event'), timing_ms: 1 },
    });
  });
  await page.goto('/');
  await openProfile(page);
  const events = page.getByLabel('Events and activities', { exact: true });
  const name = page.getByLabel('Preset name');
  const save = page.getByRole('button', { name: 'Save preset', exact: true });
  await events.selectOption('priority');
  await name.fill('Campus events');
  await save.click();
  await events.selectOption('avoid');
  await name.fill('Job search');
  await save.click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  const buffer = await sharp({
    create: { width: 160, height: 240, channels: 3, background: '#eee' },
  })
    .png()
    .toBuffer();
  await page.getByLabel('Upload notice image').setInputFiles({
    name: 'welcome.png',
    mimeType: 'image/png',
    buffer,
  });
  await page.getByRole('button', { name: 'Read notice', exact: true }).click();
  const poster = page.locator('.inbox-poster-region');
  await expect(poster).toHaveAttribute('data-priority', 'skippable');

  await openProfile(page);
  await page
    .getByLabel('Saved presets')
    .selectOption({ label: 'Campus events' });
  await page.getByRole('button', { name: 'Load preset' }).click();
  await expect(events).toHaveValue('priority');
  await expect(page.getByText('Loaded “Campus events”.')).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(poster).toHaveAttribute('data-priority', 'important');
  expect(readings).toBe(1);
});

test('Save settings confirms device persistence without applying drafts, and can retry storage failures', async ({
  page,
}) => {
  await page.goto('/');
  await openProfile(page);
  await page.getByLabel('Sports', { exact: true }).selectOption('interested');
  await page
    .getByLabel('Research opportunities', { exact: true })
    .selectOption('avoid');
  await page.getByRole('radio', { name: 'Dark', exact: true }).check();
  await page.getByRole('radio', { name: 'Extra large', exact: true }).check();
  await page.getByRole('button', { name: 'Add a goal manually' }).click();
  await page
    .getByRole('combobox', { name: 'Category', exact: true })
    .selectOption('sports');
  await page
    .getByRole('button', { name: 'Save settings', exact: true })
    .click();
  await expect(page.getByRole('status')).toContainText(
    'Settings saved on this device.',
  );
  await expect(page.getByRole('status')).toContainText('remain drafts');
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('visnotice-profile-v1')!).profile.goals,
    ),
  ).toEqual([]);
  await page.reload();
  await openProfile(page);
  await expect(page.getByLabel('Sports', { exact: true })).toHaveValue(
    'interested',
  );
  await expect(
    page.getByLabel('Research opportunities', { exact: true }),
  ).toHaveValue('avoid');
  await expect(
    page.getByRole('radio', { name: 'Dark', exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole('radio', { name: 'Extra large', exact: true }),
  ).toBeChecked();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Object.defineProperty(window, '__restoreSettingsStore', {
      configurable: true,
      value: () => {
        Storage.prototype.setItem = original;
      },
    });
    Storage.prototype.setItem = () => {
      throw new DOMException('Blocked', 'SecurityError');
    };
  });
  await page
    .getByRole('button', { name: 'Save settings', exact: true })
    .click();
  await expect(
    page.getByText(/Some settings could not be saved/),
  ).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
  await page.evaluate(() => {
    (
      window as typeof window & { __restoreSettingsStore: () => void }
    ).__restoreSettingsStore();
    delete (window as typeof window & { __restoreSettingsStore?: () => void })
      .__restoreSettingsStore;
  });
  await page
    .getByRole('button', { name: 'Save settings', exact: true })
    .click();
  await expect(page.getByRole('status')).toContainText(
    'Settings saved on this device.',
  );
});

test('preferred qualifications stay reviewable when the model calls them background', async ({
  page,
}) => {
  const analysis = structuredClone(demos[0].analysis);
  const qualification = fact(
    'Preferred qualifications: Korean Certified Public Accountant license.',
    '우대사항 한국공인회계사 자격증 소지자',
  );
  analysis.additional_information.push(qualification);
  analysis.priority_signals.push({
    kind: 'background',
    fact_ids: [qualification.id],
    action_ids: [],
    source_quote: qualification.source_quote,
    certainty: 'confirmed',
    reason: null,
  });
  await page.route('**/api/demo/research', (route) =>
    route.fulfill({ json: { analysis, debug: null, synthetic: true } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await expect(page.locator('.notice-classification')).toContainText(
    'Needs check',
  );
  await openNoticeDetails(page);
  const decision = page.locator(
    '[data-rule="substantive-background-conflict"]',
  );
  await expect(decision).toBeVisible();
  await expect(decision).toContainText(qualification.text);
  await expect(decision).toContainText('Check it before dismissing it');
  await expect(
    page
      .locator('[data-priority="skippable"]')
      .filter({ hasText: qualification.text }),
  ).toHaveCount(0);
});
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
    /importance-important/,
  );
  await expect(page.locator('.classification-reason').first()).toContainText(
    'the category “Research opportunities”',
  );
  await expect(page.locator('.notice-classification')).toContainText(
    'Needs check',
  );
  expect(calls).toBe(1);
});

test('Less relevant preserves avoided-topic green through clearing and reload', async ({
  page,
}) => {
  const profile = blankProfile();
  profile.categories.research = 'avoid';
  profile.categories.funding = 'avoid';
  await page.addInitScript((value) => {
    if (!localStorage.getItem('visnotice-profile-v1'))
      localStorage.setItem(
        'visnotice-profile-v1',
        JSON.stringify({ version: 1, profile: value, feedback: [] }),
      );
  }, profile);
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  const banner = page.locator('.notice-classification');
  await expect(banner).toHaveClass(/importance-skippable/);
  const less = page.getByRole('button', { name: 'Less relevant', exact: true });
  await expect(less).toBeEnabled();
  await less.click();
  await expect(less).toHaveAttribute('aria-pressed', 'true');
  await expect(banner).toHaveClass(/importance-skippable/);
  await expect(banner).toContainText('less relevant');
  await openNoticeDetails(page);
  await expect(
    page.getByRole('checkbox', { name: 'Research plan', exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await expect(less).toHaveAttribute('aria-pressed', 'true');
  await expect(banner).toHaveClass(/importance-skippable/);
  await page.getByRole('button', { name: 'Clear notice feedback' }).click();
  await expect(banner).toHaveClass(/importance-skippable/);
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('visnotice-profile-v1')!).profile,
    ),
  ).toEqual(profile);
});

test('a partial preference match names checked parts and exposes unchecked city/time', async ({
  page,
}) => {
  const profile = blankProfile();
  profile.goals = [
    {
      label: 'Research in Daejeon after 6 pm',
      category: 'research',
      preference: 'priority',
      keywords: [],
      requires_funding: false,
    },
  ];
  profile.unresolved = ['Daejeon and after 6 pm must be checked manually.'];
  await page.addInitScript(
    (value) =>
      localStorage.setItem(
        'visnotice-profile-v1',
        JSON.stringify({ version: 1, profile: value, feedback: [] }),
      ),
    profile,
  );
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await expect(
    page.locator('.classification-reason').first(),
  ).not.toContainText('Daejeon');
  await expect(page.locator('.notice-classification')).toContainText(
    'partial match',
  );
  await page.locator('.classification-checks > summary').click();
  await expect(page.locator('.classification-checks li')).toHaveText(
    profile.unresolved,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test('audience mismatch remains separate from relevance without losing source facts or checklist progress', async ({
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
    /importance-potential/,
  );
  await expect(page.locator('.notice-classification')).toContainText(
    'study level',
  );
  await expect(page.locator('.decision-highlights')).toBeVisible();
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
test('uncertain details remain visible with low topic relevance under an otherwise excluding profile', async ({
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
  await expect(page.locator('.notice-classification')).toHaveClass(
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
  await page
    .getByLabel('Research opportunities', { exact: true })
    .selectOption('avoid');
  await page
    .getByLabel('Scholarships and funding', { exact: true })
    .selectOption('avoid');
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
