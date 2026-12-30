# 3.6 DTOs vs entities

> Builds on: [3.5 Repository layer](05-repository-layer.md) and [3.4 Service layer](04-service-layer.md). `POST /notes` now saves to H2, but the `Note` entity does two jobs: it's the request body, and it's the response. This lesson shows why that's risky, and gives each job its own small class.

## 1. What it is

Right now, whatever JSON a client sends is copied straight into a `Note`, the same class that gets saved to the database. The fix is to keep two different kinds of data class:

- An **entity** is a class that represents a row in a database table. `Note` is an entity: each `Note` object matches one row in the `note` table. Its job is to store data and protect the rules about that data.
- A **DTO** (Data Transfer Object) is a simple class whose only job is to carry data between your app and the outside world. A **request DTO** carries data in; a **response DTO** carries data out.

```java
public record CreateNoteRequest(String title, String content) { }   // what a client may send

public record NoteResponse(Long id, String title, String content,   // what a client gets back
                           Instant createdAt) { }
```

In short:

- **Entity** = the shape of your database.
- **DTO** = the shape of your API.

They often look alike at first, but they have different jobs and change for different reasons, so they live in separate classes.

## 2. Why it matters

Today `POST /notes` takes the `Note` entity in and sends it straight out. It works, but it opens five kinds of trouble:

1. **Clients can set fields only the server should set.** Jackson fills every field it has a setter for. A client can send `"id": 1` and overwrite note 1, or send `"createdAt"` and backdate a note. This is **over-posting**, also called **mass assignment**. The same hole lets a client send `"archived": true` on create.
2. **You leak data you didn't mean to share.** The entity holds every column. Add an internal field later, like the `version` used for locking (lesson 8.3) or a moderation flag, and it shows up in the JSON the moment you add it.
3. **Your API is glued to your database.** Rename `content` to `body` in the entity, and the JSON key changes too, so every client breaks. With a DTO, the API stays the same, and only the mapping code changes.
4. **Endless JSON and lazy-loading errors.** A `Note` can point to its `Tag`s, and each tag lists its notes. Writing a `Note` as JSON follows `tags`, then `tag.notes`, then each note's `tags` again, without end. `tags` is also loaded **lazily** (only when first used), which fails once the database session has closed (lesson 5.4).
5. **Different actions need different shapes.** Creating a note needs a title and content. Showing one also needs the id and the creation time. One class can't fit both well.

DTOs fix all five. You choose exactly which fields go in and which come out.

## 3. How it works

### 3.1 The flow with DTOs

Data comes in as a request DTO and goes out as a response DTO. Entities stay inside the app.

```
curl JSON --> CreateNoteRequest --> NoteService --> Note (entity) --> NoteRepository --> H2
                                         |
curl JSON <-- NoteResponse      <--------+  (the service maps the entity to a DTO)
```

Step by step, for `POST /notes`:

1. The client sends `{"title": "Groceries", "content": "Milk"}`.
2. Jackson (the JSON library, lesson 4.3) turns the JSON into a `CreateNoteRequest`. The record has no `id` or `createdAt`, so if a client sends them, Jackson skips them: Spring Boot sets it to ignore unknown fields. Over-posting is impossible.
3. The controller passes the request to `NoteService.createNote`.
4. The service creates a new `Note` entity. The entity sets `createdAt`, and the database sets the id. The client controls neither.
5. The service turns the saved `Note` into a `NoteResponse` and returns it.
6. Jackson writes the `NoteResponse` as JSON. Only the fields in that record are sent.

### 3.2 Java records: the natural fit for DTOs

A **record** is a special kind of Java class (added in Java 16) made for holding data. You list the fields once, and Java writes the rest for you.

```java
public record NoteResponse(Long id, String title, String content, Instant createdAt) {
}
```

From that one line, Java generates:

- `private final` fields for each component,
- a constructor that takes all of them,
- accessor methods named after the fields: `id()`, `title()`, `createdAt()` (no `get` prefix),
- `equals`, `hashCode` and `toString` based on all fields.

Records are **immutable**: their values can't change after creation. That's what you want for a DTO, a snapshot of data at one moment. Jackson can read and write records without extra setup.

Records don't fit JPA entities. JPA needs a no-argument constructor, and it changes fields after loading (for example, when a note is pinned). So: **records for DTOs, normal classes for entities.**

### 3.3 Mapping: copying data between entity and DTO

**Mapping** means copying values from one object to another. For now you do it by hand, with a **static factory method** on the record: a `static` method that creates and returns an object, used instead of calling the constructor directly.

```java
public static NoteResponse from(Note note) {          // entity -> response DTO
    return new NoteResponse(note.getId(), note.getTitle(),
                            note.getContent(), note.getCreatedAt());
}
```

The other direction, request to entity, is a constructor call in the service:

```java
Note note = new Note(title, request.content());       // request DTO -> entity; Note sets createdAt
```

In a production Notes app, mapping also **flattens** data: `NoteResponse` carries tag names as plain text instead of whole `Tag` objects, which also ends the endless loop (section 4). Hand-written mapping is fine for a few classes; lesson 4.2 replaces it with MapStruct, which generates the copy code.

### 3.4 Where mapping happens

Map inside the **service**, while the database transaction is still open. That way the controller only ever sees DTOs.

In a production Notes app, `NoteResponse.from(note)` reads `note.getTags()`, a lazy field. If the controller did the mapping, that read would run after the transaction closed, and fail (or run an extra query, depending on settings). Mapping inside the service avoids it.

### 3.5 Build it, step 4 of 8: CreateNoteRequest in, NoteResponse out

**First, see the problem.** Restart the app and create one note with the curl from step 3; it gets id 1. Then send a body that also carries an `id` and a `createdAt`:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"id": 1, "title": "Overwritten", "content": "Gone", "createdAt": "2000-01-01T00:00:00Z"}'
```

```
HTTP/1.1 201
Content-Type: application/json

{"content":"Gone","createdAt":"2000-01-01T00:00:00Z","id":1,"title":"Overwritten"}
```

Look at the id: still `1`. No note was created. Jackson put the client's id into the entity, `save` saw an id and treated the note as an existing one, and **note 1 was overwritten**, with a date the client made up. The console shows an `update note` line instead of an `insert`.

**Now fix it**, in four files.

**1. Add `CreateNoteRequest.java`**, the only fields a client may send:

```java
package com.example.demo;

public record CreateNoteRequest(String title, String content) {
}
```

**2. Add `NoteResponse.java`**, what a client gets back, with its mapping method:

```java
package com.example.demo;

import java.time.Instant;

public record NoteResponse(Long id, String title, String content, Instant createdAt) {

    public static NoteResponse from(Note note) {
        return new NoteResponse(note.getId(), note.getTitle(), note.getContent(), note.getCreatedAt());
    }
}
```

**3. Lock down `Note.java`.** No setters, so nothing outside can change the id or the date. A constructor sets the values instead:

```java
package com.example.demo;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import java.time.Instant;

@Entity
public class Note {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String title;
    private String content;
    private Instant createdAt;

    protected Note() {
        // for JPA, which creates the object first and then fills it from the row
    }

    public Note(String title, String content) {
        this.title = title;
        this.content = content;
        this.createdAt = Instant.now();      // the server decides, not the client
    }

    public Long getId() { return id; }
    public String getTitle() { return title; }
    public String getContent() { return content; }
    public Instant getCreatedAt() { return createdAt; }
}
```

**4. Map in `NoteService`, and use the DTOs in `NoteController`.** In `NoteService`, replace `createNote` (the rest of the class stays the same):

```java
@Transactional
public NoteResponse createNote(CreateNoteRequest request) {
    String title = request.title().trim();
    if (noteRepository.existsByTitleIgnoreCase(title)) {
        throw new IllegalArgumentException("A note titled '" + title + "' already exists");
    }
    Note saved = noteRepository.save(new Note(title, request.content()));   // request -> entity
    return NoteResponse.from(saved);                                         // entity -> response
}
```

In `NoteController`, replace `createNote`:

```java
@PostMapping
public ResponseEntity<NoteResponse> createNote(@RequestBody CreateNoteRequest request) {
    NoteResponse created = noteService.createNote(request);
    return ResponseEntity.status(HttpStatus.CREATED).body(created);
}
```

Restart, create note 1 again, and send the same over-posting request:

```
HTTP/1.1 201
Content-Type: application/json

{"id":2,"title":"Overwritten","content":"Gone","createdAt":"2026-12-21T09:20:11.482913Z"}
```

A new note, id 2, created just now. `CreateNoteRequest` has no `id` or `createdAt`, so Jackson skipped them, and note 1 is untouched. The controller never sees the entity again: it takes a `CreateNoteRequest` and returns a `NoteResponse`.

## 4. Notes app example

A production Notes app has the same split, with one extra twist: its response DTO flattens the note's tags into plain names.

**The entity** (shortened; [5.2](../05-data/02-jpa-hibernate-entities-relationships.md) shows how JPA links a note to its tags):

```java
@Entity
public class Note {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String title;
    private String content;
    private List<Tag> tags;          // the note's tags; lesson 5.2 adds the JPA annotation that links them
    private boolean archived;
    private Instant createdAt;

    protected Note() { }

    public Note(String title, String content, Instant createdAt) {
        this.title = title;
        this.content = content;
        this.archived = false;
        this.createdAt = createdAt;
    }

    // pin(...) and getters as in lesson 3.5
}
```

**The DTOs**, still in `com.example.demo` like everything else:

```java
package com.example.demo;

public record CreateNoteRequest(String title, String content) {
}
```

```java
package com.example.demo;

import java.time.Instant;
import java.util.List;

public record NoteResponse(Long id,
                           String title,
                           String content,
                           List<String> tagNames,
                           Instant createdAt) {

    public static NoteResponse from(Note note) {
        return new NoteResponse(
                note.getId(),
                note.getTitle(),
                note.getContent(),
                note.getTags().stream().map(Tag::getName).toList(),
                note.getCreatedAt());
    }
}
```

```java
package com.example.demo;

public record UpdateNoteRequest(String title, String content, boolean published) {
}
```

Notice `tagNames`. The entity holds whole `Tag` objects; the DTO holds just their names. The client gets what it needs, without the whole web of tags and notes, and without the endless loop.

`CreateNoteRequest` and `UpdateNoteRequest` are two records because they already differ: only an update can set `published`. Kept apart, each can change on its own.

**The service uses them:**

```java
@Transactional
public NoteResponse createNote(CreateNoteRequest request) {
    String title = request.title().trim();
    if (noteRepository.existsByTitleIgnoreCase(title)) {
        throw new IllegalArgumentException("A note titled '" + title + "' already exists");
    }
    Note saved = noteRepository.save(new Note(title, request.content(), Instant.now()));
    return NoteResponse.from(saved);
}
```

A client can't send an `id`, `archived` flag, or `createdAt`: `CreateNoteRequest` has none of them, and the `Note` constructor sets them.

**What the client sees:**

```json
{
  "id": 1,
  "title": "Groceries",
  "content": "Milk, eggs",
  "tagNames": ["home"],
  "createdAt": "2026-12-21T09:20:11Z"
}
```

No `archived` flag, no `tags` objects, no internal fields. Add an internal field to `Note` later, and this JSON doesn't change.

**The same idea on a second feature:**

| Feature | Entity | Request DTO | Response DTO |
|---|---|---|---|
| Notes | `Note` | `CreateNoteRequest(title, content)`, `UpdateNoteRequest(...)` | `NoteResponse(...)` |
| Tags | `Tag` | `CreateTagRequest(name)` | `TagResponse(id, name)` |

## 5. Common beginner mistakes

- **Returning entities from controllers.** It works in a demo, then leaks fields, causes endless JSON loops through `tags` and `notes`, or fails with lazy-loading errors.
- **Accepting entities as request bodies.** This opens the door to over-posting. A client can set `id`, `createdAt`, or `archived`. Always accept a request DTO with only the fields a client may set.
- **Setters for fields only the server controls.** A public `setId` or `setCreatedAt` on an entity invites code (and Jackson) to change them. Set them in a constructor, or let the database set them.
- **One giant DTO for everything.** A single `NoteDto` used for create, update and response ends up with fields that are sometimes required, sometimes ignored. Make small, purpose-built records like `CreateNoteRequest` and `NoteResponse`.
- **Mapping outside the transaction.** Mapping in the controller can touch lazy fields after the database session is closed. Map in the service.
- **Putting business logic in DTOs.** A DTO only carries data. A small static `from` method for mapping is fine; duplicate checks and pin rules are not.
- **Using records for JPA entities.** Records are immutable and have no no-argument constructor, so JPA can't use them as entities.

## 6. Interview corner

### Q1. What is a DTO and why use one?
- **What it is:** A simple object that only carries data between layers or across the network.
- **The goal:** Control exactly what goes in and out of the API, and keep the API separate from the database structure.
- **Notes example:** `NoteResponse` exposes `tagNames` and `title` but not internal fields. If the `note` table changes, the JSON that clients rely on stays the same.

### Q2. Why shouldn't you expose JPA entities in a REST API?
- **What it is:** Returning or accepting `@Entity` classes directly in controllers.
- **The goal of avoiding it:** Prevent data leaks, mass assignment, lazy-loading errors and endless loops in JSON, and stop the API from changing every time the database does.
- **Notes example:** If `Note` were the request body for creating a note, a client could send `"archived": true`. With `CreateNoteRequest(title, content)`, there is no archived field to abuse.

### Q3. Why are records a good fit for DTOs but not for entities?
- **What it is:** Records are immutable data classes with generated constructor, accessors, `equals`, `hashCode` and `toString`.
- **The goal:** Short, safe data carriers for DTOs. JPA entities need a no-argument constructor and changeable fields, which records don't have.
- **Notes example:** `CreateNoteRequest(String title, String content)` is one line and can't be changed after creation. `Note` stays a normal class because `pinnedAt` must change when a note is pinned.

### Q4. Where should mapping between entity and DTO happen?
- **What it is:** The code that copies values from an entity into a DTO, and back.
- **The goal:** Do it while the database transaction is open, so lazy fields can still be read, and keep controllers free of entity details.
- **Notes example:** `NoteService.getNote` calls `NoteResponse.from(note)` inside its `@Transactional` method, so reading `note.getTags()` works.

## 7. Quick recap

- Entity = shape of the database; DTO = shape of the API.
- Never accept or return entities in controllers: it leaks data, enables over-posting (mass assignment), and causes lazy-loading and loop problems.
- Use Java records for DTOs: short, immutable, and supported by Jackson.
- Map entities to DTOs inside the service, for now with `NoteResponse.from(note)`.
- Lesson 4.2 replaces hand-written mapping with MapStruct.
- **Build-along, step 4:** `POST /notes` takes a `CreateNoteRequest` and returns a `NoteResponse`; `Note` has no setters, so a client can no longer overwrite a note or backdate it.

## 8. Next up

DTOs control which fields come in, but not what's in them. A client can still send a blank title or a 5 MB note. [3.7 Validation](07-validation.md) shows how to reject bad values before they reach the service.
