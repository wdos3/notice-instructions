import { chromium, expect } from '@playwright/test';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { parseArgs } from 'node:util';
import { parseSavedResult } from '../shared/schema.js';

const { values } = parseArgs({
  options: {
    url: { type: 'string' },
    response: { type: 'string' },
    image: { type: 'string' },
    label: { type: 'string', default: 'comparison' },
    'adapt-saved': { type: 'boolean', default: false },
    'output-dir': { type: 'string' },
  },
});
if (!values.url || !values.response || !values.image)
  throw new Error(
    'Specify --url, --response, and --image. No model call is made.',
  );
if (!/^[a-zA-Z0-9_-]+$/.test(values.label!))
  throw new Error('--label must use letters, digits, underscores, or hyphens.');

const response: unknown = JSON.parse(
  await readFile(resolve(values.response), 'utf8'),
);
const result = values['adapt-saved'] ? parseSavedResult(response) : response;
const outputDirectory = values['output-dir']
  ? resolve(values['output-dir'])
  : null;
if (outputDirectory) await mkdir(outputDirectory, { recursive: true });
const browser = await chromium.launch({ headless: true });
const measurements = [];
try {
  for (const layout of [
    { name: 'phone-light', width: 390, height: 844, theme: 'light' },
    { name: 'phone-dark', width: 320, height: 760, theme: 'dark' },
    { name: 'desktop-light', width: 1280, height: 900, theme: 'light' },
  ] as const) {
    const context = await browser.newContext({
      viewport: { width: layout.width, height: layout.height },
      colorScheme: layout.theme,
    });
    try {
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/api/config', async (route) => {
        const configuration = await route.fetch();
        await route.fulfill({
          response: configuration,
          json: { ...(await configuration.json()), live_available: true },
        });
      });
      await page.route('**/api/analyze', (route) =>
        route.fulfill({ json: result }),
      );
      await page.goto(values.url!);
      await expect(
        page.getByRole('button', { name: 'Upload Image', exact: true }),
      ).toBeEnabled();
      await page
        .getByLabel('Upload notice image')
        .setInputFiles(resolve(values.image!));
      await page
        .getByRole('button', { name: 'Generate Instructions', exact: true })
        .click();
      await page.locator('.notice-classification').waitFor({ timeout: 15000 });
      const metrics = await page
        .locator('.instruction-result')
        .evaluate((resultNode) => {
          const template =
            resultNode.querySelector<HTMLElement>('.priority-groups') ??
            (resultNode as HTMLElement);
          // Native closed disclosures retain DOM text. Count only laid-out text
          // nodes so before/after measurements describe what a reader sees.
          const walker = document.createTreeWalker(
            resultNode,
            NodeFilter.SHOW_TEXT,
          );
          const parts: string[] = [];
          while (walker.nextNode()) {
            const text = walker.currentNode;
            let parent = text.parentElement;
            let hidden = false;
            while (parent && parent !== resultNode) {
              if (
                parent.classList.contains('visually-hidden') ||
                (parent instanceof HTMLDetailsElement &&
                  !parent.open &&
                  !parent.querySelector(':scope > summary')?.contains(text))
              )
                hidden = true;
              parent = parent.parentElement;
            }
            const range = document.createRange();
            range.selectNodeContents(text);
            if (!hidden && range.getClientRects().length)
              parts.push(text.textContent || '');
          }
          return {
            initialWords: parts.join(' ').trim().split(/\s+/u).filter(Boolean)
              .length,
            initialHeight: Math.round(
              resultNode.getBoundingClientRect().height,
            ),
            templateWords: template.innerText
              .trim()
              .split(/\s+/u)
              .filter(Boolean).length,
            templateHeight: Math.round(template.getBoundingClientRect().height),
            horizontalOverflow:
              document.documentElement.scrollWidth > innerWidth,
            sections: [
              ...template.querySelectorAll<HTMLElement>('[data-priority]'),
            ].map((section) => ({
              priority: section.dataset.priority,
              words: section.innerText.trim().split(/\s+/u).filter(Boolean)
                .length,
            })),
            actions: template.querySelectorAll('.instruction-step').length,
            sequenceArrows: template.querySelectorAll('.step-arrow').length,
            extractedWords: (
              resultNode.querySelector('.extracted-content')?.textContent || ''
            )
              .trim()
              .split(/\s+/u)
              .filter(Boolean).length,
          };
        });
      if (errors.length)
        throw new Error(
          `Browser errors in ${layout.name}: ${errors.join('; ')}`,
        );
      if (metrics.horizontalOverflow)
        throw new Error(`Horizontal overflow in ${layout.name}.`);
      if (outputDirectory)
        await page.screenshot({
          path: join(outputDirectory, `${values.label}-${layout.name}.png`),
          fullPage: true,
        });
      measurements.push({ layout: layout.name, ...metrics });
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
const report = { label: values.label, measurements };
if (outputDirectory)
  await writeFile(
    join(outputDirectory, `${values.label}-layout.json`),
    `${JSON.stringify(report, null, 2)}\n`,
  );
console.log(JSON.stringify(report, null, 2));
