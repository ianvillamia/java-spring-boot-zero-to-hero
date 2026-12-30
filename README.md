![Java Spring Boot: Zero to Hero — Lessons, quizzes, typing drills, and an AI grader.](docs/brand/banner.png)

# Java Spring Boot: Zero to Hero

A desktop app for learning Spring Boot: read the lessons, type the code from memory, and test yourself with quizzes.

## Who it's for

- You know basic Java: classes, interfaces, methods and collections.
- You're new to Spring, or you've used it without really knowing what happens behind the scenes.
- You want to explain Spring Boot in your own words, for work or for interviews.

The course uses Spring Boot 4, Spring Framework 7 and Java 21.

## What's inside

The app has three modes. It always opens in **Learn**, and you switch modes from the app menu (the first one in the menu bar).

### The course (Learn mode)

There are 88 lessons in 12 parts, plus 3 extra lessons and a glossary. The examples come from a small banking app and a Notes app. The app remembers which lessons you've read and where you stopped.

| Part | Topic |
|---|---|
| 1 | History and why Spring exists |
| 2 | Spring core: beans, dependency injection, auto-configuration, profiles |
| 3 | Fundamentals: controllers, services, repositories, DTOs, validation, error handling |
| 4 | Common libraries: Lombok, MapStruct, Jackson, SpringDoc OpenAPI |
| 5 | Data: SQL, JPA and Hibernate, transactions, N+1, Flyway |
| 6 | Mid-level: AOP, security, testing, Actuator, caching, async and scheduling |
| 7 | Java concurrency: threads, locks, thread pools, virtual threads |
| 8 | Senior: design patterns, performance, microservices, Kafka, observability, Docker and Kubernetes |
| 9 | Testing: JUnit, AssertJ, Mockito, Spring test slices, Testcontainers |
| 10 | Common annotations, and how to write your own |
| 11 | Secure coding: access checks, injection, login limits, SSRF, dependencies |
| 12 | Performance testing with k6, and two production incidents worked through step by step |

The lessons are plain markdown, so you can also read them without the app. Start at [learning/README.md](learning/README.md).

### Part quizzes (Learn mode)

Each part ends with an optional quiz. Some questions ask for the exact term, and the app checks those. Others ask you to explain an idea, and you compare your answer with the expected one and mark it yourself. The pass mark is 90%, and you can retry only the ones you missed. Lessons are never locked behind a quiz.

### Typing drills (Drill mode)

There are 34 drills that build a Todo API piece by piece, from the main class to the tests. You type the whole answer each time. The code shows faintly behind your typing, gets dimmer at each of the first three levels, and is gone at level 4. You decide when to change levels.

### Quizzes and the AI grader (Practice mode)

- **Typed quiz:** three levels (easy, medium, hard) with 25 questions each. Every question comes in three wordings. You answer in your own words and an AI model reviews your answers.
- **Code practice:** 45 snippets with blanks to fill in, checked on your computer.
- **Identification:** 130 clues where you type the term, also checked on your computer.
- **History and mistakes:** look back at past tries and retry the quiz answers and snippets you got wrong.

The AI grader compares your answer with a list of key points and marks each one as covered, partly covered, missing or wrong. The app then works out the score with a fixed formula. You see what you got right, what you missed, and a tip. AI graders make mistakes, so treat the score as a guide.

Practice mode is a little hard to get into on purpose: you have to type "I am ready" first, so you finish reading before you test yourself.

## Screenshots

| | |
|---|---|
| ![Reading a lesson in Learn mode](docs/screenshots/learn-lesson.png) | ![Reviewing answers in a part quiz](docs/screenshots/part-quiz-review.png) |
| A lesson in Learn mode | Reviewing a part quiz |
| ![Typing code over the faint answer in Drill mode](docs/screenshots/drill-typing.png) | ![Checking a drill side by side](docs/screenshots/drill-check.png) |
| Typing a drill | Checking a drill against the answer |
| ![Answering a typed quiz question](docs/screenshots/practice-quiz.png) | ![An answer reviewed by the AI grader](docs/screenshots/ai-grader-results.png) |
| A typed quiz question | Results from the AI grader |
| ![Filling in blanks in code practice](docs/screenshots/code-practice.png) | ![Typing a term in Identification](docs/screenshots/identification.png) |
| Code practice | Identification |

## Run it

### What you need

- **macOS.** The app is built for the Mac, and the packaging scripts only work there.
- **Node.js 22.12 or newer**, with npm.
- **The Cursor CLI**, only for the AI grader. Install it, then run `cursor-agent login`. The app looks for it at `~/.local/bin/cursor-agent`. Everything else works without it.

### Install and start

Clone or download this repository, open a terminal in its folder, and run:

```sh
npm install
npm start
```

### Settings in `.env` (optional)

The defaults work without any setup. To change where files are saved or where the Cursor CLI is, copy the example file and fill in the lines you need:

```sh
cp .env.example .env
```

The app doesn't read `.env` by itself, so load it in the terminal before you start:

```sh
set -a; . ./.env; set +a
npm start
```

No API keys go in this file. The Cursor CLI handles its own login.

### Other commands

```sh
npm test             # unit tests, no AI calls
npm run test:e2e     # opens the app and clicks through it, no AI calls
npm run content      # rebuild the quiz and snippet files after editing their sources
npm run package      # build the Mac app into dist/
npm run install-app  # build it and copy it to /Applications
```

The packaged app contains only the code. It reads the lessons and quizzes from `~/Desktop/projects/jclaude`, unless `JCLAUDE_PROJECT_DIR` points somewhere else. If your copy is in another folder, `npm start` is the simplest way to run it.

## Tech stack

- [Electron](https://www.electronjs.org/) for the desktop app
- Plain JavaScript (ES modules), HTML and CSS, with no UI framework
- [marked](https://marked.js.org/) to show the markdown lessons and [highlight.js](https://highlightjs.org/) to colour the code
- Node's built-in test runner
- Markdown and JSON files for all content and progress, with no database
- The Cursor CLI to run the AI grader

## Project structure

```
learning/        the course, one folder per part
part-quizzes/    the quiz at the end of each part
drills/          the typing drills
identification/  the Identification items
quiz/            typed quiz questions, code snippets and the grader's rules
results/         your quiz history and drill progress
src/             the app
  core/            rules such as scoring and answer checking
  application/     what the app can do, one service per feature
  infrastructure/  files, markdown and the AI grader
  main/            starts the app, menu and window
  preload/         the bridge between the window and the app
  ui/              the screens
scripts/         build and packaging scripts
test/            unit and end-to-end tests
docs/            guides and screenshots
```

More detail:

- [docs/GUIDE.md](docs/GUIDE.md): how each mode works, where files are saved, and how grading is scored
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the code is organised

## Contributing

Fixes to lessons, new questions and bug reports are welcome.

1. For anything big, open an issue first so we can talk it through.
2. Fork the repository and make your change on a branch.
3. Most content is markdown, and a new file shows up in the app without code changes. The formats are explained in the READMEs for [drills](drills/README.md), [part quizzes](part-quizzes/README.md) and [identification](identification/README.md). For quiz questions and snippets, see the [guide](docs/GUIDE.md#add-quiz-questions).
4. If you edit files in `quiz/questions/source/` or `quiz/snippets/source/`, run `npm run content`.
5. Run `npm test`. It checks the content as well as the code.
6. Open a pull request that says what you changed and why.

Please leave your own `results/` files out of the pull request.

## License

[MIT](LICENSE) © 2026 Kristian Dean Villamia
