import { Mesh, ShaderMaterial, Texture, type BufferGeometry } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { PHYSICS_DT } from '../../src/core/constants';
import { input } from '../../src/core/input';
import { Match } from '../../src/core/match';
import { fitMatchLayout, layoutFor, WELL_HEIGHT, WELL_WIDTH, type Layout, type WellPlacement } from '../../src/render/camera';
import { EffectsView } from '../../src/render/effects';
import { EntitiesView, PieceMotion } from '../../src/render/entities';
import { themeFor } from '../../src/render/themes';

vi.mock('../../src/render/textures', () => ({
  blockTexture: () => new Texture(),
  glassTexture: () => new Texture(),
}));

function openMatch(startLevel = 1): Match {
  return new Match({ mode: 'marathon', world: { id: 'sky-islands' }, seed: 14, countdown: 0, difficulty: 'normal', startLevel });
}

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

  it.each([[320, 568], [412, 839], [390, 844], [360, 640], [844, 390], [667, 375], [568, 320]])(
    'fits both Battle wells between the HUD and touch controls at %i by %i',
    (width, height) => {
      const top = 60 / height;
      const titleSize = Math.min(30, Math.max(14, Math.min(width, height) * 0.05));
      const touchHeight = Math.min(62, Math.max(44, Math.min(width, height) * 0.12));
      const bannerHeight = titleSize * (width <= 340 ? 2.2 : 1.1) + 39;
      const bottom = (touchHeight + 16 + bannerHeight) / height;
      const layout = fitMatchLayout(layoutFor(width / height, true), top, bottom);
      expect(layout.width / layout.height).toBeCloseTo(width / height);
      for (const well of [layout.primary, layout.secondary!]) {
        expectVisible(layout, well);
        const edges = bounds(well);
        expect(edges.top).toBeLessThan(layout.centerY + (0.5 - top) * layout.height);
        expect(edges.bottom).toBeGreaterThan(layout.centerY - (0.5 - bottom) * layout.height);
      }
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

describe('falling piece presentation', () => {
  it.each([[15, false], [1, true]] as const)('uses the last two fixed-step heights at level %i with soft drop %s', (level, softDrop) => {
    const match = openMatch(level);
    const well = match.player!;
    const motion = new PieceMotion(well);
    const height = () => well.active!.y - well.fall;
    match.step(PHYSICS_DT, input({ softDrop }));
    motion.capture();
    const previous = height();
    match.step(PHYSICS_DT, input({ softDrop }));
    motion.capture();
    const current = height();
    expect(previous - current).toBeGreaterThan(0);
    expect(motion.y(0)).toBe(previous);
    expect(motion.y(0.5)).toBeCloseTo((previous + current) / 2);
    expect(motion.y(1)).toBe(current);
    expect(height()).toBe(current);
  });

  it.each(['hold', 'hardDrop'] as const)('snaps to the new piece on %s', (action) => {
    const match = openMatch(15);
    const well = match.player!;
    const motion = new PieceMotion(well);
    match.step(PHYSICS_DT);
    motion.capture();
    const previous = well.active;
    match.step(PHYSICS_DT, input({ [action]: true }));
    motion.capture();
    expect(well.active).not.toBe(previous);
    expect(motion.y(0)).toBe(well.active!.y - well.fall);
  });

  it.each([0, 3])('starts at the kicked height above %i rows of garbage', (rows) => {
    const match = openMatch(15);
    const well = match.player!;
    well.board.addGarbage(rows, 0);
    const motion = new PieceMotion(well);
    for (let step = 0; step < 60 && well.active!.y !== well.ghostY; step++) {
      match.step(PHYSICS_DT);
      motion.capture();
    }
    expect(well.active).toMatchObject({ type: 'I', rotation: 0, y: rows - 2 });

    match.step(PHYSICS_DT, input({ rotateCw: true }));
    motion.capture();

    expect(well.active).toMatchObject({ rotation: 1, y: rows });
    expect(motion.y(0)).toBe(rows);
    expect(motion.y(0.5)).toBe(rows);
  });
});

describe('well effects', () => {
  function effectScene() {
    const match = openMatch();
    const entities = new EntitiesView(match.player!, themeFor(match.world.id));
    const effects = new EffectsView(entities);
    return {
      effects,
      flash: (kind: number) => entities.group.children.find(
        (mesh): mesh is Mesh<BufferGeometry, ShaderMaterial> => mesh instanceof Mesh && mesh.visible
          && mesh.material instanceof ShaderMaterial && mesh.material.uniforms.uKind?.value === kind,
      ),
    };
  }

  it('expands a Tetris wave from the middle of the cleared rows, behind the blocks', () => {
    const { effects, flash } = effectScene();
    effects.handle({
      type: 'clear', wellId: 0, rows: [1, 2, 3, 4], colors: [], points: 800,
      info: { lines: 4, spin: 'none', backToBack: false, combo: 0, perfect: false },
    });
    effects.update(0.03);
    const wave = flash(2)!;
    expect(wave).toBeDefined();
    expect(wave.position.toArray()).toEqual([0, 3, expect.any(Number)]);
    expect(wave.position.z).toBeLessThan(0);
    const width = wave.scale.x;
    effects.update(0.15);
    expect(wave.scale.x).toBeGreaterThan(width);
    expect(wave.material.depthWrite).toBe(false);
  });

  it('clamps both hard-drop plume bases before applying pow', () => {
    const { effects, flash } = effectScene();
    effects.handle({ type: 'hardDrop', wellId: 0, piece: 'I', cells: [{ x: 5, y: 1 }], distance: 5 });
    expect(flash(0)?.material.fragmentShader).toMatch(/pow\(max\(0\.0, 1\.0 - p\.x\), 3\.0\) \* pow\(max\(0\.0, 1\.0 - vUv\.y\), 1\.65\)/);
  });
});
