# 3.7 Validation

> Builds on: [3.6 DTOs vs entities](06-dtos-vs-entities.md). `CreateNoteRequest` decides which fields a client may send, but not what's in them. Send `{}` today and `request.title().trim()` throws a `NullPointerException`, so the client gets a confusing `500`. This lesson checks the values themselves, and stops bad ones at the door.

## 1. What it is

A blank title shouldn't get anywhere near `NoteService`. **Validation** means checking input before you use it, and in Spring Boot it takes two small steps. First, put rule annotations on the fields of a request DTO:

```java
public record CreateNoteRequest(
        @NotBlank @Size(max = 100) String title,    // required, at most 100 characters
        @Size(max = 2000) String content) {         // optional, at most 2000 characters
}
```

Then ask Spring to check them, with `@Valid` on the controller parameter:

```java
@PostMapping
public ResponseEntity<NoteResponse> createNote(@Valid @RequestBody CreateNoteRequest request) { ... }
```

If the JSON says `"title": "   "`, Spring refuses the request with `400 Bad Request` before your controller method even runs.

A few names you'll see:

- A **constraint** is one rule about a value, written as an annotation, such as `@NotBlank` ("must contain real text") or `@Positive` ("must be greater than zero").
- **Jakarta Validation** (also called Bean Validation) is the Java standard that defines these annotations and how checking works. Its annotations live in the `jakarta.validation.constraints` package.
- **Hibernate Validator** is the library that actually does the checking: the engine behind the annotations.

The validation starter, `spring-boot-starter-validation`, brings the engine in. The web starter does not include it. Without it, the annotations compile but nothing checks them. The Note app has it already: it's the **Validation** dependency from step 1.

## 2. Why it matters

Input comes from the outside world, and the outside world makes mistakes (and sometimes attacks on purpose). Without validation:

- A note with no title crashes the service with a `NullPointerException`, and the client gets a confusing `500 Internal Server Error`.
- A 5 MB "title" goes straight into the database.
- A published note with empty content would go live as a blank page.
- Pinning with a negative id makes no sense, but the code would still look it up.

You could write `if` checks at the top of every service method. But then the same checks spread everywhere, they're easy to forget, and they mix "is the input well-formed?" with "is this allowed by the rules?".

Validation annotations put the input rules right on the DTO, in one place, readable at a glance. Spring checks them automatically at the edge of the app, so bad data never reaches the service.

## 3. How it works

### 3.1 The common constraint annotations

| Annotation | Meaning | Example use |
|---|---|---|
| `@NotNull` | Value must be present (not `null`) | a note id on update |
| `@NotBlank` | Text must not be `null`, empty or only spaces | a note's `title`; a tag's `name` |
| `@NotEmpty` | Text or collection must not be `null` or empty | lists |
| `@Size(min, max)` | Length of text or size of a collection | a note's `title` (at most 100) and `content` (at most 2000) |
| `@Positive` | Number must be greater than 0 | `GET /notes/{id}` |
| `@PositiveOrZero` | Number must be 0 or more | a page index |
| `@Email` | Text must look like an email address | `email` |
| `@Min` / `@Max` | Number limits | page sizes |
| `@Pattern(regexp)` | Text must match a regular expression | a tag slug |

**Important:** most constraints treat `null` as valid. `@Size(max = 2000)` on a missing `content` passes, which is exactly what makes `content` optional. `@Positive` on a `null` amount passes too. Each annotation checks one thing, and "must be present" is its own rule. So you combine them: `@NotBlank @Size(max = 100)`, `@NotNull @Positive`.

### 3.2 What happens behind the scenes, step by step

Take `POST /notes` with the body `{"title": "   ", "content": "No title"}`.

1. **The DispatcherServlet picks the method.** It finds `NoteController.createNote` (lesson 3.3).
2. **Spring builds the arguments.** For the `@RequestBody` parameter, Jackson turns the JSON into a `CreateNoteRequest` with `title = "   "`.
3. **Spring sees `@Valid`.** The annotation on the parameter means "check this object before using it".
4. **Spring calls the validator.** Spring Boot has set up a validator bean that wraps Hibernate Validator. Spring passes it the `CreateNoteRequest`.
5. **Hibernate Validator reads the annotations.** It finds `@NotBlank` and `@Size` on `title`. `@Size` passes: 3 characters. `@NotBlank` fails: there are only spaces.
6. **Errors are collected, not thrown one by one.** Every failed rule becomes an error entry with the field name, the rejected value and a message such as `"must not be blank"`. All fields are checked, so the client can learn about every problem at once.
7. **Spring throws `MethodArgumentNotValidException`.** It holds all the errors in an object called the `BindingResult`.
8. **Your controller method never runs.** No service call, no database access.
9. **Spring turns the exception into `400 Bad Request`.** By default Spring Boot sends a generic error body. Lesson 3.8 replaces it with a clear body that lists each field error.

The key idea: validation happens while Spring is preparing the arguments, before your code is called. Your controller and service can trust that the request is well-formed.

### 3.3 Validating path variables and query parameters

`@Valid` works on objects like request bodies. For a simple value such as a path variable, put the constraint directly on the parameter:

```java
@GetMapping("/{id}")
public NoteResponse getNote(@PathVariable @Positive Long id) {
    return noteService.getNote(id);
}
```

Since Spring Framework 6.1, Spring MVC checks constraints on controller method parameters by itself. This is called **method validation**: checking the parameters of a method call, not the fields of one object. If `GET /notes/-5` arrives, Spring throws a `HandlerMethodValidationException`, which becomes `400 Bad Request`.

You'll also see the older way in many projects: `@Validated` (a Spring annotation) on the controller class. It wraps the class in a proxy (a stand-in object that checks parameters before calling the real method) and throws `ConstraintViolationException` on failure. On controllers, the built-in method validation now does this job.

`@Validated` is still useful on other beans: a service whose method parameters you want checked, or a `@ConfigurationProperties` class like `NotesProperties`, so the app refuses to start with a missing `notes.max-title-length`.

### 3.4 Nested objects need @Valid too

If a request DTO contains another object, the validator doesn't look inside it unless you mark the field with `@Valid`. This is called **cascading** validation: the check flows down into the nested object.

```java
public record NoteWithReminderRequest(@NotBlank String title,
                                      @Valid @NotNull ReminderRequest reminder) { }

public record ReminderRequest(@NotNull @Positive Integer daysFromNow) { }
```

Without `@Valid` on `reminder`, only `@NotNull` is checked, and the `@Positive` rule inside `ReminderRequest` is ignored.

### 3.5 Custom validators

The built-in annotations check one field at a time. Some rules need two fields together: a published note must have content. No built-in annotation does that, so a production Notes app writes a **custom constraint**: its own annotation plus a class that does the check. Section 4 has the code.

1. **The annotation** goes on the class you want to check. It names the checking class with `@Constraint(validatedBy = ...)`. It must have three attributes: `message` (the error text), `groups` and `payload` (advanced options; the defaults are fine).
2. **The validator class** implements `ConstraintValidator<A, T>`, where `A` is your annotation and `T` is the type it checks. Its `isValid` method returns `true` if the value is fine, `false` if not.

When Hibernate Validator finds `@PublishedNeedsContent` on `UpdateNoteRequest`, it creates a `PublishedNeedsContentValidator`, calls `isValid` with the whole `UpdateNoteRequest`, and records an error if it returns `false`. In a Spring app, Spring creates the validator instances, so a custom validator can ask for other beans in its constructor.

Because `@PublishedNeedsContent` sits on the class, not on one field, its error is a **global error** (about the whole object) instead of a **field error** (about one field). Lesson 3.8 shows how to include both kinds in the error response.

### 3.6 Validation vs business rules

Not every rule belongs in a validation annotation. A useful test:

- **Validation** answers: "Is this input well-formed on its own?" You can tell just by looking at the request. Title present? At most 100 characters? Id positive? Published notes have content?
- **Business rules** answer: "Is this action allowed right now?" You need the database or the current state to tell. Is the title "Groceries" already taken? Does note 1 exist? Is it archived?

`@NotBlank` can spot a blank title from the request alone. Whether "Groceries" is taken depends on what's stored, so that check stays in `NoteService`. In the same way, "can't pin an archived note" lives in `Note.pin`, not in an annotation on the request.

Keeping this split matters:

- Validation runs early and cheaply, with no database calls.
- Business rules stay in the service and entity, where they also protect other entry points (scheduled jobs, message consumers) that never pass through the controller.
- The client gets different status codes: `400 Bad Request` for malformed input, and `409`, `422` or `404` for business problems (lesson 3.8).

### 3.7 Build it, step 5 of 8: reject a blank title with 400

**1. Add the rules to `CreateNoteRequest.java`:**

```java
package com.example.demo;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateNoteRequest(
        @NotBlank @Size(max = 100) String title,
        @Size(max = 2000) String content) {
}
```

**2. Turn the check on in `NoteController.java`** with `@Valid` on the parameter, plus its import:

```java
import jakarta.validation.Valid;
```

```java
@PostMapping
public ResponseEntity<NoteResponse> createNote(@Valid @RequestBody CreateNoteRequest request) {
    NoteResponse created = noteService.createNote(request);
    return ResponseEntity.status(HttpStatus.CREATED).body(created);
}
```

Nothing else changes. Restart and send a title that is only spaces:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "   ", "content": "No title"}'
```

```
HTTP/1.1 400
Content-Type: application/json

{"timestamp":"2026-12-21T09:25:40.107Z","status":400,"error":"Bad Request","path":"/notes"}
```

- The request was refused at the door. The console shows no `select` or `insert`, because the service never ran.
- `{}` and a 101-character title get `400` too. Before this step, `{}` crashed the service with a `500`.
- The body doesn't say *which* field is wrong. Spring logs it, in a `WARN` line that mentions `MethodArgumentNotValidException` and `title`, but the client can't see the log. Lesson 3.8 puts the reason in the response.

## 4. Notes app example

A production Notes app validates every request DTO, and adds one custom constraint for published notes. Every class here still sits in `com.example.demo`.

**The starter**, which the Note app already has from step 1 (no version needed; Spring Boot manages it):

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-validation</artifactId>
</dependency>
```

**Constraints on the request DTOs, plus method validation on the id:**

```java
package com.example.demo;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateNoteRequest(
        @NotBlank @Size(max = 100) String title,
        @Size(max = 2000) String content) {
}
```

```java
@GetMapping("/{id}")
public NoteResponse getNote(@PathVariable @Positive Long id) {
    return noteService.getNote(id);
}
```

**The custom constraint for updates:** a published note must have content.

```java
package com.example.demo;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

@Target(ElementType.TYPE)               // goes on a class or record
@Retention(RetentionPolicy.RUNTIME)     // must be readable while the app runs
@Constraint(validatedBy = PublishedNeedsContentValidator.class)
public @interface PublishedNeedsContent {

    String message() default "published notes must have content";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}
```

```java
package com.example.demo;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

public class PublishedNeedsContentValidator
        implements ConstraintValidator<PublishedNeedsContent, UpdateNoteRequest> {

    @Override
    public boolean isValid(UpdateNoteRequest request, ConstraintValidatorContext context) {
        if (request == null || !request.published()) {
            return true; // drafts may have empty content
        }
        return request.content() != null && !request.content().isBlank();
    }
}
```

Notice the validator returns `true` for drafts. It follows the same idea as the built-in constraints: each rule checks one thing. A missing title is `@NotBlank`'s job, so the client never gets two confusing errors for one problem.

**The update request with all its rules:**

```java
package com.example.demo;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@PublishedNeedsContent
public record UpdateNoteRequest(
        @NotBlank @Size(max = 100) String title,
        @Size(max = 2000) String content,
        boolean published) {
}
```

**Turning validation on in the controller with `@Valid`:**

```java
@PutMapping("/{id}")
public NoteResponse updateNote(@PathVariable @Positive Long id,
                               @Valid @RequestBody UpdateNoteRequest request) {
    return noteService.updateNote(id, request);
}
```

**What each request now gets:**

| Request | Result |
|---|---|
| `PUT /notes/1` with `{"title": "Groceries", "content": "Milk", "published": true}` | Passes validation, reaches `NoteService` |
| `GET /notes/-5` | `400`: id must be greater than 0 |
| `PUT /notes/1` with `{"title": "Groceries", "content": "", "published": true}` | `400`: published notes must have content |
| `PUT /notes/1` with `{"content": "Milk", "published": false}` | `400`: title must not be blank |
| Valid input, but title `"Groceries"` is already taken | Passes validation; `NoteService` refuses it (a business rule, so it needs the saved notes) |
| `POST /notes/1/pin`, but note 1 is archived | Passes validation; `Note.pin` refuses it (a business rule, so it needs the note's state) |

## 5. Common beginner mistakes

- **Forgetting `@Valid`.** The annotations on `CreateNoteRequest` do nothing until the controller parameter says `@Valid`. The request goes straight through.
- **Forgetting the starter.** Without `spring-boot-starter-validation`, there is no engine. Everything compiles, nothing is checked.
- **Using only `@Size` or `@Positive` and expecting it to catch a missing value.** `null` passes both. Use `@NotBlank @Size(max = 100)` and `@NotNull @Positive`.
- **`@NotNull` or `@NotEmpty` where you mean `@NotBlank`.** A title of `"   "` passes both. `@NotBlank` is the one that rejects text made only of spaces.
- **Putting business rules in validators.** A custom validator that queries the database ("is this title taken?", "is this note archived?") mixes the two kinds of rules, runs before the transaction, and doesn't protect other entry points. Keep those checks in the service and entity.
- **Validating only in the controller and trusting everything below.** Validation protects the edge. The entity should still protect itself (no public `setPinnedAt`, checks in `pin`).
- **Forgetting `@Valid` on nested objects.** Without it, the nested object's rules are skipped.
- **Throwing exceptions from `isValid`.** A validator should return `false`, not throw. Throwing turns a simple "400" into a confusing error.

## 6. Interview corner

### Q1. How does request validation work in Spring Boot?
- **What it is:** Constraint annotations on DTO fields, checked by Hibernate Validator when a controller parameter is marked `@Valid`.
- **The goal:** Reject malformed input at the edge of the app, before any business code or database access runs.
- **Notes example:** `CreateNoteRequest(@NotBlank @Size(max = 100) String title)` with `@Valid @RequestBody` turns a blank title into a `400 Bad Request`, and `NoteService.createNote` is never called.

### Q2. What is the difference between @Valid and @Validated?
- **What it is:** `@Valid` is the Jakarta standard annotation that triggers validation of an object (and cascades into nested objects). `@Validated` is Spring's annotation; on a class it turns on method validation through a proxy, and it also supports validation groups.
- **The goal:** `@Valid` for request bodies and nested fields; `@Validated` for checking method parameters on beans like services or `@ConfigurationProperties` classes.
- **Notes example:** `@Valid @RequestBody UpdateNoteRequest` checks the update body. `@Validated` on `NotesProperties` stops the app from starting if `notes.max-title-length` is missing.

### Q3. How do you write a custom validator?
- **What it is:** A custom annotation marked `@Constraint(validatedBy = ...)` plus a class implementing `ConstraintValidator`.
- **The goal:** Check rules the built-in annotations can't express, such as rules involving several fields.
- **Notes example:** `@PublishedNeedsContent` on `UpdateNoteRequest`, checked by `PublishedNeedsContentValidator`, refuses a published note with empty content.

### Q4. Should "this title is already taken" be a validation annotation?
- **What it is:** A business rule that depends on data stored in the database, not on the request alone.
- **The goal:** Keep input checks (shape of data) separate from business rules (is this allowed right now), so each runs at the right time and protects every entry point.
- **Notes example:** `CreateNoteRequest` only checks that the title is present and short enough. `NoteService` looks up the stored titles and refuses a taken one.

## 7. Quick recap

- Add `spring-boot-starter-validation`, put constraints on DTO fields, and mark controller parameters with `@Valid`.
- Validation runs while Spring prepares the arguments; on failure it throws `MethodArgumentNotValidException` and returns 400 without calling your method.
- Most constraints let `null` pass, so combine them: `@NotBlank @Size(max = 100)`, `@NotNull @Positive`, `@NotBlank @Email`.
- Custom constraints like `@PublishedNeedsContent` handle rules that involve several fields.
- Validation checks the shape of input; business rules like "the title is taken" or "the note is archived" stay in the service and entity.
- **Build-along, step 5:** `CreateNoteRequest` has `@NotBlank @Size(max = 100)` on `title`, and `@Valid` turns a blank title into a `400` before the service runs.

## 8. Next up

The Note app now has two errors, and both look poor: a bare `400` that doesn't name the field, and a `500` for a duplicate title. [3.8 Error handling](08-error-handling.md) turns every exception, from validation or from the service, into one clear, consistent error response.
