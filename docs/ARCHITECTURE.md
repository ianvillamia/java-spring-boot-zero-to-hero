# Architecture

Java Spring Boot: Zero to Hero is an Electron app written in plain JavaScript (ES modules). It follows **clean architecture**: the code is split into layers, and each layer only knows about the layers inside it.

## The layers and the dependency rule

```
ui (window)  -->  preload  -->  main (ipc)  -->  application  -->  core
                                   |                  ^
                                   v                  |
                            infrastructure ----------+
```

**Dependencies point inward.** An inner layer never imports an outer one.

| Layer | Folder | What it holds | May import |
|---|---|---|---|
| core | `src/core` | Pure rules: scoring, catalog, history naming, answer checking. No files, no Electron. | nothing outside core |
| application | `src/application` | Use cases. Each is a factory (`createXService({...})`) that receives its dependencies (the "ports") as arguments. | core |
| infrastructure | `src/infrastructure` | Adapters that do real work: files, markdown, highlight.js, cursor-agent. | core |
| main | `src/main` | The composition root (`index.js`), IPC, menu, window. Builds the adapters and use cases and wires them together. | everything |
| preload | `src/preload` | The window's safe bridge (`window.api`). | Electron only |
| ui | `src/ui` | The renderer: ES modules for the screens. Talks to the app only through `window.api`. | core (pure modules), never infrastructure |

Two things to remember:

- Use cases never `import` an adapter. `main/index.js` creates the adapter and passes it in. That is why tests can pass a fake.
- The renderer may import pure modules from `src/core` directly (for example `core/practice-gate.js`, `core/course/catalog.js`, `core/code/practice-session.js`). It cannot load Node, highlight.js or files. The window runs with `contextIsolation: true` and `nodeIntegration: false`.

## Map of `src/`

### `src/core` (pure rules)

| File | What it does |
|---|---|
| `practice-gate.js` | The phrase "I am ready", `isReadyPhrase()`, and the `MODES` constants. |
| `course/catalog.js` | Works out parts and lessons (numbers, titles, labels, prev/next, resume point) from file paths under `learning/`. |
| `course/reading-progress.js` | Read counts and percentages per part and overall. `setRead()` adds or removes a read mark. |
| `quiz/grading.js` | Grading rules: parses `models.json` and `GRADER.md`, builds the prompt, extracts the model's JSON, the evidence check, the scoring formula, friendly failures. |
| `quiz/attempt.js` | `recount()`: totals, counts and completeness of a quiz try. |
| `code/answer-check.js` | Local code practice checking: blank markers `[[n]]`, answer normalising, accepted answers, tallies. |
| `code/practice-session.js` | A code practice session as plain data (typed text, hints, reveals, overrides). Can be saved and restored as a draft. |
| `history/history.js` | Result file names, history lists, mistakes lists, scoring code and identification tries, and building `summary.json` (with `codePractice` and `identification` sections). |
| `drill/drill-file.js` | Parses one drill markdown file (front matter, Task, Answer; older Hint and Blanks sections are ignored) and lists its problems. |
| `drill/catalog.js` | Tracks and drills from the files under `drills/`: sorting, track names, skipped files, duplicate ids. |
| `drill/levels.js` | The four levels, L1 Full · L2 Dim · L3 Faint · L4 Blind, and the ghost answer's opacity at each (0.55, 0.28, 0.12, 0). Shared by the main process and the renderer. |
| `drill/checker.js` | Compares an attempt with the answer (ignoring indentation, trailing spaces, blank lines), side-by-side rows, character diff, and for L1 to L3 the live wrong-character marks and the ghost answer split into typed-over and still-to-type parts. |
| `drill/imports.js` | Auto-import: takes the `import` lines (and `import static`) out of a Java answer with each one's symbol, gives the code that is typed and checked without them, and says which import lines the typed code uses so far (whole-word symbol match; a wildcard import once anything is typed). |
| `drill/progress.js` | Level and attempt history per drill. Levels move only with `proceed()` / `back()`. |
| `drill/picker.js` | "Next drill": a weighted pick (low levels and recent misses more often, clean level 4 less often). |
| `identification/id-file.js` | Parses one `identification/NN-part.md` file: `## id` items with `- lesson / answer / aliases / v1 / v2 / explanation` fields; reports missing, unknown or repeated fields, bad ids or lessons, and clues that give the answer away. |
| `identification/catalog.js` | Parts from the file names (named like the `learning/` folders), ids unique across files, lessons must belong to the file's part. |
| `identification/checker.js` | The local check (trimmed, any case, answer or alias, `@` optional for `@` terms; a revealed answer is missed), the hint (`@S_____B___A__________`), and the whole-word leak check for clues. |
| `part-quiz/quiz-file.js` | Parses one `part-quizzes/NN-part.md` file: `## id` questions with `- type:` (identification or recall), `- lesson:`, and the type's own fields (`clue / answer / aliases / explanation`, or `question / model_answer / key_points` with 2 to 4 bullets); reports missing, unknown, repeated or wrong-type fields and clues that give the answer away. |
| `part-quiz/catalog.js` | One quiz per part file (named like the `learning/` folders), ids unique across files, lessons must belong to the file's part; counts per type. |
| `part-quiz/grading.js` | Identification grading (reuses `identification/checker.js`: trimmed, any case, alias, `@` optional), the 90% pass mark, and `scoreOf()`: correct, total, percent, Recall cards left to grade, complete, passed. |
| `part-quiz/run.js` | A quiz run as plain data, shared by main and the window: the questions (prompts only), the review cards after Submit (Identification graded, expected and model answers, key points), Got it / Missed it, the live score, missed ids for **Retry missed only**, and `scoreAttempt()` that grades a saved run again. |
| `part-quiz/answer-key.js` | The typed phrase that unlocks the answer key (`reveal answer key`, any case, extra spaces ignored) and every question with its answers, aliases, explanations, model answers and key points. Not a run: nothing is saved. |
| `part-quiz/progress.js` | Every finished run per part, the best score and pass from full runs only (a "Retry missed only" round never changes them), saving a run again replaces it, and the sidebar badge. |
| `part-quiz/course-links.js` | Where each quiz sits in the course: numbered right after its part's last lesson (2.7 · Part 2 Quiz), the reading order and Back/Next with quizzes in it, the sidebar rows with badges, and the next part to continue to (none after Part 12). Nothing is locked. |
| `identification/session.js` | Picks a session (parts, version v1 / v2 / mix, size 10 / 20 / all; questions carry the clue, never the answer) and the run the window keeps: typing, hints, checks, the try to save. Shared by the main process and the renderer. |

### `src/application` (use cases)

| File | What it does |
|---|---|
| `mode-service.js` | Learn, Drill and Practice. Starts in Learn. `enterDrill()` always works; `enterPractice(typed)` only with the right phrase. |
| `drill-service.js` | Drill mode: overview with levels, opening a drill at its level (the same view at every level; the ghost answer and its opacity at L1 to L3, no answer at all at L4), checking and recording an attempt, the two level buttons, Next drill, reset a track. Auto-import (kept in `drill-settings.json`): with it on, the ghost and the check leave the imports out, and `imports()` hands back only the import lines whose symbol is already typed, so no import reaches the window early. |
| `learn-service.js` | Course overview with progress and each Part Quiz's status, opening a lesson (rendered HTML, prev/next with the Part Quiz in the reading order, read mark, scroll), marking read, remembering where you were. |
| `part-quiz-service.js` | Learn mode's Part Quizzes: statuses for the sidebar, the intro (breakdown, best so far, problems, pages around it, next part), starting a full or "missed only" round (questions without answers), the answer key (every question with answers, read fresh, never saved as an attempt), submitting (Identification graded locally, review data back), and saving a finished run (graded again against the markdown; a "full" run must answer every question). |
| `quiz-service.js` | Levels, loading a quiz, the mistakes quiz, and reviewing a try with the grader (2 at a time), saving as it goes, retries. |
| `code-practice-service.js` | Code levels, loading snippets (highlighted), checking blanks locally, saving a try, code mistakes. |
| `identification-service.js` | Identification: overview (parts and counts, versions, sizes, problems, best and last score), starting a session (with each item's lesson path from `learning/`), checking an answer and giving a hint locally, saving a run (every item checked again against the markdown). |
| `history-service.js` | History list, opening a saved try, quiz mistakes. |
| `settings-service.js` | The chosen grader model (falls back to the default). |

### `src/infrastructure` (adapters)

| File | What it does |
|---|---|
| `config.js` | Resolves every path and the environment variables in one place. |
| `drill-repository.js` | Reads `drills/` (read only), fresh on every call, and builds the drill catalog. |
| `drill-store.js` | Drill progress in `results/drills.json` (temp file, then rename). |
| `identification-repository.js` | Reads `identification/*.md` (read only), fresh on every call, and builds the identification catalog. |
| `part-quiz-repository.js` | Reads `part-quizzes/*.md` (read only), fresh on every call, and builds the Part Quiz catalog. |
| `part-quiz-store.js` | Part Quiz runs in `results/part-quizzes.json` (temp file, then rename). |
| `course-repository.js` | Reads `learning/` (read only): builds the catalog, reads one lesson, refuses paths outside `learning/`. |
| `content-banks.js` | Loads `quiz/questions/*.json` and `quiz/snippets/*.json` (question and snippet banks). |
| `results-store.js` | Saves one JSON file per try and rebuilds `results/summary.json`. Never edits or deletes an old try. |
| `user-state.js` | Settings, drafts, reading progress and the Drill settings (`drill-settings.json`) in the user data folder. |
| `json-file.js` | Safe JSON read and write (temp file, then rename). |
| `markdown.js` | Markdown to HTML with `marked`. |
| `highlighter.js` | Code colouring with highlight.js, including code with empty input slots. |
| `grader/cursor-grader.js` | The reviewer: loads `models.json` and `GRADER.md`, fills the prompt, runs a model, scores the reply. |
| `grader/cursor-agent.js` | Runs the `cursor-agent` program (read-only, empty temp folder). |

### `src/main` (composition root and Electron)

| File | What it does |
|---|---|
| `index.js` | Builds all adapters and use cases, registers IPC, builds the menu, opens the window. The only place that creates dependencies. |
| `ipc.js` | Maps every IPC channel to a use case. Practice channels answer only in Practice mode. |
| `menu.js` | The app menu: **Switch to Drill** (⇧⌘D), **Switch to Practice…** and **Back to Learn** (⇧⌘L). |
| `window.js` | The single window. Blocks navigation away from the page. |

### `src/preload`

| File | What it does |
|---|---|
| `index.cjs` | Exposes `window.api` (`mode`, `learn` (with the Part Quiz calls), `drill`, `practice`, `openExternal`). It is CommonJS because Electron loads preload scripts that way. |

### `src/ui` (renderer)

| File | What it does |
|---|---|
| `index.html` | The page. Loads the styles and `app.js`. |
| `app.js` | Starts in Learn, switches modes, asks for the typed phrase, loads Drill and Practice code only on first use. |
| `styles/base.css`, `learn.css`, `drill.css`, `practice.css` | Shared styles, Learn, Drill and Practice styles. |
| `shared/shell.js` | The window frame: title bar, sidebar, page layout helpers. Each mode gives it its own sidebar. |
| `shared/dom.js` | Tiny helpers: `$`, `h()` (build elements), `svg`. |
| `shared/icons.js` | SVG icon paths. |
| `shared/modal.js` | Confirm dialog and the typed-phrase dialog (paste and drop blocked). |
| `shared/format.js` | Dates, score text, text-size preferences. |
| `shared/lesson-content.js` | Shows lesson HTML like MD Viewer: headings outline, copy buttons, link handling. |
| `learn/learn-mode.js` | The whole Learn screen: sidebar with progress and a Part Quiz row (with its best-score badge) after each part's lessons, lesson reader, Back/Next (into and out of a quiz), Mark as read, remembers lesson and scroll. |
| `learn/part-quiz.js` | The Part Quiz: intro, taking it one question at a time (nothing graded or shown until Submit), the side-by-side review with the sticky score bar, Got it / Missed it, the result banner, Retry missed only, Retake full quiz and Continue to next part, and a read-only answer key behind typing "reveal answer key". The run is kept in memory per part while the app is open. |
| `drill/drill-mode.js` | The Drill screen: sidebar of tracks and drills with levels, Overview with Reset progress, a drill page with the Auto-import switch, the side-by-side check and the level buttons. While typing with Auto-import on it asks main for the imports in use and shows them. |
| `drill/editor.js` | The typing area, the same at every level: a textarea over the ghost answer (at the level's opacity, hidden where already typed) and, at L1 to L3, the typed text drawn again with wrong characters in red. Tab inserts spaces. With Auto-import on, a read-only imports strip at the top that starts empty; new import lines fade in, unused ones go. |
| `practice/practice-mode.js` | Starts Practice: loads setup data, restores drafts, opens the Levels page. |
| `practice/router.js` | Screens register by name with `register()`; `go()` shows one. |
| `practice/state.js` | Shared Practice state and `api` (`window.api.practice`). |
| `practice/nav.js` | The Practice sidebar, including **Back to Learn**. |
| `practice/levels-and-quiz.js` | Levels page, version picker, the typed quiz screen, drafts, submit. |
| `practice/review.js` | Live review progress and the results page. |
| `practice/code.js` | Code practice: levels, snippet screen, summary, retries, code history rows. |
| `practice/identification.js` | Identification: the overview picker (part, version, size), the typed-only item screen (Enter checks, Enter goes Next, Show hint, Reveal answer, End session), the summary with missed items, and the History row. The run is kept in memory while the app is open. |
| `practice/history.js` | History list with the All / Quiz / Code / Identification filter. |
| `practice/mistakes.js` | Review mistakes. |
| `practice/settings.js` | Settings (grader model, file locations). |
| `practice/lesson.js` | Reads a question's source lesson, with **Study this in Learn mode**. |
| `practice/labels.js` | Level and verdict names. |

## IPC channels

The window calls them through `window.api`. Channels in `src/main/ipc.js`:

**Any mode**

| Channel | Use case |
|---|---|
| `mode:get`, `mode:enter-drill`, `mode:enter-practice`, `mode:enter-learn` | `mode-service` |
| `learn:overview`, `learn:open`, `learn:mark-read`, `learn:remember` | `learn-service` |
| `learn:quiz-intro`, `learn:quiz-start`, `learn:quiz-answer-key`, `learn:quiz-submit`, `learn:quiz-save` | `part-quiz-service` |
| `open-external` | opens an http(s) or mailto link |

Main also sends events to the window: `mode:changed` and `mode:practice-requested` (from the menu).

**Drill mode only.** These return `null` in Learn and Practice mode.

| Channels | Use case |
|---|---|
| `drill:overview`, `drill:open`, `drill:imports`, `drill:set-auto-import`, `drill:submit`, `drill:proceed`, `drill:back`, `drill:next`, `drill:reset-track` | `drill-service` |

**Practice mode only.** These return `null` in Learn and Drill mode.

| Group | Channels |
|---|---|
| Setup | `practice:init`, `settings:set`, `draft:save`, `draft:clear` |
| Quiz | `quiz:levels`, `quiz:load`, `quiz:mistakes`, `review:start`, `review:retry`, `review:retry-file` |
| Code | `code:levels`, `code:load`, `code:snippets`, `code:check`, `code:save`, `code:mistakes` |
| Identification | `ident:overview`, `ident:start`, `ident:check`, `ident:hint`, `ident:save` |
| History | `history:list`, `history:get`, `mistakes:list`, `results:show` |

Review events sent to the window: `review:progress`, `review:done`, `review:updated`, `review:failed`.

## How a request flows

**Mark as read (Learn):**

```
learn-mode.js  ->  window.api.learn.markRead  ->  preload (invoke 'learn:mark-read')
  ->  ipc.js  ->  learn-service.markRead  ->  core/reading-progress (setRead, progressOf)
  ->  user-state.writeLearning  ->  json-file  ->  learning.json
```

The reply carries the new read list and progress, and the sidebar updates.

**Submit quiz (Practice):**

```
levels-and-quiz.js (submitQuiz)  ->  window.api.practice.startReview  ->  preload ('review:start')
  ->  ipc.js (checks mode is Practice)  ->  quiz-service.startReview
  ->  cursor-grader (fills the prompt, runs cursor-agent, core/quiz/grading scores the JSON)
  ->  results-store (saves the file, rebuilds summary.json)
  ->  progress events ('review:progress', 'review:done') back to review.js
```

**Reveal a Part Quiz answer key (Learn):**

```
part-quiz.js (Reveal answer key)  ->  typedPhraseModal ("reveal answer key")
  ->  window.api.learn.quizAnswerKey  ->  preload ('learn:quiz-answer-key')
  ->  ipc.js  ->  part-quiz-service.answerKey  ->  part-quiz-repository (reads part-quizzes/ fresh)
  ->  core/part-quiz/answer-key.answerKeyFor  ->  questions with answers back
Nothing is written to results/part-quizzes.json; the sidebar badge is unchanged.
```

**Finish a Part Quiz (Learn):**

```
part-quiz.js (Submit quiz)  ->  window.api.learn.quizSubmit  ->  preload ('learn:quiz-submit')
  ->  ipc.js  ->  part-quiz-service.submit  ->  part-quiz-repository (reads part-quizzes/ fresh)
  ->  core/part-quiz/run.reviewFor (Identification graded by core/part-quiz/grading)  ->  review cards back
part-quiz.js (last Got it / Missed it)  ->  window.api.learn.quizSave  ->  part-quiz-service.save
  ->  core/part-quiz/run.scoreAttempt (graded again)  ->  core/part-quiz/progress.recordAttempt
  ->  part-quiz-store  ->  results/part-quizzes.json; the new status updates the sidebar badge
```

**Check a drill (Drill):**

```
drill-mode.js (submit)  ->  window.api.drill.submit  ->  preload ('drill:submit')
  ->  ipc.js (checks mode is Drill)  ->  drill-service.submit
  ->  drill-repository (reads drills/ fresh)  ->  core/drill/checker (rows, wrong lines)
  ->  core/drill/progress.recordAttempt (level unchanged)  ->  drill-store  ->  results/drills.json
```

**Check an identification answer (Practice):**

```
identification.js (Enter)  ->  window.api.practice.identCheck  ->  preload ('ident:check')
  ->  ipc.js (checks mode is Practice)  ->  identification-service.check
  ->  identification-repository (reads identification/ fresh)  ->  core/identification/checker (checkAnswer)
  ->  the verdict, canonical answer and explanation back to the window (core/identification/session.record)
```

**Switch to Practice:** menu item -> `mode:practice-requested` event -> `app.js` shows the typed-phrase dialog -> `mode:enter-practice` -> `mode-service` checks the phrase -> `mode:changed` -> `app.js` loads `practice-mode.js` -> `practice:init`.

## How to add a feature

### A new Practice screen

1. Create `src/ui/practice/my-screen.js`. Write a `viewMyScreen()` function that builds the page and calls `show(...)`.
2. At the bottom, call `register('myscreen', viewMyScreen)` from `router.js`.
3. Add `import './my-screen.js';` to `practice/practice-mode.js`.
4. Add a row in `practice/nav.js` that calls `go('myscreen')`.
5. If it needs data, add an IPC channel (see below).

### A new use case

1. Add `src/application/my-service.js` exporting `createMyService({ ...ports })`. Use only `core` and the arguments you receive.
2. Put pure rules in `src/core` and test them there.
3. In `src/main/index.js`, create it with real adapters and add it to `services`.
4. Add a unit test in `test/unit` with fake adapters.

### A new storage adapter

1. Add `src/infrastructure/my-store.js` exporting `createMyStore({ ... })`. Use `json-file.js` for JSON.
2. Decide what the use case needs from it, and keep that list small.
3. Create it in `src/main/index.js` and pass it to the use case that needs it. Add the path to `config.js` if it needs a new location.
4. Keep the rules (names, scores) in `core`. The adapter only does the reading and writing.

### A new IPC channel

1. Add the use-case method.
2. In `src/main/ipc.js`, add `handle('area:name', fn)`. For Practice features use `practice('area:name', fn)`, so it answers only in Practice mode.
3. In `src/preload/index.cjs`, add a call under `learn` or `practice` (`call('area:name')`). For more than one argument, pass one object.
4. Use it in the UI as `window.api.<group>.<name>()`.
