import { expect, it } from 'vitest';
import { findPageOutline } from './pageOutline';
import { invertPerspective, rectangleToPage } from './perspective';
import { boundsToOriginal } from './photoPreprocess';

function photographedPage(caption = false) {
  const width = 240,
    height = 240,
    data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const left = 20 - y * 0.02,
        right = 225 - y * 0.07,
        top = 14 + x * 0.04,
        bottom = 218 + x * 0.03;
      const paper = x >= left && x <= right && y >= top && y <= bottom;
      const text =
        paper && x > 60 && x < 180 && y > 70 && y < 190 && y % 30 < 2;
      const value = text ? 15 : paper ? 235 : 40;
      const index = (y * width + x) * 4;
      data.fill(value, index, index + 3);
      data[index + 3] = 255;
    }
  if (caption)
    for (let y = 2; y < 8; y++)
      for (let x = 2; x < 15; x++)
        data.fill(240, (y * width + x) * 4, (y * width + x) * 4 + 3);
  return { data, width, height };
}

it('finds a complete page and maps its four corners to a rectangle', () => {
  const image = photographedPage(),
    before = image.data.slice();
  const corners = findPageOutline(image.data, image.width, image.height);
  expect(corners).not.toBeNull();
  const transform = invertPerspective(rectangleToPage(corners!));
  for (let index = 0; index < 4; index++) {
    const { x, y } = corners![index],
      denominator = transform[6] * x + transform[7] * y + transform[8];
    expect(
      (transform[0] * x + transform[1] * y + transform[2]) / denominator,
    ).toBeCloseTo(index === 1 || index === 2 ? 1 : 0);
    expect(
      (transform[3] * x + transform[4] * y + transform[5]) / denominator,
    ).toBeCloseTo(index >= 2 ? 1 : 0);
  }
  const bounds = boundsToOriginal(
    { left: 0, top: 0, right: 1, bottom: 1 },
    transform,
  );
  expect(bounds.left).toBeLessThan(0.09);
  expect(bounds.top).toBeLessThan(0.08);
  expect(bounds.right).toBeGreaterThan(0.86);
  expect(bounds.bottom).toBeGreaterThan(0.92);
  expect(image.data).toEqual(before);
});
it('preserves outside captions instead of cropping to the largest paper', () => {
  const image = photographedPage(true);
  expect(findPageOutline(image.data, image.width, image.height)).toBeNull();
});
it('rejects a clipped page whose boundary is outside the photo', () => {
  const image = photographedPage();
  for (let y = 0; y < image.height; y++)
    for (let x = 0; x < 35; x++)
      image.data.fill(
        235,
        (y * image.width + x) * 4,
        (y * image.width + x) * 4 + 3,
      );
  expect(findPageOutline(image.data, image.width, image.height)).toBeNull();
});
