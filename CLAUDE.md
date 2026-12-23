# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

„Kto da więcej” (working name and folder: Licytacja) is a Polish-language browser party game for 2–10 players. Players bid on how many items from a topic they can name, and the winner of the bid must type that many in a time limit. The game rules, design decisions and roadmap are in `Licytacja – zasady gry i plan.md`. Treat that file as the spec. All UI text, topics and server error messages are in Polish.

## Commands

- `npm start` runs the server on http://localhost:3000 (`PORT` env overrides the port).
- `npm run dev` runs the server with `node --watch`.
- `npm run check` runs `tsc` (typecheck only, `noEmit`), then `scripts/check-topics.ts`. The topic validator exits non-zero on a duplicate spelling within a topic, a topic with a list shorter than 30 items, or an open topic with answers or `zlote`. Its "uwaga" lines are informational: they list item pairs close enough that a typo could match the wrong one.
- `npm test` runs `scripts/simulate.ts`. It spawns the server on port 3999 with `TIME_SCALE=0.2`, then plays a full game with three socket.io-client bots and asserts the rules. This is the only test, and there is no test framework. To check one scenario, edit or trim the script.

There is no build step. Node ≥ 22.18 runs the `.ts` files directly through type stripping. Consequences:
- Only erasable TypeScript is allowed (`erasableSyntaxOnly`): no enums, no namespaces, no constructor parameter properties.
- Relative imports must include the `.ts` extension.
- Type-only imports must use `import type` (`verbatimModuleSyntax`).

On Windows under Git Bash, `npx tsc` can fail with a "node not recognized" error. Use `node node_modules/typescript/bin/tsc` instead.

## Architecture

The server is authoritative. All game state and all timers live in the server process, in memory. Browsers only render the state and send intents. Never move timing, scoring or answer checking to the client.

- **`server/game.ts`, class `Room`**: the entire game state machine for one room. Phases: `lobby → topic → bidding → sold → answering → voting → (steal) → result → (next round | gameover)`. `sold` is a fixed 2.6 s gap for the client's gavel animation ("po raz pierwszy, po raz drugi, sprzedane!"). It exists so the animation never eats into the answerer's time. The client renders it only once per round, so a state update cannot restart the animation. Key points:
  - **Actions:** every player action enters through `act(playerId, action)`, a discriminated union `Action`. It returns a Polish error string or `null`.
  - **Timers:** each phase has a single timer, set by `schedule(ms, fn)`. Pause stores the remaining time and resumes the same callback. All durations are scaled by the `TIME_SCALE` env var, which the simulation test uses.
  - **Presets and game length:** `settings.preset` is `klasyczna` (the default, the old defaults), `szybka` or `wlasna`. Choosing a preset in `updateSettings` copies `PRESETS[id]` (end mode, `roundsPerPlayer`, `difficulty`, steal, golden, open topics, `awayLoses`, times) over the settings; any other change except `categories` switches to `wlasna`, which keeps the current values. `roundsPerPlayer` (1–3) sets `totalRounds` = players × it. `difficulty` (non-empty subset of 1–3) filters base topics in `pickTopic()`; if it leaves nothing, the filter is ignored. `publicState()` sends `presets`, and `CATEGORIES` carries `byDifficulty` / `openByDifficulty` counts so the lobby can count topics after the filters.
  - **Host-chosen durations:** the host sets only three times, in seconds, in `settings.times`: `turn` (the bid decision), `answerPerItem` (answering time per declared item) and `vote` (the voting base, shown in "Własna"). The server clamps and rounds them to the ranges in `TIME_RANGES` (all in 1 s steps). All other durations stay fixed in `T`: topic reveal, the answering base (15 s), the per-answer voting extra, the review window, the result screen and the disconnect grace period.
  - **Disconnects:** an absent player counts as a pass in bidding. A player who stays disconnected through the grace period (15 s × `TIME_SCALE`) is removed in the lobby and loses host to another player.
  - **Walkover:** if only one connected player is left mid-game, `checkAlone()` starts its own timer (`T.alone`, 30 s), separate from the phase timer and the pause. A player coming back cancels it. When it fires, the remaining player wins (`walkover: true`) and becomes host, whatever the scores. When every absent player clicked "Wyjdź" (`left`), the walkover happens at once.
  - **Voting:** it covers the `pending` answers and lasts `settings.times.vote` + `T.voteAnswer` (2 s) per pending answer, the extra capped at `T.voteExtraMax` (30 s). It is skipped when it cannot change the outcome. With no pending answers it becomes a short "review" window, so the final answers can still be challenged. A tie in the vote counts in the answerer's favour.
  - **Steal after a failed bid (`settings.steal`, on by default):** `finishRound` applies the answerer's penalty, then, if the second-highest bidder is connected, keeps the result in `round.draft` and enters phase `steal`.
    - It starts with an intro stage (`T.stealIntro`, 2.5 s, like `sold`), then the answering stage: `T.stealBase` (5 s) + `answerPerItem` × missing items, capped at `T.stealMax` (40 s).
    - `answer` and `finish` go to `stealAnswer()` / `endSteal()` in this phase. Matching is automatic only: off-list answers, "podobne do" matches and repeats of the answerer's accepted items are rejected at once; there is no voting.
    - Success gives the stealer half the bid rounded up, failure +1; the stealer never loses. With the option off, or the second bidder disconnected, the second bidder gets +1 as before.
    - `showResult()` builds the result screen: a "missed" sample of 4 items (which also skips items named in the steal) plus `unnamed`, the count of list items nobody named. Stats count only the answerer's rounds.
  - **Custom and open topics:** a base topic with `otwarty: true` has no answer list. The host's own topics (`settings.customTopics`, edited with the `addTopic`/`removeTopic` actions, at most 20, 3–60 characters, no duplicates by `matchKey`) become such topics through `customTopic()` in `topics.ts`.
    - In an open topic every answer is `pending` (repeats rejected), so the vote decides; there is no "missed" sample and no steal.
    - `pickTopic()` follows `settings.topicSource` (`mixed`: every custom topic once first, then the base; `custom`; `base`), and `settings.openTopics` can drop the base's open topics. Custom topics ignore the category filter.
    - The daily challenge never picks an open topic.
  - **Golden answers (`settings.golden`, on by default):** a topic's optional `zlote` lists first spellings of non-obvious items; `topics.ts` turns them into `topic.gold` (item numbers), which never leaves the server.
    - `addGold()` gives +1 per golden answer that is `ok` after voting, whether or not the round succeeded, both in `finishRound` (answerer) and `endSteal` (stealer). `res.deltas` holds the total and `res.gold` the golden part, so the client shows them separately.
    - `publicState()` marks an answer `gold: true` only while it is `ok`, so clients learn it is golden only once it counts.
    - `stats.mostGold` is the player with the most golden answers over the whole game.
  - **Tie at game end:** one tiebreak round with only the tied players (`round.tiebreak`).
  - **Game stats:** `recordStats()` in `finishRound` keeps `stats` for the end screen: the highest winning bid, the best round (most accepted answers) and the biggest fail (largest bid minus accepted answers). They reset in `start()`.
  - **Round history:** `showResult()` also appends a `RoundRecord` to `history` via `record()`: topic, answerer and stealer nicks (kept because players can leave), bid, result and every answer (`PublicAnswer`: no `key`, no item number; `gold` only when `ok`). It resets in `start()` and `publicState()` sends it only in `gameover`. Answers left `pending` (voting skipped because it could not change the outcome) stay `pending` there.
  - **What clients get:** `publicState()` is the only thing sent to them. It deliberately leaves out the topic's answer list (anti-cheating), apart from the "missed" sample shown after a round.
- **`server/index.ts`** sets up Express (static `public/`) and Socket.IO. It serves `/` itself: it replaces `%ORIGIN%` in `index.html` with the request's origin, so the link-preview tags (`og:image` → `public/og.png`) get an absolute URL on any domain (`trust proxy` makes it `https` behind Render). `/health` is the hosting health check. Deployment to Render is described in README. Socket events:
  - `create` and `join` (with an ack) put a player in a room.
  - `act` carries every in-game action.
  - `leave` removes the player from the room.
  - `daily:join` (with an ack returning the run's state) and `daily:act` drive the daily challenge; updates go out as `daily:state` to the socket.io channel `daily:<token>`, so every tab of that player sees the same run.

  After every action or timer firing, the server broadcasts the full room state (`state` event) to the room.
- **`server/daily.ts`, daily challenge ("Wyzwanie dnia")**: a one-player mode, separate from rooms.
  - `DailyRun` has its own `act()` and `DailyAction` union (`start`, `answer`, `finish`), a 60 s server timer (scaled by `TIME_SCALE`) and automatic matching only (off-list, "podobne do" and repeats are rejected). Golden answers are always on there: answers carry `gold`, and the state has a `gold` count, which the share text includes when non-zero.
  - The topic of the day: `dailyTopicId(date)` hashes the Europe/Warsaw date (`warsawDate()`, FNV-1a) onto the sorted topic ids, computed day by day from `DAILY_START` (= #1) so a topic never repeats the previous day's. Adding or removing topics can change the day's topic.
  - Runs live in memory in `index.ts`, keyed by token and date; a refresh rejoins the running run. `publicState()` hides the topic until `start` and never sends the answer list, apart from the "missed" sample at the end. Old runs are cleaned up with the empty rooms.
- **`server/match.ts`** matches answers to the topic list in this order:
  1. `normalize`: lowercase, `ł→l`, diacritics stripped, `+→plus`, `#→sharp`, punctuation removed, leading "the " dropped.
  2. `matchKey`: the normalized text with spaces removed.
  3. Exact alias lookup.
  4. Levenshtein typo tolerance: 1 for keys up to 6 characters, 2 for longer ones. Keys of 3 characters or fewer must match exactly.
- **`server/topics.ts`** loads every `topics/*.json` file at startup. A file holds one topic or an array of topics. Each topic gets a prebuilt match index, and the category list (`CATEGORIES`) is derived from the topics.
- **`public/app.js`** is a vanilla-JS single-page client (no framework). `render()` picks a screen function by `S.phase`. Most screens rebuild `innerHTML` on every state update. The answering screen is built once per round (`view` key) and then updated in place, so the answer input keeps focus on phones. A `[data-timer]` element is animated from `S.deadline` plus the server clock offset. Clicks are handled by delegation through `data-act` attributes. The lobby settings card is shown only to the host. Its summary is a row of chips (`settingsChips()`: preset, length, the two main times, and in "Własna" what differs from Klasyczna). Only the title with its arrow toggles the card; clicks on the chips or the empty space next to it do nothing. Inside: three preset tiles (`presetTile()`, with rounds and an estimated length from `estimate()`), then for a ready preset a one-line description and the categories; only "Własna" adds `customSettings()` with three groups, "Gra" (length, difficulty, the two main times), "Zasady" (steal, golden, `awayLoses`, voting time) and "Tematy" (topic source, open topics, custom topics). Category chips show topic counts after the difficulty and open-topic filters (`topicCount()`), and a `.warn` line appears when the pool is empty or smaller than the number of rounds. Checkboxes use `checkOpt()`: a bold name with a one-line hint below. The defaults alone must give a good game. The "Jak grać?" card (`rules()`) is meant to be read in about 30 seconds: four numbered steps told on an example bid of 6 (plain sentences, speech bubbles, no arrows or "label: text" shorthand), then short extras (steal, golden, open topics) that follow the room's settings; other players see the custom topics read-only (`customTopicsCard`). Three things in the lobby survive these full re-renders: which `<details>` sections are open (tracked in `openDetails`), a slider being dragged (the `dragging` flag skips lobby renders, and the value is sent only on `change`), and a custom topic being typed (`topicDraft`, with focus restored). Every player-typed text (nicks, answers, topic names) goes through `esc()` before `innerHTML`; `nick()` already escapes.
- **Look (`public/style.css`):** the user chose a retro sticker style:
  - sky-blue background, yellow elements, thick black outlines and hard offset shadows;
  - fonts Shrikhand (logo and big headings) and Rubik (everything else), loaded from Google Fonts;
  - colours live in CSS variables in `:root`, so a future theme only overrides them (e.g. `[data-theme="…"]`);
  - the logo mark, the bid "burst" and the gavel are inline SVG in `app.js` (`LOGO_MARK`, `BURST`, `GAVEL_SVG`);
  - `.outlined` gives text the logo's black outline;
  - Shrikhand has two sizes, set in `:root`: `--title` for screen titles (yellow with the black outline) and `--head` for section headings (black: `h3`, `.title`, `.daily-btn-title`). Exceptions: the logo, the topic name, the gavel calls. Big outlined digits use Shrikhand too; the room code is outlined Rubik (the user prefers it that way).
- **Topic reveal (`renderTopic`):** the topic drops in on a string like an auction tag (`.lot`). The string runs up past the top of the window, behind the top bar and banners (`.lot-stage` has `z-index: -1`, so `#app` needs `isolation: isolate`). It is built once per `view` key; later updates refresh only the top bar and `#topicBottom`, so the animation never restarts.
- **Gavel (`renderSold`, `.gavel-hit`):** one 2.6 s CSS timeline matching `T.sold`, with hits at 0.434, 1.134 and 1.834 s. The sound timers in `sounds()` use the same moments, so change them together. The third hit adds confetti, a shake, "Sprzedane!" and a plate with who names how many. `.gavel-hit` clips its overflow so the enlarged text never causes scrollbars. All of it respects `prefers-reduced-motion`.
- **Sound and player settings (`public/sound.js`, loaded before `app.js`):** exposes `window.Sfx`.
  - Sounds are synthesized with Web Audio, with no audio files. The audio context unlocks on the first tap.
  - `app.js` plays them from state diffs in `sounds(prev, next)`. An answer turning golden plays `gold` and flashes once (`shine()` remembers which answers already flashed, since lists are re-rendered). The 3 s countdown tick comes from `tick()`.
  - The gear button (`data-act="prefs"`) opens a per-device panel: sound on/off, volume and vibration. It is stored in `localStorage` under `lic.prefs`.
  - These are personal settings, separate from the host's game settings, but the panel uses the same parts: `.opt` checkboxes, `.range` sliders (yellow fill driven by the `--p` variable, updated by one `input` listener in `app.js`), the value in a yellow `.val` pill, and a thin line between groups (`.group`).
- **Desktop:** the layout is mobile-first, a single column at most 560 px wide.
  - At ≥1000 px width, `public/deco.js` draws decorative stickers in the side margins (`.deco`, hidden on phones). Their shapes are slightly uneven on purpose, as if drawn by hand; the user rejected a full auction-room scene there.
  - At the same width the `.topbar` is fixed across the whole window (room code in the top-left corner; pause, gear and "Wyjdź" in the top-right), and the home screen gear (`.home-top`) is fixed in the top-right corner. The lobby then shows the title "Kto Da Więcej" in one line at the very top, between the corners of the bar, which has no background there (`.lobby-logo`, desktop only).
  - On big screens `#app` is enlarged with CSS `zoom` (`--zoom`: 1.15 at ≥1100×820, 1.3 at ≥1500×980).
  - During your bidding turn, Space, ↑ or Enter bids the minimum and P or ↓ passes. They are listed in the gear panel (`.kbd-hint` in `sound.js`), shown only with a fine pointer.
- **Round result screen (`renderResult`):** fits one phone screen: the big verdict, one line "X zalicza ok z target", one line for the steal or the +1, then the scoreboard with deltas right away, then "Nie padło m.in." (4 chips + "i jeszcze N"), then the collapsed answer lists. The default fail reason is not shown, since the numbers already say it.
- **Game-over screen (`renderGameover`):** a separate screen, no longer part of the lobby.
  - The podium shows the top 3. Blocks pop in 3 → 2 → 1, the winner gets a crown and confetti falls.
  - It is built once per `view` key. Later state updates re-render only `#goBottom` (results, stats, the collapsed "Przebieg gry" history from `historyHtml()`, and buttons), so the animation never restarts.
  - Sounds are timed to it in `sounds()`.
  - A walkover shows only the winner on the podium.
  - The host chooses "Zagraj jeszcze raz" (`start`) or "Wróć do pokoju" (`lobby`).
- **Daily challenge client:** `dailyOpen` (sessionStorage `lic.daily`) switches `render()` to `renderDaily()`: ready → playing (built once, updated in place) → result with "Udostępnij" (`navigator.share`, otherwise the clipboard) and a countdown to the next Warsaw midnight (`[data-next]`, updated in `tick()`). The daily token is in localStorage (`lic.dailyToken`), and the day's result in `lic.dailyResult`: if it matches the server's date, only the result is shown, even when the server lost the run.
- **Player identity:** a random token in `sessionStorage`. Refreshing the tab rejoins as the same player, and a new tab becomes a new player. The room code is also in `sessionStorage` and in the `?pokoj=CODE` URL.

## Topics data

Format, as in the spec: `{ id, nazwa, kategoria, trudnosc (1–3), odpowiedzi: string[][] }`. An open topic has `"otwarty": true` and empty `odpowiedzi`. Optional `zlote: string[]` names 3–5 golden items by their first spelling; the validator checks each name exists. Each inner array is one item. Its first spelling is shown to players, and the rest are aliases. Topics ask for nominative forms, so common inflected or gendered variants go in as aliases. Run `npm run check` after editing topics.

There are 140 topics (7 of them open, all in the `imprezowe` category), in one file per category (`<kategoria>.json`) plus later batches (`<kategoria>-2.json`, `<kategoria>-3.json`). New categories get their own file. `CATEGORY_ORDER` in `topics.ts` sets the lobby order. At first the user said about 30 topics were enough for launch. Later they asked for more, so adding topics is welcome. New topics should be spread across the spec's categories and should have many more valid answers than anyone could name (at least 30, enforced). Answers must be true and checkable; skip anything uncertain. Topics that change over time (youtubers, metro stations, league clubs) need periodic review.

Tests that check exact scores pin their room to settings that keep randomness out: `golden: false` in the base scoring room and `openTopics: false` where a steal is expected.
