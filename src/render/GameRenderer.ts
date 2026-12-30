import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { MatchEvent } from '../core/events';
import type { Match } from '../core/match';
import type { WorldId } from '../core/worldData';
import { CameraRig, layoutFor, layoutForElement, type Layout, type ViewMode } from './camera';
import { EffectsView } from './effects';
import { EntitiesView } from './entities';
import { createEnvironment, createLights, type Environment } from './environment';
import { createPostFx, type PostFx } from './postfx';
import { themeFor } from './themes';

export type RenderQuality = 'high' | 'low';

interface WellPresentation {
  entities: EntitiesView;
  effects: EffectsView;
}

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
  readonly supportsHighQuality: boolean;
  private readonly rig = new CameraRig(this.camera);
  private readonly worlds = new Map<WorldId, Environment>();
  private readonly lights = createLights(this.scene);
  private readonly wells = new Map<number, WellPresentation>();
  private readonly observer: ResizeObserver;
  private readonly post: PostFx | null;
  private currentWorld: Environment | null = null;
  private focusId: number | null = null;
  private view: ViewMode = 'menu';
  private layout: Layout = layoutFor(1, false, 'menu');
  private quality: RenderQuality;
  private time = 0;

  constructor(private readonly stage: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.info.autoReset = false;
    this.renderer.domElement.classList.add('game-canvas');
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    stage.appendChild(this.renderer.domElement);

    this.supportsHighQuality = this.renderer.extensions.has('EXT_color_buffer_float');
    if (this.supportsHighQuality) {
      const room = new RoomEnvironment();
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(room, 0.045, 0.1, 70, { size: 128 }).texture;
      room.dispose();
      pmrem.dispose();
    }
    this.quality = this.supportsHighQuality ? 'high' : 'low';
    this.post = this.supportsHighQuality ? createPostFx(this.renderer, this.scene, this.camera) : null;
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(stage);
    window.addEventListener('resize', this.resize);
    this.resize();
  }

  private readonly resize = (): void => {
    const width = Math.max(1, this.stage.clientWidth);
    const height = Math.max(1, this.stage.clientHeight);
    const ratio = this.quality === 'high' ? Math.min(window.devicePixelRatio || 1, 1.5) : 1;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    if (this.quality === 'high') {
      this.post?.setSize(width, height, ratio);
    }
    this.updateLayout();
  };

  private updateLayout(): void {
    this.layout = layoutForElement(this.stage, this.wells.size > 1, this.view);
  }

  attach(match: Match, focusId: number | null, view: ViewMode): void {
    for (const { entities } of this.wells.values()) {
      entities.dispose();
    }
    this.wells.clear();

    const id = match.world.id;
    const theme = themeFor(id);
    let world = this.worlds.get(id);
    if (!world) {
      world = createEnvironment(id, theme);
      this.worlds.set(id, world);
      this.scene.add(world.group);
    }
    if (this.currentWorld) {
      this.currentWorld.group.visible = false;
    }
    this.currentWorld = world;
    world.group.visible = true;
    this.lights.apply(theme);
    this.renderer.toneMappingExposure = theme.exposure;
    if (this.post) {
      this.post.bloom.strength = theme.bloom;
    }

    this.view = view;
    this.focusId = match.wells.find((well) => well.id === focusId)?.id ?? match.wells[0]?.id ?? null;
    for (const well of match.wells) {
      const entities = new EntitiesView(well, theme);
      const effects = new EffectsView(entities);
      this.wells.set(well.id, { entities, effects });
      this.scene.add(entities.group);
    }
    this.rig.reset();
    this.updateLayout();
  }

  captureStep(): void {
    for (const { entities } of this.wells.values()) {
      entities.motion.capture();
    }
  }

  handleEvents(events: MatchEvent[]): void {
    for (const event of events) {
      if (event.type === 'attack') {
        this.wells.get(event.fromId)?.effects.handle(event);
        this.wells.get(event.toId)?.effects.handle(event);
      } else if ('wellId' in event) {
        const view = this.wells.get(event.wellId);
        if (event.type === 'hold' || event.type === 'hardDrop') {
          view?.entities.motion.capture(true);
        }
        view?.effects.handle(event);
        if (event.wellId === this.focusId && this.view === 'match') {
          if (event.type === 'hardDrop') {
            this.rig.nudge(Math.min(0.52, event.distance * 0.032));
          } else if (event.type === 'clear' && event.info.lines >= 4) {
            this.rig.nudge(0.69);
          }
        }
      }
    }
  }

  render(dt: number, alpha: number): void {
    // Limit presentation time so effects remain visible while the simulation is fast-forwarded.
    const delta = THREE.MathUtils.clamp(dt, 0, 0.05);
    const interpolation = THREE.MathUtils.clamp(alpha, 0, 1);
    this.time += delta;
    this.currentWorld?.update(this.time);
    this.rig.update(this.layout, delta);
    for (const [id, { entities, effects }] of this.wells) {
      const placement = id === this.focusId ? this.layout.primary : this.layout.secondary;
      if (placement) {
        entities.update(placement, delta, interpolation);
        effects.update(delta);
      } else {
        entities.group.visible = false;
      }
    }

    this.renderer.info.reset();
    if (this.quality === 'high' && this.post) {
      this.post.composer.render(delta);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  setQuality(quality: RenderQuality): void {
    const next = this.supportsHighQuality ? quality : 'low';
    if (this.quality !== next) {
      this.quality = next;
      this.resize();
    }
  }

  relabel(): void {
    // World scenery and the well are text-free. The DOM HUD owns the localized labels.
  }

  stats(): { calls: number; triangles: number } {
    const { calls, triangles } = this.renderer.info.render;
    return { calls, triangles };
  }
}
