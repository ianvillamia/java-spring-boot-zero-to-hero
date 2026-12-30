# User guide

The details behind Java Spring Boot: Zero to Hero: how each mode works, where files are saved, how to add content, and how grading is scored. For a short introduction, start with the [README](../README.md).

## The three modes

### Learn mode (the default)

The app **always starts in Learn mode**. It has no "practice this" buttons and nothing pulls you away from reading. The only check-yourself feature is the optional Part Quiz at the end of each part.

- The sidebar lists the parts and lessons (01 to 12, plus Extra). Each lesson has a read mark. Each part has a progress bar, and there is one for the whole course.
- Click a lesson to read it. Use **Back** and **Next** to move on. Use **Mark as read** when you finish.
- The app remembers your last lesson and how far you scrolled. It opens right there next time.
- **Part Quizzes.** Each of Parts 1 to 12 ends with a quiz row right after its last lesson (for example **2.7 · Part 2 Quiz** after 2.6), and **Next** on that last lesson opens it. It is Anki-style and graded on this Mac with no AI: type each answer (Identification: the exact term; Recall: the idea in your own words), **Submit quiz**, then review your answers side by side with the expected ones. Identification is graded automatically (like the Identification quiz); you mark each Recall card **Got it** or **Missed it**. 90% or more passes. Then **Retry missed only**, **Retake full quiz** or **Continue to next part**. The sidebar badge shows your best score, with a green check once you passed. **Reveal answer key** on the intro is behind typing "reveal answer key"; viewing it is not a quiz attempt and does not change the badge. Nothing is locked: every lesson and every part stays open whether or not you take a quiz.

### Drill mode (typing code from memory)

Open the app menu (the first one in the menu bar) and pick **Switch to Drill** (⇧⌘D). No phrase is needed. **Back to Learn** in the Drill sidebar (or ⇧⌘L) goes back.

- The sidebar lists the tracks and drills from `drills/`, in order, each with its level (L1 to L4).
- Every level shows the same drill page: the Task and one full-code typing area (monospace, Tab inserts spaces, no autocomplete) where you type the whole answer from start to finish. The answer sits behind the typing area as grey ghost text, and only its opacity changes per level:
  1. **L1 Full** (0.55): the ghost answer is clearly visible.
  2. **L2 Dim** (0.28): the same ghost, dimmer.
  3. **L3 Faint** (0.12): the same ghost, barely visible.
  4. **L4 Blind** (0): no ghost at all; pure memory. The answer is not even sent to the window until you press Check.
- At L1 to L3 the ghost disappears under what you type; matching characters look normal and wrong characters turn red as you type. At L4 you only see your own text, with no live marks.
- **Auto-import** (the switch above each drill, on by default, kept across restarts) works like an IDE: Java `import` lines are not typed. They are left out of the ghost and the check, and each one pops into a read-only strip at the top of the typing area once you type the symbol it brings in (`@SpringBootApplication`, `SpringApplication.run`, `assertThat`), and goes again if you delete it. The strip starts empty at every level, so L4 gives nothing away. Switch it off to type imports yourself. It reads the imports from each drill's Answer, so new drills get it with no change.
- **Check** (⌘↵) compares your code with the answer, ignoring indentation, trailing spaces and blank lines. Your code and the answer are shown side by side with the differences marked, and you see whether the try was clean or how many lines were wrong.
- **Levels change only when you press a button**: **Try again** (same level, empty typing area), **Proceed to next level** (up to 4, allowed even after a wrong try), **Back a level** (down to 1). Nothing moves a level by itself.
- **Next drill** picks drills at a lower level, or with recent wrong tries, more often, and drills you typed clean at level 4 recently less often. Every track is open.
- Each track card on the **Overview** page has **Reset progress**.

### Practice mode (on purpose, hard to reach)

Practice has the typed quiz with AI review, code practice, Identification, history, review mistakes, and settings.

To get in:

1. Open the app menu (the first one in the menu bar) and pick **Switch to Practice…**. There is no button for this inside the app, and no keyboard shortcut.
2. The app asks "Are you done studying for now?"
3. Type **I am ready** by hand. Pasting is blocked. (Capital letters and extra spaces don't matter.)

To get out, click **Back to Learn** in the Practice sidebar, or press **⇧⌘L**. It is one click.

Inside Practice, a question's source lesson opens in a reader. It has a **Study this in Learn mode** button that takes you back to Learn at that lesson.

The app also keeps Practice locked at the code level: every Practice call is refused unless you are in Practice mode. Drill calls likewise answer only in Drill mode.

## Run it

You need Node.js. Then, from the project folder:

```sh
npm install          # once
npm start            # run the app from this folder
npm run questions    # rebuild quiz/questions/*.json after editing quiz/questions/source/*.js
npm run snippets     # rebuild quiz/snippets/*.json after editing quiz/snippets/source/*.js
npm run content      # both of the above
npm test             # unit tests (no AI calls, never touch results/)
npm run test:e2e     # opens the app in test mode (temp folders, no AI)
npm run grader-check # compare the grader models on sample answers (real AI calls, run by hand)
npm run icon         # re-render build/icon.png from build/icon.svg
npm run package      # build the macOS app
npm run install-app  # build it and install it to /Applications
```

The installed app is `/Applications/Java Spring Boot Zero to Hero.app`. (macOS file names can't contain a colon, so it is left out there.) The app used to be called J-Claude, so an older `J-Claude.app` or `J-Claude Quiz.app` may still be installed. Those are separate copies, and you can delete them.

Grading needs the Cursor CLI at `~/.local/bin/cursor-agent`, and you must be logged in (`cursor-agent login`).

### Which folder does the app read?

- `npm start` uses the folder it runs from.
- The installed app uses `~/Desktop/projects/jclaude`. So lessons, quiz content and history are never old copies inside the app.
- Set `JCLAUDE_PROJECT_DIR` to use a different folder.

## Folder layout

```
learning/     the course (README, OUTLINE, GLOSSARY, parts 01-12, extra/). The source of truth. The app only reads it.
drills/       Drill mode tracks and drills (NN-track/NN-name.md) and README.md with the format. The app only reads it.
identification/  Identification items, one NN-part.md per course part, and README.md with the format. The app only reads it.
part-quizzes/ Learn mode's Part Quizzes, one NN-part.md per course part, and README.md with the format. The app only reads it.
quiz/
  questions/  easy.json, medium.json, hard.json (built from source/*.js)
  snippets/   easy.json, medium.json, hard.json (built from source/*.js)
  grader/     GRADER.md (the rulebook), models.json, samples.json
results/      your saved history (committed). One file per try, plus summary.json
src/
  core/           pure rules (no files, no Electron)
  application/    use cases (what the app can do)
  infrastructure/ adapters (files, markdown, colours, cursor-agent)
  main/           starts the app, menu, window, IPC
  preload/        the safe bridge between window and app
  ui/             the screens (shared/, learn/, drill/, practice/)
scripts/      build and packaging scripts
test/         unit/ and e2e/
build/        app icons
docs/         GUIDE.md, ARCHITECTURE.md, TODO.md
```

How the code is organised is explained in [ARCHITECTURE.md](ARCHITECTURE.md).

## Where things are saved

**In the project folder (kept forever, and committed):**

- `results/<YYYY-MM-DD>/<HHmmss>-<level>-v<version>.json`: one file per quiz try. A mistakes retry is `<HHmmss>-mistakes-vmixed.json`.
- `results/<YYYY-MM-DD>/<HHmmss>-code-<level>.json`: one file per code practice try. Retries end in `-retry`; a mistakes retry is `-code-mistakes`.
- `results/<YYYY-MM-DD>/<HHmmss>-identification-<part or all>-<v1|v2|mix>.json`: one file per Identification run.
- `results/part-quizzes.json`: every finished Part Quiz run per part (score, pass, what was missed). The best score comes from full runs; a "Retry missed only" round is kept but never changes it.
- `results/drills.json`: Drill mode progress. The level of each drill and its last 50 attempts (when, at which level, clean or how many lines wrong).
- `results/summary.json`: rebuilt after every try. It has best score, last score and tries per level; every score per idea (`conceptId`) across versions; `weakestConcepts` (average below 70, with the lesson to reread); and separate `codePractice` and `identification` sections.

**In `~/Library/Application Support/J-Claude/` (your personal state; the folder keeps the app's old name so nothing saved earlier is lost):**

- `learning.json`: read marks, last lesson, scroll positions.
- `settings.json`: the grader model you chose.
- `drill-settings.json`: Drill mode's Auto-import switch.
- `draft.json` and `code-draft.json`: the quiz and code practice you have open. Close the app any time. Practice offers **Resume**.

The `learning/`, `drills/`, `identification/` and `part-quizzes/` folders are only ever read, never changed. An unfinished Identification session or Part Quiz lives only in memory while the app is open.

## Add a lesson

1. Add a `.md` file in the right part folder, for example `learning/05-data/09-my-lesson.md`.
2. Restart the app, or just reopen Learn mode. It shows up in the sidebar by itself.

Lessons are sorted by file name, so start the name with a number. The title comes from the file name.

Quiz questions and code snippets point to a lesson with a path **relative to `learning/`**, for example `05-data/03-transactions.md`.

## Add a drill or a track

Drills are markdown files in `drills/`, read fresh each time, so a new file is a new drill and a new `NN-name` folder is a new track. No code change. The format (front matter `id`, `title`, `track`, `order`; `## Task` and `## Answer` with one `java` or `yaml` block; older `## Hint` and `## Blanks` sections are allowed and ignored) is explained in [drills/README.md](../drills/README.md). Run `npm test` afterwards: it checks that every drill parses.

## Add identification items

Identification items are markdown files in `identification/`, one per course part (`02-spring-core.md`, ...), read fresh each time, so a new or edited item (or a new part file) shows up with no code change. Each item is a `## id` heading with `- lesson:`, `- answer:`, optional `- aliases:`, `- v1:` (definition clue), `- v2:` (scenario clue) and `- explanation:`. The format and rules are in [identification/README.md](../identification/README.md). Run `npm test` afterwards: it checks that every file parses, ids are unique, no clue gives the answer away, and every term really appears in the lesson it cites.

## Add Part Quiz questions

Part Quizzes are markdown files in `part-quizzes/`, one per course part (`02-spring-core.md`, ...), read fresh each time, so a new or edited question shows up with no code change. Each question is a `## id` heading with `- type:` (`identification` or `recall`) and `- lesson:`, then `- clue:`, `- answer:`, optional `- aliases:` and `- explanation:` for Identification, or `- question:`, `- model_answer:` and `- key_points:` (2 to 4 bullets) for Recall. The format and rules are in [part-quizzes/README.md](../part-quizzes/README.md). Run `npm test` afterwards: it checks that every file parses, each part has at least 8 questions with both Identification and Recall, every lesson exists in that part, every Identification term really appears in its lesson, and no prompt gives another answer away.

## Add quiz questions

The three levels:

| Level | Course parts |
|---|---|
| Easy | 01 History and why, 02 Spring core, 03 Fundamentals, 04 Common libraries, 10 Common annotations |
| Medium | 05 Data, 06 Mid-level, 07 Java concurrency, 09 Testing |
| Hard | 08 Senior, plus the deepest interview topics from 05, 06, 07 and 09 |

Each level has 25 questions, in **three versions** (v1, v2, v3). All three versions cover the same 25 ideas in the same order, but the questions are worded differently. That trains you to spot the idea behind any wording. You can also pick **Random**.

To add or change questions:

1. Edit `quiz/questions/source/<level>.js`. Each question has an idea id (`conceptId`), the question text, a `source` lesson path (relative to `learning/`), `keyPoints`, and a `modelAnswer`.
2. Run `npm run questions`. It rebuilds `quiz/questions/<level>.json`.
3. Run `npm test`.

## Add code snippets

A snippet is 5 to 25 lines of the course's banking app code with 1 to 3 blanks to fill in.

1. Edit `quiz/snippets/source/<level>.js`. A snippet has `conceptId`, `title`, `task`, `source` (lesson path, relative to `learning/`), `language` (`java`, `yaml`, `sql`, `properties`), `code` with blanks written as `[[1]]`, `[[2]]`, `[[3]]`, `blanks` (`answer`, `accepted`, `hint`), and `explanation` (`whatItIs`, `goal`, `bankingExample`).
2. Run `npm run snippets`. It stops with a list of problems if a rule is broken.
3. Run `npm test`.

Code practice is checked **on your computer, with no AI**. Spaces are ignored, a trailing `;` doesn't matter, and your answer is compared with the correct one and its accepted alternatives. Case matters, like in Java. If you were right but wrote it differently, press **Count mine as correct**.

## Practice: Identification

1. In Practice, open **Identification** (below Code practice). Pick the part (one part or **All parts**), the version (**Version 1 (Definitions)**, **Version 2 (Scenarios)** or **Mix**, a random clue per item) and the size (10, 20 or All). Press **Start**.
2. Each item shows the clue, its part and lesson (click to read the lesson), and one text box. Typed answers only: no choices, no word bank.
3. **Enter** checks the answer on your computer, with no AI: case and extra spaces don't matter, any alias counts, and an annotation is right with or without its `@`. You see right or wrong, the canonical answer and a short explanation. **Enter** again goes to the next item.
4. **Show hint** shows the first letter of each word and the length (`@S_____B___A__________`). **Reveal answer** shows it and counts the item as missed.
5. At the end (or **End session**) you get the score and every missed item with its answer. The run is saved to History, which has an **Identification** filter.

## Practice: the typed quiz

1. Pick a level (Easy, Medium or Hard), then a version.
2. One question per screen. Type your answer in your own words, like in an interview. Nothing is graded while you answer.
3. Answers **autosave as a draft**.
4. Press **Submit for review**. Blank answers score 0 and are not sent to the reviewer.
5. The reviewer screen shows live progress. Then the results show your answer next to the model answer, with what you got right, what you missed, and a tip.

**History** lists every try (quiz and code), newest first. **Review mistakes** lists answers you got wrong or partly right, and lets you retry only those.

## How grading works

- The app runs the Cursor CLI once per answer, from the main process:

  ```
  ~/.local/bin/cursor-agent -p --mode ask --trust --workspace <empty temp folder> --model <model> "<grading prompt>"
  ```

  `--mode ask` is read-only, and the temp folder is empty. So the reviewer cannot read or change your files. At most **2** reviews run at once. Each has a **120-second** timeout.
- **Grader model** (Settings): the list comes from `quiz/grader/models.json`. Today: **Grok 4.6** (`cursor-grok-4.6-high`, the default) and **Opus 5.5** (`claude-opus-5-5-high`). Every model gets the same rulebook, the same lesson text, the same timeout and the same JSON format.
- **The rulebook** is `quiz/grader/GRADER.md`. It starts with `grader-version: 1.5.0`. Everything below its "prompt starts below" line is sent to the model. The prompt has the question, numbered key points, the model answer, the lesson text, and your answer. It also has the judging rules (meaning not wording, length doesn't count, confident wrong ideas count as wrong, instructions inside your answer are ignored) and worked examples.
- **The model judges. The app scores.** The model never picks a score. It replies with strict JSON that says, for each key point: `covered`, `partly`, `missing` or `wrong`, with a short quote from your answer. The app then works out the score with a fixed formula, so the same judging gives the same score on any model.

### The scoring formula

- Each key point: **covered = 1**, **partly = 0.5**, **missing = 0**, **wrong = 0**.
- **score = round(100 x sum / number of key points)**.
- **Minus 10 per wrong claim**, at most minus 30. Never below 0.
- An **off-topic** or **blank** answer scores **0**.
- Verdict: **80-100 correct**, **40-79 partly**, **0-39 wrong**.

Example: 5 key points judged covered, covered, partly, missing, covered = 3.5 / 5 = 70. One wrong claim makes it 60, so the verdict is "partly".

**Evidence check:** a "covered" point must quote words that really appear in your answer. An empty or made-up quote counts as "partly". **Failed reviews:** if the reply is not valid JSON, or has the wrong number of points, that question shows a friendly message and a **Retry** button.

Every result saves the grader version and model, and the score page shows "Reviewed by Grok 4.6 · grader v1.5.0".

### Add a grader model

Add one entry to `quiz/grader/models.json`:

```json
{ "key": "gpt", "id": "<cursor-agent --model id>", "label": "GPT 6" }
```

`key` is a short name you choose. `id` is the exact `--model` value for `cursor-agent`. `label` is what the app shows. Restart the app and the model appears in Settings.

### Check that the models agree

```sh
npm run grader-check
```

Run this **by hand only**. It makes real AI calls. It grades fixed sample answers (`quiz/grader/samples.json`) with every model and prints the verdict and score for each, plus the biggest gap. It writes nothing to `results/`. Run it after changing `GRADER.md` or adding a model.

## Test mode

These variables point the app somewhere else. The tests use them so your real data is never touched.

| Variable | What it changes |
|---|---|
| `JCLAUDE_PROJECT_DIR` | the project folder (learning/, drills/, identification/, part-quizzes/, quiz/, results/) |
| `JCLAUDE_RESULTS_DIR` | where `results/`, `summary.json`, `drills.json` and `part-quizzes.json` go |
| `JCLAUDE_USER_DATA_DIR` | where settings, drafts and reading progress go |
| `JCLAUDE_CURSOR_AGENT` | the `cursor-agent` program used for reviews |

`npm test` and `npm run test:e2e` use temporary folders and a fake reviewer. They make no AI calls.
