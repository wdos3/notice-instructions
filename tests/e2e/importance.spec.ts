import { openNoticeDetails } from './noticeDetails';
import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { demos, fact } from '../../shared/fixtures';
import { normalizeAnalysis } from '../../shared/schema';

test('three importance levels explain classifications and preserve supported activity sequences in both themes', async ({
  page,
}, testInfo) => {
  const analysis = structuredClone(demos[2].analysis);
  analysis.action_links = [];
  analysis.document.title_english = 'Explore a programme and apply';
  analysis.summary = 'Attend an information session or apply to the programme.';
  analysis.action_groups = [
    {
      id: 'session',
      title: 'At the information session',
      relationship: 'independent',
    },
    {
      id: 'application',
      title: 'Apply to the programme',
      relationship: 'sequence',
    },
  ];
  analysis.action_flow = [
    {
      ...analysis.action_flow[0],
      id: 'session-learn',
      step: 1,
      group_id: 'session',
      title: 'Learn about the programme',
      instruction: 'Listen to the programme introduction.',
      icon: 'search',
      importance: 'normal',
      source_quotes: ['Programme introduction'],
    },
    {
      ...analysis.action_flow[0],
      id: 'session-meet',
      step: 2,
      group_id: 'session',
      title: 'Meet faculty',
      instruction: 'Talk with faculty about your interests.',
      icon: 'users',
      importance: 'normal',
      source_quotes: ['Meet faculty'],
    },
    {
      ...analysis.action_flow[0],
      id: 'application-prepare',
      step: 3,
      group_id: 'application',
      title: 'Prepare your form',
      instruction: 'Complete the application form.',
      icon: 'document',
      importance: 'normal',
      source_quotes: ['Complete the application form'],
    },
    {
      ...analysis.action_flow[0],
      id: 'application-submit',
      step: 4,
      group_id: 'application',
      title: 'Submit the form',
      instruction: 'Then submit through the university portal.',
      icon: 'send',
      importance: 'critical',
      source_quotes: ['Then submit through the university portal'],
    },
  ];
  analysis.deadlines = [
    {
      ...analysis.deadlines[0],
      label: 'Information session',
      id: 'session-date',
      calendar: {
        kind: 'single',
        dates: [{ year: null, month: 10, day: 8 }],
        time_text: '18:00',
        tentative: false,
      },
      display_text: 'October 8 · 18:00',
      importance: 'normal',
      source_quote: 'Information session: October 8, 18:00',
    },
    {
      ...analysis.deadlines[0],
      label: 'Application period',
      id: 'application-date',
      calendar: {
        kind: 'range',
        dates: [
          { year: null, month: 10, day: 14 },
          { year: null, month: 10, day: 21 },
        ],
        time_text: null,
        tentative: false,
      },
      display_text: 'October 14–21',
      importance: 'critical',
      source_quote: 'Application period: October 14–21',
    },
  ];
  analysis.locations = [
    {
      label: 'Information session',
      ...fact(
        'AS Building, Room 510',
        'Information session: AS Building, Room 510',
      ),
    },
  ];
  analysis.eligibility = [
    fact(
      'Students interested in graduate study',
      'For students interested in graduate study',
    ),
  ];
  analysis.requirements = [];
  analysis.documents_required = [];
  analysis.benefits = [];
  analysis.warnings = [];
  analysis.contact = {
    method: null,
    department: null,
    email: null,
    phone: null,
    website: null,
  };
  const background = fact(
    'The programme began in 1995.',
    'Programme established in 1995.',
  );
  analysis.additional_information = [background];
  analysis.priority_signals = [
    {
      kind: 'opportunity',
      fact_ids: [],
      action_ids: analysis.action_flow.map((action) => action.id),
      source_quote:
        'Programme introduction; Meet faculty; Complete the application form; Then submit through the university portal',
      certainty: 'confirmed',
      reason: null,
    },
    {
      kind: 'background',
      fact_ids: [background.id],
      action_ids: [],
      source_quote: background.source_quote,
      certainty: 'confirmed',
      reason: null,
    },
  ];
  analysis.uncertainties = [];
  await page.route('**/api/demo/event', (route) =>
    route.fulfill({ json: { analysis, debug: null, synthetic: true } }),
  );
  if (testInfo.project.name === 'mobile')
    await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/');
  await page.getByRole('button', { name: /Welcome event/ }).click();
  await openNoticeDetails(page);
  await expect(
    page.getByRole('heading', {
      name: analysis.document.title_english,
      exact: true,
    }),
  ).toBeVisible();
  const sections = page.locator('.instruction-result section[data-priority]');
  expect(
    await sections.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute('data-priority')),
    ),
  ).toEqual(['important', 'potential', 'skippable']);
  await expect(page.locator('[data-question]')).toHaveCount(0);
  for (const name of ['Important', 'Potentially important', 'Can be skipped']) {
    await expect(
      page.getByRole('region', {
        name: `${name} classifications`,
        exact: true,
      }),
    ).toBeVisible();
  }
  await expect(
    page.getByRole('region', {
      name: 'Can be skipped classifications',
      exact: true,
    }),
  ).toContainText(background.text);
  await expect(
    page.locator('.notice-classification .classification-reason'),
  ).not.toBeEmpty();
  const reasons = await page
    .locator('.classification-reason')
    .allTextContents();
  expect(reasons.length).toBeGreaterThan(2);
  expect(reasons.every((text) => text.trim().length > 0)).toBe(true);
  const session = page.locator('[data-group-id="session"]');
  const application = page.locator('[data-group-id="application"]');
  await expect(session).toHaveAttribute('data-relationship', 'independent');
  await expect(application).toHaveAttribute('data-relationship', 'sequence');
  await expect(session.locator('.step-arrow')).toHaveCount(0);
  await expect(application.locator('.step-arrow')).toHaveCount(1);
  await expect(page.locator('.step-arrow')).toHaveCount(1);
  await expect(page.locator('.instruction-result')).toContainText(
    'Information session',
  );
  await expect(page.locator('.instruction-result')).toContainText(
    'Application period',
  );
  await expect(page.locator('.instruction-result')).toContainText(
    'AS Building, Room 510',
  );
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const colors = await page
      .locator('section[data-priority]')
      .evaluateAll((nodes) =>
        nodes.map((node) => getComputedStyle(node).borderLeftColor),
      );
    expect(colors).toHaveLength(3);
    expect(colors.every(Boolean)).toBe(true);
    expect(new Set(colors).size).toBe(3);
    await page.screenshot({
      path: testInfo.outputPath(`importance-${theme}.png`),
      fullPage: true,
    });
  }
});

test('legacy saves use importance levels without inventing personal relevance or connecting their actions', async ({
  page,
}) => {
  const analysis: Record<string, unknown> = structuredClone(demos[2].analysis);
  delete analysis.priority_signals;
  analysis.additional_information = [
    fact('Student Hall, Room 201', '장소: 학생회관 201호'),
  ];
  analysis.action_flow = demos[2].analysis.action_flow.map((action) => {
    const legacy: Record<string, unknown> = { ...action };
    delete legacy.group_id;
    delete legacy.id;
    delete legacy.participation;
    delete legacy.condition;
    delete legacy.stage;
    delete legacy.attach_to_action_id;
    delete legacy.attachment_source_quote;
    return legacy;
  });
  delete analysis.locations;
  delete analysis.action_groups;
  delete analysis.action_links;
  for (const section of [
    'eligibility',
    'requirements',
    'documents_required',
    'benefits',
    'warnings',
    'additional_information',
    'extracted_information',
  ]) {
    analysis[section] = (analysis[section] as Record<string, unknown>[]).map(
      ({ id, stage, visual, ...record }) => {
        void id;
        void stage;
        void visual;
        return record;
      },
    );
  }
  analysis.contact = Object.fromEntries(
    Object.entries(
      analysis.contact as Record<string, Record<string, unknown> | null>,
    )
      .filter(([key]) => key !== 'method')
      .map(([key, value]) => {
        if (!value) return [key, null];
        const { id, stage, visual, ...record } = value;
        void id;
        void stage;
        void visual;
        return [key, record];
      }),
  );
  analysis.deadlines = (analysis.deadlines as Record<string, unknown>[]).map(
    ({ id, calendar, ...record }) => {
      void id;
      void calendar;
      return { ...record, start: null, end: null };
    },
  );
  const photo = await sharp({
    create: { width: 160, height: 220, channels: 3, background: 'white' },
  })
    .png()
    .toBuffer();
  await page.goto('/');
  await page.evaluate(
    ({ legacy, bytes }) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('notice-instructions-saved', 1);
        request.onupgradeneeded = () =>
          request.result.createObjectStore('instructions', { keyPath: 'id' });
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const transaction = database.transaction('instructions', 'readwrite');
          transaction.objectStore('instructions').put({
            schema_version: 1,
            id: '00000000-0000-4000-8000-000000000123',
            createdAt: '2026-10-05T10:00:00.000Z',
            imageName: 'old-saved-photo.png',
            image: new Blob([new Uint8Array(bytes)], { type: 'image/png' }),
            result: { analysis: legacy, debug: null, synthetic: true },
          });
          transaction.oncomplete = () => {
            database.close();
            resolve();
          };
          transaction.onabort = () => {
            database.close();
            reject(transaction.error);
          };
        };
      }),
    { legacy: analysis, bytes: [...photo] },
  );
  await page
    .getByRole('button', { name: 'Saved instructions', exact: true })
    .click();
  await page
    .getByRole('button', {
      name: `Open instructions: ${demos[2].analysis.document.title_english}`,
      exact: true,
    })
    .click();
  await openNoticeDetails(page);
  await expect(
    page.locator('.instruction-result section[data-priority]'),
  ).toHaveCount(2);
  await expect(page.locator('[data-question]')).toHaveCount(0);
  await expect(page.locator('.instruction-result')).toContainText(
    'Student Hall, Room 201',
  );
  await expect(page.locator('.location-card')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Contact', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'international@example.edu' }),
  ).toHaveAttribute('href', 'mailto:international@example.edu');
  await expect(page.locator('[data-priority="skippable"]')).toHaveCount(0);
  await expect(page.locator('.step-arrow')).toHaveCount(0);
  await page
    .locator('summary')
    .filter({ hasText: 'View original image' })
    .click();
  await expect
    .poll(() =>
      page
        .locator('.original-image-view img')
        .evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBe(160);
});

test('unreadable information remains visible and is never classified as skippable', async ({
  page,
}) => {
  const analysis = structuredClone(demos[2].analysis);
  analysis.locations[0].certainty = 'uncertain';
  analysis.locations[0].reason = 'The room number is covered by glare.';
  analysis.deadlines = [];
  analysis.action_flow = [];
  analysis.action_groups = [];
  analysis.action_links = [];
  analysis.priority_signals = [];
  await page.route('**/api/demo/event', (route) =>
    route.fulfill({ json: { analysis, debug: null, synthetic: true } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: /Welcome event/ }).click();
  await openNoticeDetails(page);
  await expect(
    page.locator('.instruction-result section[data-priority]'),
  ).toHaveCount(1);
  await expect(page.locator('[data-question]')).toHaveCount(0);
  await expect(page.locator('.notice-classification')).toContainText(
    'Needs check',
  );
  await expect(
    page.getByRole('complementary', { name: 'Uncertainties' }),
  ).toContainText('The room number is covered by glare.');
  await expect(page.locator('.location-card')).toHaveCount(0);
  await expect(page.locator('[data-priority="skippable"]')).toHaveCount(0);
});

test('an uncertain background claim cannot enter the green level even with a confirmed model signal', async ({
  page,
}) => {
  const analysis = structuredClone(demos[2].analysis);
  const background = {
    ...fact('The programme founding year could not be read.', '창립 19??년'),
    certainty: 'uncertain' as const,
    reason: 'The founding year is unreadable.',
  };
  analysis.additional_information = [background];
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
    route.fulfill({
      json: {
        analysis: normalizeAnalysis(analysis),
        debug: null,
        synthetic: true,
      },
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: /Welcome event/ }).click();
  await openNoticeDetails(page);
  await expect(page.locator('.notice-classification')).toContainText(
    'Needs check',
  );
  const green = page.getByRole('region', {
    name: 'Can be skipped classifications',
    exact: true,
  });
  await expect(green).toHaveCount(0);
  await expect(
    page.getByRole('complementary', { name: 'Uncertainties' }),
  ).toContainText(background.reason);
});

test('previously published saves without priority signals reopen conservatively with checklist progress', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Research recruitment/ }).click();
  await openNoticeDetails(page);
  await page
    .getByRole('checkbox', { name: 'Research plan', exact: true })
    .check();
  await page
    .getByRole('button', { name: 'Save instructions', exact: true })
    .click();
  await expect(
    page.getByText('Saved on this device.', { exact: true }),
  ).toBeVisible();
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('notice-instructions-saved');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('instructions', 'readwrite');
      const store = tx.objectStore('instructions');
      const request = store.openCursor();
      request.onsuccess = () => {
        const cursor = request.result!;
        const record = cursor.value;
        delete record.result.analysis.priority_signals;
        cursor.update(record);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await page
    .getByRole('button', { name: 'Saved instructions', exact: true })
    .click();
  await page
    .getByRole('button', {
      name: `Open instructions: ${demos[0].analysis.document.title_english}`,
      exact: true,
    })
    .click();
  await openNoticeDetails(page);
  await expect(page.locator('section[data-priority]')).toHaveCount(2);
  await expect(page.locator('[data-question]')).toHaveCount(0);
  await expect(
    page.getByRole('checkbox', { name: 'Research plan', exact: true }),
  ).toBeChecked();
  await expect(page.locator('[data-priority="skippable"]')).toHaveCount(0);
  await expect(page.locator('.classification-details')).toContainText(
    'Your eligibility has not been checked.',
  );
  await page.locator('.original-details > summary').click();
  await expect(page.locator('.original-image-view img')).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator('.original-image-view img')
        .evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBeGreaterThan(0);
});
