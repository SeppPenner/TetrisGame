TetrisGame
====================================

TetrisGame is a 3D falling-block game for the browser. Stack pieces to clear lines, race the clock in Sprint, or send
garbage lines to a computer opponent in Battle. Built with [Three.js](https://threejs.org/) and TypeScript. The game
generates its models, textures and sounds in code. The music is an original composition.

Unofficial fan project, not affiliated with or endorsed by The Tetris Company.

[![GitHub issues](https://img.shields.io/github/issues/SeppPenner/TetrisGame.svg)](https://github.com/SeppPenner/TetrisGame/issues)
[![GitHub forks](https://img.shields.io/github/forks/SeppPenner/TetrisGame.svg)](https://github.com/SeppPenner/TetrisGame/network)
[![GitHub stars](https://img.shields.io/github/stars/SeppPenner/TetrisGame.svg)](https://github.com/SeppPenner/TetrisGame/stargazers)

![Battle in Neon Harbor](docs/images/battle.jpg)

## Features

* Two worlds, Sky Islands with floating islands and waterfalls, and Neon Harbor with a glowing skyline, lanterns and water reflections
* Marathon, a 40-line Sprint and head-to-head Battle against a computer opponent
* A 10 by 20 visible playfield, a shuffled bag of all seven pieces, five next pieces, a landing ghost and one hold per piece
* Super Rotation System (SRS) wall kicks, soft and hard drops, horizontal auto-repeat, and a half-second lock delay with up to 15 move resets
* Tetrises, T-spins, combos, back-to-back bonuses and perfect clears
* A live AI demo behind the menu, three Battle difficulties and an autopilot that can play for you
* Bloom, hard-drop trails, block shards and a shockwave when you clear a Tetris
* Synthesised sound effects and music that speeds up as your level or stack rises
* Settings and records kept in the browser
* Keyboard, gamepad and touch controls, portrait and landscape phone layouts, and a fast graphics mode for weaker machines
* German and English, see [Languages](#languages)

## Modes

| Mode | Goal | Browser records |
| --- | --- | --- |
| Marathon | Play until you top out. Pieces fall faster every 10 lines. Pick starting level 1, 5 or 10 in the menu. | Best score and most lines per starting level |
| Sprint | Clear 40 lines as fast as you can. | Fastest completed Sprint |
| Battle | Outlast one computer opponent. Both sides get the same piece sequence and send each other garbage. Both reach level 2 after 45 seconds, then gain a level every five seconds up to 20. After three minutes both wells receive waves of four garbage rows at shrinking intervals, and a Battle still undecided after five minutes ends in a draw. | Wins and fastest win per difficulty |

## Scoring

Clearing four lines at once is a Tetris. A T-spin needs a T piece whose last successful move was a rotation, with at
least three corners around its centre blocked when it locks. The front corners and the wall kick determine whether
it is a mini or full T-spin.

| Lines cleared | Regular points | Mini T-spin points | Full T-spin points | Perfect clear bonus |
| --- | ---: | ---: | ---: | ---: |
| 0 | 0 | 100 | 400 | 0 |
| 1 | 100 | 200 | 800 | 800 |
| 2 | 300 | 400 | 1,200 | 1,200 |
| 3 | 500 | | 1,600 | 1,800 |
| 4 (Tetris) | 800 | | | 2,000 |

A Tetris or T-spin that clears lines starts or continues a back-to-back chain. Each continuation multiplies the base
points by 1.5. An ordinary single, double or triple breaks the chain. A combo counts consecutive pieces that clear lines,
starting at 0 and adding 50 points per combo count. A perfect clear empties the board and adds the bonus in the table,
or 3,200 for a back-to-back Tetris. The game multiplies the total by the current level. Soft and hard drops earn 1 and 2
points per cell respectively at any level.

## Garbage

| Lines cleared | Regular attack | Mini T-spin attack | Full T-spin attack |
| --- | ---: | ---: | ---: |
| 0 | 0 | 0 | 0 |
| 1 | 0 | 0 | 2 |
| 2 | 1 | 1 | 4 |
| 3 | 2 | | 6 |
| 4 (Tetris) | 4 | | |

| Combo count | 0 to 1 | 2 to 3 | 4 to 5 | 6 to 7 | 8 to 10 | 11 or more |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Extra garbage lines | 0 | 1 | 2 | 3 | 4 | 5 |

In Battle, a back-to-back clear adds one garbage line and a perfect clear adds ten. An attack cancels your queued
garbage first. If both sides attack in the same step, the larger remaining attack sends only the difference. When you
lock a piece without clearing a line, up to eight queued rows rise before the next piece, with one gap per row.

## AI

The AI searches reachable placements and plays them with the same moves as a human. Easy takes longer between moves
and makes more mistakes. Normal also considers hold, and Hard moves fastest and looks one piece ahead for its best
candidates. The menu demo and player autopilot use Hard. Matches played with autopilot are excluded from records.

## Screenshots

| Main menu | Marathon |
| --- | --- |
| ![Main menu with the game mode and world selection](docs/images/menu.jpg) | ![Marathon on the Sky Islands](docs/images/marathon.jpg) |

| Sprint | Tetris |
| --- | --- |
| ![Sprint to clear 40 lines](docs/images/sprint.jpg) | ![A Tetris being cleared in Neon Harbor](docs/images/neon-tetris.jpg) |

| Results | Battle on a phone |
| --- | --- |
| ![Results after a match](docs/images/results.jpg) | ![Battle in portrait on a phone](docs/images/phone.jpg) |

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Move sideways | `←` `→` or `A` `D` | D-pad or left stick left and right |
| Soft drop | `↓` or `S` | D-pad or left stick down |
| Hard drop | `Space` | D-pad or left stick up |
| Rotate clockwise | `↑`, `X` or `W` | A |
| Rotate counterclockwise | `Z`, `Y` or `Ctrl` | B |
| Hold or swap a piece | `C` or `Shift` | LB or RB |
| Pause or resume | `Esc` or `P` | Start |
| Sound on and off | `M` | |
| Restart | `R` | |
| Start or play again from results | `Enter` | |

On touch devices, the game shows buttons for moving, dropping, rotating, holding and pausing. The pause menu has a
Resume button.

## Basic usage

TetrisGame needs [Node.js](https://nodejs.org/) 26 or newer (`.nvmrc` names the version for nvm and the CI) and a
browser with WebGL 2 support.

```bash
npm install
npm run dev
```

Then open http://localhost:5173. `npm run build` writes a static build to `dist`, which any web server can host.

## Tests

```bash
npm test                          # unit tests
npm run test:coverage             # unit tests with a coverage report and thresholds
npm run typecheck
npm run lint
npx playwright install chromium   # once, for the browser tests
npm run test:e2e                  # Playwright builds and drives the game in Chromium
npm run check                     # typecheck, lint, coverage, build and browser tests
```

The whole match logic lives in `src/core` and runs without a browser. The unit tests cover rotations, boards, scoring,
garbage, the AI and match outcomes. The browser tests start the built game, play all three modes through to results,
and exercise keyboard, gamepad and touch controls, pausing, settings and phone layouts. GitHub Actions runs the checks
on pushes to `main` and on pull requests.

## URL parameters

Use these parameters for testing or sharing a setup. Overrides apply to the current visit.

| Parameter | Meaning |
| --- | --- |
| `autostart=1` | Skip the menu and start a match |
| `world=neon-harbor` | `sky-islands` or `neon-harbor` |
| `mode=battle` | `marathon`, `sprint` or `battle` |
| `difficulty=hard` | `easy`, `normal` or `hard` for the Battle opponent |
| `level=5` | Marathon starting level, an integer from 1 to 15 |
| `quality=low` | `high` or `low` |
| `autopilot=1` | The AI plays for you |
| `speed=4` | Positive simulation speed factor, capped at 20 |
| `seed=7` | Integer seed for the first match, incremented for each new match |
| `lang=en` | `de` or `en` |

## Languages

TetrisGame speaks German and English. On the first visit it uses the first supported language in the browser's
preferences and falls back to English. The menu switches the language and remembers the choice.

Every text the game shows lives in one table in `src/i18n/strings.ts`, with a key and the German and English texts.
`{name}` marks a value filled in while the game runs. After changing the table, run `npm run i18n:readme` to regenerate
the list below. Unit tests check that the list is current and that German text stays in the translation table.

<!-- texts:start -->
| Key | Deutsch | English |
| --- | --- | --- |
| `app.title` | TetrisGame | TetrisGame |
| `app.description` | TetrisGame: Tetris in 3D im Browser, mit Marathon, Sprint und Duellen. | TetrisGame: Tetris in 3D for your browser, with Marathon, Sprint and Battle. |
| `app.loading` | Das Spielfeld wird geladen … | Loading the playfield … |
| `app.noWebgl` | Dieses Spiel benötigt einen Browser mit WebGL 2. | This game needs a browser with WebGL 2 support. |
| `app.crashed` | Das Spiel konnte nicht starten. Lade die Seite neu oder versuche es mit einem anderen Browser. | The game could not start. Reload the page or try another browser. |
| `menu.subtitle` | Blockpuzzle in 3D | Block puzzles in 3D |
| `menu.mode` | Spielmodus | Game mode |
| `menu.world` | Welt | World |
| `menu.difficulty` | Schwierigkeit | Difficulty |
| `menu.level` | Startlevel | Starting level |
| `menu.graphics` | Grafik | Graphics |
| `menu.language` | Sprache | Language |
| `menu.start` | Spielen | Play |
| `menu.controls` | Steuerung | Controls |
| `menu.sound` | Ton | Sound |
| `mode.marathon` | Marathon | Marathon |
| `mode.sprint` | Sprint | Sprint |
| `mode.battle` | Duell | Battle |
| `mode.marathon.description` | Sammle Punkte, während die Blöcke immer schneller fallen. | Rack up points as the blocks fall faster. |
| `mode.sprint.description` | Räume {lines} Reihen so schnell wie möglich ab. | Clear {lines} lines as fast as you can. |
| `mode.battle.description` | Schick deinem Gegner Störreihen und halte länger durch. | Send garbage lines to your opponent and outlast them. |
| `world.sky-islands` | Himmelsinseln | Sky Islands |
| `world.neon-harbor` | Neonhafen | Neon Harbor |
| `difficulty.easy` | Leicht | Easy |
| `difficulty.normal` | Normal | Normal |
| `difficulty.hard` | Schwer | Hard |
| `quality.high` | Hoch | High |
| `quality.low` | Schnell | Fast |
| `language.de` | Deutsch | Deutsch |
| `language.en` | English | English |
| `help.move` | Seitwärts bewegen | Move sideways |
| `help.softDrop` | Schneller fallen lassen | Soft drop |
| `help.hardDrop` | Sofort fallen lassen | Hard drop |
| `help.rotateCw` | Nach rechts drehen | Rotate clockwise |
| `help.rotateCcw` | Nach links drehen | Rotate counterclockwise |
| `help.hold` | Block in die Reserve legen oder tauschen | Store or swap a piece |
| `help.pause` | Pausieren | Pause |
| `help.sound` | Ton umschalten | Toggle sound |
| `help.restart` | Neu starten | Restart |
| `help.start` | Spiel starten | Start the game |
| `help.spaceKey` | Leertaste | Space |
| `help.controlKey` | Strg | Ctrl |
| `help.shiftKey` | Umschalt | Shift |
| `help.enterKey` | Eingabe | Enter |
| `help.gamepad` | Gamepad: Steuerkreuz oder linker Stick zum Bewegen, unten für schnelles und oben für sofortiges Fallen. A und B drehen, LB und RB tauschen, Start pausiert. | Gamepad: move with the D-pad or left stick, press down to soft drop and up to hard drop. A and B rotate, LB and RB swap, and Start pauses. |
| `help.close` | Schließen | Close |
| `pause.title` | Pause | Paused |
| `pause.resume` | Weiter | Resume |
| `pause.restart` | Neustart | Restart |
| `pause.mainMenu` | Hauptmenü | Main menu |
| `results.title` | Ergebnis | Results |
| `results.sprintWin` | Sprint geschafft! | Sprint complete! |
| `results.again` | Nochmal | Play again |
| `results.bestScore` | Punkterekord: {value} | Best score: {value} |
| `results.bestLines` | Reihenrekord: {value} | Most lines: {value} |
| `results.bestTime` | Bestzeit: {value} | Best time: {value} |
| `results.wins` | Siege: {value} | Wins: {value} |
| `results.newRecord` | Neuer Rekord! | New record! |
| `results.attackSent` | Gesendete Störreihen | Garbage sent |
| `results.maxCombo` | Beste Combo | Best combo |
| `hud.score` | Punkte | Score |
| `hud.lines` | Reihen | Lines |
| `hud.level` | Level | Level |
| `hud.time` | Zeit | Time |
| `hud.hold` | Reserve | Hold |
| `hud.holdUnavailable` | Reserve nach dem Ablegen wieder verfügbar | Hold becomes available after locking |
| `hud.emptyHold` | Reserve leer | Hold empty |
| `hud.next` | Vorschau | Next |
| `hud.opponent` | Gegner | Opponent |
| `hud.opponentLines` | Reihen: {lines} | Lines: {lines} |
| `hud.pending` | +{lines} Störreihen | +{lines} garbage |
| `hud.autopilot` | Autopilot | Autopilot |
| `hud.progress` | {lines} / {target} | {lines} / {target} |
| `hud.clearFour` | Tetris! | Tetris! |
| `hud.spin` | T-Spin! | T-spin! |
| `hud.spinSingle` | T-Spin Single! | T-spin single! |
| `hud.spinDouble` | T-Spin Double! | T-spin double! |
| `hud.spinTriple` | T-Spin Triple! | T-spin triple! |
| `hud.spinMini` | Mini-T-Spin! | Mini T-spin! |
| `hud.combo` | Combo ×{count} | Combo ×{count} |
| `hud.backToBack` | Back-to-back! | Back-to-back! |
| `hud.perfect` | Feld komplett leer! | Perfect clear! |
| `hud.levelUp` | Level {level}! | Level {level}! |
| `hud.incoming` | Störreihen im Anflug: {lines} | Incoming garbage: {lines} |
| `hud.go` | LOS! | GO! |
| `hud.win` | Gewonnen! | You win! |
| `hud.draw` | Unentschieden | Draw |
| `hud.gameOver` | Spiel vorbei | Game over |
| `touch.hold` | Reserve | Hold |
| `touch.pause` | Pause | Pause |
<!-- texts:end -->
