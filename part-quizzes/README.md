# Part Quizzes

Every part of the course ends with a **Part Quiz** in Learn mode: in the sidebar it is the row right after the part's last lesson (for example **2.7 · Part 2 Quiz** after 2.6), and **Next** on that last lesson opens it. It's Anki-style and graded on this Mac, with **no AI**. The intro has **Reveal answer key** behind typing "reveal answer key"; that view is not a quiz attempt. Nothing is locked: every lesson and every later part stays open whether or not you take a quiz.

These markdown files are the source of truth. The app reads them fresh every time you open, start, submit or save a quiz, just like `learning/`, `drills/` and `identification/`, so adding or editing a question needs **no code change** and no restart. The installed app reads this folder from the project too.

## Files

One file per course part, named exactly like the part's folder in `learning/`:

```
part-quizzes/
  01-history-and-why.md      -> Part 1 Quiz (1.5, after lesson 1.4)
  02-spring-core.md          -> Part 2 Quiz (2.7, after lesson 2.6)
  ...
  10-common-annotations.md   -> Part 10 Quiz
  11-secure-coding.md        -> Part 11 Quiz (11.10, after lesson 11.9)
  12-performance-and-lead-scenarios.md -> Part 12 Quiz (12.6, after lesson 12.5)
  README.md                  (this file, ignored by the app)
```

Anything before the first `## ` heading (the title and intro line) is ignored. A part with no file (or no valid question) simply has no quiz row.

## Two kinds of question

Every question is a `## ` heading with its id, followed by `- field: value` lines. A long value may go on over indented lines right below its field.

**Identification**: one exact term (an annotation, a class, a named idea).

```md
## pq2-qualifier

- type: identification
- lesson: 2.3
- clue: Picks one specific bean by its name when several beans of the same type could be injected.
- answer: `@Qualifier`
- aliases: `Qualifier`
- explanation: Spring injects by type; this, @Primary or injecting a List breaks the tie.
```

**Recall**: one open question about one concept, graded by you against a model answer and its key points.

```md
## pq2-why-constructor-injection

- type: recall
- lesson: 2.3
- question: Why is constructor injection the recommended one?
- model_answer: The object can never exist with a missing dependency, the fields can be final,
  a unit test can pass fakes with plain new, and every dependency is visible in one place.
- key_points:
  - Safety: never created with a missing dependency
  - Testing: plain new with fakes, no Spring needed
  - Clarity: every dependency visible in the constructor
```

| Field | For | Required | What goes in it |
|---|---|---|---|
| `## id` | both | yes | A unique slug: lowercase words joined by `-`. Unique across **all** files. |
| `- type:` | both | yes | `identification` or `recall`. |
| `- lesson:` | both | yes | The lesson it comes from, like `2.3`. It must be a lesson of this file's part. |
| `- clue:` | identification | yes | What the term is or does. It must not contain the answer or an alias. |
| `- answer:` | identification | yes | The exact, canonical term, shown in the review. Backticks are optional. |
| `- aliases:` | identification | no | Other spellings that are just as right, in backticks, comma separated. |
| `- explanation:` | identification | yes | One or two short sentences, shown in the review. |
| `- question:` | recall | yes | The open question: exactly one, ending in `?`. |
| `- model_answer:` | recall | yes | A short model answer, shown side by side with yours. |
| `- key_points:` | recall | yes | 2 to 4 short bullets, indented under the field: the checklist you grade yourself with. |

A field from the other type (a `clue` on a recall question), an unknown field (a typo like `- alias:`) or a repeated field is reported, and that question is left out. The rest of the file still loads.

## One focused question per card

Every card asks **one thing**. No question within a question: no "X? And Y?", no "What is X, and why Y?", and no prompt that combines two separate facts (like which property source wins *and* where secrets go). If a card wants to ask two things, split it into two cards, or drop the half another card in the same part already asks. The `model_answer` and `key_points` answer only that one question; 2 or 3 key points is usually right.

A Recall question may open with a short statement for context, then ask its single question and end on its only `?`. An Identification clue describes one term and has at most one `?`.

## Rules the tests check

`npm test` runs `test/unit/part-quiz-content.test.js` over the real files:

- every file parses, there is exactly one file for each of Parts 1 to 12, and ids are unique;
- each part has **at least 8 questions** (no upper cap: add a card for every single-focus topic the lessons need), and both Identification and Recall are represented;
- the questions cover at least half of the part's lessons, and every cited lesson exists in that part;
- every Identification answer (or an alias) really appears in the cited lesson's text, so nothing tests material the course hasn't taught;
- clues give nothing away, no prompt contains another question's Identification answer (all prompts are seen before anything is graded), explanations are short, and key points are concise.
- one focused question per card: no prompt has more than one `?`, every Recall question ends on its only `?`, and no Recall question chains a second question with "and"/"or" (like "and why", "or how", "and which").

Write every question from the lesson it cites.

## How a quiz runs

1. **Intro**: the part, the breakdown (for example 6 Identification · 5 Recall), your best score so far, and **Start quiz**.
2. **Taking it**: one question at a time, typed answers only (a single line for Identification, a text box for Recall), with Previous / Next and **Submit quiz** on the last one. No answer or grade is shown until you submit.
3. **Review**, side by side:
   - Identification is already graded on this Mac with the same rules as the Identification quiz: spaces around the answer are trimmed, runs of spaces count as one, case doesn't matter, the answer or any alias is right, and an `@` term is right with or without its `@`.
   - Recall shows your answer next to the model answer and key points; mark each one **Got it** or **Missed it** (click again to clear).
   - Once every Recall card has a grade, the result shows: **Passed** at **90%** or more, otherwise **Below 90%**.
4. **Retry missed only** starts a short round with just the questions you missed; **Retake full quiz** starts over; **Continue to next part** opens the next part's first lesson (not shown on Part 12, the last part).

## Where results go

Finished runs are kept in `results/part-quizzes.json` (written like `drills.json`: a temp file, then a rename). The **best score** comes from full runs only; a "Retry missed only" round is kept but never changes it. The sidebar badge shows nothing before your first full run, then your best score, and a green check with the score once a full run reached 90%.

## Adding a question

1. Read the lesson and note its number (the heading at the top, like `# 5.3 ...`).
2. Open the part's file here and add a `## your-id` section with the fields above.
3. Run `npm test`. Open the Part Quiz in the app: the question is there.
