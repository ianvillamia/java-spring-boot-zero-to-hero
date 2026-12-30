# 3.8 Error handling

> Builds on: [3.7 Validation](07-validation.md). The Note app can fail in two ways so far, and both answers are poor: a blank title gets a bare `400` that doesn't say why, and a duplicate title gets a `500`, as if the server had crashed. This lesson turns every failure into one clear, consistent error response.

## 1. What it is

When something goes wrong, the client deserves a straight answer: the right status code, and a body that says what happened. **Error handling** is how a Spring Boot API decides that answer. The usual setup has three parts:

- **Exceptions** that say what went wrong, in business words: `DuplicateNoteTitleException`, `NoteNotFoundException`.
- **One central class** that catches those exceptions on their way out and turns each one into a response. It's usually called `GlobalExceptionHandler`. It is marked `@RestControllerAdvice`, and its methods are marked `@ExceptionHandler`.
- **A standard error body** called `ProblemDetail`. It follows a web standard (RFC 9457, "Problem Details for HTTP APIs") that describes a JSON error shape every client can understand.

```java
@RestControllerAdvice                                       // applies to every controller
public class GlobalExceptionHandler {

    @ExceptionHandler(DuplicateNoteTitleException.class)    // runs when this exception escapes
    public ProblemDetail handleDuplicateTitle(DuplicateNoteTitleException ex) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
        problem.setTitle("Duplicate title");
        return problem;                                     // 409 + a standard JSON error
    }
}
```

An `@ExceptionHandler` method is one that Spring calls when a certain exception escapes from a controller. `@RestControllerAdvice` marks a class whose exception handlers apply to **all** controllers, not just one.

## 2. Why it matters

This is what the Note app sends today for a duplicate title:

```json
{"timestamp":"2026-12-21T09:16:02.511Z","status":500,"error":"Internal Server Error","path":"/notes"}
```

That answer causes real problems:

- **Wrong status code.** A duplicate title is not a server crash. The client can't tell "pick another title" apart from "the server is down".
- **No reason.** Neither this body nor the `400` for a blank title says what's wrong, or which field.
- **Different shapes.** Validation errors, business errors and crashes each come back in a different JSON shape. A front end has to write special code for each.
- **Leaking internals.** A raw stack trace (the list of method calls that led to an error) can reveal class names, library versions and SQL. Attackers love that.
- **Scattered `try/catch`.** Without a central handler, every controller method grows its own `try/catch` block, and they drift apart.

A single `GlobalExceptionHandler` gives every error the same shape, the right status code, and a safe message, from one place.

## 3. How it works

### 3.1 Exceptions that speak the business language

Up to now, `NoteService` has thrown Java's built-in `IllegalArgumentException`. That says "something was wrong with an argument", which could mean anything. An exception named after the problem says exactly what happened, in business words:

```java
public class DuplicateNoteTitleException extends RuntimeException {

    public DuplicateNoteTitleException(String title) {
        super("A note titled '" + title + "' already exists");
    }
}
```

- **It extends `RuntimeException`**, so it needs no `throws` clause, and (as lesson [5.3](../05-data/03-transactions.md) shows) it makes the database transaction roll back.
- **It knows nothing about HTTP.** The service doesn't say "409". It says "this title is taken". Choosing the status code is the web layer's job (lesson [3.3](03-controller-layer.md)).

A production Notes app writes `NoteNotFoundException` and `NoteAlreadyArchivedException` the same way (section 4). `NoteNotFoundException` replaces the `IllegalArgumentException` that `findById(...).orElseThrow(...)` used in lesson 3.5.

### 3.2 Which status code for which problem

| Problem | Status | Example |
|---|---|---|
| Input is malformed (validation failed, broken JSON) | `400 Bad Request` | A blank note title; a negative id |
| Not logged in | `401 Unauthorized` | Handled by Spring Security (lesson [6.2](../06-mid-level/02-spring-security-basics.md)) |
| Logged in, but not allowed | `403 Forbidden` | Also Spring Security |
| The thing doesn't exist | `404 Not Found` | `NoteNotFoundException` |
| The request clashes with data that already exists | `409 Conflict` | `DuplicateNoteTitleException` |
| Input is fine, but the business rules say no | `422 Unprocessable Content` | `NoteAlreadyArchivedException` |
| A bug or an outage on our side | `500 Internal Server Error` | Anything we didn't expect |

The split between 400 and the business statuses follows the split from lesson 3.7: validation (shape of input) versus business rules (is this allowed right now).

`409 Conflict` fits a duplicate title, because the request clashes with a note that already exists. A production Notes app uses `422` for "valid, but the rules say no", like pinning an archived note. Give each status one meaning and use it the same way everywhere.

### 3.3 What a ProblemDetail looks like

`ProblemDetail` is a Spring class that holds the standard fields:

| Field | Meaning |
|---|---|
| `type` | A URI that names the kind of problem. Spring leaves it out until you call `setType(...)`; a missing `type` means `about:blank`, "nothing more specific than the status". |
| `title` | A short, human-readable summary, like `"Duplicate title"`. |
| `status` | The HTTP status code, repeated in the body. |
| `detail` | An explanation of this specific case. |
| `instance` | A URI for this one occurrence, often the request path. Spring leaves it out until you call `setInstance(...)`. |

You can add your own extra fields with `setProperty("name", value)`. When Spring writes the `ProblemDetail` as JSON, those extra fields appear next to the standard ones. The response gets the content type `application/problem+json`, which tells the client "this is a problem-details error".

### 3.4 What happens when an exception is thrown, step by step

Take a second `POST /notes` with the title `Groceries`, which is already taken.

1. **The request reaches the controller.** Validation passes, and the DispatcherServlet calls `NoteController.createNote` (lesson 3.3).
2. **The service throws.** `NoteService.createNote` asks `existsByTitleIgnoreCase("Groceries")`, gets `true`, and throws `DuplicateNoteTitleException`. The transaction rolls back.
3. **The exception travels up.** It leaves the service, leaves the controller, and arrives back in the DispatcherServlet. No code in between catches it.
4. **The DispatcherServlet asks for help.** It has a list of **exception resolvers**: helpers whose job is to turn an exception into a response. It asks them in order.
5. **The `@ExceptionHandler` resolver looks for a matching method.** It first checks the controller class itself, then every `@RestControllerAdvice` class. It finds `handleDuplicateTitle` in `GlobalExceptionHandler`.
6. **The closest match wins.** If there were also a handler for `RuntimeException`, Spring would still pick the `DuplicateNoteTitleException` one, because it matches the exception type most closely.
7. **Your handler runs.** It builds a `ProblemDetail` with status 409 and a clear `detail`.
8. **The response is written.** Jackson (lesson [4.3](../04-common-libraries/03-jackson.md)) turns the `ProblemDetail` into JSON, and the client receives `409` with the error body.

If **no** handler matches, Spring handles its own well-known exceptions with built-in rules, and anything left over goes to Spring Boot's fallback error page at `/error`. That fallback gives the `timestamp`, `status`, `error` and `path` body from section 2. It works, but it looks different from your other errors, which is why section 4 adds a catch-all.

### 3.5 Validation errors in detail

When `@Valid` fails, Spring throws `MethodArgumentNotValidException` (lesson 3.7). It holds a `BindingResult` with two kinds of errors:

- **Field errors**: a problem with one field, like `title` must not be blank. `getFieldErrors()` returns them.
- **Global errors**: a problem with the whole object, like `@PublishedNeedsContent` on `UpdateNoteRequest`. `getGlobalErrors()` returns them.

The handler reads them and adds them to the `ProblemDetail` as an extra `errors` field:

```java
List<Map<String, String>> errors = ex.getBindingResult().getFieldErrors().stream()
        .map(error -> Map.of("field", error.getField(), "message", error.getDefaultMessage()))
        .toList();
problem.setProperty("errors", errors);      // shows up next to type, title, status...
```

The client can then show each message next to the right input box. `CreateNoteRequest` has no class-level rule, so the build-along reads field errors only; a production Notes app reads both (section 4).

### 3.6 The catch-all handler

A handler for `Exception` catches everything else: a bug, a lost database connection, a `NullPointerException`. For these:

- Return `500` with a **generic** message, such as "Something went wrong. Please try again later."
- **Never** put the exception message or stack trace in the response. It might contain SQL or internal details.
- **Do** write the full exception to the log, so the team can find the real cause. (Logging is covered in [6.4](../06-mid-level/04-logging-and-actuator.md).)

Because Spring picks the closest matching handler, the catch-all only runs when no specific handler fits. It also catches Spring MVC's own exceptions, such as broken JSON, so a production Notes app adds a handler for those too (section 4). The build-along leaves the catch-all out to stay small.

### 3.7 Other ways you'll see

- **`@ResponseStatus` on the exception class**, for example `@ResponseStatus(HttpStatus.NOT_FOUND)`. Quick, but it ties a business exception to HTTP and gives you less control over the body.
- **`ResponseStatusException`**: an exception you throw with a status, like `throw new ResponseStatusException(HttpStatus.NOT_FOUND)`. Handy in a controller, but in a service it mixes HTTP into the business layer.
- **`@ExceptionHandler` inside one controller.** It only applies to that controller. Use a `@RestControllerAdvice` class so all controllers behave the same.

### 3.8 Build it, step 6 of 8: clean JSON errors for 400 and 409

**1. Add `DuplicateNoteTitleException.java`:**

```java
package com.example.demo;

public class DuplicateNoteTitleException extends RuntimeException {

    public DuplicateNoteTitleException(String title) {
        super("A note titled '" + title + "' already exists");
    }
}
```

**2. Throw it from `NoteService`.** Only the `throw` line changes. Here is the whole class as it stands now:

```java
package com.example.demo;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NoteService {

    private final NoteRepository noteRepository;

    public NoteService(NoteRepository noteRepository) {
        this.noteRepository = noteRepository;
    }

    @Transactional
    public NoteResponse createNote(CreateNoteRequest request) {
        String title = request.title().trim();
        if (noteRepository.existsByTitleIgnoreCase(title)) {
            throw new DuplicateNoteTitleException(title);                    // was IllegalArgumentException
        }
        Note saved = noteRepository.save(new Note(title, request.content()));
        return NoteResponse.from(saved);
    }
}
```

**3. Add `GlobalExceptionHandler.java`:**

```java
package com.example.demo;

import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(MethodArgumentNotValidException.class)          // from @Valid: 400
    public ProblemDetail handleValidation(MethodArgumentNotValidException ex) {
        List<Map<String, String>> errors = ex.getBindingResult().getFieldErrors().stream()
                .map(error -> Map.of("field", error.getField(), "message", error.getDefaultMessage()))
                .toList();

        ProblemDetail problem = ProblemDetail.forStatusAndDetail(
                HttpStatus.BAD_REQUEST, "The request has invalid fields");
        problem.setTitle("Validation failed");
        problem.setProperty("errors", errors);
        return problem;
    }

    @ExceptionHandler(DuplicateNoteTitleException.class)              // from NoteService: 409
    public ProblemDetail handleDuplicateTitle(DuplicateNoteTitleException ex) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, ex.getMessage());
        problem.setTitle("Duplicate title");
        return problem;
    }
}
```

Restart, create the "Groceries" note (`201`), then send the same request again:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "Milk, eggs, bread"}'
```

```
HTTP/1.1 409
Content-Type: application/problem+json

{
  "detail": "A note titled 'Groceries' already exists",
  "status": 409,
  "title": "Duplicate title"
}
```

Now a blank title:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "   ", "content": "No title"}'
```

```
HTTP/1.1 400
Content-Type: application/problem+json

{
  "detail": "The request has invalid fields",
  "status": 400,
  "title": "Validation failed",
  "errors": [
    { "field": "title", "message": "must not be blank" }
  ]
}
```

The JSON is spread over several lines here to make it easy to read; curl prints it on one line. Jackson writes the standard fields in alphabetical order and your extra `errors` field last. Inside each error, `field` and `message` can come in either order.

- Both errors now have the right status, a reason, and the same shape.
- Neither `NoteController` nor `NoteService` has a `try/catch`. The exceptions travel up on their own, and `GlobalExceptionHandler` picks the status.

## 4. Notes app example

A production Notes handler covers more cases with the same pattern. First, its two extra business exceptions:

```java
package com.example.demo;

public class NoteNotFoundException extends RuntimeException {

    public NoteNotFoundException(Long id) {
        super("Note " + id + " was not found");
    }
}
```

```java
package com.example.demo;

public class NoteAlreadyArchivedException extends RuntimeException {

    public NoteAlreadyArchivedException(Long id) {
        super("Note " + id + " is archived and cannot be pinned");
    }
}
```

Then the production `GlobalExceptionHandler`. Like every other class so far, it sits in `com.example.demo`, so it needs no imports for the exceptions. The catch-all at the end writes to the log with SLF4J, which lesson [6.4](../06-mid-level/04-logging-and-actuator.md) covers:

```java
package com.example.demo;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(NoteNotFoundException.class)
    public ProblemDetail handleNotFound(NoteNotFoundException ex) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, ex.getMessage());
        problem.setTitle("Not found");
        return problem;
    }

    @ExceptionHandler(NoteAlreadyArchivedException.class)
    public ProblemDetail handleArchived(NoteAlreadyArchivedException ex) {
        // 422 Unprocessable Content: the input is valid, but the business rules say no
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatusCode.valueOf(422), ex.getMessage());
        problem.setTitle("Note archived");
        return problem;
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ProblemDetail handleValidation(MethodArgumentNotValidException ex) {
        List<Map<String, String>> errors = new ArrayList<>();

        ex.getBindingResult().getFieldErrors().forEach(error ->
                errors.add(Map.of("field", error.getField(),
                                  "message", error.getDefaultMessage())));

        ex.getBindingResult().getGlobalErrors().forEach(error ->
                errors.add(Map.of("field", error.getObjectName(),
                                  "message", error.getDefaultMessage())));

        ProblemDetail problem = ProblemDetail.forStatusAndDetail(
                HttpStatus.BAD_REQUEST, "The request has invalid fields");
        problem.setTitle("Validation failed");
        problem.setProperty("errors", errors);
        return problem;
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ProblemDetail handleUnreadableJson(HttpMessageNotReadableException ex) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(
                HttpStatus.BAD_REQUEST, "The request body is not valid JSON");
        problem.setTitle("Malformed request");
        return problem;
    }

    @ExceptionHandler(Exception.class)
    public ProblemDetail handleEverythingElse(Exception ex) {
        log.error("Unexpected error", ex);   // full details go to the log only
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(
                HttpStatus.INTERNAL_SERVER_ERROR, "Something went wrong. Please try again later.");
        problem.setTitle("Internal error");
        return problem;
    }
}
```

**What clients now receive.**

`GET /notes/99`:

```json
{
  "detail": "Note 99 was not found",
  "status": 404,
  "title": "Not found"
}
```

`PUT /notes/1` with `{"title": "Groceries", "content": "", "published": true}`:

```json
{
  "detail": "The request has invalid fields",
  "status": 400,
  "title": "Validation failed",
  "errors": [
    { "field": "updateNoteRequest", "message": "published notes must have content" }
  ]
}
```

`POST /notes/1/pin` on an archived note:

```json
{
  "detail": "Note 1 is archived and cannot be pinned",
  "status": 422,
  "title": "Note archived"
}
```

Every error has the same shape. The front end reads `status` and `title` to decide what to show, and `errors` to highlight form fields.

Notice that the controller didn't change at all. `NoteController` still just calls the service. The exceptions travel up on their own, and `GlobalExceptionHandler` turns them into responses.

## 5. Common beginner mistakes

- **Returning `200 OK` with an error message in the body.** Clients and monitoring tools look at the status code. A failed pin must not be a 200.
- **Sending the stack trace or `ex.getMessage()` of unexpected errors to the client.** It can leak SQL, table names, and library versions. Log it, return a generic message.
- **Catching exceptions in every controller.** `try/catch` in each method duplicates logic and drifts. Let exceptions travel to `GlobalExceptionHandler`.
- **Catching an exception inside a `@Transactional` service method and returning normally.** The transaction then commits half the work (lesson [5.3](../05-data/03-transactions.md)). Let it leave the method.
- **Using one status code for everything.** "Invalid input" (400), "not found" (404), "already exists" (409) and "not allowed by the rules" (422) mean different things to the client.
- **Throwing HTTP exceptions from the service.** `ResponseStatusException` in `NoteService` ties business code to the web. Throw `DuplicateNoteTitleException` or `NoteNotFoundException`, and map it in the handler.
- **Forgetting the catch-all in a real app.** Without it, unexpected errors fall back to Spring Boot's default error body, which looks different from all your other errors.

## 6. Interview corner

### Q1. How do you handle exceptions globally in Spring Boot?
- **What it is:** A class marked `@RestControllerAdvice` with methods marked `@ExceptionHandler`. Spring calls the method whose exception type matches most closely whenever an exception escapes a controller.
- **The goal:** One place that turns every exception into a consistent response with the right status code.
- **Notes example:** `GlobalExceptionHandler` maps `NoteNotFoundException` to 404, `NoteAlreadyArchivedException` to 422, validation errors to 400, and anything else to a generic 500.

### Q2. What is ProblemDetail?
- **What it is:** Spring's class for the standard "problem details" error format (RFC 9457), with `type`, `title`, `status`, `detail`, `instance`, and room for extra fields.
- **The goal:** Give every API error the same, well-known JSON shape, so clients can handle errors in one way.
- **Notes example:** A failed pin returns `{"title": "Note archived", "status": 422, "detail": "Note 1 is archived and cannot be pinned", ...}`.

### Q3. What's the difference between 400 and 422?
- **What it is:** 400 means the request itself is malformed. 422 means the request is well-formed, but the server can't process it because of the current state or business rules.
- **The goal:** Tell the client whether to fix the request or accept that the action isn't allowed right now.
- **Notes example:** A blank title is a 400 (validation). Pinning an archived note is a 422 (business rule).

### Q4. Why shouldn't you return exception messages for unexpected errors?
- **What it is:** Unexpected exceptions can carry internal details like SQL, class names, or file paths.
- **The goal:** Don't help attackers. Log the details for the team, and give the client a safe, generic message.
- **Notes example:** A database outage logs the full `DataAccessException` with `log.error`, but the client only sees "Something went wrong. Please try again later." with status 500.

## 7. Quick recap

- Services throw business exceptions (`DuplicateNoteTitleException`, `NoteNotFoundException`, `NoteAlreadyArchivedException`) that know nothing about HTTP.
- A `@RestControllerAdvice` class like `GlobalExceptionHandler` maps them to status codes in one place; the closest `@ExceptionHandler` match wins.
- `ProblemDetail` gives every error the same standard JSON shape, with room for extra fields like `errors`.
- 400 for malformed input, 404 for missing things, 409 for a clash with existing data, 422 for business-rule refusals, 500 for everything unexpected.
- Log unexpected errors in full, but never send stack traces to the client.
- **Build-along, step 6:** `NoteService` throws `DuplicateNoteTitleException`, and `GlobalExceptionHandler` answers `409` for it and `400` with an `errors` list for validation.

## 8. Next up

The Note app now has eight files of its own, all in one folder next to `DemoApplication`, and a team app would have dozens. [3.9 Package structure by feature](09-package-structure-by-feature.md) sorts them into folders, so each class is easy to find and the error handler sits apart from the note code.
