import { expect, test } from '@playwright/test';
import { audit, installCameraAudit, uploadPhoto } from './camera-helpers';

// Chromium supplies a real MediaStream from its synthetic device. This covers
// browser capture and teardown, without claiming physical Android/iOS testing.
test.use({
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  },
});

test.beforeEach(async ({ context, page, baseURL }) => {
  await context.grantPermissions(['camera'], { origin: baseURL });
  await installCameraAudit(page);
});

for (const theme of ['light', 'dark'] as const) {
  test(`live camera captures a full-frame JPEG, reviews, retakes, and restores focus in ${theme} mode`, async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let chooserCount = 0;
    let analysisCount = 0;
    page.on('filechooser', () => chooserCount++);
    await page.route('**/api/analyze', (route) => {
      analysisCount++;
      return route.abort();
    });
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/');
    const takePhoto = page.getByRole('button', {
      name: 'Take Photo',
      exact: true,
    });
    await expect(takePhoto).toBeEnabled();
    await takePhoto.click();
    let dialog = page.getByRole('dialog', { name: 'Take a notice photo' });
    await expect(dialog).toBeVisible();
    await expect
      .poll(async () => {
        const state = await audit(page);
        return state.tracks.length + state.failures.length;
      })
      .toBeGreaterThan(0);
    expect((await audit(page)).failures).toEqual([]);
    await expect(
      page.getByRole('button', { name: 'Capture photo' }),
    ).toBeEnabled();
    await expect(
      page.getByRole('button', { name: 'Close camera' }),
    ).toBeFocused();
    const frame = await page
      .getByLabel('Live camera preview')
      .evaluate((element: HTMLVideoElement) => ({
        width: element.videoWidth,
        height: element.videoHeight,
        muted: element.muted,
        inline: element.playsInline,
      }));
    expect(frame.width).toBeGreaterThan(0);
    expect(frame.height).toBeGreaterThan(0);
    expect(frame.muted && frame.inline).toBe(true);
    expect((await audit(page)).requests).toEqual([
      {
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 4096 },
          height: { ideal: 3072 },
        },
      },
    ]);
    expect((await audit(page)).tracks).toEqual([
      { state: 'live', kind: 'video' },
    ]);
    await page.screenshot({ path: testInfo.outputPath(`camera-${theme}.png`) });
    await page.getByRole('button', { name: 'Capture photo' }).click();
    dialog = page.getByRole('dialog', { name: 'Check your photo' });
    await expect(dialog).toBeVisible();
    const captured = page.getByAltText('Captured notice photo');
    await expect(captured).toBeVisible();
    expect(
      await captured.evaluate(async (element: HTMLImageElement) => {
        const blob = await (await fetch(element.src)).blob();
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const image = await createImageBitmap(blob);
        const result = {
          mime: blob.type,
          signature: [...bytes.slice(0, 2)],
          width: image.width,
          height: image.height,
        };
        image.close();
        return result;
      }),
    ).toEqual({
      mime: 'image/jpeg',
      signature: [255, 216],
      width: frame.width,
      height: frame.height,
    });
    expect((await audit(page)).tracks).toEqual([
      { state: 'ended', kind: 'video' },
    ]);
    await expect(page.getByText(/live camera resolution/)).toBeVisible();
    await expect(
      page.getByAltText('Preview of the selected notice'),
    ).toHaveCount(0);

    await page
      .getByRole('button', { name: 'Retake photo', exact: true })
      .click();
    await expect(
      page.getByRole('button', { name: 'Capture photo' }),
    ).toBeEnabled();
    expect((await audit(page)).requests).toHaveLength(2);
    expect((await audit(page)).tracks).toEqual([
      { state: 'ended', kind: 'video' },
      { state: 'live', kind: 'video' },
    ]);
    await page.getByRole('button', { name: 'Capture photo' }).click();
    await expect(page.getByAltText('Captured notice photo')).toBeVisible();
    await page.getByRole('button', { name: 'Use photo' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(
      page.getByAltText('Preview of the selected notice'),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Retake photo' }),
    ).toBeFocused();
    await expect(page.getByText(/notice-photo-\d+\.jpg/)).toBeVisible();
    const original = await page
      .getByAltText('Preview of the selected notice')
      .getAttribute('src');
    await page.getByRole('button', { name: 'Retake photo' }).click();
    await expect(
      page.getByRole('button', { name: 'Capture photo' }),
    ).toBeEnabled();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Retake photo' }),
    ).toBeFocused();
    await expect(
      page.getByAltText('Preview of the selected notice'),
    ).toHaveAttribute('src', original!);
    expect(
      (await audit(page)).tracks.every((track) => track.state === 'ended'),
    ).toBe(true);
    expect(chooserCount).toBe(0);
    expect(analysisCount).toBe(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('Upload Image opens only the image chooser and does not request a camera', async ({
  page,
}) => {
  await page.goto('/');
  const input = page.getByLabel('Upload notice image');
  await expect(input).toHaveAttribute(
    'accept',
    'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
  );
  await expect(input).not.toHaveAttribute('capture');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Upload Image', exact: true }).click();
  const picker = await chooser;
  expect(picker.isMultiple()).toBe(false);
  await picker.setFiles(await uploadPhoto());
  await expect(
    page.getByAltText('Preview of the selected notice'),
  ).toBeVisible();
  await expect(page.getByText('gallery-photo.jpg')).toBeVisible();
  expect((await audit(page)).requests).toEqual([]);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('Escape and page suspension release the camera before leaving the view', async ({
  page,
}) => {
  await page.goto('/');
  const takePhoto = page.getByRole('button', {
    name: 'Take Photo',
    exact: true,
  });
  await takePhoto.click();
  await expect(
    page.getByRole('button', { name: 'Capture photo' }),
  ).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(takePhoto).toBeFocused();
  expect((await audit(page)).tracks).toEqual([
    { state: 'ended', kind: 'video' },
  ]);
  await takePhoto.click();
  await expect(
    page.getByRole('button', { name: 'Capture photo' }),
  ).toBeEnabled();
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pagehide')),
  );
  await expect(page.getByRole('alert')).toContainText('camera paused');
  expect(
    (await audit(page)).tracks.every((track) => track.state === 'ended'),
  ).toBe(true);
  await page.getByRole('button', { name: 'Try camera again' }).click();
  await expect(
    page.getByRole('button', { name: 'Capture photo' }),
  ).toBeEnabled();
  expect((await audit(page)).requests).toHaveLength(3);
  await page.getByRole('button', { name: 'Close camera' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(
    (await audit(page)).tracks.every((track) => track.state === 'ended'),
  ).toBe(true);
});
