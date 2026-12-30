import { describe, expect, it } from 'vitest';
import { layoutFor, WELL_HEIGHT, WELL_WIDTH, type Layout, type WellPlacement } from '../../src/render/camera';

function bounds(well: WellPlacement) {
  return {
    left: well.x - (WELL_WIDTH / 2 + 0.62) * well.scale,
    right: well.x + (WELL_WIDTH / 2 + 0.62) * well.scale,
    bottom: well.bottom - 0.63 * well.scale,
    top: well.bottom + (WELL_HEIGHT + 2.45) * well.scale,
  };
}

function expectVisible(layout: Layout, well: WellPlacement): void {
  const edges = bounds(well);
  expect(edges.left).toBeGreaterThan(-layout.width / 2);
  expect(edges.right).toBeLessThan(layout.width / 2);
  expect(edges.bottom).toBeGreaterThan(layout.centerY - layout.height / 2);
  expect(edges.top).toBeLessThan(layout.centerY + layout.height / 2);
}

describe('well camera layout', () => {
  it.each([320 / 882, 390 / 844, 3 / 4, 1, 4 / 3, 16 / 9, 844 / 390, 21 / 9])(
    'keeps the single well and the hold and next margins visible at aspect %f', (aspect) => {
      const layout = layoutFor(aspect, false);
      expect(layout.width / layout.height).toBeCloseTo(aspect);
      expectVisible(layout, layout.primary);
      const edges = bounds(layout.primary);
      expect(edges.left + layout.width / 2).toBeGreaterThan(3);
      expect(layout.width / 2 - edges.right).toBeGreaterThan(3);
      expect(layout.secondary).toBeNull();
    },
  );

  it.each([1, 1.15, 4 / 3, 16 / 9, 21 / 9])(
    'places the smaller opponent to the right in a wide battle at aspect %f', (aspect) => {
      const layout = layoutFor(aspect, true);
      const opponent = layout.secondary!;
      expectVisible(layout, layout.primary);
      expectVisible(layout, opponent);
      expect(layout.primary.x).toBeLessThan(0);
      expect(opponent.x).toBeGreaterThan(0);
      expect(opponent.scale).toBeLessThan(layout.primary.scale);
      expect(bounds(opponent).left - bounds(layout.primary).right).toBeGreaterThan(1.7);
    },
  );

  it.each([4 / 3, 16 / 9, 844 / 390])(
    'leaves room for the desktop status bar above the spawn area at aspect %f', (aspect) => {
      const layout = layoutFor(aspect, false);
      const top = layout.centerY + layout.height / 2;
      expect((top - bounds(layout.primary).top) / layout.height).toBeGreaterThan(0.078);
    },
  );

  it.each([320 / 882, 390 / 844, 3 / 4, 0.97])(
    'stacks the two fields without overlap in a narrow battle at aspect %f', (aspect) => {
      const layout = layoutFor(aspect, true);
      const opponent = layout.secondary!;
      expectVisible(layout, layout.primary);
      expectVisible(layout, opponent);
      expect(opponent.scale).toBeLessThan(layout.primary.scale);
      expect(bounds(opponent).top).toBeLessThan(bounds(layout.primary).bottom);
    },
  );

  it.each([320 / 882, 390 / 844, 1, 4 / 3, 16 / 9, 21 / 9])(
    'sets the menu demo to the right at aspect %f', (aspect) => {
      const layout = layoutFor(aspect, true, 'menu');
      expectVisible(layout, layout.primary);
      expect(layout.primary.x).toBeGreaterThan(0);
      expect(layout.secondary).toBeNull();
      if (aspect >= 1.1) {
        expect(bounds(layout.primary).left).toBeGreaterThan(0);
      }
    },
  );
});
