# 3.5 Repository layer

> Builds on: [3.4 Service layer](04-service-layer.md) and [3.2 The main class and @SpringBootApplication](02-main-class-and-springbootapplication.md). `NoteService` trims the title, but it forgets every note when the app stops, and it can't check whether a title is taken. This lesson gives it a database, through a repository: a class you describe in a few lines and never have to write.

## 1. What it is

To remember notes, the app needs two things: a way to say "store `Note` objects as rows in a table", and a class that saves them and answers questions about them. Spring Boot gives you both with very little code.

**First, mark `Note` as an entity.** An **entity** is a class whose objects are saved as rows in a database table. Three annotations do the work:

```java
@Entity                                                   // save Note objects as rows in a "note" table
public class Note {

    @Id                                                   // the primary key: each row's own number
    @GeneratedValue(strategy = GenerationType.IDENTITY)   // the database picks it: 1, 2, 3...
    private Long id;                                      // so the id's type is Long

    private String title;                                 // a "title" column
    private String content;                               // a "content" column

    // getters and setters, as in lesson 3.3
}
```

**Then describe a repository.** A **repository** is the class that loads and saves entities. With **Spring Data JPA**, you don't write that class. You write an **interface**, and Spring Data writes the class behind it:

```java
public interface NoteRepository extends JpaRepository<Note, Long> {

    boolean existsByTitleIgnoreCase(String title);   // Spring Data builds the query from the name
}
```

- `JpaRepository<Note, Long>` reads as "a repository for `Note` entities, whose `@Id` is a `Long`": the two types you just saw.
- `JpaRepository` already declares `save`, `findById`, `findAll`, `deleteById` and more.
- Spring Data JPA comes with the JPA starter, `spring-boot-starter-data-jpa`, which the Note app has had since step 1.

The repository is the **data layer**, the bottom of the three layers. The service asks it for data in plain Java ("save this note", "is this title taken?"), and the repository turns that into database work.

## 2. Why it matters

Without a repository, `NoteService` would open database connections, write `SELECT` and `INSERT` statements, and turn rows back into `Note` objects by hand. The repository takes all of that off its plate:

- **No repeated plumbing.** That connection-and-SQL work is the same for every table, and easy to get wrong. Spring Data does it for every entity.
- **The service stays about the business.** `NoteService` says `save(note)`. It never sees SQL, connections or table names, so a change in how data is stored doesn't touch the rules.
- **Database errors look the same everywhere.** Each database driver reports problems its own way. Spring translates them into one family of exceptions, so the rest of the app handles them the same way, whatever the database.

## 3. How it works

### 3.1 The entity: a class that maps to a table

**Hibernate**, the JPA library Spring Data uses underneath, reads the annotations on `Note` and works out the table from them:

| In `Note.java` | In the database |
|---|---|
| `@Entity public class Note` | A table called `note` |
| `@Id private Long id` | The primary key column, `id`: one unique number per row |
| `@GeneratedValue(strategy = GenerationType.IDENTITY)` | The database fills in `id` on each insert, counting up: 1, 2, 3... |
| `private String title` | A column called `title` |
| `private Instant createdAt` | A column called `created_at` |

- **Why `Long` and not `long`?** A new note has no id until it's saved, and a `Long` can be `null` to say exactly that. `save` relies on this (section 3.3).
- **Where does the table come from?** With `ddl-auto: create-drop` (in the build step), Hibernate creates the `note` table from this class at startup.
- **One rule to remember:** JPA builds objects from rows with a no-argument constructor, so every entity needs one. Lesson 5.2 covers the other JPA annotations, such as `@Column`.

### 3.2 From an interface to a bean, during `SpringApplication.run`

Now `NoteRepository extends JpaRepository<Note, Long>` makes sense: a repository for the `Note` entity, with a `Long` id. But it's only an interface. Where does the working object come from?

1. **Spring Data finds the interface.** The JPA starter turns on Spring Data's repository scanning. Like component scanning, it starts at the main class's package (lesson 3.2) and finds every interface that extends a Spring Data interface such as `JpaRepository`.
2. **It generates the implementation.** For `NoteRepository`, Spring Data creates an object at runtime that implements the interface: a **proxy**. Built-in methods like `save` go to Spring Data's ready-made code. Your own methods run a query built from the method name (section 3.4).
3. **It registers that object as a bean**, named `noteRepository`.
4. **Spring injects it.** When Spring creates `NoteService`, it passes this bean into the constructor, the same way `NoteService` went into `NoteController` (lesson 3.4).

```java
private final NoteRepository noteRepository;

public NoteService(NoteRepository noteRepository) {   // Spring passes in the generated repository
    this.noteRepository = noteRepository;
}
```

So the field holds a working object, even though no class like `NoteRepositoryImpl` exists anywhere in your code. Lesson 5.2 looks inside the proxy.

### 3.3 The built-in CRUD methods

**CRUD** means Create, Read, Update, Delete: the four basic things you do with stored data. `JpaRepository` gives you all of them for free:

| Method | What it does | Example |
|---|---|---|
| `save(entity)` | Inserts a new row, or updates an existing one, and returns the saved entity | `noteRepository.save(note)`: an `INSERT`, and the note comes back with its new id |
| `findById(id)` | Loads one row by its id. Returns an `Optional`, empty if there's no such row | `noteRepository.findById(1L)` in `NoteService.getNote` |
| `findAll()` | Loads every row | Small tables only; a large table is loaded entirely into memory |
| `deleteById(id)` | Deletes the row with that id | Rare in a notes app, which keeps archived rows |

It also has helpers like `existsById(id)` and `count()`.

How does `save` choose between insert and update? It looks at the id. A `null` id means "never saved", so it runs an `INSERT`. An id means "this row already exists", so it updates that row. Lesson 3.6 shows why that matters when a client can send the id.

`findById` returns an **`Optional`**: a box that holds a note, or is empty. The repository only reports "found" or "not found". The service decides what "not found" means for the business:

```java
Note note = noteRepository.findById(id)
        .orElseThrow(() -> new IllegalArgumentException("No note with id " + id));   // empty? stop here
```

That's the same built-in `IllegalArgumentException` the duplicate check uses. Lesson 3.8 replaces it with NoteNotFoundException, an exception made just for this case.

### 3.4 Derived query methods

`JpaRepository` can't know every question your app will ask. "Is there already a note called Groceries?" is the Note app's own question. You could write the SQL yourself, but Spring Data offers something easier: **name the method after the question**, and it writes the query for you.

```java
boolean existsByTitleIgnoreCase(String title);
```

Read the name in pieces:

- `existsBy`: "is there at least one note where...". The answer is `true` or `false`.
- `Title`: "...the `title` field equals the first parameter...".
- `IgnoreCase`: "...without caring about upper or lower case". So `"groceries"` matches `"Groceries"`.

This is a **derived query method**: Spring Data derives (works out) the query from the method's name. Once you know the pieces, you can combine them:

| Method | Query it runs, roughly |
|---|---|
| `existsByTitleIgnoreCase(String title)` | `select ... from note where upper(title) = upper(?)`, then `true` if a row came back |
| `findByTitleIgnoreCase(String title)` | `select ... from note where upper(title) = upper(?)` |
| `findByArchivedFalse()` | `select ... from note where archived = false` |
| `existsByTitleIgnoreCaseAndIdNot(String title, Long id)` | Checks whether *another* note already uses that title, handy when renaming one |

`findBy` works like `existsBy`, but hands back the matching notes instead of `true` or `false`.

Spring Data checks every method name when the app starts. A typo like `existsByTitelIgnoreCase` matches no field, so the app **refuses to start**, with an error that names the property it couldn't find. You catch the mistake before any user does. For a question too long to fit in a name, lesson 5.2 shows `@Query`.

### 3.5 `@Repository` and exception translation

Each database driver reports problems with its own exceptions and error codes. If those reached the service, the service would be tied to one database.

**Exception translation** fixes that. Spring catches the low-level exception in the data layer and throws one from its own **`DataAccessException`** family instead. For example, breaking a unique rule in the database gives a `DataIntegrityViolationException`, whatever the database. These are runtime exceptions, so they also roll back the transaction.

- **Spring Data repositories get this automatically.** They don't need `@Repository`: extending `JpaRepository` is enough for Spring to find them and translate their exceptions.
- **A hand-written data-access class** (for example, one that uses JPA's `EntityManager` directly) gets it by being marked **`@Repository`**.

### 3.6 Keep database code in the repository

| Belongs in the repository | Doesn't belong in the repository |
|---|---|
| Finding and saving entities, and the queries to do it | Business rules, such as "is this title allowed?" or "can this note be pinned?" |
| Lookup methods like `existsByTitleIgnoreCase` | Anything about HTTP: request bodies, status codes |

It works the other way too: the service contains no SQL, no `EntityManager` calls and no table names. When the service needs a new kind of lookup, add a method to the repository and call it.

### 3.7 Build it, step 3 of 8: save notes in H2

**1. Tell Spring Boot which database to use.** Open `src/main/resources/application.yml` and make it:

```yaml
spring:
  application:
    name: demo
  datasource:
    url: jdbc:h2:mem:notes        # an in-memory H2 database called notes
  jpa:
    hibernate:
      ddl-auto: create-drop       # create the note table at startup, drop it at shutdown
    show-sql: true                # print each SQL statement in the console
```

"In memory" means the data lives only while the app runs, so every restart begins with an empty table. That's ideal for learning. A production Notes app uses PostgreSQL (lesson 3.1), and Part 5 manages its tables with Flyway.

**2. Turn `Note` into an entity.** It gets an id from the database and a creation time:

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
    private Instant createdAt = Instant.now();

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getContent() { return content; }
    public void setContent(String content) { this.content = content; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
```

A getter and a setter for every field is how many first entities look. Lesson 3.6 shows the trouble that causes.

**3. Add `NoteRepository.java`:**

```java
package com.example.demo;

import org.springframework.data.jpa.repository.JpaRepository;

public interface NoteRepository extends JpaRepository<Note, Long> {

    boolean existsByTitleIgnoreCase(String title);
}
```

**4. Use it in `NoteService.java`.** The service gets the repository through its constructor and adds the second rule, "no two notes share a title":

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
    public Note createNote(Note note) {
        String title = note.getTitle().trim();
        if (noteRepository.existsByTitleIgnoreCase(title)) {          // rule: titles are unique
            throw new IllegalArgumentException("A note titled '" + title + "' already exists");
        }
        note.setTitle(title);
        return noteRepository.save(note);                             // INSERT; the id comes back
    }
}
```

`NoteController` doesn't change. Restart the app and send the same note **twice**:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "Milk, eggs, bread"}'
```

The first time, the note is saved and comes back with the id the database gave it:

```
HTTP/1.1 201
Content-Type: application/json

{"content":"Milk, eggs, bread","createdAt":"2026-12-21T09:15:30.123456Z","id":1,"title":"Groceries"}
```

The console shows two SQL lines from Hibernate: a `select` for the duplicate check, then an `insert into note`.

The second time, the title is taken. The service throws, the transaction rolls back, and Spring Boot sends its default error:

```
HTTP/1.1 500
Content-Type: application/json

{"timestamp":"2026-12-21T09:16:02.511Z","status":500,"error":"Internal Server Error","path":"/notes"}
```

The rule works, but the answer is poor. `500` says "the server broke", which isn't true, and the body doesn't say what went wrong. Lesson 3.8 turns this into a clear `409 Conflict`.

## 4. Notes app example

A production Notes repository works exactly like the build-along one, with a few more questions to answer: find a note by its title, and list the notes that aren't archived.

**The entity the repository stores** (shortened; lesson 5.2 covers more JPA annotations):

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
    private boolean archived;
    private Instant pinnedAt;
    private Instant createdAt;

    protected Note() {
        // required by JPA
    }

    public Note(String title, String content, Instant createdAt) {
        this.title = title;
        this.content = content;
        this.archived = false;
        this.createdAt = createdAt;
    }

    public void pin(Instant pinnedAt) {
        if (archived) {
            throw new IllegalStateException("archived notes cannot be pinned");
        }
        this.pinnedAt = pinnedAt;
    }

    public Long getId() { return id; }
    public String getTitle() { return title; }
    public String getContent() { return content; }
    public boolean isArchived() { return archived; }
    public Instant getPinnedAt() { return pinnedAt; }
    public Instant getCreatedAt() { return createdAt; }
}
```

**The repository:**

```java
package com.example.demo;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface NoteRepository extends JpaRepository<Note, Long> {

    boolean existsByTitleIgnoreCase(String title);

    Optional<Note> findByTitleIgnoreCase(String title);

    List<Note> findByArchivedFalse();
}
```

Every entity gets its own repository. If the app also stored tags, it would add `TagRepository` the same way: `public interface TagRepository extends JpaRepository<Tag, Long>`.

**The service methods behind `GET /notes/{id}` and `GET /notes?search=milk`** from lesson 3.3:

```java
@Transactional(readOnly = true)
public Note getNote(Long id) {
    return noteRepository.findById(id)
            .orElseThrow(() -> new IllegalArgumentException("No note with id " + id));
}

@Transactional(readOnly = true)
public List<Note> search(String search) {
    return noteRepository.findByArchivedFalse().stream()
            .filter(note -> search == null || note.getTitle().toLowerCase().contains(search.toLowerCase()))
            .toList();
}
```

**What a production `NoteService` asks for, and what the database does:**

| Service code | Repository method | In the database |
|---|---|---|
| `noteRepository.findById(id)` | Built in | `SELECT` one row from `note` by id |
| `noteRepository.save(new Note(...))` | Built in | `INSERT` one row into `note` |
| `note.pin(...)`, then the commit | None | Hibernate notices the changed `pinnedAt` and runs an `UPDATE` at commit (lesson 5.2) |
| `noteRepository.existsByTitleIgnoreCase(title)` | Derived | `SELECT` whether a note with that title already exists |
| `noteRepository.findByTitleIgnoreCase(title)` | Derived | `SELECT` the note whose title matches, ignoring case |

The service talks in entities and method names. The repository, with Spring Data and Hibernate behind it, writes the SQL.

## 5. Common beginner mistakes

- **Writing a class for every repository.** With Spring Data, the interface is enough. A hand-written `NoteRepositoryImpl` that repeats `save` is code you have to maintain for nothing.
- **Business rules in the repository.** A repository loads and saves; it doesn't decide whether a title is allowed or a note can be pinned. That's the service's job.
- **Calling `.get()` on the `Optional`.** If the note doesn't exist, `findById(id).get()` throws a `NoSuchElementException` that says nothing useful. Use `.orElseThrow(...)` with an exception that says what's missing, like `"No note with id 7"`.
- **A typo in a derived method name.** `existsByTitelIgnoreCase` stops the app at startup. Read the error: it names the property it couldn't find.
- **Calling a repository from the controller.** It skips the service's rules and transaction (lesson 3.3). The controller talks to the service; only the service talks to repositories.
- **`findAll()` on a big table.** It loads every row into memory. Write a derived query that filters, like `findByArchivedFalse`.
- **SQL in the service.** Building query strings or calling the `EntityManager` in the service mixes data access into the rules. Add a repository method instead.
- **Trusting the check alone under load.** Two requests at the same moment can both find the title free, then both insert. A unique constraint in the database is the real guard; lesson 8.3 shows the pattern.

## 6. Interview corner

### Q1. Why do you only write an interface for a Spring Data repository?
- **What it is:** Spring Data generates the implementation at startup. It finds interfaces that extend `JpaRepository`, creates a proxy that implements them, and registers it as a bean.
- **The goal:** No hand-written plumbing for loading and saving, and the same well-tested code for every entity.
- **Notes example:** `NoteRepository extends JpaRepository<Note, Long>` has no class behind it in the code, yet Spring injects a working `noteRepository` into `NoteService`.

### Q2. What is a derived query method?
- **What it is:** A repository method whose query Spring Data builds from the method's name, such as `findByTitleIgnoreCase`.
- **The goal:** Simple lookups with no SQL to write. The names are checked at startup, so a typo fails fast.
- **Notes example:** `findByArchivedFalse()` returns active notes for `GET /notes`.

### Q3. What does Spring's exception translation do?
- **What it is:** It turns low-level, database-specific exceptions into Spring's `DataAccessException` family.
- **The goal:** The service and the error handling work the same whatever the database, and the runtime exceptions roll the transaction back.
- **Notes example:** With a unique rule on the `title` column, saving a duplicate title fails with `DataIntegrityViolationException`, a `DataAccessException`, on PostgreSQL or on H2 alike.

### Q4. Does a Spring Data repository need @Repository?
- **What it is:** No. Extending a Spring Data interface such as `JpaRepository` is enough for Spring to find it and translate its exceptions.
- **The goal:** `@Repository` is for hand-written data-access classes, where it marks the role and turns on exception translation.
- **Notes example:** `NoteRepository` has no annotation. A hand-written class that runs queries with the `EntityManager` would be marked `@Repository`.

## 7. Quick recap

- An entity is a class marked `@Entity` whose objects are saved as rows. `@Id` marks the primary key, and `@GeneratedValue` lets the database pick it.
- The repository is the data layer: it loads and saves entities, and has no business rules.
- You write `interface NoteRepository extends JpaRepository<Note, Long>`: a repository for `Note`, with a `Long` id. During `SpringApplication.run`, Spring Data generates a proxy that implements it, registers it as a bean, and Spring injects it into the service.
- `JpaRepository` gives you CRUD: `save`, `findById` (an `Optional`), `findAll`, `deleteById`, and more.
- Derived query methods like `existsByTitleIgnoreCase` and `findByTitleIgnoreCase` build their query from the name, checked at startup.
- Exception translation turns database-specific errors into `DataAccessException`. Spring Data repositories get it automatically; hand-written ones get it with `@Repository`.
- Database code stays in the repository; the service only calls its methods.
- **Build-along, step 3:** `Note` is an entity, `NoteRepository` saves it in H2, and `NoteService` refuses a duplicate title (for now with a `500`).

## 8. Next up

`POST /notes` takes the `Note` entity straight in and sends it straight out. That's riskier than it looks: a client can send an `id` and overwrite a saved note. [3.6 DTOs vs entities](06-dtos-vs-entities.md) shows the problem with one curl command, then fixes it with separate classes for what comes in and what goes out.
