import { describe, expect, it } from 'vitest';
import { editedPhotoGeometry, fullPhoto } from './photoEdit';

describe('local photo geometry', () => {
  it('keeps the full source resolution unless a crop is chosen', () => {
    expect(editedPhotoGeometry(4080, 2296, fullPhoto)).toMatchObject({
      width: 4080,
      height: 2296,
      x: 0,
      y: 0,
    });
  });
  it('rotates first and crops in the displayed orientation', () => {
    expect(
      editedPhotoGeometry(4000, 3000, {
        quarterTurns: 1,
        crop: { left: 10, top: 20, right: 90, bottom: 80 },
      }),
    ).toEqual({
      turns: 1,
      rotatedWidth: 3000,
      rotatedHeight: 4000,
      x: 300,
      y: 800,
      width: 2400,
      height: 2400,
    });
  });
  it.each([
    { ...fullPhoto, crop: { left: 90, top: 0, right: 10, bottom: 100 } },
    { ...fullPhoto, crop: { left: 0, top: 0, right: Number.NaN, bottom: 100 } },
    { ...fullPhoto, quarterTurns: 0.5 },
  ])('rejects invalid or nearly empty crops', (edit) => {
    expect(() => editedPhotoGeometry(4000, 3000, edit)).toThrow();
  });
  it('rejects images that exceed the decode safety limit', () => {
    expect(() => editedPhotoGeometry(10000, 10000, fullPhoto)).toThrow();
  });
});
