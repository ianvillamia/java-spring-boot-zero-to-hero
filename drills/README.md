# Drills

Drill mode in Java Spring Boot: Zero to Hero is a typing and memorization tool for Spring Boot code. These markdown files are the source of truth: the app reads this folder fresh every time Drill mode asks for it, the same way Learn mode reads `learning/`. **A new file is a new drill, and a new folder is a new track. No code change, no rebuild.**

## Folder layout

```
drills/
  README.md                 this file (not a drill)
  01-todo-app/              a track: NN-name
    01-main-class.md        a drill: NN-name.md
    02-application-yml.md
    ...
```

- A **track** is a folder named `NN-name` (two digits, a dash, lowercase words joined by dashes). The sidebar shows `01-todo-app` as **1 · Todo app**. Tracks are sorted by their number.
- A **drill** is a file named `NN-name.md` inside a track folder. Drills are sorted by `order` (then by file name). Keep `NN` and `order` the same; a test checks it.
- Other files (like a `README.md` inside a track) are ignored.
- A folder only shows up as a track once it has at least one valid drill.

## The drill format

Every drill file has front matter and two sections, in this shape:

````markdown
---
id: todo-19-service-find-by-id
title: "Service: find by id"
track: 01-todo-app
order: 19
---

## Task

Write the service method that finds a todo by id and throws TodoNotFoundException if it is missing. Return it as a TodoResponse.

## Answer

```java
public TodoResponse findById(Long id) {
    return todoRepository.findById(id)
            .map(todoMapper::toResponse)
            .orElseThrow(() -> new TodoNotFoundException(id));
}
```
````

### Front matter

| Field | Rule |
|---|---|
| `id` | Lowercase words joined by `-`. Unique across **all** tracks. Your progress is stored under this id, so don't rename it once you've drilled it. |
| `title` | Shown in the sidebar. Put it in quotes if it contains a `:`. |
| `track` | The track folder name, exactly (`01-todo-app`). |
| `order` | A whole number: the drill's place in the track. |

### `## Task`

One or two plain sentences saying what to write. It is shown at every level and is all you get at level 4, so it must be enough to write the answer from memory.

### `## Answer`

Exactly one fenced code block, ` ```java ` or ` ```yaml `. Keep it short (about 25 lines at most; split a bigger item into two drills) and realistic: Java 21, Spring Boot 4, `jakarta.*`, constructor injection, records for DTOs, package by feature (`com.example.todo.todo`, `com.example.todo.common`).

Answers show the part that matters. Imports and getters/setters that the IDE writes for you are left out, unless they are the point (for example the Spring Boot 4 test imports). Imports that are in an answer are handled by **Auto-import** (below), so write them as normal `import ...;` lines.

### Other sections (`## Hint`, `## Blanks`)

Any other `## ` section is ignored. The drills in `01-todo-app` still have a `## Hint` line and a `## Blanks` list from an earlier version of Drill mode (which had a hint level and a fill-the-underscores level). They are kept as notes and do no harm; the app does not show or check them, and a new drill does not need them.

## The four levels

Every level is the same screen: the **Task**, and one full-code typing area where you type the whole answer from the first line to the last. The answer sits behind the typing area as grey **ghost text**, and the only thing that changes from level to level is how visible that ghost is:

| Level | Name | Ghost opacity | What you see |
|---|---|---|---|
| L1 | Full | 0.55 | The answer, clearly visible behind the typing area. |
| L2 | Dim | 0.28 | The same answer, dimmer. |
| L3 | Faint | 0.12 | The same answer, barely visible. |
| L4 | Blind | 0 | Nothing: the ghost is completely hidden. Pure memory. |

**While you type (L1 to L3)**, the ghost disappears under what you have typed, so you only see grey where there is still something to type. Characters that match the answer look normal and crisp; wrong characters turn red straight away, with a count of wrong characters under the typing area.

**At L4** the answer is not even sent to the window, so nothing can leak while you type: you see only your own text, with no red marks. After **Check** your code and the answer are shown side by side, like at every level.

**Auto-import** (the switch above each drill, on by default, kept across restarts) mocks an IDE adding imports for you. The app reads the `import ...;` and `import static ...;` lines from the Answer when the drill opens (no change to the file). They are not typed: the ghost, the live marks and Check use the answer without them (and without the one blank line after them). A read-only strip at the top of the typing area starts empty at every level. Once your code uses an imported symbol as a whole word (`@SpringBootApplication`, `SpringApplication.run`, `assertThat(`), its import line pops in, in the Answer's order. Delete the symbol and the import goes again. A wildcard import (`import java.util.*;`) appears as soon as you type anything. At L4 an import line only reaches the window after you type its symbol. Switch Auto-import off to type the imports yourself; they are then part of the ghost and the check like any other line. YAML drills have no imports and are not affected.

**Levels change only when you press a button.** After **Check** you get three buttons: **Try again** (same level, empty typing area), **Proceed to next level** (up to L4, allowed even after a wrong try) and **Back a level** (down to L1). Nothing ever moves a level by itself.

**Checking** ignores indentation, trailing spaces and blank lines. Everything else counts, including case and the spaces inside a line. After Check, your code and the answer are shown side by side, the differing lines and characters are marked, and you see whether the try was clean and how many lines were wrong.

**Next drill** picks drills at a lower level, or with recent wrong tries, more often, and drills you typed clean at L4 recently less often.

## Add a drill

1. Copy a drill file in the track folder and give it the next number, for example `drills/01-todo-app/35-search-endpoint.md`.
2. Change `id` (unique), `title`, `order` (same as the file number), the `## Task` and the `## Answer`. You can drop the `## Hint` and `## Blanks` sections.
3. Run `npm test`. `test/unit/drill-content.test.js` checks that every drill parses.
4. Open Drill mode (or click **Overview**). The drill is there; no restart needed.

If a drill file has a problem, Drill mode skips it and lists the file and the problem on the **Overview** page.

## Add a track

1. Make a folder `drills/NN-name/`, for example `drills/02-security-with-jwt/`.
2. Add drill files to it with `track: 02-security-with-jwt` in their front matter.
3. Run `npm test`, then open Drill mode. Every track is open; there is no locking.

## Where your progress is saved

`results/drills.json`, next to your quiz and code practice history, written the same way (a temp file, then a rename). It holds each drill's level and its last 50 attempts (when, at which level, clean or not, and how many lines were wrong). The **Reset progress** button on a track card puts that track's drills back to level 1 and deletes their attempts.
