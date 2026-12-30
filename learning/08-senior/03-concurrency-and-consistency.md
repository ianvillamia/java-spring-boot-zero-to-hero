# 8.3 Concurrency and data consistency

> Builds on: [8.2 Performance: connection pools, thread pools, virtual threads](02-performance-pools-virtual-threads.md), [7.3 Race conditions and shared data](../07-java-concurrency/03-race-conditions-and-shared-data.md), [7.4 synchronized and locks](../07-java-concurrency/04-synchronized-and-locks.md), [5.3 Transactions](../05-data/03-transactions.md), and [3.8 Error handling](../03-fundamentals/08-error-handling.md). Part 7 showed races inside one JVM. This lesson moves them to where your notes actually live: rows in PostgreSQL, shared by every copy of the app.

## 1. What it is

Here's a "like" button for notes. It looks harmless:

```java
@Transactional
public NoteResponse like(Long id) {
    Note note = noteRepository.findById(id).orElseThrow(() -> new NoteNotFoundException(id));
    note.like();                       // likes = likes + 1, in Java
    return NoteResponse.from(note);    // Hibernate writes the UPDATE when the transaction commits
}
```

Send it 100 likes at the same moment and the note ends up with far fewer than 100. In this lesson you'll run that on a real PostgreSQL database, watch likes disappear, see why, and fix it.

All the fixes live in the **database**, because only the database sees every request from every copy of your app:

- **Optimistic locking** with `@Version`: don't lock; when saving, check that nobody changed the row since you read it.
- **Pessimistic locking** with `@Lock`: lock the row while you read it, so other requests wait their turn.
- **Idempotency** with an `Idempotency-Key` header: a retried request changes nothing the second time.

## 2. Why it matters

- **Lost updates are silent.** No exception, no error log: just a wrong number that someone notices weeks later.
- **`@Transactional` alone doesn't stop them.** Under PostgreSQL's default isolation level, `READ_COMMITTED`, two transactions may both read the old value (lesson [5.3](../05-data/03-transactions.md)).
- **A Java lock can't help.** Each request loads its own `Note` object, and in production several copies of the app run behind a load balancer. `synchronized` only guards one JVM.
- **Retries are everywhere.** A phone on a bad network sends the same like twice, and both requests are valid on their own.

## 3. How it works

### 3.1 Check your tools

Run these three commands. Each should print a version:

```bash
docker --version    # Docker Desktop (Mac, Windows) or Docker Engine (Linux)
curl --version      # sends HTTP requests from the terminal
java -version       # Java 21 for the Notes app
```

**Docker** runs ready-made software, such as PostgreSQL, inside an isolated box called a **container**, so you don't install the database itself. If `docker --version` fails, install Docker Desktop and start it. Lesson 8.8 explains images and containers properly.

### 3.2 Start PostgreSQL in Docker

```bash
docker run --name notes-db -d -p 5432:5432 \
  -e POSTGRES_DB=notes -e POSTGRES_USER=notes -e POSTGRES_PASSWORD=notes \
  postgres:18
docker exec notes-db pg_isready -U notes
```

```text
/var/run/postgresql:5432 - accepting connections
```

- `--name notes-db` names the container, so later commands can use it.
- `-d` runs it in the background. `-p 5432:5432` makes the database reachable at `localhost:5432`.
- `-e` sets the database, user and password the container creates on its first start.
- `postgres:18` is the ready-made PostgreSQL 18 package (an **image**) that Docker downloads once.

If port 5432 is taken by a PostgreSQL already on your machine, use `-p 5433:5432` and port 5433 below.

### 3.3 Point the Notes app at it

Add the PostgreSQL driver to `pom.xml`:

```xml
<dependency>
    <groupId>org.postgresql</groupId>
    <artifactId>postgresql</artifactId>
    <scope>runtime</scope>
</dependency>
```

In `application.yml`, replace the H2 datasource from lesson 3.5 and keep the 8.2 settings:

```yaml
spring:
  datasource:
    url: jdbc:postgresql://localhost:5432/notes
    username: notes
    password: notes       # a local lab password; real ones come from the environment (lesson 2.6)
  jpa:
    hibernate:
      ddl-auto: create    # lab only: fresh tables on every start. Real apps use Flyway (lesson 5.5)
```

### 3.4 Add the like button

Give `Note` a counter, and `NoteResponse` the new field:

```java
private int likes;                  // in Note: a new column, 0 for a new note

public void like() {
    likes++;
}

public int getLikes() {
    return likes;
}
```

```java
public record NoteResponse(Long id, String title, String content, int likes, Instant createdAt) {
    public static NoteResponse from(Note note) {
        return new NoteResponse(note.getId(), note.getTitle(), note.getContent(),
                note.getLikes(), note.getCreatedAt());
    }
}
```

Add the `like` method from section 1 to `NoteService`, and an endpoint to `NoteController`:

```java
@PostMapping("/{id}/like")
public NoteResponse like(@PathVariable Long id) {
    return noteService.like(id);
}
```

Restart the app and create one note:

```bash
curl -s -X POST localhost:8080/notes -H "Content-Type: application/json" \
  -d '{"title": "Team lunch", "content": "Friday, 12:30"}'
```

```text
{"id":1,"title":"Team lunch","content":"Friday, 12:30","likes":0,"createdAt":"2026-12-22T09:12:01.402Z"}
```

### 3.5 Break it: 100 likes at once

`xargs -P 20` (lesson 8.2) sends 100 likes, 20 at a time. Then read the note:

```bash
seq 100 | xargs -P 20 -I{} curl -s -o /dev/null -X POST localhost:8080/notes/1/like
curl -s localhost:8080/notes/1
```

```text
{"id":1,"title":"Team lunch","content":"Friday, 12:30","likes":18,"createdAt":"2026-12-22T09:12:01.402Z"}
```

Every request answered `200`, yet only 18 likes were saved. Your number will differ, but it will be well under 100.

### 3.6 Why the likes went missing

Two requests, side by side, each in its own transaction:

```text
 request A                                  request B
 SELECT likes FROM note WHERE id = 1  → 7
                                            SELECT likes FROM note WHERE id = 1  → 7
 likes++ in Java                      → 8
                                            likes++ in Java                      → 8
 UPDATE note SET likes = 8 WHERE id = 1
 COMMIT
                                            UPDATE note SET likes = 8 WHERE id = 1
                                            COMMIT      two likes, but the row says 8
```

This is a **lost update**: B overwrote A's change with a value it computed from stale data. It's the race from lesson 7.3, but on a database row that every request and every app copy shares.

### 3.7 Fix 1: optimistic locking with `@Version`

Add a version field to `Note`. Hibernate adds the column and checks it on every update:

```java
@Version
private Long version;           // in Note: Hibernate increases it on every update
```

Now the second writer is caught instead of winning silently:

```text
 A: UPDATE note SET likes = 8, version = 8 WHERE id = 1 AND version = 7  → 1 row: saved
 B: UPDATE note SET likes = 8, version = 8 WHERE id = 1 AND version = 7  → 0 rows: conflict
```

Hibernate sees zero rows changed and throws. Spring turns it into `ObjectOptimisticLockingFailureException`, and B's transaction rolls back. Answer it with `409 Conflict` in your `GlobalExceptionHandler` (lesson 3.8):

```java
@ExceptionHandler(ObjectOptimisticLockingFailureException.class)
public ProblemDetail handleConflict(ObjectOptimisticLockingFailureException ex) {
    ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
            "Someone else changed this note at the same time. Please try again.");
    problem.setTitle("Edit conflict");
    return problem;
}
```

Restart (`ddl-auto: create` gives you fresh tables), create the note again, and re-run the race. This time, count the status codes:

```bash
seq 100 | xargs -P 20 -I{} curl -s -o /dev/null -w "%{http_code}\n" \
  -X POST localhost:8080/notes/1/like | sort | uniq -c
curl -s localhost:8080/notes/1
```

```text
  20 200
  80 409
{"id":1,"title":"Team lunch","content":"Friday, 12:30","likes":20,"createdAt":"2026-12-22T09:20:44.918Z"}
```

Nothing is lost anymore: 20 likes succeeded, and the note says exactly 20. But 80 users got a `409`. Optimistic locking suits **rare** conflicts, such as two people editing the same note's text. For a busy counter, the losers would have to retry the whole transaction.

### 3.8 Fix 2: pessimistic locking with `@Lock`

Instead of detecting conflicts, make them impossible: lock the row while reading it. Add a locking query to `NoteRepository`:

```java
public interface NoteRepository extends JpaRepository<Note, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)                  // adds FOR UPDATE to the SELECT
    @Query("select n from Note n where n.id = :id")
    Optional<Note> findByIdForUpdate(@Param("id") Long id);
}
```

In `like`, swap `findById` for `findByIdForUpdate`. The second request now waits instead of reading stale data:

```text
 A: SELECT ... FOR UPDATE → likes = 7, row locked by A
 B: SELECT ... FOR UPDATE → waits for A's lock ...
 A: UPDATE likes = 8, COMMIT → lock released
 B: ... gets the row: likes = 8 → UPDATE likes = 9, COMMIT
```

Restart, create the note, and re-run the same race:

```bash
seq 100 | xargs -P 20 -I{} curl -s -o /dev/null -w "%{http_code}\n" \
  -X POST localhost:8080/notes/1/like | sort | uniq -c
curl -s localhost:8080/notes/1
```

```text
 100 200
{"id":1,"title":"Team lunch","content":"Friday, 12:30","likes":100,"createdAt":"2026-12-22T09:31:07.266Z"}
```

All 100 succeeded, and the count is right. The price is waiting: each waiting request holds a thread and a pooled connection (lesson 8.2), so keep locked transactions short.

**Locking two rows?** If one request ever locks two notes, for example to merge them, always lock the smaller id first. Two requests locking in opposite orders wait for each other: a **deadlock**. PostgreSQL detects it and cancels one of them.

For a plain counter there's a third option: one atomic statement, `update Note n set n.likes = n.likes + 1 where n.id = :id`, in a `@Modifying @Query` method. The database checks and changes the row in one step.

### 3.9 Fix 3: idempotency for retries

Locks can't spot a retry. A phone sends a like, the network drops before the answer arrives, and the app sends it again: two likes from one tap. The fix: the client creates a unique key per intended action and repeats it on every retry.

Store each key the server has seen. The primary key is unique, so the database itself refuses a second row with the same key:

```java
@Entity
public class LikeRequest {
    @Id
    private String idempotencyKey;      // unique: a second row with this key is refused

    protected LikeRequest() { }

    public LikeRequest(String idempotencyKey) {
        this.idempotencyKey = idempotencyKey;
    }
}
```

Add `public interface LikeRequestRepository extends JpaRepository<LikeRequest, String> { }`, then check and claim the key before changing anything:

```java
@Transactional
public NoteResponse like(Long id, String idempotencyKey) {
    if (likeRequestRepository.existsById(idempotencyKey)) {            // a retry: change nothing
        return getNote(id);
    }
    likeRequestRepository.saveAndFlush(new LikeRequest(idempotencyKey)); // claim the key now
    Note note = noteRepository.findByIdForUpdate(id).orElseThrow(() -> new NoteNotFoundException(id));
    note.like();
    return NoteResponse.from(note);
}
```

The controller reads the header with `@RequestHeader("Idempotency-Key") String idempotencyKey` and passes it on. `saveAndFlush` sends the `INSERT` right away, so the unique key is checked now, not at commit.

Restart, create the note, and re-run the race with one key per like. Then send a late retry of like number 7:

```bash
seq 100 | xargs -P 20 -I{} curl -s -o /dev/null -w "%{http_code}\n" \
  -X POST localhost:8080/notes/1/like -H "Idempotency-Key: like-{}" | sort | uniq -c
curl -s -X POST localhost:8080/notes/1/like -H "Idempotency-Key: like-7"
```

```text
 100 200
{"id":1,"title":"Team lunch","content":"Friday, 12:30","likes":100,"createdAt":"2026-12-22T09:40:52.730Z"}
```

100 keys, 100 likes, and the retry changed nothing. If the original and its retry arrive at the **same instant**, both pass the `existsById` check. The second `INSERT` waits on the unique key, then fails with `DataIntegrityViolationException` once the first commits, so the like still counts once.

### 3.10 Which fix when?

| Tool | How | Best when | Cost |
|---|---|---|---|
| `@Version` | Check the version on write; the loser fails | Conflicts are **rare** (editing text) | Losers get `409` or must retry |
| `@Lock(PESSIMISTIC_WRITE)` | Lock the row on read; others wait | Conflicts are **common** (a busy counter) | Waiting threads and connections; lock order matters |
| Atomic `UPDATE` | Check and change in one statement | Simple counters | The rule lives in SQL, not in `Note` |
| `Idempotency-Key` | Store each key once, unique | Any request a client may retry | One extra table and lookup |

## 4. Notes app example

Here's what the team ships after the lab. `Note` keeps `@Version` as a safety net for text edits. The like flow uses the row lock plus the idempotency key from 3.9. Both kinds of conflict answer `409`, so clients know to retry:

```java
@ExceptionHandler({ObjectOptimisticLockingFailureException.class, DataIntegrityViolationException.class})
public ProblemDetail handleConflict(RuntimeException ex) {
    ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT,
            "This note changed at the same time, or this request was already sent.");
    problem.setTitle("Conflict");
    return problem;
}
```

The results you measured, side by side:

| Run | `200` | `409` | Likes saved |
|---|---|---|---|
| No lock | 100 | 0 | 18 (82 lost) |
| `@Version` | 20 | 80 | 20 |
| `@Lock(PESSIMISTIC_WRITE)` | 100 | 0 | 100 |
| `@Lock` + `Idempotency-Key` | 100 | 0 | 100, and a retry adds nothing |

When you're done, remove the container. Lesson 8.5 starts PostgreSQL again, with Docker Compose:

```bash
docker rm -f notes-db
```

## 5. Common beginner mistakes

- **Thinking `@Transactional` alone prevents lost updates.** Under `READ_COMMITTED`, two transactions can read the same old value. Add a version or a row lock.
- **Using `synchronized` for database data.** Each request has its own `Note` object, and other app copies don't share your JVM.
- **Retrying only the failed `UPDATE`.** After an optimistic conflict, retry the **whole** transaction, so it reads the new version first.
- **Holding a row lock during slow work.** Calling another service inside the locked transaction makes every other request for that note wait.
- **Checking the idempotency key without a unique constraint.** "Look it up, then insert" is a check-then-act race; the unique key is the real guard.

## 6. Interview corner

### Q1. What's the difference between optimistic and pessimistic locking?
- **What it is:** pessimistic locking (`SELECT ... FOR UPDATE`, `@Lock(PESSIMISTIC_WRITE)`) locks the row on read, so others wait. Optimistic locking (`@Version`) takes no lock and detects a conflict on write.
- **The goal:** stop lost updates when many requests change the same row.
- **Notes app example:** 100 parallel likes saved 18 with no lock, 20 (plus 80 `409`s) with `@Version`, and all 100 with the row lock.

### Q2. How does `@Version` work?
- **What it is:** Hibernate adds `AND version = ?` to every `UPDATE` and increases the version. Zero rows changed means someone else won, so it throws `ObjectOptimisticLockingFailureException` and rolls back.
- **The goal:** catch stale writes without holding locks while users think or type.
- **Notes app example:** two edits of the same note at version 7: the first saves version 8, the second matches zero rows and gets a `409`.

### Q3. How do you avoid deadlocks with row locks?
- **What it is:** take locks in one fixed order, for example the smaller id first, and keep locked transactions short.
- **The goal:** two requests never hold one lock each while waiting for the other's.
- **Notes app example:** merging note 4 into note 9, or 9 into 4, both lock note 4 first, so they queue instead of deadlocking.

### Q4. What is an idempotency key, and how do you implement it safely?
- **What it is:** a unique key the client sends with a request and repeats on retries. The server stores it once, in the same transaction as the change, under a unique constraint.
- **The goal:** a retried request has the same effect as one request.
- **Notes app example:** `POST /notes/1/like` with `Idempotency-Key: like-7` saves a `LikeRequest` with `saveAndFlush`. A retry finds it and changes nothing; a simultaneous duplicate fails on the unique key.

## 7. Quick recap

- Concurrent read-modify-write on a row loses updates, silently, even inside `@Transactional`.
- `@Version` detects the conflict on write; the loser gets `409` or retries the whole transaction.
- `@Lock(PESSIMISTIC_WRITE)` makes others wait; lock in a fixed order and keep it short.
- An `Idempotency-Key` stored under a unique constraint makes retries harmless.
- Always prove a fix by re-running the same race and checking the number.

## 8. Next up

So far the Notes app is one application with one database, which makes transactions and locks simple. Next: what happens when a team splits an app into several, and why that's a trade-off, not an upgrade: [8.4 Monolith vs modular monolith vs microservices](04-monolith-modular-microservices.md).
