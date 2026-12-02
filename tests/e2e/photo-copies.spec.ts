import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { overviewFixture } from '../overviewFixture';
import { posterFixture } from '../posterFixture';

test('a one percent resize preserves poster groups despite different readings', async ({
  page,
}) => {
  const board = (color: string) =>
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="3000" viewBox="0 0 400 300">
      <rect width="400" height="300" fill="#123529"/>
      <rect x="8" y="8" width="184" height="284" fill="#fff3dc"/>
      <rect x="208" y="8" width="184" height="284" fill="#dfeeff"/>
      <rect x="20" y="28" width="160" height="32" fill="#852d52"/>
      <circle cx="100" cy="145" r="53" fill="#dcb25b"/>
      <rect x="223" y="33" width="150" height="82" fill="#126394"/>
      <rect x="225" y="140" width="144" height="64" fill="${color}"/>
    </svg>`);
  const original = await sharp(board('#563ab1'))
    .jpeg({ quality: 94 })
    .toBuffer();
  const resized = await sharp(original)
    .resize(4000, 2970, { fit: 'fill' })
    .jpeg({ quality: 88 })
    .toBuffer();
  const changed = await sharp(board('#ad3616'))
    .jpeg({ quality: 94 })
    .toBuffer();
  await page.route('**/api/config', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), live_available: true },
    });
  });
  let detection = 0;
  await page.route('**/api/posters', (route) => {
    const result = posterFixture();
    const offset = ++detection % 2 ? 0 : 0.01;
    const poster = result.scene.posters[0];
    result.scene.posters = [
      {
        ...poster,
        bounds: { left: 0.02 + offset, top: 0.02, right: 0.48, bottom: 0.98 },
      },
      {
        ...poster,
        bounds: { left: 0.52, top: 0.02 + offset, right: 0.98, bottom: 0.98 },
      },
    ];
    return route.fulfill({ json: result });
  });
  const readings: Record<string, [string, string, string, string]> = {
    original: [
      'Paper repair workshop',
      '기록관 종이 자료 보존 실습',
      'Student exhibition',
      '학내 창작 작품 전시회',
    ],
    resized: [
      'Archives class',
      '참가자에게 실습 도구 제공',
      'Showcase event',
      '사전 예매 없이 무료 관람',
    ],
    changed: [
      'Another notice with the same layout',
      '별도 전단에 적힌 추가 등록 조건',
      'New event announcement',
      '지역 청소년 개인 프로젝트 모집',
    ],
  };
  await page.route('**/api/overview', async (route) => {
    const req = route.request();
    const form = await new Request(req.url(), {
      method: 'POST',
      headers: req.headers(),
      body: new Uint8Array(req.postDataBuffer()!),
    }).formData();
    const [name, position] = (form.get('image') as File).name
      .match(/^(\w+)-poster-([12])-/)!
      .slice(1);
    const index = (Number(position) - 1) * 2;
    const overview = overviewFixture();
    overview.title = readings[name][index];
    overview.points = [
      {
        section: 'context',
        text: overview.title,
        source_quote: readings[name][index + 1],
      },
    ];
    overview.topics = [];
    overview.audience = null;
    await route.fulfill({ json: { overview, timing_ms: 1 } });
  });

  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Upload Image', exact: true }),
  ).toBeEnabled();
  await page.getByLabel('Upload notice image').setInputFiles(
    Object.entries({ original, resized, changed }).map(([name, buffer]) => ({
      name: name + '.jpg',
      mimeType: 'image/jpeg',
      buffer,
    })),
  );
  await page
    .getByRole('button', { name: 'Read 3 notices', exact: true })
    .click();
  await expect(page.getByText('6 of 6 overviews ready')).toBeVisible();
  const cards = page.locator('.inbox-results > .inbox-list > article');
  await expect(cards).toHaveCount(4);
  for (const [one, two] of [
    ['Paper repair workshop', 'Archives class'],
    ['Student exhibition', 'Showcase event'],
  ]) {
    const group = cards
      .filter({
        has: page.getByRole('heading', {
          name: new RegExp(`^(${one}|${two})$`),
        }),
      })
      .locator('.inbox-related');
    await expect(group.locator('summary')).toContainText('2 similar posters');
    await group.locator('summary').click();
    const members = group.getByRole('article');
    await expect(members).toHaveCount(2);
    for (const title of [one, two])
      await expect(
        members.getByRole('heading', { name: title, exact: true }),
      ).toBeVisible();
    await expect(
      members.getByRole('button', { name: /^Enlarge photo:/ }),
    ).toHaveCount(2);
  }
  await expect(
    cards
      .filter({ hasText: 'New event announcement' })
      .locator('.inbox-related'),
  ).toHaveCount(0);
});
