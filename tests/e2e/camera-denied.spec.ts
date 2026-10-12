import { expect, test } from '@playwright/test';
import { audit, installCameraAudit, uploadPhoto } from './camera-helpers';

// This triggers Chromium's native rejection path without replacing media APIs.
// Its permission UI flag is a worker setting, so denial uses a separate file.
test.use({
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream=deny',
    ],
  },
});

test('denied camera permission has a manual image-picker fallback', async ({
  page,
}) => {
  await installCameraAudit(page);
  await page.goto('/');
  let choosers = 0;
  page.on('filechooser', () => choosers++);
  await page.getByRole('button', { name: 'Take Photo', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Take a notice photo' });
  await expect(dialog.getByRole('alert')).toContainText(
    'Camera access was blocked',
  );
  expect(choosers).toBe(0);
  expect((await audit(page)).requests).toHaveLength(1);
  expect((await audit(page)).failures[0].name).toBe('NotAllowedError');
  expect((await audit(page)).tracks).toEqual([]);
  const chooser = page.waitForEvent('filechooser');
  await dialog
    .getByRole('button', { name: 'Upload Image', exact: true })
    .click();
  await (await chooser).setFiles(await uploadPhoto());
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.getByAltText('Preview of the selected notice'),
  ).toBeVisible();
  expect(choosers).toBe(1);
  expect((await audit(page)).requests).toHaveLength(1);
});
