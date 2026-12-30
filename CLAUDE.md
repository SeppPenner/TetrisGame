# Project rules for Claude

## What this is

TetrisGame is a 3D falling-block game for the browser, hosted at
[SeppPenner/TetrisGame](https://github.com/SeppPenner/TetrisGame) on `main`. It is a Vite project with
TypeScript and Three.js. Models, textures and sounds are generated in code. The music is an original
composition and the user interface speaks German and English. A four-line clear is called a Tetris.

The project is laid out as follows.

- `src/core/` holds the game logic, free of DOM and Three.js. `board.ts` stores settled cells and row
  masks, `pieces.ts` defines piece shapes, colours and SRS kicks, and `bag.ts` shuffles each set of
  seven pieces. `well.ts` controls one field from spawn to lock and clear. `match.ts` runs the countdown,
  garbage exchange and finish. `modes.ts` and `worldData.ts` list the game modes and worlds.
  `scoring.ts` computes points, garbage and gravity. `ai.ts` searches placements and plays them through
  `PlayerInput` from `input.ts`. `constants.ts` contains the rule and AI tuning values, `events.ts`
  defines `MatchEvent`, `rng.ts` supplies seeded randomness, and `math.ts` has `clamp()`.
- `src/i18n/` holds every visible text in `strings.ts`. `i18n.ts` has `t()`, language detection and
  selection, placeholder handling, and world names, mode names and mode descriptions.
- `src/render/` owns the Three.js presentation. `GameRenderer.ts` owns the renderer, scene and post
  processing and caches environments by world. `environment.ts` builds sky, water and lighting,
  `decor.ts` builds the scenery, and `themes.ts` defines each world's look. `wellView.ts` builds the
  well frame, grid and glass. `entities.ts` keeps the settled, falling and ghost pieces, clearing rows
  and garbage meter in sync with the well. `blockModel.ts` builds the blocks, `textures.ts` generates
  textures in code, `effects.ts` turns match events into visual effects, and `particles.ts` handles
  shards. `camera.ts` frames menu and match views, `postfx.ts` adds bloom and a vignette, and `util.ts`
  holds cell-to-world transforms, mesh helpers and resource cleanup.
- `src/ui/` builds the HUD and screens as plain DOM. `hud.ts` shows the match stats and banners,
  `screens.ts` handles the menu, help, pause, results and settings, `piecePreview.ts` builds inline
  SVGs for hold and next, `format.ts` formats numbers and times, and `records.ts` stores records in
  the browser.
- `src/audio/` synthesises sound with Web Audio. `audio.ts` manages sound effects, mute and playback,
  `synth.ts` provides the synthesis primitives, and `music.ts` contains the original score and sequencer.
- `src/game/` connects the game to the browser. `Game.ts` runs the frame loop and coordinates the
  simulation, renderer, UI and sound. `controls.ts` collects keyboard, gamepad and touch input and
  buffers quick taps. `inputMapping.ts` maps held actions to `PlayerInput`, `options.ts` parses visit
  overrides, and `debug.ts` implements the board helpers and well snapshots for the test hook.
- `index.html` is the Vite entry page, `src/main.ts` handles browser startup and the WebGL 2 check,
  and `src/styles.css` defines the UI and phone layouts.
- `scripts/` has `i18n-readme.ts`, which writes the text table into the README (`npm run i18n:readme`),
  and `i18nTable.ts`, which formats the table and replaces the marked block.
- `tests/unit/` has the Vitest suites and simulation helpers. `tests/e2e/game.spec.ts` drives the
  built game with Playwright. `vite.config.ts` configures Vite and Vitest, `playwright.config.ts`
  configures the browser tests and preview server, and `.github/workflows/ci.yml` runs CI.
- `package.json` defines scripts and dependencies, `package-lock.json` pins the dependency tree,
  `.nvmrc` selects Node, `tsconfig.json` configures TypeScript, and `eslint.config.js` sets the lint rules.

## Build

```powershell
npm install
npm run dev
npm run build
```

```powershell
npm run typecheck
npm run lint
npm test
npm run test:coverage
npx playwright install chromium
npm run test:e2e
```

- Use Node 26 or newer. `.nvmrc` holds the major version for nvm and CI, and `engines` in
  `package.json` says the same. The README script runs TypeScript directly with Node. The project
  uses TypeScript 6.0.
- The simulation runs in fixed steps of `PHYSICS_DT` (1/60 s). The renderer interpolates the falling
  piece between the last two steps, `Game.ts` calls `captureStep()` after each one. Keep frame time out of `src/core`.
- A match is deterministic for the same options, seed and input sequence. All randomness in
  `src/core` goes through `Rng`. The renderer may use `Math.random` for pure decoration. Battle wells
  share the piece sequence and use independent garbage and AI random streams.
- Coverage thresholds in `vite.config.ts` apply to `src/core`, `src/i18n`, `src/ui/format.ts`,
  `src/ui/records.ts`, `src/game/inputMapping.ts` and `scripts/i18nTable.ts`. New rules get headless
  unit tests in the modes they affect.
- A new world needs a `WORLDS` entry, a theme and scenery in `src/render`, and a `world.<id>` key in
  `src/i18n/strings.ts`. Keep the view layout usable in portrait and landscape. The camera tests
  cover the layout without a browser.
- `window.__tetris` exposes `state()`, `setTimeScale(value)`, `setAutopilot(enabled)`,
  `fillRows(count, hole)`, `giveGarbage(lines)` and `topOut()` for tests and debugging. `state()`
  reports the active screen, match phase, match mode, world, difficulty, language, elapsed time,
  well count, winner ID, frame rate, audio and render stats, and player and opponent snapshots. `fillRows` raises the stack with
  rows that have a gap in the specified column. `giveGarbage` queues rows for the player, and
  `topOut` marks the player as topped out for the next simulation step.
- `src/game/options.ts` reads the URL parameters listed in the README. They apply to the visit.
  Explicit menu choices are saved individually.
- The Playwright tests run Chromium with the locale `de-DE` and read German text. Tests for English
  select the language themselves.
- To inspect the graphics, take screenshots with Playwright against `npm run dev` and look at them
  at desktop and phone sizes. A passing test alone cannot verify the look of the game.
- Never claim a test run happened without running it.

## Code conventions

- Coordinates start at the bottom left of the well. `x` runs from 0 to 9, `y` grows upwards from
  row 0, and the 40-row board shows its bottom 20 rows. SRS kick tables use the same y-up convention.
  Rotations `0`, `1`, `2`, `3` are spawn, right, 180 degrees and left. In 3D each cell is one world
  unit before scaling the well. The well is centred at world `x = 0`, and row 0 starts at `y = 0`.
- Put game-rule tuning values in `src/core/constants.ts`. `PlayerInput` holds button states. The
  simulation owns button edges and horizontal repeat timing.
- Use `MatchEvent`s for reactions in the view. Read simulation state to draw the board and HUD, and
  keep presentation code from mutating the match. A finished match stops advancing.
- Use strict TypeScript and ESLint with `curly` and `eqeqeq`. Fix warnings and keep the checks enabled.
- Put every visible text in `src/i18n/strings.ts` with German (real umlauts) and English, then call
  `t('key')` from the code. After changing the table, run `npm run i18n:readme`. Unit tests catch an
  out-of-date README, unused keys, mismatched placeholders and German text outside the table. The
  static title and description in `index.html` must match the English `app.title` and
  `app.description`, a test checks that too.

## Git

- **Never amend a commit.** Write a follow-up commit when a committed change needs a correction.
- **Never run `git add -A` or `git add .` in this repository.** Working notes live untracked in
  `tim_local/`, which is ignored through the local `.git/info/exclude` only. When staging is
  authorised, stage the files you changed by name.

## Writing style

- Write commit messages **in English only**. Use a short, precise subject and add an explanatory
  body when needed.
- Write code comments and comments in project files **in English**, regardless of the language
  used in the conversation.
- **No em dashes or en dashes** in prose, commit messages, code comments or documentation. Use a
  regular hyphen, comma, colon, parentheses or a separate sentence.
- In German text, including documentation, chat replies and the game's user interface, use real
  umlauts and the sharp s. Avoid ASCII transliterations such as `ae`, `oe`, `ue` or `ss`.
  Keep identifiers, file names and configuration keys unchanged where umlauts are technically undesirable.
