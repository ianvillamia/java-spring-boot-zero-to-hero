# 5.4 The N+1 problem, lazy vs eager loading

> Builds on: [5.3 Transactions](03-transactions.md). `GET /notebooks` has worked since lesson 5.2, and the console showed a `select` for every notebook's notes. This lesson adds a few more notebooks, counts the queries one request really sends, and cuts them down to one.

## 1. What it is

Here's the service method behind `GET /notebooks`, unchanged since lesson 5.2:

```java
@Transactional(readOnly = true)
public List<NotebookResponse> listNotebooks() {
    return notebookRepository.findAll().stream()
            .map(NotebookResponse::from)   // reads notebook.getNotes() for each notebook
            .toList();
}
```

It looks like one database trip. It isn't. It sends **1** query for the list of notebooks, then **1 more for each notebook**, to fetch its notes. With N notebooks, that's N + 1 queries for one request.

That pattern is called the **N+1 problem**. Nothing is wrong with any single query; there are just far too many of them. The second half of the lesson title, lazy vs eager, is the reason it happens, and section 3.2 explains it once you've seen it.

## 2. Why it matters

- **It hides while the data is small.** Three notebooks means four quick queries. Five hundred notebooks means 501, each one a round trip to the database, and the page slows to a crawl.
- **Java code doesn't show it.** `notebook.getNotes()` looks like reading a field. Only the SQL in the console tells the truth.
- **It's one of the most common performance bugs in Spring apps.** Spotting it and fixing it is a skill interviewers love to check.

## 3. How it works

### 3.1 Break it: count the queries behind GET /notebooks

`show-sql: true` has been on since Part 3. Restart the app, then create three notebooks with a few notes, using the endpoints from 5.2 and 5.3:

```bash
curl -s -X POST http://localhost:8080/notebooks -H "Content-Type: application/json" -d '{"name": "Personal"}'
curl -s -X POST http://localhost:8080/notes -H "Content-Type: application/json" -d '{"title": "Groceries", "content": "Milk, eggs", "notebookId": 1}'
curl -s -X POST http://localhost:8080/notebooks -H "Content-Type: application/json" -d '{"name": "Trip"}'
curl -s -X POST http://localhost:8080/notebooks/2/notes -H "Content-Type: application/json" -d '["Flights", "Hotel"]'
curl -s -X POST http://localhost:8080/notebooks -H "Content-Type: application/json" -d '{"name": "Work"}'
curl -s -X POST http://localhost:8080/notebooks/3/notes -H "Content-Type: application/json" -d '["Standup"]'
```

Now ask for the list, and watch the console as you do:

```bash
curl -i http://localhost:8080/notebooks
```

```
HTTP/1.1 200
Content-Type: application/json

[{"id":1,"name":"Personal","noteTitles":["Groceries"]},{"id":2,"name":"Trip","noteTitles":["Flights","Hotel"]},{"id":3,"name":"Work","noteTitles":["Standup"]}]
```

```
Hibernate: select n1_0.id,n1_0.name from notebook n1_0
Hibernate: select n1_0.notebook_id,n1_0.id,n1_0.content,n1_0.created_at,n1_0.title from note n1_0 where n1_0.notebook_id=?
Hibernate: select n1_0.notebook_id,n1_0.id,n1_0.content,n1_0.created_at,n1_0.title from note n1_0 where n1_0.notebook_id=?
Hibernate: select n1_0.notebook_id,n1_0.id,n1_0.content,n1_0.created_at,n1_0.title from note n1_0 where n1_0.notebook_id=?
```

Count them: **1** query for the notebooks, then **3**, one per notebook. Four queries for three notebooks. Add a fourth notebook, and a fifth query appears.

### 3.2 Why: Hibernate waits until you touch the notes

`findAll()` only reads the `notebook` table. It doesn't know yet whether you'll need the notes, so it doesn't load them:

1. Each `Notebook` comes back with a `notes` list that's empty for now. It's a placeholder Hibernate made, which remembers "I haven't been loaded yet".
2. `NotebookResponse.from` calls `notebook.getNotes().stream()` for the first notebook. The placeholder notices and runs `select ... from note where notebook_id=?` for that one notebook.
3. The next notebook's placeholder does the same. And the next.

Loading related data only when your code first touches it is called **lazy loading**. A `@OneToMany` list is lazy by default. The opposite, loading it straight away with its owner, is called **eager** loading.

Lazy is a sensible default: a request that doesn't need the notes never pays for them. It turns into N+1 only when code walks through a list and touches each item's notes, one by one.

### 3.3 Break it some more: touch the notes after the transaction ends

The placeholder can only run its query while Hibernate's working memory for the transaction, the persistence context from lesson 5.3, is still open. Spring Boot quietly stretches that over the whole web request, and it warns you about it at every startup:

```
WARN ... JpaBaseConfiguration$JpaWebConfiguration : spring.jpa.open-in-view is enabled by default. Therefore, database queries may be performed during view rendering. Explicitly configure spring.jpa.open-in-view to disable this warning
```

This setting is called **Open Session in View**. It lets lazy queries fire from anywhere, even while Jackson writes the JSON, where nobody looks for them. Turn it off, so all loading has to happen inside your service:

```yaml
spring:
  jpa:
    open-in-view: false
```

Now remove `@Transactional(readOnly = true)` from `listNotebooks`, restart, add one notebook with a note, and ask for the list:

```bash
curl -i http://localhost:8080/notebooks
```

```
HTTP/1.1 500
Content-Type: application/json

{"timestamp":"2026-12-21T23:52:12.414Z","status":500,"error":"Internal Server Error","path":"/notebooks"}
```

```
org.hibernate.LazyInitializationException: Cannot lazily initialize collection of role 'com.example.demo.note.Notebook.notes' with key '1' (no session)
```

`findAll()` ran in its own short transaction and closed it. Then the mapping touched a placeholder, and there was nothing left to run its query. "No session" means exactly that: a **session** is Hibernate's own name for the persistence context. Put `@Transactional(readOnly = true)` back, and keep `open-in-view: false`.

### 3.4 Fix it: load the notes in the same query

You know the page needs every notebook's notes, so ask for them up front. Add a query to `NotebookRepository`, using `@Query` from lesson 5.2:

```java
public interface NotebookRepository extends JpaRepository<Notebook, Long> {

    @Query("select nb from Notebook nb left join fetch nb.notes")
    List<Notebook> findAllWithNotes();
}
```

- `join` pairs each notebook with its notes, like the `JOIN` you wrote by hand in lessons 5.1 and 5.2.
- `fetch` tells Hibernate to fill each `notes` list from that same result, instead of leaving a placeholder.
- `left` keeps notebooks that have no notes yet, like an empty "Trip" after the rollback in 5.3. It's the `LEFT JOIN` from lesson 5.1.

In `listNotebooks`, call `notebookRepository.findAllWithNotes()` instead of `findAll()`. Restart, create the same three notebooks, and send the same request:

```bash
curl -i http://localhost:8080/notebooks
```

```
HTTP/1.1 200
Content-Type: application/json

[{"id":1,"name":"Personal","noteTitles":["Groceries"]},{"id":2,"name":"Trip","noteTitles":["Flights","Hotel"]},{"id":3,"name":"Work","noteTitles":["Standup"]}]
```

```
Hibernate: select n1_0.id,n1_0.name,n2_0.notebook_id,n2_0.id,n2_0.content,n2_0.created_at,n2_0.title from notebook n1_0 left join note n2_0 on n1_0.id=n2_0.notebook_id
```

The same JSON, and **one** query. With 3 notebooks or 500, it stays one. The database returns one row per note, and Hibernate builds each `Notebook` once, with its list already full.

### 3.5 The same fix without JPQL: @EntityGraph

If you'd rather not write JPQL, an **entity graph** names the relationships to load along with the entity, for one repository method only:

```java
@Override
@EntityGraph(attributePaths = "notes")   // load notes together with each notebook
List<Notebook> findAll();
```

This sends exactly the same single `left join` query as section 3.4. The mapping on `Notebook` stays lazy, so every other query still skips the notes. Pick either style. The Notes app keeps `findAllWithNotes`, because its name says what it does.

### 3.6 The other side: a list of notes, each with its notebook

Add a list of all notes. `NoteResponse` needs only the notebook's id:

```java
@Transactional(readOnly = true)                     // NoteService
public List<NoteResponse> listNotes() {
    return noteRepository.findAll().stream().map(NoteResponse::from).toList();
}

@GetMapping                                         // NoteController
public List<NoteResponse> listNotes() {
    return noteService.listNotes();
}
```

```bash
curl -i http://localhost:8080/notes
```

```
Hibernate: select n1_0.id,n1_0.content,n1_0.created_at,n1_0.notebook_id,n1_0.title from note n1_0
Hibernate: select n1_0.id,n1_0.name from notebook n1_0 where n1_0.id=?
Hibernate: select n1_0.id,n1_0.name from notebook n1_0 where n1_0.id=?
Hibernate: select n1_0.id,n1_0.name from notebook n1_0 where n1_0.id=?
```

1 + 3 again, one query per notebook. Yet the first row already holds `notebook_id`, which is all `NoteResponse` needs. The reason: a `@ManyToOne` is **eager** by default, so Hibernate loads each note's notebook straight away, needed or not.

Make it lazy:

```java
@ManyToOne(fetch = FetchType.LAZY)
@JoinColumn(name = "notebook_id", nullable = false)
private Notebook notebook;
```

```
Hibernate: select n1_0.id,n1_0.content,n1_0.created_at,n1_0.notebook_id,n1_0.title from note n1_0
```

One query. Instead of loading each notebook, Hibernate now puts a **proxy** in `note.notebook`: a stand-in `Notebook` that knows only its id. `getId()` answers from the id it already has. Calling `getName()` would make it run its query, inside the transaction.

The usual advice: make every `@ManyToOne` lazy, then load what a request needs on purpose, with a fetch join or an entity graph.

### 3.7 Two more tools you'll meet

- **Batch fetching.** One setting, `spring.jpa.properties.hibernate.default_batch_fetch_size: 50`, makes each placeholder load the notes of up to 50 notebooks at once. It doesn't remove the extra queries, but 500 notebooks need about 11 instead of 501. Handy when the loop sits in code you can't change.
- **A query that returns DTOs directly.** For a read-only list, JPQL can build the response records straight from the columns it needs. No entities, so nothing can load lazily.

One caution: don't combine a fetch join on a list with loading results page by page. The join returns one row per note, so Hibernate can't tell where a page of notebooks ends. It loads every row and pages in memory, and logs a warning saying so.

## 4. Notes app example

The read side of the Notes app after this lesson. Every list loads what it needs, in one query, inside a read-only transaction.

**`application.yml`:**

```yaml
spring:
  application:
    name: demo
  datasource:
    url: jdbc:h2:mem:notes
  jpa:
    hibernate:
      ddl-auto: create-drop
    show-sql: true
    open-in-view: false      # all loading happens inside service methods
```

**`NotebookRepository`:**

```java
package com.example.demo.note;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface NotebookRepository extends JpaRepository<Notebook, Long> {

    @Query("select nb from Notebook nb left join fetch nb.notes")
    List<Notebook> findAllWithNotes();
}
```

**`NotebookService.listNotebooks`:**

```java
@Transactional(readOnly = true)
public List<NotebookResponse> listNotebooks() {
    return notebookRepository.findAllWithNotes().stream()   // 1 query, notes included
            .map(NotebookResponse::from)
            .toList();
}
```

**`Note.notebook`**, now lazy (add `FetchType` to the `jakarta.persistence` imports):

```java
@ManyToOne(fetch = FetchType.LAZY)                    // a stand-in until it's really used
@JoinColumn(name = "notebook_id", nullable = false)
private Notebook notebook;
```

**`NoteService.listNotes` and `GET /notes`:**

```java
@Transactional(readOnly = true)
public List<NoteResponse> listNotes() {
    return noteRepository.findAll().stream()   // 1 query: NoteResponse only needs notebook_id
            .map(NoteResponse::from)
            .toList();
}
```

```java
@GetMapping
public List<NoteResponse> listNotes() {
    return noteService.listNotes();
}
```

**How many queries each endpoint sends now:**

| Request | Before | After |
|---|---|---|
| `GET /notebooks`, 3 notebooks | 1 + 3 | 1 (`left join fetch`) |
| `GET /notes`, 4 notes in 3 notebooks | 1 + 3 | 1 (lazy `@ManyToOne`) |
| `GET /notebooks`, 500 notebooks | 1 + 500 | 1 |

The other service methods, like `addNotes` and `renameNotebook`, still read a notebook's notes through the placeholder. That's fine: it's one notebook, inside their transaction, so it's one extra query, not N.

## 5. Common beginner mistakes

- **Switching to EAGER to make `LazyInitializationException` go away.** It hides that one error, and then every query loads data it doesn't need. Load what each request needs on purpose instead.
- **Leaving `open-in-view` on.** Lazy queries then fire from controllers and while JSON is written, where nobody looks for them. Turn it off and load inside the service.
- **Never looking at the SQL.** N+1 is invisible in Java. Keep `show-sql: true` in development and count the lines for each request.
- **Testing with three rows.** Four queries feel instant. Try a few hundred rows before you call a page fast.
- **Fetch-joining a list while loading page by page.** Hibernate loads every row and pages in memory. Page the notebooks first, then load their notes in a second query.
- **Fetch-joining two lists in one query.** The rows multiply: each notebook times each note times each item of the second list. Load one list per query.
- **Returning entities from controllers.** Jackson walks every getter and triggers a lazy load, or the exception, for each one. Map to DTOs inside the transaction.

## 6. Interview corner

### Q1. What is the N+1 problem?
- **What it is:** One query loads a list of N items, then one more query runs for each item to load its related data: N + 1 queries in total.
- **The goal:** Spot it in the SQL log, and load the related data with the list, in one query, so database time doesn't grow with every row.
- **Notes example:** `GET /notebooks` sent 1 query for the notebooks and 1 per notebook for its notes. `left join fetch nb.notes` brought it down to 1.

### Q2. What is the difference between lazy and eager loading?
- **What it is:** Eager loads related data straight away with the entity. Lazy loads it only when code first touches it, through a placeholder list or a proxy.
- **The goal:** Don't load data a request doesn't use, and decide per query what to load.
- **Notes example:** With an eager `Note.notebook`, `GET /notes` loaded every notebook it never used. Made lazy, it sends one query.

### Q3. Why does LazyInitializationException happen, and how do you fix it?
- **What it is:** Code touches lazy data after the transaction and its persistence context have closed, so nothing is left to run the query.
- **The goal:** Load everything a response needs while the transaction is still open.
- **Notes example:** Without `@Transactional(readOnly = true)` on `listNotebooks`, the mapping touched `notebook.getNotes()` too late. Putting the annotation back, and fetching the notes in the query, fixed it.

### Q4. What is Open Session in View, and should you keep it?
- **What it is:** A Spring Boot setting, on by default, that keeps the persistence context open for the whole web request.
- **The goal:** It avoids lazy-loading errors in controllers, but hides where queries run and holds a database connection for longer.
- **Notes example:** The Notes app sets `spring.jpa.open-in-view: false`, so every query runs in a service method, where you can see it and fix it.

## 7. Quick recap

- N+1 means 1 query for a list plus 1 per item. You only see it by counting the SQL lines in the console.
- Lazy loading fills related data the first time you touch it. `@OneToMany` is lazy by default; `@ManyToOne` is eager, so make it lazy yourself.
- Lazy data needs an open transaction, or you get `LazyInitializationException`. Turn `open-in-view` off and load inside service methods.
- Fix N+1 with `left join fetch` in a `@Query`, or `@EntityGraph`. Both load the list and its related data in one query.
- Batch fetching and DTO queries help too. Don't combine a fetch join on a list with paging.

## 8. Next up

Every restart so far began with an empty in-memory database, and Hibernate rebuilt the tables from your classes each time. Next, [5.5 Database migrations with Flyway](05-flyway-migrations.md) keeps the data between restarts, and finds out what that means when you need to change a table that already has rows in it.
