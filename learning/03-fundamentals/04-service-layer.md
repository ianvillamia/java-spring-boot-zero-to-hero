# 3.4 Service layer

> Builds on: [3.3 Controller layer](03-controller-layer.md) and [2.3 Dependency injection](../02-spring-core/03-dependency-injection.md). `NoteController` answers `POST /notes`, but it doesn't decide anything: it echoes back whatever it gets. This lesson gives the decisions a home, the service, and shows how Spring hands that service to the controller.

## 1. What it is

Send a title like `"   Groceries   "` today, and `NoteController` echoes the spaces right back. A real Notes app has to make decisions like that: tidy the title, refuse a title that's already taken, refuse to pin an archived note. Those decisions are the app's **business rules**, and they need a home.

The **service** is that home: a class that holds the business rules. Here is the Note app's service, with its first rule, "a title never starts or ends with spaces":

```java
@Service                                         // a bean that holds business rules
public class NoteService {

    @Transactional                               // one business action = one database transaction
    public Note createNote(Note note) {
        note.setTitle(note.getTitle().trim());   // the rule: "  Groceries " -> "Groceries"
        return note;
    }
}
```

The service is the **business layer**, the middle of the three layers. The controller now passes each request on to it:

```
curl  ->  NoteController  ->  NoteService
          web (3.3)           business (3.4, this lesson)
```

Lesson 3.5 adds the third layer underneath, the one that talks to the database. Once it's there, a service method usually does five things:

1. **Load** what it needs from the database.
2. **Check the rules**, and stop with a clear exception if one is broken.
3. **Change** the data.
4. **Save** the result, with every change inside one database transaction (`@Transactional`).
5. **Return** a result to the caller.

Today `createNote` only changes the title and returns the note. Lesson 3.5 adds the loading, checking and saving.

## 2. Why it matters

Why not trim the title inside the controller? It's one line. Because rules multiply, and the controller isn't the only way in:

- **One home for the rules.** Notes come through `NoteController` today. Later, an import job or a message from another system may create them too. If they all call `NoteService`, they all get the same rules, with no copies to keep in sync.
- **All or nothing.** Soon, creating a note will take several steps: check the title, then save the note. The service runs them as one database transaction, so if any step fails, nothing is half-saved.
- **Easy to test.** The service has no HTTP in it. A plain unit test can check "the title is trimmed" or "a duplicate title is refused" without starting a web server (Part 9).

## 3. How it works

### 3.1 How the service gets into the controller

You never write `new NoteService()`. Spring creates the service during `SpringApplication.run` and hands it to the controller:

1. **Scanning finds it.** `@Service` is a kind of `@Component`, so component scanning (lesson 3.2) registers `NoteService` as a bean.
2. **Spring reads the constructors.** `NoteController`'s constructor asks for a `NoteService`.
3. **Spring creates the beans in dependency order.** First `NoteService`, then `NoteController`, with the service passed into its constructor. This is **constructor injection** (lesson 2.3).
4. **Spring wraps the service in a proxy.** `NoteService` has a `@Transactional` method, so the controller actually receives a **proxy**: a stand-in object that starts a transaction, calls the real method, then commits or rolls back. Lesson 6.1 shows how proxies work.

```java
private final NoteService noteService;               // set once, never changed

public NoteController(NoteService noteService) {     // Spring calls this with the NoteService bean
    this.noteService = noteService;
}
```

A class with one constructor needs no annotation: Spring uses that constructor. By the time a request arrives, the `noteService` field already holds a ready service, and the controller just calls `noteService.createNote(note)`.

### 3.2 `@Component`, `@Service` and `@Repository`

You met these three in lesson 2.2. All of them mark a class for component scanning, so Spring makes it a bean. `@Service` and `@Repository` are `@Component` with a role name:

| Annotation | Use it for | Extra behavior |
|---|---|---|
| `@Component` | A general helper with no special role, like a class that counts the words in a note | None |
| `@Service` | A class that holds business rules, like `NoteService` | None; it tells readers "the rules live here" |
| `@Repository` | A class that talks to the database | Spring translates database exceptions into its own `DataAccessException` family (lesson 3.5) |

Swapping `@Service` for `@Component` changes nothing at runtime. Use `@Service` anyway: the name tells the next reader what the class is for.

### 3.3 What the service decides: rules and steps

Here is `createNote` as it might look if the controller did everything itself. It keeps notes in a list field, `notes`, and refuses a duplicate title:

```java
@PostMapping
public ResponseEntity<Note> createNote(@RequestBody Note note) {
    if (note.getTitle() == null) {                                 // input check
        return ResponseEntity.badRequest().build();
    }
    String title = note.getTitle().trim();                         // business rule
    boolean taken = notes.stream()
            .anyMatch(n -> n.getTitle().equalsIgnoreCase(title)); // business rule
    if (taken) {
        return ResponseEntity.status(HttpStatus.CONFLICT).build();
    }
    note.setTitle(title);                                          // the steps, in order:
    notes.add(note);                                               // change, store,
    return ResponseEntity.status(HttpStatus.CREATED).body(note);   // answer
}
```

It works, for this one endpoint. But an import job that also creates notes can't reuse any of it, and testing "no duplicate titles" now needs a real HTTP request. Look closer, and three different kinds of work are tangled together:

| Kind of work | The question it answers | Note app examples | Where it goes |
|---|---|---|---|
| **Input check** | "Did the client send something usable?" You can tell from the request alone | The title is there; it's at most 100 characters | At the door. Lesson 3.7 lets Spring do it for you |
| **Business rule** | "Is this allowed, and what should happen?" Often needs the saved notes | Spaces around a title are removed; no two notes share a title; an archived note can't be pinned | `NoteService` |
| **Coordinating the steps** | "What happens, and in what order?" | Tidy the title, check it's free, save, return the note | One `NoteService` method per action |

Move the rules and the steps into the service, and the controller shrinks back to its three jobs: read the input, make one call, return the result.

```java
@PostMapping
public ResponseEntity<Note> createNote(@RequestBody Note note) {
    Note created = noteService.createNote(note);                   // every decision lives in here
    return ResponseEntity.status(HttpStatus.CREATED).body(created);
}
```

Developers have a name for that third kind of work, running the steps of one business action in the right order: **orchestration**. The service is the orchestrator. It decides and coordinates, but it doesn't speak HTTP, and it doesn't write SQL.

### 3.4 `@Transactional`: one business action, one transaction

A **database transaction** is a group of database changes that are saved together or undone together: all of them, or none. `@Transactional` on a method tells Spring three things:

- Start a transaction before the method runs.
- **Commit** it (make the changes permanent) when the method returns.
- **Roll it back** (undo every change) if the method throws a runtime exception.

Here is what will happen on `noteService.createNote(note)` once lesson 3.5 adds the database:

1. The controller calls the proxy. The proxy **starts a transaction**.
2. The real method checks the title and saves the note.
3. The method returns. The proxy **commits**, and the note is saved for good.
4. If anything had thrown a runtime exception, the proxy would **roll back** instead, and nothing would be saved.

Today `createNote` doesn't touch a database, so the transaction has nothing to do yet. It goes on now because `createNote` is one whole business action. From lesson 3.5, the duplicate check and the save run inside it.

**Why on the service, and not somewhere else?**

| Put it on | What goes wrong |
|---|---|
| The controller | Only web requests get a transaction. A scheduled job or a message handler that calls the service directly gets none. |
| Each database call | Each call commits on its own. If saving the note fails after a related row was saved, you keep half an action. |
| **The service method** | Nothing: it covers exactly one business action, from every entry point. |

`@Transactional(readOnly = true)` marks a method that only reads, like `getNote` in section 4. It tells Spring and Hibernate that no changes are expected, which lets them skip some work. Lesson 5.3 covers transactions in depth.

### 3.5 Throwing meaningful exceptions

What should `createNote` do when a rule is broken, say, the title is already taken? Three answers come to mind, and only one holds up:

| What the service does | What goes wrong |
|---|---|
| Returns `null` | Every caller must remember to check for `null`. Forget once, and the controller answers `201` with an empty body, so the client thinks it worked. |
| Returns an HTTP `409 Conflict` | The service now speaks HTTP. An import job has no HTTP response to send, so it can't reuse the method. |
| **Throws an exception** | Nothing. The method stops right there, and no caller can ignore it by accident. |

```java
if (taken) {
    throw new IllegalArgumentException("A note titled '" + title + "' already exists");
}
```

- **Say what went wrong, in plain words.** The message names the problem, "this title is taken", not a status code. Lesson 3.8 picks the HTTP status for each problem, in one place.
- **Use a runtime exception.** `IllegalArgumentException` extends `RuntimeException`. Spring rolls back the transaction on runtime exceptions, so a broken rule also undoes any change made so far.

For now, the Note app uses Java's built-in `IllegalArgumentException`. An exception named after the business problem itself is what developers call a **domain exception**; lesson 3.8 writes the Note app's own.

### 3.6 Leave data access to the next layer

The service decides **what** to store and **when**. It shouldn't care **how**: no SQL, no database connections. Lesson 3.5 adds a separate class for that work, and the service simply asks it to save a note.

### 3.7 Build it, step 2 of 8: NoteService and constructor injection

**Add `NoteService.java`:**

```java
package com.example.demo;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NoteService {

    @Transactional
    public Note createNote(Note note) {
        note.setTitle(note.getTitle().trim());   // business rule: no spaces around a title
        return note;
    }
}
```

**Change `NoteController.java`** so it asks for the service in its constructor and hands the work over:

```java
package com.example.demo;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/notes")
public class NoteController {

    private final NoteService noteService;

    public NoteController(NoteService noteService) {
        this.noteService = noteService;
    }

    @PostMapping
    public ResponseEntity<Note> createNote(@RequestBody Note note) {
        Note created = noteService.createNote(note);        // the one service call
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }
}
```

Restart the app (Ctrl+C, then run it again), and send a title with spaces around it:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "   Groceries   ", "content": "Milk, eggs, bread"}'
```

```
HTTP/1.1 201
Content-Type: application/json

{"content":"Milk, eggs, bread","title":"Groceries"}
```

The spaces are gone, so the request went through the controller, into the service, and back.

- The controller decides nothing now. It reads the body, makes one service call, and picks the status.
- Leave the title out, with the body `{"content": "x"}`, and `trim()` throws a `NullPointerException`, so you get a `500`. Lesson 3.7 stops that at the door.

## 4. Notes app example

A production `NoteService` follows the same pattern, with a few more actions: it finds a note by title, refuses a duplicate title, and pins a note. It keeps notes in a plain list until lesson 3.5 gives it a database.

```java
package com.example.demo;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NoteService {

    private final List<Note> notes = new ArrayList<>();      // stands in for the database until 3.5

    @Transactional(readOnly = true)
    public Note getNote(String title) {
        return notes.stream()
                .filter(note -> note.getTitle().equalsIgnoreCase(title))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("No note titled '" + title + "'"));
    }

    @Transactional
    public Note createNote(Note note) {
        String title = note.getTitle().trim();
        boolean taken = notes.stream()
                .anyMatch(existing -> existing.getTitle().equalsIgnoreCase(title));
        if (taken) {
            throw new IllegalArgumentException("A note titled '" + title + "' already exists");
        }
        note.setTitle(title);
        notes.add(note);
        return note;
    }

    @Transactional
    public Note pinNote(Note note) {
        note.pin(Instant.now());                              // Note itself refuses an archived note
        return note;
    }
}
```

The `Note` class guards its own pin rule, and the service calls it:

```java
public void pin(Instant pinnedAt) {
    if (archived) {
        throw new IllegalStateException("archived notes cannot be pinned");
    }
    this.pinnedAt = pinnedAt;
}
```

`Note` has no `setPinnedAt`, so no code can pin a note without going through this check.

Points to notice:

- **No HTTP anywhere.** The methods take a `Note` or a title, return a `Note`, and throw ordinary exceptions.
- **A transaction around every action.** The read gets `@Transactional(readOnly = true)`; the actions that change something get `@Transactional`. A list has nothing to commit, but each method already marks where one business action starts and ends.
- **No database yet.** The list lives inside the service and empties on every restart. Lesson 3.5 replaces it with a real database.

**What happens in each case:**

| Call | Result |
|---|---|
| `getNote("Groceries")` | The matching note from the list |
| `getNote("Missing")` | `IllegalArgumentException`: no note has that title |
| `createNote` with a new title | The title is trimmed and the note is added |
| `createNote` with a taken title | `IllegalArgumentException` |
| `pinNote` on an active note | `pinnedAt` is set |
| `pinNote` on an archived note | `Note.pin` throws `IllegalStateException` |

## 5. Common beginner mistakes

- **HTTP types in the service.** A method that takes `HttpServletRequest` or returns `ResponseEntity` can't be reused by a scheduled job, and can't be tested without web objects.
- **`@Transactional` on the controller, or on each database call.** Put it on the service method that does the whole business action.
- **Creating the service with `new`.** `new NoteService()` in the controller gives an object without Spring's proxy, so `@Transactional` does nothing. Ask for it in the constructor and let Spring inject it.
- **Calling a `@Transactional` method from the same class.** A call like `this.pinNote(...)` inside `NoteService` skips the proxy, so no new transaction starts. Lesson 6.1 explains why.
- **Catching the exception and carrying on.** Catching `IllegalStateException` inside a `@Transactional` method and returning normally commits whatever changed before it. Let it travel up.
- **A service that only passes calls along.** If every method is a one-liner that hands the work somewhere else, the decisions ended up in the wrong place, usually the controller.

## 6. Interview corner

### Q1. What belongs in the service layer?
- **What it is:** The business rules, and the orchestration of each business action: load, check, change, save, return.
- **The goal:** One place for the rules that every entry point shares, with no HTTP and no SQL in it.
- **Notes example:** `NoteService.pinNote` lets `Note.pin` refuse an archived note, and returns the same `Note`.

### Q2. Why does @Transactional belong on the service method?
- **What it is:** `@Transactional` makes every database change in a method commit together, or roll back together.
- **The goal:** The service method is exactly one business action, and it's what every entry point calls. On the controller, other entry points would get no transaction; on each database call, half an action could be saved.
- **Notes example:** On `NoteService.createNote`, the duplicate-title check and adding the note run together.

### Q3. What is the difference between @Component, @Service and @Repository?
- **What it is:** All three mark a class for component scanning. `@Service` and `@Repository` are special forms of `@Component`.
- **The goal:** Show each class's role. `@Repository` also turns on translation of database exceptions into Spring's `DataAccessException` family.
- **Notes example:** `NoteService` is a `@Service`. A small helper that counts a note's words would be a plain `@Component`, and a hand-written class that talks to the database would be a `@Repository`.

### Q4. Why should a service throw an exception instead of returning a 404?
- **What it is:** An exception that names the business problem (a domain exception). A status code is an HTTP detail.
- **The goal:** Keep the service free of HTTP so any entry point can use it, roll back the transaction, and let one error handler choose the status.
- **Notes example:** `NoteService.getNote("Missing")` throws `IllegalArgumentException`. Lesson 3.8 gives "not found" an exception class of its own and maps it to `404`.

## 7. Quick recap

- The service holds the business rules and coordinates each action (orchestration): load, check, change, save, return.
- `@Service` is a `@Component` with a role name. Scanning registers it, and Spring injects it into the controller's constructor, wrapped in a proxy because of `@Transactional`.
- `@Transactional` belongs on the service method: one business action, one transaction, from every entry point.
- Input checks (is the title there? is it short enough?) look only at the request; lesson 3.7 hands them to Spring. Rules that need saved notes or the note's state (is the title free? is the note archived?) go in the service and in `Note`.
- A broken rule throws an exception that names the problem, never an HTTP status. For now that's `IllegalArgumentException`; lesson 3.8 adds the Note app's own.
- The service never writes SQL; lesson 3.5 gives it a separate class for the database work.
- **Build-along, step 2:** `NoteService.createNote` trims the title inside a `@Transactional` method, and `NoteController` gets the service through its constructor.

## 8. Next up

`NoteService` makes decisions now, but it forgets every note the moment the app stops, and it can't check whether a title is taken. [3.5 Repository layer](05-repository-layer.md) gives it a database, through a class that Spring Data writes for you.
