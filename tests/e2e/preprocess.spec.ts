import { test, expect } from '@playwright/test';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { posterFixture } from '../posterFixture';
import { overviewFixture } from '../overviewFixture';

async function lineCenters(bytes: Buffer, fraction: number) {
  const { data, info } = await sharp(bytes)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const x = Math.round(info.width * fraction),
    centers: number[] = [];
  let start = -1;
  for (let y = Math.round(info.height * 0.3); y < info.height; y++) {
    const pixel = (y * info.width + x) * info.channels;
    const dark = data[pixel] + data[pixel + 1] + data[pixel + 2] < 180;
    if (dark && start < 0) start = y;
    if (!dark && start >= 0) {
      centers.push((start + y - 1) / 2);
      start = -1;
    }
  }
  return centers;
}

test('ignores an edge strip and straightens two isolated posters independently with a labeled inferred year', async ({
  page,
}) => {
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), live_available: true },
    });
  });
  const scene = posterFixture();
  scene.scene.posters[0].bounds.right = 0.5;
  scene.scene.posters[0].label = 'Left poster';
  scene.scene.posters.push({
    ...scene.scene.posters[0],
    label: 'Right poster',
    bounds: { left: 0.5, top: 0, right: 1, bottom: 1 },
  });
  scene.scene.posters.push({
    ...scene.scene.posters[0],
    label: 'Incidental Azure strip',
    bounds: { left: 0, top: 0.1, right: 0.02, bottom: 0.9 },
    retake_reason: 'Most of this poster is cut off.',
  });
  let overviewCalls = 0;
  await page.route('**/api/posters', (route) => route.fulfill({ json: scene }));
  await page.route('**/api/overview', async (route) => {
    overviewCalls++;
    const request = route.request();
    const form = await new Request(request.url(), {
      method: 'POST',
      headers: request.headers(),
      body: new Uint8Array(request.postDataBuffer()!),
    }).formData();
    const bytes = Buffer.from(await (form.get('image') as File).arrayBuffer());
    const left = await lineCenters(bytes, 0.3),
      right = await lineCenters(bytes, 0.7);
    expect(left.length).toBeGreaterThanOrEqual(4);
    expect(right).toHaveLength(left.length);
    for (let index = 0; index < left.length; index++)
      expect(Math.abs(left[index] - right[index])).toBeLessThanOrEqual(2);
    const overview = overviewFixture();
    const isLeft = (form.get('image') as File).name.includes('poster-1');
    overview.title = isLeft ? 'Left seminar' : 'Right seminar';
    overview.audience = null;
    overview.points = [
      {
        section: 'context',
        text: overview.title,
        source_quote: isLeft ? '공공 천문학 강연' : '지역 도자기 전시회',
      },
      {
        section: 'deadlines',
        text: 'Seminar on November 28',
        source_quote: '11월 28일 (토)',
      },
    ];
    overview.compact_facts = [{ kind: 'date', text: 'Nov 28', point: 1 }];
    await route.fulfill({
      json: {
        overview,
        timing_ms: 1,
        retake_reason: null,
        inferences: [
          {
            text: 'Likely year: 2026',
            basis: 'Recent posting assumption and Saturday November 28.',
            confidence: 0.99,
            date_year: { point: 1, year: 2026 },
          },
        ],
      },
    });
  });
  const lines = Array.from(
    { length: 7 },
    (_, index) =>
      `<path d="M100 ${200 + index * 70}H700" stroke="black" stroke-width="3"/>`,
  ).join('');
  const buffer = await sharp(
    Buffer.from(
      `<svg width="1600" height="800"><rect width="1600" height="800" fill="white"/><g transform="rotate(4 400 400)">${lines}</g><g transform="translate(800 0)"><g transform="rotate(-4 400 400)">${lines}</g></g></svg>`,
    ),
  )
    .png()
    .toBuffer();
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  await page.getByLabel('Upload notice image').setInputFiles({
    name: 'opposite-tilts.png',
    mimeType: 'image/png',
    buffer,
  });
  await page.getByRole('button', { name: 'Read notice', exact: true }).click();
  await expect(page.getByText('2 of 2 overviews ready')).toBeVisible();
  const numbers = page.getByRole('group', { name: 'Posters in this photo' });
  for (const number of ['1', '2']) {
    await numbers.getByText(number, { exact: true }).click();
    const overview = page.getByRole('dialog');
    await expect(
      overview.getByText('Nov 28, 2026', { exact: true }),
    ).toBeVisible();
    await expect(
      overview.getByText(/year inferred|Needs checking/),
    ).toHaveCount(0);
    await expect(
      overview.getByRole('button', { name: 'Retake poster', exact: true }),
    ).toHaveCount(0);
    await overview.getByRole('button', { name: 'Close overview' }).click();
  }
  expect(overviewCalls).toBe(2);
});

for (const variant of ['tilt', 'perspective'] as const)
  test(`straightens a clear ${variant} poster only for its overview and retains the board geometry`, async ({
    page,
  }, info) => {
    await page.route('**/api/config', async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        json: { ...(await response.json()), live_available: true },
      });
    });
    let detectionImage: Buffer | undefined;
    let overviewImage: Buffer | undefined;
    await page.route('**/api/posters', async (route) => {
      const request = route.request();
      const form = await new Request(request.url(), {
        method: 'POST',
        headers: request.headers(),
        body: new Uint8Array(request.postDataBuffer()!),
      }).formData();
      detectionImage = Buffer.from(
        await (form.get('image') as File).arrayBuffer(),
      );
      await route.fulfill({ json: posterFixture() });
    });
    await page.route('**/api/overview', async (route) => {
      const request = route.request();
      const form = await new Request(request.url(), {
        method: 'POST',
        headers: request.headers(),
        body: new Uint8Array(request.postDataBuffer()!),
      }).formData();
      overviewImage = Buffer.from(
        await (form.get('image') as File).arrayBuffer(),
      );
      await route.fulfill({
        json: {
          overview: overviewFixture(),
          retake_reason: null,
          timing_ms: 1,
        },
      });
    });
    const rules = Array.from(
      { length: 7 },
      (_, index) =>
        `<path d="M100 ${200 + index * 70}H700" stroke="black" stroke-width="3"/>`,
    ).join('');
    let original = await sharp(
      Buffer.from(
        `<svg width="800" height="800"><rect width="800" height="800" fill="white"/><text x="120" y="80" font-size="35">APPLICATIONS</text>${rules}</svg>`,
      ),
    )
      .rotate(4, { background: '#fff' })
      .png()
      .toBuffer();
    if (variant === 'perspective') {
      const point = (u: number, v: number) =>
        `${(800 * (0.85 * u + 0.02 * v + 0.06)) / (0.04 * u + 0.03 * v + 1)},${(800 * (0.02 * u + 0.85 * v + 0.06)) / (0.04 * u + 0.03 * v + 1)}`;
      const polygon = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]
        .map(([u, v]) => point(u, v))
        .join(' ');
      const lines = Array.from(
        { length: 7 },
        (_, index) =>
          `<path d="M${point(0.12, 0.2 + index * 0.1)}L${point(0.88, 0.2 + index * 0.1)}" stroke="black" stroke-width="3"/>`,
      ).join('');
      original = await sharp(
        Buffer.from(
          `<svg width="800" height="800"><rect width="800" height="800" fill="#282828"/><polygon points="${polygon}" fill="white"/>${lines}</svg>`,
        ),
      )
        .png()
        .toBuffer();
    }
    await page.goto('/');
    await expect(
      page.getByRole('button', { name: 'Upload Image', exact: true }),
    ).toBeEnabled();
    await page.getByLabel('Upload notice image').setInputFiles({
      name: 'tilted-page.png',
      mimeType: 'image/png',
      buffer: original,
    });
    await page
      .getByRole('button', { name: 'Read notice', exact: true })
      .click();
    await expect(page.getByText('1 of 1 overviews ready')).toBeVisible();
    const boardLeft = await lineCenters(detectionImage!, 0.3);
    const boardRight = await lineCenters(detectionImage!, 0.7);
    expect(
      Math.max(...boardLeft.map((y, index) => Math.abs(y - boardRight[index]))),
    ).toBeGreaterThan(2);
    const left = await lineCenters(overviewImage!, 0.3),
      right = await lineCenters(overviewImage!, 0.7);
    expect(left.length).toBeGreaterThanOrEqual(4);
    expect(right.length).toBe(left.length);
    for (let index = 0; index < left.length; index++)
      expect(Math.abs(left[index] - right[index])).toBeLessThanOrEqual(2);
    await page
      .getByRole('button', { name: /^Show overview: Poster 1:/ })
      .click();
    await page.getByText('Source & checks', { exact: true }).click();
    const source = page.getByAltText('Source board photograph for this poster');
    const storedHash = await source.evaluate(async (element) => {
      const data = await (
        await fetch((element as HTMLImageElement).src)
      ).arrayBuffer();
      return Array.from(
        new Uint8Array(await crypto.subtle.digest('SHA-256', data)),
        (byte) => byte.toString(16).padStart(2, '0'),
      ).join('');
    });
    expect(storedHash).toBe(
      createHash('sha256').update(original).digest('hex'),
    );
    await page.screenshot({
      path: info.outputPath('locally-prepared-page.png'),
      fullPage: true,
    });
  });
