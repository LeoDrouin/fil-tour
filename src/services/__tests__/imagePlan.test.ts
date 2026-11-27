import { AI_MAX_SIDE, planAIImage } from '../imagePlan';

describe('planAIImage', () => {
  it('keeps a small image as it is', () => {
    expect(planAIImage(500, 650)).toEqual([{ crop: null, resize: null }]);
  });

  it('scales a phone screenshot down to the AI size', () => {
    expect(planAIImage(1179, 2556)).toEqual([{ crop: null, resize: { height: AI_MAX_SIDE } }]);
  });

  it('scales a landscape photo by its width', () => {
    expect(planAIImage(4032, 3024)).toEqual([{ crop: null, resize: { width: AI_MAX_SIDE } }]);
  });

  it('keeps 21:9 phone screenshots whole', () => {
    expect(planAIImage(1080, 2520)).toHaveLength(1);
  });

  it('cuts a scrolling screenshot into overlapping slices that cover it all', () => {
    const pieces = planAIImage(1179, 8200);
    expect(pieces.length).toBe(4);
    const crops = pieces.map((p) => p.crop!);
    expect(crops[0]!.originY).toBe(0);
    expect(crops.at(-1)!.originY + crops.at(-1)!.height).toBe(8200);
    for (let i = 1; i < crops.length; i++) {
      // Each slice starts before the previous one ends: nothing is skipped.
      expect(crops[i]!.originY).toBeLessThan(crops[i - 1]!.originY + crops[i - 1]!.height);
    }
    for (const p of pieces) {
      expect(p.crop!.originY).toBeGreaterThanOrEqual(0);
      expect(p.resize).toEqual({ height: AI_MAX_SIDE });
    }
  });

  it('never asks for a slice outside the image', () => {
    for (const h of [3100, 4000, 9999, 20000]) {
      for (const p of planAIImage(1000, h)) {
        expect(p.crop!.originY + p.crop!.height).toBeLessThanOrEqual(h);
      }
    }
  });
});
