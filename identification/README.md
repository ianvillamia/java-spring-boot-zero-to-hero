# Identification items

The **Identification** quiz in Practice mode shows a clue and you type the term: an annotation, a class, a keyword or a named idea. These markdown files are the source of truth. The app reads them fresh every time you start a session, check an answer or ask for a hint, just like `learning/` and `drills/`, so adding or editing an item needs **no code change** and no restart.

## Files

One file per course part, named exactly like the part's folder in `learning/`:

```
identification/
  01-history-and-why.md      -> Part 1 · History and why
  02-spring-core.md          -> Part 2 · Spring core
  ...
  10-common-annotations.md   -> Part 10 · Common annotations
  11-secure-coding.md        -> Part 11 · Secure coding
  12-performance-and-lead-scenarios.md -> Part 12 · Performance and lead scenarios
  README.md                  (this file, ignored by the app)
```

A new `NN-name.md` file (for example `extra.md` for the Extra lessons, with `E.1`-style lessons) becomes a new part in the picker with no code change. Anything before the first `## ` heading, like the file's title and intro line, is ignored.

## One item

Every item is a `## ` heading with its id, followed by a list of `- field: value` lines:

```md
## spring-boot-application

- lesson: 3.2
- answer: `@SpringBootApplication`
- aliases: `SpringBootApplication`
- v1: The one annotation on the main class that combines three others: it makes the class a config class, turns on auto-configuration and scans its package.
- v2: You create BankApplication with a main method that calls SpringApplication.run. Which single annotation goes on the class?
- explanation: It is @SpringBootConfiguration + @EnableAutoConfiguration + @ComponentScan.
```

| Field | Required | What goes in it |
|---|---|---|
| `## id` | yes | A unique slug: lowercase words joined by `-`. Unique across **all** files. |
| `- lesson:` | yes | The lesson the item comes from, like `2.1` or `E.2`. It must be a lesson of this file's part, and the answer (or an alias) must really appear in that lesson's text. |
| `- answer:` | yes | The exact, canonical term, shown after every check. Backticks are optional. |
| `- aliases:` | no | Other spellings that are just as right, each in backticks and separated by commas (or a plain comma list). Only add true equivalents, like a full name for an acronym. |
| `- v1:` | yes | **Version 1, the definition clue**: a plain, beginner-friendly description of what it is. |
| `- v2:` | yes | **Version 2, the scenario clue**: a short practical situation, "which annotation or class solves this?". |
| `- explanation:` | yes | One or two short sentences on why it matters, shown after answering. |

A long value may go on over indented lines right below its field.

## Rules the app checks

- **No giveaways.** Neither `v1` nor `v2` may contain the answer or an alias as a whole word, in any case, with or without the `@`. For `@Value` that means the word "value" can't appear in its clues (but "values" can). Reword the clue rather than hiding the word.
- Every required field is filled in, ids are unique, and there are no unknown or repeated fields (a typo like `- alias:` is reported).
- `npm test` runs `test/unit/identification-content.test.js` over the real files: every file parses, ids and answers are unique, `v1` and `v2` differ and give nothing away, every lesson exists in `learning/` and contains the term. Run it after adding or editing items.

An item with a problem is left out of the quiz (the rest of the file still loads), so a broken item never breaks a session.

## How answers are checked

On this Mac, with no AI: spaces around the answer are trimmed, runs of spaces count as one, and case doesn't matter. The typed text must equal the `answer` or one of the `aliases`. If a term starts with `@`, typing it without the `@` is also right, and the canonical `@...` answer is still shown afterwards. **Show hint** shows the first letter of each word and the length (`@S_____B___A__________`); **Reveal answer** shows the answer and counts the item as missed.

## Adding an item

1. Find the term in the course and note its lesson number (the heading at the top of the lesson, like `# 5.3 ...`).
2. Open the part's file here (or create `NN-name.md` for a new part) and add a `## your-id` section with the fields above.
3. Write `v1` as a definition and `v2` as a scenario, and read both once more for the answer word.
4. Run `npm test`. Start a new Identification session in the app: the item is there.
