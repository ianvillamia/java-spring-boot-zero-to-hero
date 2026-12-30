# 5.3 Transactions

> Builds on: [5.2 JPA and Hibernate basics, entities and relationships](02-jpa-hibernate-entities-relationships.md). Every note now lives in a notebook. This lesson adds a way to drop several notes into a notebook at once, watches that request fail halfway through, and finds out why half of it was saved anyway.

## 1. What it is

Some actions write more than one row. Adding three notes to a notebook is three `INSERT`s. A **database transaction** groups them, so the database treats them as one piece of work:

- **Commit**: "keep every change in this group". They become permanent together.
- **Rollback**: "throw every change in this group away", as if none of them happened.

In lesson 5.1 you did this by hand in the H2 shell, with `BEGIN`, then `COMMIT` or `ROLLBACK`. You've already been writing the Spring way to ask for one:

```java
@Transactional                 // every write in this method: kept together, or undone together
public NotebookResponse addNotes(Long notebookId, List<String> titles) {
    // ...
}
```

Lesson 3.4 put `@Transactional` on `createNote` and said "one business action, one transaction". This lesson shows what that buys you, by leaving it off first.

## 2. Why it matters

- **Without a transaction, a failure halfway leaves half the work saved.** The client gets an error and thinks nothing happened, but the database changed anyway.
- **Retrying makes it worse.** The half that was saved gets in the way of the second attempt, as section 3.2 shows.
- **With a transaction, a failure leaves the data exactly as it was before the request.** The client can fix the problem and simply send the request again.

## 3. How it works

### 3.1 A new endpoint: add several notes at once

Quick capture: send a list of titles, and each one becomes a note in the notebook. Here's the service method, written the way it often is the first time, **without** `@Transactional`:

```java
public NotebookResponse addNotes(Long notebookId, List<String> titles) {
    Notebook notebook = notebookRepository.findById(notebookId)
            .orElseThrow(() -> new NotebookNotFoundException(notebookId));
    for (String title : titles) {
        if (noteRepository.existsByTitleIgnoreCase(title)) {
            throw new DuplicateNoteTitleException(title);      // 409, as in lesson 3.8
        }
        noteRepository.save(new Note(title, null, notebook));   // the content comes later
    }
    return NotebookResponse.from(notebook);
}
```

`NotebookService` now needs `NoteRepository` too, in its constructor. The controller method takes the titles as a JSON array:

```java
@PostMapping("/{id}/notes")
public ResponseEntity<NotebookResponse> addNotes(@PathVariable Long id, @RequestBody List<String> titles) {
    return ResponseEntity.status(HttpStatus.CREATED).body(notebookService.addNotes(id, titles));
}
```

### 3.2 Break it: a 409 that still saved two notes

The database is in memory, so every restart is empty. Create "Personal" and its "Groceries" note again with the two curls from lesson 5.2. Then make a "Trip" notebook (it gets id 2) and add three notes to it. The last title is already taken:

```bash
curl -i -X POST http://localhost:8080/notebooks \
  -H "Content-Type: application/json" \
  -d '{"name": "Trip"}'

curl -i -X POST http://localhost:8080/notebooks/2/notes \
  -H "Content-Type: application/json" \
  -d '["Flights", "Hotel", "Groceries"]'
```

```
HTTP/1.1 409
Content-Type: application/problem+json

{"detail":"A note titled 'Groceries' already exists","status":409,"title":"Duplicate title"}
```

A clean `409`. So nothing was added? Look:

```bash
curl http://localhost:8080/notebooks
```

```
[{"id":1,"name":"Personal","noteTitles":["Groceries"]},{"id":2,"name":"Trip","noteTitles":["Flights","Hotel"]}]
```

"Flights" and "Hotel" are saved, even though the request failed. Drop "Groceries" and try again, the obvious fix:

```bash
curl -i -X POST http://localhost:8080/notebooks/2/notes \
  -H "Content-Type: application/json" \
  -d '["Flights", "Hotel"]'
```

```
HTTP/1.1 409
Content-Type: application/problem+json

{"detail":"A note titled 'Flights' already exists","status":409,"title":"Duplicate title"}
```

Now the first attempt's leftovers block the second. The console from the first attempt shows how it happened:

```
Hibernate: select n1_0.id,n1_0.name from notebook n1_0 where n1_0.id=?
Hibernate: select n1_0.id from note n1_0 where upper(n1_0.title)=upper(?) fetch first ? rows only
Hibernate: insert into note (content,created_at,notebook_id,title,id) values (?,?,?,?,default)
Hibernate: select n1_0.id from note n1_0 where upper(n1_0.title)=upper(?) fetch first ? rows only
Hibernate: insert into note (content,created_at,notebook_id,title,id) values (?,?,?,?,default)
Hibernate: select n1_0.id from note n1_0 where upper(n1_0.title)=upper(?) fetch first ? rows only
```

Two inserts went through, then the third title check found "Groceries" and the method threw.

### 3.3 Why: each save() kept its own row the moment it ran

Nothing grouped the writes. Spring Data gives every repository method, like `save`, its own tiny transaction. Each `save` commits as it returns, so "Flights" was permanent before "Hotel" was even checked.

When the third title failed, the exception stopped the loop and became a `409`. But it can't reach back in time. The first two transactions had already committed, so their rows stayed.

What you wanted is one transaction around the **whole** method: all three notes, or none.

### 3.4 Fix it: one transaction around the whole method

Add one annotation:

```java
@Transactional
public NotebookResponse addNotes(Long notebookId, List<String> titles) {
```

Restart, create "Personal", "Groceries" and "Trip" again, and send the same three titles:

```
HTTP/1.1 409
Content-Type: application/problem+json

{"detail":"A note titled 'Groceries' already exists","status":409,"title":"Duplicate title"}
```

```bash
curl http://localhost:8080/notebooks
```

```
[{"id":1,"name":"Personal","noteTitles":["Groceries"]},{"id":2,"name":"Trip","noteTitles":[]}]
```

"Trip" is empty. The console still shows both `insert into note` lines: Hibernate really sent them. Then the exception left the method, and the whole transaction rolled back, inserts included. Send `["Flights", "Hotel"]` now and it just works:

```
HTTP/1.1 201
Content-Type: application/json

{"id":2,"name":"Trip","noteTitles":["Flights","Hotel"]}
```

### 3.5 What @Transactional did behind the scenes

Spring doesn't hand `NotebookController` your `NotebookService` itself. Because of `@Transactional`, it hands over a **proxy**: a stand-in object wrapped around yours (lesson 3.4 mentioned it). Every call passes through the stand-in first:

1. The controller calls `addNotes(...)`. The call lands on the proxy.
2. The proxy starts a transaction and takes a database connection for it.
3. It calls your real `addNotes`. Every repository call inside joins that same transaction, so `save` no longer commits on its own.
4. Your method returns: the proxy **commits**. All the inserts become permanent.
5. Or a `RuntimeException` leaves your method: the proxy **rolls back**, then lets the exception carry on up to `GlobalExceptionHandler`.

Lesson [6.1](../06-mid-level/01-aop-and-proxies.md) shows how such a stand-in is built.

### 3.6 Break it again: catch the exception, keep half the work

A common "improvement": catch the duplicate inside the method, log it, and carry on, so the client never sees an error. (`log` is an SLF4J logger; lesson [6.4](../06-mid-level/04-logging-and-actuator.md) covers logging.)

```java
@Transactional
public NotebookResponse addNotes(Long notebookId, List<String> titles) {
    Notebook notebook = notebookRepository.findById(notebookId)
            .orElseThrow(() -> new NotebookNotFoundException(notebookId));
    try {
        for (String title : titles) {
            // ... the same check and save as before ...
        }
    } catch (DuplicateNoteTitleException ex) {
        log.warn("Could not add every note: {}", ex.getMessage());   // swallowed here
    }
    return NotebookResponse.from(notebook);
}
```

Send `["Flights", "Hotel", "Groceries"]` to a fresh "Trip" again:

```
HTTP/1.1 201
Content-Type: application/json

{"id":2,"name":"Trip","noteTitles":["Flights","Hotel"]}
```

```
WARN 48419 --- [demo] [nio-8080-exec-6] com.example.demo.note.NotebookService    : Could not add every note: A note titled 'Groceries' already exists
```

Half the work is saved again, this time with a `201` that says all went well. The annotation is still there, but the proxy only rolls back when an exception **leaves** your method. Here the method caught it and returned normally, so the proxy committed.

The fix is to delete the `try`/`catch` and let the exception travel up, as lesson 3.8 taught.

### 3.7 Which exceptions roll back

| What happens in the method | Result |
|---|---|
| A `RuntimeException` leaves it, like `DuplicateNoteTitleException` | Rollback |
| An `Error` leaves it, like running out of memory | Rollback |
| A **checked** exception leaves it, like `IOException` | **Commit**, surprisingly |
| An exception is caught inside and the method returns | Commit |

A checked exception is one the compiler makes you declare with `throws`. Spring treats it as an expected outcome, not a failure, so it commits. To roll back on those too, say so: `@Transactional(rollbackFor = Exception.class)`.

That's one more reason the course's business exceptions extend `RuntimeException` (lesson 3.8). They roll back with no extra settings.

### 3.8 Rename a notebook without calling save()

Now a change to a row that already exists. Give `Notebook` a method that changes its name, and a service method that uses it:

```java
public void rename(String name) {          // in Notebook
    this.name = name;
}

@Transactional                             // in NotebookService
public NotebookResponse renameNotebook(Long id, String name) {
    Notebook notebook = notebookRepository.findById(id)
            .orElseThrow(() -> new NotebookNotFoundException(id));
    notebook.rename(name.trim());          // just change the object: no save() call
    return NotebookResponse.from(notebook);
}
```

`PUT /notebooks/{id}` calls it with a small `RenameNotebookRequest(@NotBlank @Size(max = 100) String name)` (section 4). Rename "Trip":

```bash
curl -i -X PUT http://localhost:8080/notebooks/2 \
  -H "Content-Type: application/json" \
  -d '{"name": "Travel"}'
```

```
HTTP/1.1 200
Content-Type: application/json

{"id":2,"name":"Travel","noteTitles":["Flights","Hotel"]}
```

```
Hibernate: select n1_0.id,n1_0.name from notebook n1_0 where n1_0.id=?
Hibernate: select n1_0.notebook_id,n1_0.id,n1_0.content,n1_0.created_at,n1_0.title from note n1_0 where n1_0.notebook_id=?
Hibernate: update notebook set name=? where id=?
```

Nobody called `save()`, yet the last line is an `UPDATE`, sent just as the method finished.

### 3.9 Why the UPDATE appeared on its own

When the transaction starts, Hibernate opens a **persistence context**: a working memory for that one transaction. Every entity loaded in the transaction is kept there, together with a copy of the values it had when it was loaded.

Just before the commit, Hibernate compares each entity in that memory with its copy. `name` was "Trip" and is now "Travel", so it writes the `UPDATE` for you. This check is called **dirty checking**: "dirty" means "changed since it was loaded".

Now take `@Transactional` off `renameNotebook`. Restart, set up "Personal" and "Trip" with their notes again, and rename "Trip" once more. The response still says "Travel", because the Java object changed. Then ask for the list:

```bash
curl http://localhost:8080/notebooks
```

```
[{"id":1,"name":"Personal","noteTitles":["Groceries"]},{"id":2,"name":"Trip","noteTitles":["Flights","Hotel"]}]
```

Still "Trip", and the console has no `update` line. Without a transaction there's no commit, so nothing ever compares the object with its copy, and the change is lost. Put the annotation back.

- **Changed a loaded entity?** Inside a transaction, dirty checking saves it. No `save()` needed.
- **Created a new one with `new`?** Hibernate doesn't know it exists yet. Call `save()`, as `addNotes` does.

### 3.10 What a transaction promises

Databases describe these promises with four letters, **ACID**:

| Letter | Plain meaning | In the Notes app |
|---|---|---|
| **A**tomicity | All or nothing | Three new notes in "Trip", or none |
| **C**onsistency | The table rules hold before and after | No note is ever saved without its `notebook_id` |
| **I**solation | Others don't see your half-done work | Another request never sees "Flights" before the rollback |
| **D**urability | Once committed, it survives a crash | A committed rename stays, even after a power cut |

### 3.11 One transactional method calling another

What if `addNotes` called another bean's `@Transactional` method? That's decided by **propagation**:

- **`REQUIRED`** (the default) joins the transaction that's already running. It's still one transaction, so everything commits or rolls back together. Almost every method wants this.
- **`REQUIRES_NEW`** pauses the running transaction and starts a separate one that commits on its own. It fits something that must stay even when the main work rolls back.

Say a "new notebook with starter notes" action should keep the notebook even if one of its notes is refused. Create the notebook in a **different** bean, in its own transaction:

```java
@Service
public class NotebookCreator {                      // a different bean from NotebookService

    private final NotebookRepository notebookRepository;

    public NotebookCreator(NotebookRepository notebookRepository) {
        this.notebookRepository = notebookRepository;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)   // commits on its own
    public Notebook create(String name) {
        return notebookRepository.save(new Notebook(name));
    }
}
```

A `@Transactional` method that calls `notebookCreator.create("Trip")` and then adds "Flights", "Hotel" and a taken "Groceries" ends with "Trip" saved and empty: its own transaction had already committed, and only the notes rolled back. With the default `REQUIRED`, "Trip" would have rolled back with them.

### 3.12 Where @Transactional goes

- **On public service methods.** The service holds one business action, so that's where "all or nothing" belongs. Not on controllers.
- **On methods called from another bean.** A call like `this.addNotes(...)` inside `NotebookService` skips the proxy, so no transaction starts. The same goes for `private` methods.
- **`readOnly = true` for methods that only read**, like `listNotebooks`. Hibernate can skip the dirty check at the end, and readers know the method changes nothing.
- **Keep transactions short.** A transaction holds a database connection until it ends. Don't wait on slow outside services inside one.

## 4. Notes app example

`NotebookService` after this lesson. Both methods that write are transactional, and the one that only reads is read-only:

```java
package com.example.demo.note;

import com.example.demo.note.dto.CreateNotebookRequest;
import com.example.demo.note.dto.NotebookResponse;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NotebookService {

    private final NotebookRepository notebookRepository;
    private final NoteRepository noteRepository;

    public NotebookService(NotebookRepository notebookRepository, NoteRepository noteRepository) {
        this.notebookRepository = notebookRepository;
        this.noteRepository = noteRepository;
    }

    @Transactional
    public NotebookResponse createNotebook(CreateNotebookRequest request) {
        Notebook saved = notebookRepository.save(new Notebook(request.name().trim()));
        return NotebookResponse.from(saved);
    }

    @Transactional(readOnly = true)
    public List<NotebookResponse> listNotebooks() {
        return notebookRepository.findAll().stream().map(NotebookResponse::from).toList();
    }

    @Transactional                                     // all the new notes, or none
    public NotebookResponse addNotes(Long notebookId, List<String> titles) {
        Notebook notebook = notebookRepository.findById(notebookId)
                .orElseThrow(() -> new NotebookNotFoundException(notebookId));
        for (String title : titles) {
            if (noteRepository.existsByTitleIgnoreCase(title)) {
                throw new DuplicateNoteTitleException(title);   // leaves the method: rollback
            }
            noteRepository.save(new Note(title, null, notebook));
        }
        return NotebookResponse.from(notebook);
    }

    @Transactional                                     // dirty checking writes the UPDATE
    public NotebookResponse renameNotebook(Long id, String name) {
        Notebook notebook = notebookRepository.findById(id)
                .orElseThrow(() -> new NotebookNotFoundException(id));
        notebook.rename(name.trim());
        return NotebookResponse.from(notebook);
    }
}
```

**`NotebookController`** gains two endpoints:

```java
@PostMapping("/{id}/notes")
public ResponseEntity<NotebookResponse> addNotes(@PathVariable Long id, @RequestBody List<String> titles) {
    return ResponseEntity.status(HttpStatus.CREATED).body(notebookService.addNotes(id, titles));
}

@PutMapping("/{id}")
public NotebookResponse renameNotebook(@PathVariable Long id, @Valid @RequestBody RenameNotebookRequest request) {
    return notebookService.renameNotebook(id, request.name());
}
```

**`RenameNotebookRequest`**, in `note/dto`:

```java
public record RenameNotebookRequest(@NotBlank @Size(max = 100) String name) {
}
```

**`Notebook`** gains `rename`, the only way to change a name, so no class-wide setter is needed:

```java
public void rename(String name) {
    this.name = name;
}
```

**Every failure, and what's left in the database:**

| Request | What happens | Rows saved |
|---|---|---|
| Three new titles | Three inserts, then commit | 3 notes |
| Third title is taken | Two inserts, then `DuplicateNoteTitleException` leaves the method: rollback, `409` | None |
| Notebook 99 | `NotebookNotFoundException` before any insert: rollback, `404` | None |
| Rename "Trip" to "Travel" | One `UPDATE` from dirty checking at commit, `200` | The new name |

## 5. Common beginner mistakes

- **Leaving `@Transactional` off a method that writes more than once.** Each `save` commits on its own, and a failure halfway leaves half the rows, as section 3.2 showed.
- **Catching the exception inside the transactional method.** The proxy never sees it and commits whatever was written before the failure.
- **Throwing a checked exception and expecting a rollback.** By default Spring commits. Use runtime exceptions, or `rollbackFor`.
- **Calling a `@Transactional` method from the same class.** `this.renameNotebook(...)` skips the proxy, so no transaction starts there. Lesson 6.1 explains why.
- **Putting `@Transactional` on a `private` method.** The proxy can't see it, so it's silently ignored.
- **Calling `save()` after every change "to be safe".** It does no harm, but it hides how dirty checking works. Changing a loaded entity inside a transaction is enough.
- **Changing an entity outside a transaction and expecting an `UPDATE`.** Without a transaction nothing compares it with its copy, and the change is lost.
- **Expecting `@Transactional` to stop two requests changing the same row at the same moment.** It doesn't. That needs locking, which Part 8 covers.

## 6. Interview corner

### Q1. What does @Transactional do behind the scenes?
- **What it is:** Spring wraps the bean in a proxy. The proxy starts a transaction, calls your method, then commits if it returns or rolls back if a runtime exception leaves it.
- **The goal:** Make a group of database changes all or nothing, without writing begin, commit and rollback code yourself.
- **Notes example:** `NotebookService.addNotes` inserts several notes. If the third title is taken, the proxy rolls back the first two as well.

### Q2. When does Spring roll back, and when doesn't it?
- **What it is:** By default it rolls back on unchecked exceptions (`RuntimeException`) and `Error`, and commits on checked exceptions. An exception caught inside the method never rolls back.
- **The goal:** Unexpected failures undo the work, and the rule stays predictable.
- **Notes example:** `DuplicateNoteTitleException` extends `RuntimeException`, so a taken title undoes the whole batch. Catching it inside `addNotes` committed half the batch instead.

### Q3. What is dirty checking?
- **What it is:** Hibernate keeps a copy of each entity's values when it loads it. Before the commit, it compares the entity with that copy and writes an `UPDATE` for every change.
- **The goal:** You change plain Java objects, and the database follows, with no `save()` call for each change.
- **Notes example:** `renameNotebook` calls `notebook.rename("Travel")` and returns. The `update notebook set name=?` is sent at commit.

### Q4. What is the difference between REQUIRED and REQUIRES_NEW?
- **What it is:** `REQUIRED`, the default, joins the transaction already running, or starts one. `REQUIRES_NEW` pauses it and runs in a separate transaction that commits on its own.
- **The goal:** Usually one shared transaction is right. Sometimes a record must be kept even when the main work rolls back.
- **Notes example:** `NotebookCreator.create` uses `REQUIRES_NEW`, so a new "Trip" notebook stays even when its starter notes roll back. With `REQUIRED`, the rollback would remove "Trip" along with the notes.

## 7. Quick recap

- A transaction makes several writes all or nothing: commit keeps them, rollback throws them away.
- Without `@Transactional`, each repository call commits on its own, so a failure halfway leaves half the rows.
- `@Transactional` works through a proxy: it commits when the method returns, and rolls back when a runtime exception leaves it. A caught exception, or a checked one, commits.
- Inside a transaction, dirty checking turns changes to loaded entities into `UPDATE`s at commit. New entities still need `save()`.
- Put `@Transactional` on public service methods called from other beans, `readOnly = true` on reads, and keep transactions short.

## 8. Next up

Every `NotebookResponse` reads `notebook.getNotes()`, and each read showed up as its own `SELECT` in the console. Next, [5.4 The N+1 problem, lazy vs eager loading](04-n-plus-one-lazy-eager.md) adds a few more notebooks to `GET /notebooks` and counts how many queries one request really sends.
