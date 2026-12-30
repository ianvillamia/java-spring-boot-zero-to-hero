# 3.9 Package structure by feature

> Builds on: [3.8 Error handling](08-error-handling.md) and the three layers from [3.3 Controller layer](03-controller-layer.md), [3.4 Service layer](04-service-layer.md) and [3.5 Repository layer](05-repository-layer.md). The Note app now has a controller, a service, a repository, an entity, two DTOs, an exception and a global error handler, all in one folder. This lesson decides which folder each of them lives in.

## 1. What it is

Eight files in one folder is easy to scan. Eighty is not, and a growing Notes app gets there fast. Java sorts classes into **packages**: folders for classes. A package's name is written at the top of each file, and it matches a folder on disk:

```java
package com.example.demo.note;     // this file lives in src/main/java/com/example/demo/note/
```

There are two common ways to arrange the packages of a Spring Boot app:

- **Package by layer**: one package per kind of class. All controllers together, all services together, all repositories together.
- **Package by feature**: one package per part of the business. Everything about notes together; in a larger Notes app, everything about tags together.

This course uses **package by feature**. The Note app gets one feature package, `note`, plus a small shared package, `common`. A team Notes app adds `tag`, plus `config` and `common`.

The layers from lessons 3.3 to 3.5 still exist. They just live **inside** each feature package instead of being the top-level folders.

## 2. Why it matters

In a tiny app, any structure works. But apps don't stay tiny, and structure starts to matter when:

- **You change one feature.** Adding a "pinned" flag to notes touches the request, the response, the entity and the service. With package by layer, those files are spread across four folders. With package by feature, they're all in `note`.
- **A new teammate looks for something.** "Where is the note code?" With package by feature, the answer is the folder name: `note`.
- **You want to hide internals.** Java's **package-private** visibility (no `public` keyword) means "only classes in the same package can use this". Package by feature lets a feature hide its helpers. Package by layer can't: a service and its repository sit in different packages, so everything must be `public`.
- **You might split the app later.** If the Notes app ever splits into separate services (lesson [8.4](../08-senior/04-monolith-modular-microservices.md)), feature packages are already the natural lines to cut along.

## 3. How it works

### 3.1 Package by layer

The Note app's classes, sorted by layer:

```
com.example.demo
├── controller
│   └── NoteController
├── service
│   └── NoteService
├── repository
│   └── NoteRepository
├── model
│   └── Note
├── dto
│   ├── CreateNoteRequest
│   └── NoteResponse
└── exception
    ├── DuplicateNoteTitleException
    └── GlobalExceptionHandler
```

It looks tidy at first. But one feature is now cut into pieces across six folders. Add a second feature, such as tags, and every folder fills up with classes that have nothing to do with each other. And every class must be `public`, so the other layers can reach it.

### 3.2 Package by feature

The same classes, sorted by feature:

```
com.example.demo
├── DemoApplication
├── note        <- everything about notes: controller, service, repository, entity, DTOs, exception
├── tag         <- a second feature would get its own folder, with its own layers inside
└── common      <- shared by every feature: GlobalExceptionHandler
```

Each feature folder holds the full **vertical slice**: everything one feature needs, from the HTTP endpoint down to the database. A new feature is one new folder; no existing folder gets more crowded. The build step below makes this tree for real.

### 3.3 What goes in the shared packages

- **`common`**: code used by several features that belongs to none of them, like `GlobalExceptionHandler` (lesson 3.8).
- **`config`**: app-wide setup. In a production Notes app: `AppConfig` with the `Clock` bean (lesson [2.2](../02-spring-core/02-beans-component-bean-configuration.md)), `NotesProperties` (lesson [2.6](../02-spring-core/06-profiles-and-configuration.md)), and later `SecurityConfig` (lesson [6.2](../06-mid-level/02-spring-security-basics.md)).

Keep these small. If `common` grows into a big pile of "utils", that is usually a sign the code belongs in a feature.

### 3.4 Why the main class sits at the top

`DemoApplication` sits in `com.example.demo`, above every feature. As lesson [3.2](02-main-class-and-springbootapplication.md) explained, component scanning starts at the main class's package and goes down. Every feature is below it, so Spring finds every controller, service and repository without any extra settings. The structure and the scanning rule fit together.

### 3.5 Using package-private to hide internals

In Java, a class, method, or constructor with no access keyword is **package-private**: only code in the same package can use it.

```java
@Component
class NoteTitleNormalizer {     // no "public": only the note package can use it
    ...
}
```

With package by feature you can use this on purpose:

- A `NoteTitleNormalizer` is only used by `NoteService`, in the same package. Making it package-private stops `TagService` from rewriting titles by accident.
- A controller is only called by Spring, never by your other code. `NoteController` can be package-private; Spring can still create it and call it.

What stays `public` is the feature's real **API** (the classes other packages are meant to use). In the Notes app, that's `NoteService`, `NoteRepository`, `Note`, the DTOs and the exceptions.

### 3.6 Rules for calls between features

Features do call each other. A `TagService` may need `NoteRepository` to list notes for a tag. A few simple rules keep this under control:

1. **Call the other feature's public classes, not its internals.** Package-private classes enforce this for you.
2. **Avoid cycles.** If `tag` uses `note`, then `note` should not use `tag`. A **cycle** (A uses B and B uses A) means the two features can't be understood, tested, or split apart on their own.
3. **Shared packages stay neutral.** `GlobalExceptionHandler` imports the exception classes to map them, and that's fine, but `config` should not call `TagService`.

In a team Notes app, the direction of use is:

```
tag  ->  note
```

Nothing points back up. When a feature needs to tell another feature "something happened" without depending on it, it can publish an event instead (lesson [6.6](../06-mid-level/06-async-and-scheduling.md)).

### 3.7 Build it, step 7 of 8: move the Note files into note and common

Today every file sits next to `DemoApplication`:

```
src/main/java/com/example/demo/
├── DemoApplication.java
├── CreateNoteRequest.java
├── DuplicateNoteTitleException.java
├── GlobalExceptionHandler.java
├── Note.java
├── NoteController.java
├── NoteRepository.java
├── NoteResponse.java
└── NoteService.java
```

1. **Create two packages** under `com.example.demo`: `note` and `common`. In IntelliJ IDEA: right-click `com.example.demo`, then **New → Package**.
2. **Move the seven note files into `note`, and `GlobalExceptionHandler` into `common`.** Drag them in your IDE, or use **Refactor → Move**. The IDE rewrites each `package` line and fixes the imports for you.
3. **Leave `DemoApplication` where it is**, in `com.example.demo`.

The result, with every file in its place:

```
src/main/java/com/example/demo/
├── DemoApplication.java                  <- stays on top: scanning starts here (3.2)
├── note/
│   ├── NoteController.java               <- web layer (3.3)
│   ├── NoteService.java                  <- business layer (3.4)
│   ├── NoteRepository.java               <- data layer (3.5)
│   ├── Note.java                         <- entity (3.5)
│   ├── CreateNoteRequest.java            <- request DTO with its rules (3.6, 3.7)
│   ├── NoteResponse.java                 <- response DTO (3.6)
│   └── DuplicateNoteTitleException.java  <- the feature's business error (3.8)
└── common/
    └── GlobalExceptionHandler.java       <- shared by every feature (3.8)

src/main/resources/
└── application.yml                       <- the H2 settings (3.5)
```

Inside the files, only the `package` lines change, plus one new import:

```java
package com.example.demo.note;          // the first line of each of the seven note files
```

```java
package com.example.demo.common;

import com.example.demo.note.DuplicateNoteTitleException;   // now in another package
```

- `DuplicateNoteTitleException` must stay `public`, because `GlobalExceptionHandler` now uses it from another package. Before the move, everything shared one package, so it didn't matter.
- `DemoApplication` is still above both folders, so scanning still finds every class.

Restart and send a note to check that nothing broke:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "Milk, eggs, bread"}'
```

```
HTTP/1.1 201
Content-Type: application/json

{"id":1,"title":"Groceries","content":"Milk, eggs, bread","createdAt":"2026-12-21T09:30:05.918244Z"}
```

Same answer as before the move: Spring found every class in its new folder.

## 4. Notes app example

A team Notes app has two features, so the benefit is bigger. Its full tree:

```
com.example.demo
├── DemoApplication
├── note
│   ├── Note
│   ├── NoteController
│   ├── NoteService
│   ├── NoteRepository
│   ├── NoteTitleNormalizer
│   ├── NoteNotFoundException
│   ├── DuplicateNoteTitleException
│   └── dto
│       ├── NoteResponse
│       ├── CreateNoteRequest
│       └── UpdateNoteRequest
├── tag
│   ├── Tag
│   ├── TagController
│   ├── TagService
│   ├── TagRepository
│   └── dto
│       ├── CreateTagRequest
│       └── TagResponse
├── config
│   ├── AppConfig
│   └── NotesProperties
└── common
    └── GlobalExceptionHandler
```

Both features keep their DTOs in a `dto` sub-folder. A small feature could just as well keep them directly in its own folder; either is fine, as long as each feature is consistent. `TagService` uses the public `NoteRepository` to list notes for a tag, but it can't see `NoteTitleNormalizer`.

Here is how files in the `note` package look. Watch the package lines and the visibility.

```java
package com.example.demo.note;

import org.springframework.stereotype.Component;

@Component
class NoteTitleNormalizer {          // package-private: only the note feature uses it

    String normalize(String title) {
        return title == null ? "" : title.trim();
    }
}
```

```java
package com.example.demo.note;

import com.example.demo.note.dto.NoteResponse;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/notes")
class NoteController {               // package-private: only Spring calls it

    private final NoteService noteService;

    NoteController(NoteService noteService) {
        this.noteService = noteService;
    }

    @GetMapping("/{id}")
    public NoteResponse getNote(@PathVariable Long id) {
        return noteService.getNote(id);
    }
}
```

```java
package com.example.demo.tag;

import com.example.demo.note.Note;                 // public API of the note feature
import com.example.demo.note.NoteRepository;       // public
// import com.example.demo.note.NoteTitleNormalizer;  <- would not compile: package-private

@Service
public class TagService {
    // uses notes, but can't reach the note feature's internals
}
```

**Adding a new feature.** Say the team adds attachments. You create one new package, `com.example.demo.attachment`, with `AttachmentService` and whatever it needs. No existing folder gets more crowded, and you can see the whole feature at a glance.

**Finding things.** A bug report says "the duplicate-title error message is wrong". You open `note`, and the controller, service, entity, `CreateNoteRequest`, and `DuplicateNoteTitleException` are all there.

## 5. Common beginner mistakes

- **Putting the main class in a feature package.** If `DemoApplication` moves into `com.example.demo.note`, Spring never scans `common`, and `GlobalExceptionHandler` silently stops working. Keep the main class in the base package.
- **Making everything `public` out of habit.** You lose the main benefit of feature packages. Start package-private and open up only what other packages need.
- **A giant `common` or `util` package.** Shared folders should stay small. If only one feature uses a class, move it into that feature.
- **Features that call each other in a circle.** `note` calling `tag` while `tag` calls `note` ties them into one knot. Pick a direction, or use an event.
- **Mixing both styles.** A project with `note/` and also `service/` at the top level confuses everyone. Pick one style and follow it.
- **Splitting too fine.** A package per layer inside each feature (`note/controller/`, `note/service/`, ...) brings back package by layer and kills package-private. A `dto` sub-folder is fine; more levels usually aren't.
- **Moving files by hand without the IDE.** Copying a file into a new folder leaves its old `package` line, and nothing compiles. Use the IDE's move, which fixes `package` lines and imports.

## 6. Interview corner

### Q1. Package by layer or package by feature?
- **What it is:** Package by layer groups classes by technical role (all controllers together). Package by feature groups them by business area (all note classes together).
- **The goal:** Package by feature keeps related code together, lets you hide internals with package-private, and makes features easier to change, test, or split out.
- **Notes example:** All note code (controller, service, repository, entity, DTOs, exceptions) lives in `com.example.demo.note`, so a change to pinning stays in one folder.

### Q2. How does package structure relate to component scanning?
- **What it is:** Component scanning starts at the main class's package and includes every package below it.
- **The goal:** Put the main class in the base package so all features are found automatically.
- **Notes example:** `DemoApplication` is in `com.example.demo`, so `com.example.demo.note`, `...tag` and the rest are all scanned.

### Q3. Why does package-private visibility matter here?
- **What it is:** A class or method with no access keyword can only be used from the same package.
- **The goal:** Let each feature hide its helper classes, so other features can only use its intended public classes.
- **Notes example:** `NoteTitleNormalizer` is package-private in `note`, so `TagService` in `tag` can't call it, even by accident.

## 7. Quick recap

- The course organizes code by feature: the Note app has `note` and `common`; a team app adds `tag`, plus small `config` and `common` packages.
- Each feature package contains its own controller, service, repository, entity, DTOs, and exceptions.
- The main class sits in the base package so component scanning finds every feature.
- Package-private visibility hides a feature's internals; only its real API is `public`.
- Feature dependencies should point one way, with no cycles.
- **Build-along, step 7:** the seven note files live in `com.example.demo.note`, and `GlobalExceptionHandler` lives in `com.example.demo.common`.

## 8. Next up

The `note` folder now holds a controller, a service and a repository that call each other in one direction. [3.10 Layered architecture and how Part 3 connects](10-layered-architecture-and-how-it-all-connects.md) names the rule that connects those layers, then follows one `POST /notes` request through every lesson in Part 3.
