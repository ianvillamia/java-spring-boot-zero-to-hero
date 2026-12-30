# 11.5 Stopping injection with safe JPA queries

> Builds on: [11.4 Never trust incoming JSON (validation and mass assignment)](04-safe-inputs-validation-and-mass-assignment.md), [3.5 Repository layer](../03-fundamentals/05-repository-layer.md) for derived queries, and [5.4 The N+1 problem, lazy vs eager loading](../05-data/04-n-plus-one-lazy-eager.md) for `@Query`. This lesson adds a search box to the Notes API, builds its query the wrong way, and lets one search term rewrite it.

## 1. What it is

A query is code for the database. When the app glues user text into that code with `+`, the user's text **becomes part of the code**. Text with a quote in it can end the app's string early and add instructions of its own:

```java
String sql = "SELECT * FROM note WHERE owner_id = " + ownerId
        + " AND title LIKE '%" + text + "%'";
```

## 2. Why it matters

The search box is the most-used input in a Notes app, and the easiest to abuse. One request can bypass lesson 11.3's ownership filter and read every user's notes. A slightly longer one reads other tables, like the users and their passwords.

Automated tools like **ARTEX** try this on every text parameter they find: they send a lone quote `'`, look for a `500` or a changed result, then try a list of known payloads until one works. It's fully automatic, and a `/search?q=` parameter is the first place they look.

## 3. How it works

### 3.1 Exposed: a search built by string concatenation

A teammate wanted "real SQL" for the search, so they wrote a repository class by hand with the `EntityManager`, the JPA object behind every Spring Data repository:

```java
@Repository
public class NoteSearchRepository {

    private final EntityManager entityManager;

    public NoteSearchRepository(EntityManager entityManager) {
        this.entityManager = entityManager;
    }

    public List<Note> search(Long ownerId, String text) {
        String sql = "SELECT * FROM note WHERE owner_id = " + ownerId
                + " AND title LIKE '%" + text + "%'";
        return entityManager.createNativeQuery(sql, Note.class).getResultList();
    }
}
```

`NoteService.search(text, username)` calls it with `userId(username)` and maps to `NoteResponse`. `NoteController` maps it to `GET /notes/search?q=...`. Restart, then try an honest search:

```bash
curl -s -u alice:alice-pass "http://localhost:8080/notes/search?q=Groc"
```

```
[{"id":1,"title":"Groceries","content":"Milk, eggs, bread","createdAt":"2026-12-22T09:52:31.394037Z"}]
```

### 3.2 Attack it: one search term reads every note

`-G --data-urlencode` puts the term in the URL, with the quote and spaces safely encoded:

```bash
curl -i -u alice:alice-pass -G http://localhost:8080/notes/search --data-urlencode "q=x' OR 1=1 --"
```

```
HTTP/1.1 200
Content-Type: application/json

[{"id":1,"title":"Groceries","content":"Milk, eggs, bread","createdAt":"2026-12-22T09:52:31.394037Z"},{"id":2,"title":"Job interview","content":"Acme, Friday 10:00. Don't tell my manager.","createdAt":"2026-12-22T09:52:31.397248Z"}]
```

Bob's note, in alice's search. This is the SQL the database really ran:

```
SELECT * FROM note WHERE owner_id = 1 AND title LIKE '%x' OR 1=1 --%'
```

The quote closed the app's string, `OR 1=1` is true for every row, and `--` turned the rest into a comment. A tool goes one step further and joins in another table:

```bash
curl -s -u alice:alice-pass -G http://localhost:8080/notes/search \
  --data-urlencode "q=x' UNION SELECT NULL, id, id, password, username FROM app_user --"
```

```
[{"id":1,"title":"alice","content":"alice-pass","createdAt":null},{"id":2,"title":"bob","content":"bob-pass","createdAt":null}]
```

Every username and password, dressed up as notes. (The column order matches how Hibernate created the `note` table; a tool simply tries orders until one works.)

### 3.3 Fix it: let Spring Data build the query

**1. Delete `NoteSearchRepository`.** No hand-built SQL means nothing to inject into.

**2. Add a derived query to `NoteRepository`.** Spring Data turns the method name into a query whose values are **parameters**, sent to the database separately from the SQL text:

```java
List<Note> findByOwnerIdAndTitleContainingIgnoreCase(Long ownerId, String title);
```

**3. Call it from `NoteService`:**

```java
@Transactional(readOnly = true)
public List<NoteResponse> search(String text, String username) {
    return noteRepository.findByOwnerIdAndTitleContainingIgnoreCase(userId(username), text)
            .stream().map(NoteResponse::from).toList();
}
```

Restart the app.

### 3.4 Verify it: re-run the same curl

```bash
curl -i -u alice:alice-pass -G http://localhost:8080/notes/search --data-urlencode "q=x' OR 1=1 --"
```

```
HTTP/1.1 200
Content-Type: application/json

[]
```

An empty list: no note's title contains the text `x' OR 1=1 --`. The quote is now just a character to look for. The `UNION` term returns `[]` too, and the honest search still works, now ignoring case: `q=groc` finds "Groceries".

### 3.5 Name it: SQL injection

This is **SQL injection**: user input changes the structure of a query because the app built the query by joining strings. The same thing happens with JPQL (`createQuery`) and with any other query language you build with `+`.

Why parameters fix it: with a parameter, the database gets the query shape first, `... title LIKE ?`, and the value afterwards. The value can never become code, whatever characters it holds.

- Derived queries, `@Query` with `:name` parameters, and `JpaRepository` methods all use parameters.
- Escaping quotes by hand is not a fix. Attackers know more tricks than any home-made escape function handles.

## 4. Notes app example

When a derived name gets too long, write a `@Query` (lesson 5.4) with **named parameters**. This one searches titles and contents, and stays just as safe:

```java
@Query("""
        select n from Note n
        where n.ownerId = :ownerId
          and (lower(n.title) like lower(concat('%', :text, '%'))
               or lower(n.content) like lower(concat('%', :text, '%')))
        """)
List<Note> searchTitleOrContent(@Param("ownerId") Long ownerId, @Param("text") String text);
```

`concat('%', :text, '%')` builds the pattern inside the database, around the parameter. A search for `EGGS` finds the "Groceries" note through its content, and `x' OR 1=1 --` still finds nothing.

Some things can't be parameters, like a column name for sorting. Check those against a fixed list of allowed names, such as `Set.of("title", "createdAt")`, before you use them.

## 5. Common beginner mistakes

- **Building SQL or JPQL with `+` or `String.format`.** Any user text in the query string is an injection point.
- **"Only logged-in users can search."** Lesson 11.3's alice was logged in. Injection needs nothing more.
- **Escaping quotes by hand.** Use parameters; they're simpler and they work.
- **Thinking native SQL is needed for speed.** Derived queries and `@Query` cover almost every search; reach for native SQL rarely, and still use parameters.
- **Showing database errors to the client.** A `500` with SQL in it tells a tool exactly how to fix its payload.

## 6. Interview corner

### Q1. What is SQL injection?
- **What it is:** User input changes the structure of a query because the app joined it into the query text.
- **The goal:** User input is only ever a value, never part of the query's code.
- **Notes app example:** `q=x' OR 1=1 --` made alice's search return bob's note until the search used a derived query.

### Q2. Why do parameterized queries prevent injection?
- **What it is:** The database receives the query shape and the values separately, so a value can't change the shape.
- **The goal:** Any characters, quotes included, are treated as plain data.
- **Notes app example:** `findByOwnerIdAndTitleContainingIgnoreCase(ownerId, text)` sends `text` as a parameter; the attack now returns `[]`.

### Q3. Is a JPA app safe from injection automatically?
- **What it is:** Only when you use parameters: derived queries, `@Query` with `:name`, or `setParameter`. `createQuery` or `createNativeQuery` with `+` is just as open as plain JDBC.
- **The goal:** Know which APIs bind parameters, and never concatenate.
- **Notes app example:** The hand-written `NoteSearchRepository` used JPA and was still injectable.

## 7. Quick recap

- Joining user text into a query lets the text become code: that's SQL injection.
- One search term bypassed the owner filter; a `UNION` read the users table.
- Derived queries and `@Query` with `:name` parameters send values separately and are safe.
- Values that can't be parameters, like a sort column, go through an allowlist.
- Automated tools like ARTEX try injection payloads on every text parameter.

## 8. Next up

That `UNION` printed every password in plain text, and nothing stopped anyone from guessing them either. [11.6 Safe logins: tokens, sessions, and rate limiting](06-auth-sessions-jwt-and-rate-limiting.md) adds a login endpoint that hands out tokens, guesses at it one curl at a time, then puts a limit on guessing and hashes the passwords.
