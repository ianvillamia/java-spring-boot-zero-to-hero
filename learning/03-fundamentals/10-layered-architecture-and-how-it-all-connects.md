# 3.10 Layered architecture and how Part 3 connects

> Builds on: [3.3 Controller layer](03-controller-layer.md), [3.4 Service layer](04-service-layer.md), [3.5 Repository layer](05-repository-layer.md), and [3.9 Package structure by feature](09-package-structure-by-feature.md). Lessons 3.3 to 3.5 built the three layers one at a time, and lesson 3.9 put them into feature folders. This lesson names the design behind both, then follows one `POST /notes` request through every lesson in Part 3.

## 1. What it is

In lessons 3.3 to 3.5 you built three classes, one at a time. Each does one kind of job and hands the rest to the class below it. That design has a name: **layered architecture**. The app is a stack of layers, each with one kind of job, and each only talks to the layer directly below it.

A typical Spring Boot app has three:

| Layer | Also called | What it owns | Note app class | Lesson |
|---|---|---|---|---|
| **Controller** | Web layer | HTTP: URLs, request bodies, status codes, JSON in and out | `NoteController` | 3.3 |
| **Service** | Business layer | The rules and the database transaction | `NoteService` | 3.4 |
| **Repository** | Data layer | Loading and saving entities in the database | `NoteRepository` | 3.5 |

One rule holds them together.

**The dependency rule:** every call points down, to the layer directly below. A controller calls a service. A service calls a repository. Never the other way round, and never skipping a layer.

```
NoteController  ->  NoteService  ->  NoteRepository  ->  H2 database
      web             business            data
```

Here, a **dependency** is a class that another class needs and calls. You can see the rule in the constructors: each class asks only for the layer below it.

```java
public NoteController(NoteService noteService) { ... }         // web -> business
public NoteService(NoteRepository noteRepository) { ... }      // business -> data
```

The second half of this lesson follows one request, "create a note", through the whole app. On the way it meets every lesson in Part 3, so you can see how the pieces fit together.

## 2. Why it matters

Picture one class that reads the JSON, checks the title, runs the SQL, and writes the response. It works for one endpoint. But real apps have dozens, and they keep changing. Keeping the layers apart pays off in three ways:

- **Easy to change.** Each layer can change without the others noticing. A new JSON shape changes only the controller and its DTOs. A new database changes only the repositories and their settings. A new rule, such as "at most 500 notes", changes only the service.
- **Easy to test.** The rules live in the service, which has no HTTP in it. A plain unit test can check "a duplicate title is refused" with a fake repository, no web server, and no database. Part 9 shows how.
- **Easy to read.** Every class has one job, so you know where to look. A wrong status code? The controller or the error handler. A wrong rule? The service. A slow query? The repository. Every feature repeats the pattern, so learning one teaches you all of them.

There is one more benefit, and it matters most once the app has more than one entry point: **the rules can't be skipped.** If every path to the database goes through the service, every entry point gets the same checks and the same transaction. That includes the REST API today, and scheduled jobs or message consumers later in the course.

## 3. How it works

### 3.1 What each layer owns

| Layer | Owns | Must not contain |
|---|---|---|
| **Controller** (web) | URLs and HTTP methods, reading the request, `@Valid`, the success status, returning response DTOs | Business rules, repository calls, entities in or out |
| **Service** (business) | Business rules, `@Transactional`, mapping between DTOs and entities, throwing business exceptions | HTTP types: `HttpServletRequest`, `ResponseEntity`, status codes |
| **Repository** (data) | Loading and saving entities, queries | Business rules, DTOs, anything about HTTP |

DTOs and entities are not layers. They are the data the layers pass around:

- **DTOs** travel between the client, the controller, and the service. The client only ever sees DTOs (lesson 3.6).
- **Entities** travel between the service and the repository. They never leave through the controller.
- **The service is where one turns into the other.** It turns a `CreateNoteRequest` into a `Note`, and a `Note` back into a `NoteResponse`.

### 3.2 The dependency rule

Each layer calls only the layer directly below it. There are two ways to break the rule.

- **Calling upward.** A repository that calls a service, or a service that reaches up into web things: it takes an `HttpServletRequest`, returns a `ResponseEntity`, or throws a `ResponseStatusException`. Now the lower layer depends on the upper one. A scheduled job can't call a service that expects an HTTP request.
- **Skipping a layer.** A controller that calls `noteRepository.save(...)` directly. The request then misses the duplicate check and the transaction that live in the service.

What about results and errors? They do travel up, but that's not a call. `NoteService` **returns** a `NoteResponse`; it never calls the controller. It **throws** `DuplicateNoteTitleException` without knowing or caring who catches it. That's why services throw business exceptions, not HTTP ones, and let `GlobalExceptionHandler` choose the status code (lesson 3.8).

A service may use a repository from another feature. A team Notes `TagService` uses `NoteRepository` (lesson 3.9). That's still the business layer calling the data layer, so it's allowed.

### 3.3 Layers inside features

Lesson 3.9 put the code into feature packages. Layered architecture and package by feature are not two competing choices. They slice the same classes in two directions:

- **Features are the vertical slices.** Each one is a package and a folder: `note` in the Note app; `note` and `tag` in a team Notes app.
- **Layers are the horizontal roles inside each feature.** Every feature has its own web, business, and data classes.

```
                    note                   tag
              +--------------------+--------------------+
  web         | NoteController     | TagController      |
              |         |          |         |          |
              |         v          |         v          |
  business    | NoteService        | TagService         |
              |         |          |         |          |
              |         v          |         v          |
  data        | NoteRepository     | TagRepository      |
              |                    | (may also use      |
              |                    |  NoteRepository)   |
              +--------------------+--------------------+
                 one package          one package
```

The feature decides **where a class lives**. The layer decides **what job it does** and **which way its calls go**. The dependency rule holds inside every column. Package by layer (lesson 3.9) would make each row a folder instead; the classes and the rule are the same, only the folders change.

### 3.4 Before any request: startup wires the layers

When `DemoApplication` calls `SpringApplication.run` (lesson 3.2):

1. **Auto-configuration** sets up Tomcat, Jackson, the validator, and an H2 connection, because the web, validation and JPA starters and the H2 driver are in `pom.xml` (lessons 3.1 and [2.5](../02-spring-core/05-how-auto-configuration-works.md)).
2. **Component scanning** from `com.example.demo` finds `NoteController`, `NoteService` and `GlobalExceptionHandler` in their packages (lesson 3.9).
3. **Spring Data** generates the class behind `NoteRepository`, and Hibernate creates the `note` table (lesson 3.5).
4. **Spring creates the beans from the bottom up**: the repository, then the service (wrapped in its transaction proxy), then the controller. Each goes into the constructor of the layer above (lessons [2.1](../02-spring-core/01-inversion-of-control-and-application-context.md) and [2.3](../02-spring-core/03-dependency-injection.md)).
5. **Spring MVC builds its route map**: `POST /notes` → `NoteController.createNote` (lesson 3.3).

So the layers are wired together before the first request arrives, and nobody wrote `new`.

### 3.5 Build it, step 8 of 8: trace one POST /notes from curl to H2 and back

The app is finished. Run these three requests, then follow each one through the code you wrote.

**The happy path: a new note.**

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "  Weekend plans ", "content": "Hike on Saturday"}'
```

```
HTTP/1.1 201
Content-Type: application/json

{"id":1,"title":"Weekend plans","content":"Hike on Saturday","createdAt":"2026-12-21T09:40:12.581734Z"}
```

| # | Where | What happens | Lesson |
|---|---|---|---|
| 1 | curl | Sends `POST /notes` with a JSON body to port 8080 | 3.3 |
| 2 | Tomcat | Receives the bytes and hands a request object to the DispatcherServlet | 3.3 |
| 3 | DispatcherServlet | Looks up `POST /notes` in its route map and finds `NoteController.createNote` | 3.3 |
| 4 | Jackson | Turns the JSON into a `CreateNoteRequest`; an `id` or `createdAt` in the body would be skipped | 3.6 |
| 5 | `@Valid` | Checks `@NotBlank @Size(max = 100)` on `title`; it passes | 3.7 |
| 6 | `NoteController` | Calls `noteService.createNote(request)`, its only call | 3.3, 3.4 |
| 7 | `NoteService` proxy | `@Transactional` starts a database transaction | 3.4 |
| 8 | `NoteService` | Trims the title to `"Weekend plans"`, asks `noteRepository.existsByTitleIgnoreCase(...)`, and gets `false` | 3.4, 3.5 |
| 9 | `NoteService` | Builds `new Note(title, content)`; the entity sets `createdAt` | 3.6 |
| 10 | `NoteRepository` | `save(note)`, a `JpaRepository` method Spring Data wrote: Hibernate runs `insert into note`, and H2 gives the new row id `1` | 3.5 |
| 11 | `NoteService` | Maps the saved entity with `NoteResponse.from(saved)`; the proxy commits | 3.6, 3.4 |
| 12 | `NoteController` | Wraps the `NoteResponse` in a `ResponseEntity` with `201 Created` | 3.3 |
| 13 | Jackson, Tomcat | Write the `NoteResponse` as JSON and send it back to curl | 3.3 |

**Error path 1: bad input stops at the door.**

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "", "content": "Empty title"}'
```

The answer is `HTTP/1.1 400` with the `Validation failed` body and an `errors` list naming `title`. Steps 1 to 4 run as before. At step 5, `@NotBlank` fails, and Spring throws `MethodArgumentNotValidException` before `createNote` is called. The service and the database are never touched. The DispatcherServlet hands the exception to `GlobalExceptionHandler.handleValidation` (lessons 3.7 and 3.8).

**Error path 2: a business rule says no.** Send the happy-path request again. The answer is `HTTP/1.1 409` with the `Duplicate title` body.

- Steps 1 to 8 run as before, but `existsByTitleIgnoreCase` now answers `true`: a note called "Weekend plans" is already saved. (`"WEEKEND PLANS"` would be refused too, since case is ignored.)
- `NoteService` throws `DuplicateNoteTitleException`. The proxy rolls the transaction back, so nothing is saved.
- The exception travels up through `NoteController` untouched (there's no `try/catch`), and `GlobalExceptionHandler.handleDuplicateTitle` answers `409` (lesson 3.8).

**The whole picture:**

```
 STARTUP, once:  DemoApplication + @SpringBootApplication (3.2)
                 scans com.example.demo, creates the beans, and injects
                 each layer into the one above it (Part 2)

 REQUEST                                                          ERRORS
 curl: POST /notes  {"title": "  Weekend plans ", ...}
      |
      v
 Tomcat -> DispatcherServlet -> route map           (3.3)
      |
      v
 WEB       NoteController                           (3.3)
           JSON -> CreateNoteRequest                (3.6)
           @Valid checks the fields                 (3.7) -- blank title? -+
      |                                                                    |
      v                                                                    |
 BUSINESS  NoteService, @Transactional              (3.4)                  |
           trim; existsByTitleIgnoreCase       (3.4, 3.5) -- title taken? -+
           new Note(...)                            (3.6)                  |
      |                                                                    |
      v                                                                    v
 DATA      NoteRepository.save (JpaRepository)      (3.5)   +----------------------------+
      |                                                     | GlobalExceptionHandler     |
      v                                                     | (3.8) @RestControllerAdvice|
 H2 database: insert into note                              | 400 Validation failed      |
      |                                                     | 409 Duplicate title        |
      v                                                     +----------------------------+
 BUSINESS  Note -> NoteResponse                     (3.6)                  |
 WEB       ResponseEntity, 201 Created              (3.3)                  |
      |                                                                    v
      v                                                  curl gets problem+json
 curl gets the note as JSON

 The note classes live in com.example.demo.note, the handler in common (3.9).
```

The arrows on the right are a shortcut. Each exception really travels back up through the layers above it, untouched, until the DispatcherServlet hands it to `GlobalExceptionHandler` (lesson 3.8, section 3.4).

## 4. Notes app example

A production Notes `GET /notes/{id}` takes the same path as `POST /notes`, with one extra rule: the note must exist. The same controller also creates notes with a shorter `201` style.

1. **Front door and DTO.** The DispatcherServlet finds `NoteController.getNote`, and Spring binds `{id}` to a `Long` (lessons 3.3 and 3.6).
2. **Validation.** `@Positive` refuses `GET /notes/-5` before the method runs (lesson 3.7).
3. **One service call.** The controller calls `noteService.getNote(id)`, nothing else (lesson 3.3).
4. **Rules and mapping.** `@Transactional(readOnly = true)` opens a read transaction. The service loads the note, or throws `NoteNotFoundException`. It maps with `NoteResponse.from(note)` while the transaction is still open (lessons 3.4, 3.5 and 3.6).
5. **Back out.** The method returns the `NoteResponse` as `200 OK`. Create uses `@ResponseStatus(HttpStatus.CREATED)` instead of wrapping a `ResponseEntity` (lessons 3.3 and [10.3](../10-common-annotations/03-everyday-annotations-cheat-sheet.md)).

**Where the classes live** (lesson 3.9):

```
com.example.demo
├── DemoApplication                  <- starts and wires everything (3.2)
├── note
│   ├── NoteController               <- web layer (3.3)
│   ├── NoteService                  <- business layer (3.4)
│   ├── NoteRepository               <- data layer (3.5)
│   ├── Note                         <- entity (3.5, 3.6)
│   ├── NoteTitleNormalizer          <- package-private helper (3.9)
│   ├── NoteNotFoundException        <- business exception (3.8)
│   └── dto
│       ├── CreateNoteRequest        <- request DTO with constraints (3.6, 3.7)
│       └── NoteResponse             <- response DTO (3.6)
└── common
    └── GlobalExceptionHandler       <- turns exceptions into errors (3.8)
```

**Web layer: speaks HTTP, calls one service method:**

```java
package com.example.demo.note;

import com.example.demo.note.dto.CreateNoteRequest;
import com.example.demo.note.dto.NoteResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/notes")
class NoteController {               // package-private: only Spring calls it (3.9)

    private final NoteService noteService;

    NoteController(NoteService noteService) {
        this.noteService = noteService;
    }

    @GetMapping("/{id}")
    public NoteResponse getNote(@PathVariable @Positive Long id) {
        return noteService.getNote(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED) // 201: a new note now exists
    public NoteResponse createNote(@Valid @RequestBody CreateNoteRequest request) {
        return noteService.createNote(request);
    }
}
```

**Business layer: rules, transaction, and mapping:**

```java
@Transactional(readOnly = true)
public NoteResponse getNote(Long id) {
    Note note = noteRepository.findById(id)
            .orElseThrow(() -> new NoteNotFoundException(id));
    return NoteResponse.from(note);
}
```

**Data layer: no class to write** (lesson 3.5):

```java
package com.example.demo.note;

import org.springframework.data.jpa.repository.JpaRepository;

public interface NoteRepository extends JpaRepository<Note, Long> {
}
```

`NoteNotFoundException` is written like `DuplicateNoteTitleException` in lesson 3.8, and `GlobalExceptionHandler` is the one from lesson 3.8, plus a 404 mapping. Nothing in this feature has a `try/catch`.

**What the client sees.**

`GET /notes/1` gets `200 OK`:

```json
{
  "id": 1,
  "title": "Groceries",
  "content": "Milk, eggs",
  "createdAt": "2026-12-21T09:40:12Z"
}
```

`POST /notes` with `{}` gets `400`, and the service never runs:

```json
{
  "detail": "The request has invalid fields",
  "status": 400,
  "title": "Validation failed",
  "errors": [
    { "field": "title", "message": "must not be blank" }
  ]
}
```

`GET /notes/99`, a note that doesn't exist, gets `404`:

```json
{
  "detail": "Note 99 was not found",
  "status": 404,
  "title": "Not found"
}
```

A database outage at the load would reach the catch-all handler instead: it logs the full error and answers a generic `500`, with no stack trace (lesson 3.8).

**Which Part 3 lesson does which job:**

| Job | Note app | Lesson |
|---|---|---|
| Bring in Tomcat, Jackson, JPA and the validator | the starters in `pom.xml` | 3.1 |
| Start the app and wire the layers together | `DemoApplication` | 3.2, Part 2 |
| Speak HTTP and call one service method | `NoteController` | 3.3 |
| Apply the rules and own the transaction | `NoteService` | 3.4 |
| Load and save | `NoteRepository` | 3.5 |
| Carry data in and out | `CreateNoteRequest`, `NoteResponse` | 3.6 |
| Reject bad input at the door | `@Valid`, `@NotBlank`, `@Size` | 3.7 |
| Turn any exception into a clean error | `GlobalExceptionHandler` | 3.8 |
| Keep all of one feature's classes together | the `note` package | 3.9 |

## 5. Common beginner mistakes

- **Fat controllers.** A controller that checks for a duplicate title, builds the `Note`, and saves it itself. Other entry points can't reuse those rules, and you can't test them without HTTP. A controller reads input, calls one service method, and returns the result (lesson 3.3).
- **A controller calling a repository directly.** Even for a "simple" read, it skips the service's rules and transaction, and the next rule added to the service won't apply. Always go through the service.
- **Leaking entities.** Returning `Note` from the controller, or accepting it as the request body. Entities stay between the service and the repository; the controller only sees DTOs (lesson 3.6).
- **HTTP leaking down.** A service that takes `HttpServletRequest`, returns `ResponseEntity`, or throws `ResponseStatusException` now depends on the web layer above it. Throw a business exception and let `GlobalExceptionHandler` choose the status.
- **`try/catch` in every controller.** Building error responses by hand in each controller repeats what `GlobalExceptionHandler` already does, and the copies drift apart. Let exceptions travel up.
- **Checking input by hand in the service.** `if (request.title() == null)` in the service repeats what `@Valid` does at the door. Input shape goes on the request DTO; rules that need data go in the service (lesson 3.7).
- **Turning layers back into top-level folders.** Layers are roles, not folders. `controller/`, `service/`, and `repository/` at the top is package by layer, which lesson 3.9 moved away from.

## 6. Interview corner

### Q1. What is layered architecture?
- **What it is:** Designing an app as a stack of layers, each with one job (web, business, data), where each layer only calls the layer directly below it.
- **The goal:** Change, test, and understand each part on its own, and make sure every request passes through the business rules.
- **Notes example:** `NoteController` handles HTTP, `NoteService` holds the rules and the transaction, and `NoteRepository` loads and saves `Note` rows.

### Q2. Why shouldn't a controller call a repository directly?
- **What it is:** Skipping the service layer, which breaks the dependency rule.
- **The goal of avoiding it:** Keep every request going through the business rules and the transaction that live in the service.
- **Notes example:** A controller that saves a new `Note` through `NoteRepository` skips the "the title must be unique" check in `NoteService.createNote`.

### Q3. How do layered architecture and package by feature work together?
- **What it is:** Two ways of slicing the same classes. Features are vertical slices (one package each); layers are the horizontal roles inside every feature.
- **The goal:** Find all of one feature's code in one folder, while every class still has one job and every call still points down.
- **Notes example:** The `note` package holds `NoteController`, `NoteService`, and `NoteRepository`, and the dependency rule applies inside it, as in every other feature.

### Q4. Walk me through what happens when a POST request reaches a Spring Boot API.
- **What it is:** The path from the HTTP request to the database and back: DispatcherServlet, controller, validation, service, repository, response, and the error handler if anything fails.
- **The goal:** Show that you know which part does what, so you can tell where a bug or a new feature belongs.
- **Notes example:** For `POST /notes`, `NoteController` gets a `CreateNoteRequest` checked by `@Valid`. `NoteService` checks the title is free, builds the `Note`, has `NoteRepository` save it, and returns a `NoteResponse` with `201 Created`. A blank title gives `400`, a missing note on `GET /notes/{id}` gives `404`, both from `GlobalExceptionHandler`.

## 7. Quick recap

- Layered architecture splits the app into web (controller), business (service), and data (repository) layers, each with one job.
- The dependency rule: calls only point down, one layer at a time. Never upward, and never skipping the service.
- Separate layers keep the app easy to change, easy to test, and easy to read, and no request can skip the business rules.
- Features are the vertical slices (packages); layers are the horizontal roles inside each feature.
- One request uses all of Part 3: the starters bring in the libraries, the main class wires the layers, the controller receives a request DTO, `@Valid` guards the door, the service applies the rules and maps to an entity, the repository saves it, and `GlobalExceptionHandler` turns any failure into a clean error.
- **Build-along, step 8:** one `POST /notes` goes curl → Tomcat → DispatcherServlet → `NoteController` → `NoteService` → `NoteRepository` → H2 and back as `201`; a blank title stops at `@Valid` (`400`), and a taken title stops in the service (`409`).

## 8. Next up

Part 3 is complete: you can follow a request from the client to the database and back, in an app you built yourself. The feature folders are full of classes now, and many of them repeat the same hand-written code, like the constructor in `NoteService`. [4.1 Lombok](../04-common-libraries/01-lombok.md) starts Part 4 by cutting that repeated code.
