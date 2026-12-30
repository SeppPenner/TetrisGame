import { devices, expect, test, type Page } from '@playwright/test';

type GameState = ReturnType<NonNullable<Window['__tetris']>['state']>;

function state(page: Page): Promise<GameState> {
  return page.evaluate(() => window.__tetris!.state());
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  return errors;
}

async function waitForPlay(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const game = window.__tetris?.state();
    return game?.mode === 'match' && game.phase === 'playing' && Boolean(game.player?.active);
  }, null, { timeout: 20_000 });
}

async function openMatch(page: Page, query = ''): Promise<void> {
  await page.goto(`/?autostart=1&quality=low&speed=4${query}`);
  await waitForPlay(page);
  await page.evaluate(() => window.__tetris!.setTimeScale(1));
}

function touch(page: Page, action: string) {
  return page.locator(`.touch button[data-key="${action}"]`);
}

test('renders a live 3D demo behind the German menu', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await expect(page.getByTestId('menu')).toBeVisible();
  await expect(page.getByTestId('start')).toContainText('Spielen');
  await expect(page.locator('.world')).toHaveCount(2);
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await page.waitForFunction(() => {
    const current = window.__tetris?.state();
    return current && current.time > 0.6 && current.render.calls > 0 && current.render.triangles > 100;
  });
  expect(await state(page)).toMatchObject({ mode: 'menu', player: null, world: 'sky-islands' });
  const canvas = page.locator('canvas.game-canvas');
  const before = await canvas.screenshot();
  const time = (await state(page)).time;
  await page.waitForFunction((previous) => window.__tetris!.state().time > previous + 0.5, time);
  const after = await canvas.screenshot();
  expect(before.equals(after)).toBe(false);
  expect(after.byteLength).toBeGreaterThan(30_000);
  await page.screenshot({ path: testInfo.outputPath('desktop-menu.jpg'), type: 'jpeg', quality: 85 });
  expect(errors).toEqual([]);
});

test('uses the menu choices and moves, rotates, holds and drops with the keyboard', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await page.goto('/?quality=low&seed=4');
  await page.locator('.level button[data-value="5"]').click();
  await page.getByTestId('start').click();
  await expect(page.getByTestId('hud')).toBeVisible();
  await expect(page.getByTestId('countdown')).toHaveText(/^[321]$/);
  await waitForPlay(page);
  const opening = (await state(page)).player!;
  expect(opening).toMatchObject({ level: 5, pieces: 0, canHold: true });
  expect(opening.next).toHaveLength(5);
  expect(opening.ghostY).toBeLessThan(opening.active!.y);
  await expect.poll(async () => (await state(page)).audio).toEqual({ context: 'running', music: true });

  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await state(page)).player?.active?.x).toBe(opening.active!.x - 1);
  await page.keyboard.press('KeyX');
  await expect.poll(async () => (await state(page)).player?.active?.rotation).toBe(1);
  await page.keyboard.press('KeyY');
  await expect.poll(async () => (await state(page)).player?.active?.rotation).toBe(0);
  await page.keyboard.press('KeyC');
  await expect.poll(async () => (await state(page)).player?.hold).toBe(opening.active!.type);
  await expect(page.getByTestId('hold').locator('svg')).toBeVisible();
  expect((await state(page)).player!.canHold).toBe(false);
  const scoreBeforeSoftDrop = (await state(page)).player!.score;
  await page.keyboard.down('Control');
  await page.keyboard.down('ArrowDown');
  await expect.poll(async () => (await state(page)).player!.score).toBeGreaterThan(scoreBeforeSoftDrop);
  await page.keyboard.up('ArrowDown');
  await page.keyboard.press('Space');
  await page.keyboard.up('Control');
  await expect.poll(async () => (await state(page)).player?.pieces).toBe(1);
  expect((await state(page)).player!.canHold).toBe(true);
  const sound = page.locator('.mute-button');
  await sound.focus();
  await page.keyboard.press('Space');
  await expect(sound).toHaveClass(/muted/);
  expect((await state(page)).player?.pieces).toBe(1);
  await expect(page.getByTestId('next').locator('svg')).toHaveCount(5);
  await expect(page.getByTestId('countdown')).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath('desktop-marathon.jpg'), type: 'jpeg', quality: 85 });
  expect(errors).toEqual([]);
});

test('suppresses a drop key held from the menu and through a restart', async ({ page }) => {
  await page.goto('/?quality=low&speed=4&seed=4');
  await expect(page.getByTestId('menu')).toBeVisible();
  await page.keyboard.down('Space');
  await page.keyboard.press('Enter');
  await waitForPlay(page);
  await page.waitForFunction(() => window.__tetris!.state().time >= 0.4);
  expect((await state(page)).player?.pieces).toBe(0);
  await page.keyboard.up('Space');
  await page.keyboard.down('Space');
  await expect.poll(async () => (await state(page)).player?.pieces).toBe(1);
  await page.keyboard.press('KeyR');
  await waitForPlay(page);
  await page.waitForFunction(() => window.__tetris!.state().time >= 0.4);
  expect((await state(page)).player?.pieces).toBe(0);
  await page.keyboard.up('Space');
});

test('clears four prepared rows and displays the banner and score', async ({ page }) => {
  await openMatch(page, '&seed=14');
  expect((await state(page)).player?.active?.type).toBe('I');
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => (await state(page)).player?.active?.rotation).toBe(1);
  await page.evaluate(() => window.__tetris!.fillRows(4, 5));
  await expect.poll(async () => (await state(page)).player?.stackHeight).toBe(4);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('lines')).toHaveText('4');
  await expect(page.getByTestId('banner')).toContainText('Tetris!');
  await expect(page.getByTestId('banner')).toContainText('Feld komplett leer!');
  await expect.poll(async () => (await state(page)).player?.stackHeight).toBe(0);
  expect((await state(page)).player!.score).toBeGreaterThanOrEqual(800);
});

test('pauses and resumes with the keyboard and freezes when the tab blurs', async ({ page }) => {
  await page.goto('/?quality=low&speed=3');
  await page.getByTestId('start').click();
  await waitForPlay(page);
  await expect.poll(async () => (await state(page)).audio.context).toBe('running');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pause')).toBeVisible();
  const paused = await state(page);
  expect(paused.audio.music).toBe(false);
  await page.waitForTimeout(210);
  expect((await state(page)).time).toBe(paused.time);
  await page.keyboard.press('KeyP');
  await expect(page.getByTestId('pause')).toBeHidden();
  await expect.poll(async () => (await state(page)).time).toBeGreaterThan(paused.time);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.getByTestId('pause')).toBeVisible();
  await expect.poll(async () => (await state(page)).audio.context).toBe('suspended');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  expect((await state(page)).mode).toBe('paused');
  await page.getByTestId('pause').getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByTestId('pause')).toBeHidden();
  await expect.poll(async () => (await state(page)).audio).toEqual({ context: 'running', music: true });
});

test('cancels a hard-drop sound on blur and wakes audio while the match stays paused', async ({ page }) => {
  await page.addInitScript(() => {
    class ControlledAudioContext extends OfflineAudioContext {
      private audioState: AudioContextState = 'running';

      constructor() {
        super(1, 48_000, 48_000);
      }

      override get state(): AudioContextState {
        return this.audioState;
      }

      override suspend(): Promise<void> {
        this.audioState = 'suspended';
        this.dispatchEvent(new Event('statechange'));
        return Promise.resolve();
      }

      override resume(): Promise<void> {
        this.audioState = 'running';
        this.dispatchEvent(new Event('statechange'));
        return Promise.resolve();
      }

      override createBufferSource(): AudioBufferSourceNode {
        const source = super.createBufferSource();
        const stop = source.stop.bind(source);
        source.stop = (when) => {
          if (when === undefined) {
            window.dispatchEvent(new Event('test-audio-source-cancelled'));
          }
          stop(when);
        };
        return source;
      }
    }

    Object.defineProperty(window, 'AudioContext', { value: ControlledAudioContext });
  });
  await page.goto('/?quality=low&speed=4&seed=4');
  await page.getByTestId('start').click();
  await waitForPlay(page);
  await page.keyboard.press('Space');
  await expect.poll(async () => (await state(page)).player?.pieces).toBe(1);
  const cancelled = await page.evaluate(() => {
    let count = 0;
    window.addEventListener('test-audio-source-cancelled', () => count++);
    window.dispatchEvent(new Event('blur'));
    return count;
  });
  expect(cancelled).toBeGreaterThan(0);
  expect(await state(page)).toMatchObject({ mode: 'paused', audio: { context: 'suspended', music: false } });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  expect(await state(page)).toMatchObject({ mode: 'paused', audio: { context: 'running', music: false } });
});

test('top-out reaches results even when the tab blurs, saves a record, and allows a clean restart', async ({ page }) => {
  await openMatch(page, '&seed=4');
  await page.keyboard.press('Space');
  await expect.poll(async () => (await state(page)).player?.pieces).toBe(1);
  const score = (await state(page)).player!.score;
  const modeAfterBlur = await page.evaluate(() => new Promise<GameState['mode']>((resolve) => {
    const game = window.__tetris!;
    game.topOut();
    const blurAfterTopOut = (): void => {
      if (game.state().phase === 'finished') {
        window.dispatchEvent(new Event('blur'));
        window.dispatchEvent(new Event('focus'));
        resolve(game.state().mode);
      } else {
        requestAnimationFrame(blurAfterTopOut);
      }
    };
    requestAnimationFrame(blurAfterTopOut);
  }));
  expect(modeAfterBlur).toBe('match');
  await expect(page.getByTestId('results')).toBeVisible();
  await expect(page.getByTestId('results').getByRole('heading')).toHaveText('Spiel vorbei');
  expect(await state(page)).toMatchObject({ mode: 'results', phase: 'finished', winnerId: null, player: { toppedOut: true, finished: true } });
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('tetrisgame.records') ?? '{}'));
  expect(stored['marathon:1']).toMatchObject({ bestScore: score, bestLines: 0 });
  await page.getByTestId('again').click();
  await expect(page.getByTestId('results')).toBeHidden();
  await waitForPlay(page);
  expect((await state(page)).player).toMatchObject({ score: 0, lines: 0, pieces: 0, toppedOut: false });
});

test('pauses on WebGL context loss and waits for a manual resume after restoration', async ({ page }) => {
  await openMatch(page, '&seed=4');
  const canvas = page.locator('canvas.game-canvas');
  const extension = await canvas.evaluateHandle((element) =>
    (element as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!);
  const cancelled = await canvas.evaluate((element, gl) => new Promise<boolean>((resolve) => {
    element.addEventListener('webglcontextlost', (event) => resolve(event.defaultPrevented), { once: true });
    gl.loseContext();
  }), extension);
  expect(cancelled).toBe(true);
  await expect(page.getByTestId('pause')).toBeVisible();
  const paused = await state(page);
  await page.keyboard.press('KeyP');
  await page.keyboard.press('Space');
  expect(await state(page)).toMatchObject({ mode: 'paused', time: paused.time, player: { pieces: 0 } });

  await canvas.evaluate((element, gl) => new Promise<void>((resolve) => {
    element.addEventListener('webglcontextrestored', () => resolve(), { once: true });
    gl.restoreContext();
  }), extension);
  expect(await state(page)).toMatchObject({ mode: 'paused', time: paused.time });
  await page.getByRole('button', { name: 'Weiter' }).click();
  await waitForPlay(page);
  await expect.poll(async () => (await state(page)).time).toBeGreaterThan(paused.time);
});

test('wraps and advances the largest accepted seed across restarts', async ({ page }) => {
  await page.goto('/?autostart=1&quality=low&seed=9007199254740991');
  await expect(page.getByTestId('hud')).toBeVisible();
  expect((await state(page)).player?.next.join('')).toBe('TLJZI');
  for (const next of ['JTLIO', 'ZTOSI', 'OTJIL']) {
    await page.keyboard.press('KeyR');
    expect((await state(page)).player?.next.join('')).toBe(next);
  }
});

test('finishes Sprint on autopilot without saving a record', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/?autostart=1&autopilot=1&quality=low&mode=sprint&speed=8&seed=4');
  await expect(page.getByTestId('hud')).toBeVisible();
  await expect(page.getByTestId('lines')).toContainText('/ 40');
  await expect(page.getByTestId('results')).toBeVisible({ timeout: 70_000 });
  await expect(page.getByTestId('results').getByRole('heading')).toHaveText('Sprint geschafft!');
  const finished = await state(page);
  expect(finished).toMatchObject({ mode: 'results', phase: 'finished', matchMode: 'sprint', winnerId: 0 });
  expect(finished.player!.lines).toBeGreaterThanOrEqual(40);
  expect(await page.evaluate(() => localStorage.getItem('tetrisgame.records'))).toBeNull();
  await page.getByTestId('again').click();
  await expect(page.getByTestId('results')).toBeHidden();
  expect((await state(page)).matchMode).toBe('sprint');
  expect(errors).toEqual([]);
});

test('plays Battle in Neon Harbor, applies garbage, and resolves both players together', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await page.goto('/?quality=low&speed=3&seed=4');
  await page.locator('.mode button[data-value="battle"]').click();
  await page.locator('.difficulty button[data-value="easy"]').click();
  await page.locator('.world[data-id="neon-harbor"]').click();
  expect(await state(page)).toMatchObject({ world: 'neon-harbor', mode: 'menu', matchMode: 'battle' });
  await page.getByTestId('start').click();
  await waitForPlay(page);
  await page.evaluate(() => window.__tetris!.setTimeScale(1));
  expect(await state(page)).toMatchObject({ world: 'neon-harbor', matchMode: 'battle', difficulty: 'easy', wells: 2 });
  await expect(page.getByTestId('opponent')).toBeVisible();
  await page.evaluate(() => window.__tetris!.giveGarbage(3));
  expect((await state(page)).player?.pendingGarbage).toBe(3);
  await page.keyboard.press('Space');
  await expect.poll(async () => (await state(page)).player?.pendingGarbage).toBe(0);
  expect((await state(page)).player!.stackHeight).toBeGreaterThan(3);
  await expect(page.getByTestId('countdown')).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath('desktop-battle.jpg'), type: 'jpeg', quality: 85 });
  await page.evaluate(() => window.__tetris!.topOut());
  await expect(page.getByTestId('results')).toBeVisible();
  expect(await state(page)).toMatchObject({ winnerId: 1, player: { finished: true }, opponent: { finished: true } });
  await page.getByTestId('again').click();
  await expect(page.getByTestId('results')).toBeHidden();
  expect(await state(page)).toMatchObject({ mode: 'match', winnerId: null, wells: 2 });
  expect(errors).toEqual([]);
});

test('keeps menu settings and sound across reloads', async ({ page }) => {
  await page.goto('/?quality=low');
  await page.locator('.quality button[data-value="low"]').click();
  await page.locator('.mode button[data-value="battle"]').click();
  await page.locator('.difficulty button[data-value="hard"]').click();
  await page.locator('.world[data-id="neon-harbor"]').click();
  await expect(page.locator('.level')).toBeHidden();
  const mute = page.locator('.mute-button');
  await mute.click();
  await expect(mute).toHaveClass(/muted/);
  await page.goto('/');
  await expect(page.locator('.quality button[data-value="low"]')).toHaveClass(/active/);
  await expect(page.locator('.mode button[data-value="battle"]')).toHaveClass(/active/);
  await expect(page.locator('.difficulty button[data-value="hard"]')).toHaveClass(/active/);
  await expect(page.locator('.world[data-id="neon-harbor"]')).toHaveClass(/selected/);
  await expect(mute).toHaveClass(/muted/);
});

test('reads per-visit settings and URL level without storing them', async ({ page }) => {
  await page.goto('/?world=neon-harbor&mode=marathon&level=15&difficulty=hard&quality=low&lang=en&seed=14');
  await expect(page.locator('.level button[data-value="15"]')).toHaveClass(/active/);
  await expect(page.locator('.world[data-id="neon-harbor"]')).toHaveClass(/selected/);
  await expect(page.locator('.quality button[data-value="low"]')).toHaveClass(/active/);
  await expect(page.locator('.difficulty')).toBeHidden();
  await expect(page.getByTestId('start')).toContainText('Play');
  await page.getByTestId('start').click();
  const started = await state(page);
  expect(started).toMatchObject({ mode: 'match', phase: 'countdown', language: 'en', world: 'neon-harbor', difficulty: 'hard', player: { level: 15 } });
  expect(started.player?.next[0]).toBe('I');
  expect(await page.evaluate(() => localStorage.getItem('tetrisgame.settings'))).toBeNull();
  await page.goto('/');
  await expect(page.locator('.level button[data-value="1"]')).toHaveClass(/active/);
  await expect(page.locator('.world[data-id="sky-islands"]')).toHaveClass(/selected/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
});

test('localizes help and preserves keyboard activation of a focused control', async ({ page }) => {
  await page.goto('/?quality=low');
  const english = page.locator('.language button[data-value="en"]');
  await english.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect((await state(page)).mode).toBe('menu');
  await page.getByRole('button', { name: 'Controls', exact: true }).click();
  await expect(page.getByTestId('help')).toBeVisible();
  await expect(page.getByTestId('help')).toContainText('Rotate clockwise');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('help')).toBeHidden();
  await page.goto('/?quality=low');
  await expect(page.getByTestId('start')).toContainText('Play');
  await expect(page.locator('.world[data-id="sky-islands"]')).toContainText('Sky Islands');
});

test('supports rotations, hard drop and edge-triggered Start on a gamepad', async ({ page }) => {
  await page.addInitScript(() => {
    const pressed = new Set<number>();
    document.addEventListener('test-gamepad', (event) => {
      const { index, down } = (event as CustomEvent<{ index: number; down: boolean }>).detail;
      if (down) {
        pressed.add(index);
      } else {
        pressed.delete(index);
      }
    });
    Object.defineProperty(navigator, 'getGamepads', {
      value: () => [{ connected: true, axes: [0, 0], buttons: Array.from({ length: 16 }, (_, index) => ({
        pressed: pressed.has(index), value: pressed.has(index) ? 1 : 0,
      })) }],
    });
  });
  const button = (index: number, down: boolean) => page.evaluate((detail) => {
    document.dispatchEvent(new CustomEvent('test-gamepad', { detail }));
  }, { index, down });
  await openMatch(page, '&seed=4');
  await button(0, true);
  await expect.poll(async () => (await state(page)).player?.active?.rotation).toBe(1);
  await button(0, false);
  await button(12, true);
  await expect.poll(async () => (await state(page)).player?.pieces).toBe(1);
  await button(12, false);
  await button(9, true);
  await expect(page.getByTestId('pause')).toBeVisible();
  await page.waitForTimeout(180);
  expect((await state(page)).mode).toBe('paused');
  await button(9, false);
  await page.waitForFunction(() => {
    const [pad] = navigator.getGamepads();
    return pad?.buttons[9]?.pressed === false;
  });
  await page.waitForTimeout(100);
  await button(9, true);
  await expect(page.getByTestId('pause')).toBeHidden();
});

test.describe('on a phone', () => {
  const phone = devices['Pixel 7'];
  test.use({ viewport: phone.viewport, userAgent: phone.userAgent, deviceScaleFactor: 1, isMobile: true, hasTouch: true });

  test('shows portrait controls and buffers a tap shorter than a simulation step', async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await page.goto('/?quality=low&speed=4&seed=4');
    await expect(page.getByTestId('start')).toBeInViewport();
    await page.getByTestId('start').tap();
    await waitForPlay(page);
    await page.evaluate(() => window.__tetris!.setTimeScale(0));
    const opening = (await state(page)).player!;
    for (const action of ['left', 'right', 'softDrop', 'hardDrop', 'rotateCw', 'rotateCcw', 'hold', 'pause']) {
      await expect(touch(page, action)).toBeInViewport({ ratio: 1 });
    }
    await touch(page, 'hold').evaluate((button) => {
      button.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, cancelable: true }));
      button.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, cancelable: true }));
    });
    expect((await state(page)).player?.hold).toBeNull();
    await page.evaluate(() => window.__tetris!.setTimeScale(1));
    await expect.poll(async () => (await state(page)).player?.hold).toBe(opening.active!.type);
    await expect(page.getByTestId('countdown')).toBeHidden();
    await page.screenshot({ path: testInfo.outputPath('phone-portrait.jpg'), type: 'jpeg', quality: 85 });
    await touch(page, 'pause').tap();
    await expect(page.getByTestId('pause')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('pauses with a second finger and clears a cancelled pause press', async ({ page }) => {
    await openMatch(page, '&seed=4');
    const pause = touch(page, 'pause');
    await pause.evaluate((button) => {
      for (const type of ['pointerdown', 'pointercancel', 'pointerup']) {
        button.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: 7 }));
      }
    });
    expect((await state(page)).mode).toBe('match');

    const point = async (action: string, id: number) => {
      const { x, y, width, height } = (await touch(page, action).boundingBox())!;
      return { x: x + width / 2, y: y + height / 2, id };
    };
    const [left, pausePoint] = await Promise.all([point('left', 1), point('pause', 2)]);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [left] });
    await expect(touch(page, 'left')).toHaveClass(/down/);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [left, pausePoint] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.getByTestId('pause')).toBeVisible();
    await cdp.detach();

    const resume = page.getByRole('button', { name: 'Weiter' });
    await resume.click();
    await pause.click();
    await expect(page.getByTestId('pause')).toBeVisible();
    await resume.click();
    await pause.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('pause')).toBeVisible();
  });

  test('keeps the landscape Battle HUD, controls and results reachable', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 740, height: 390 });
    await openMatch(page, '&mode=battle&world=neon-harbor&difficulty=easy&seed=4');
    await expect(page.getByTestId('opponent')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('hold')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('next')).toBeInViewport({ ratio: 1 });
    await expect(touch(page, 'hardDrop')).toBeInViewport({ ratio: 1 });
    await touch(page, 'hardDrop').tap();
    await expect.poll(async () => (await state(page)).player?.pieces).toBe(1);
    await expect(page.getByTestId('countdown')).toBeHidden();
    await page.screenshot({ path: testInfo.outputPath('phone-landscape.jpg'), type: 'jpeg', quality: 85 });
    await page.evaluate(() => window.__tetris!.topOut());
    await expect(page.getByTestId('again')).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath('phone-results.jpg'), type: 'jpeg', quality: 85 });
  });

  test('fits both Battle wells in portrait with reachable touch controls', async ({ page }, testInfo) => {
    await openMatch(page, '&mode=battle&world=neon-harbor&difficulty=easy&seed=4');
    await expect(page.getByTestId('hold')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('next')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('opponent')).toBeInViewport({ ratio: 1 });
    await expect(touch(page, 'pause')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('countdown')).toBeHidden();
    await page.screenshot({ path: testInfo.outputPath('phone-battle-portrait.jpg'), type: 'jpeg', quality: 85 });
    await page.setViewportSize({ width: 360, height: 640 });
    await expect(page.getByTestId('opponent')).toBeInViewport({ ratio: 1 });
    await expect(touch(page, 'hardDrop')).toBeInViewport({ ratio: 1 });
    await expect(touch(page, 'pause')).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath('phone-battle-compact.jpg'), type: 'jpeg', quality: 85 });
  });
});
