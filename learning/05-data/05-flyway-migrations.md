# 5.5 Database migrations with Flyway

> Builds on: [5.4 The N+1 problem, lazy vs eager loading](04-n-plus-one-lazy-eager.md). Until now every restart began with an empty in-memory database, so Hibernate could simply rebuild the tables from your classes. This lesson keeps the data between restarts, then tries to change a table that already has rows in it.

## 1. What it is

Real data doesn't disappear at a restart. So when the Notes app gains a feature, like pinning a note to the top of the list, the existing `note` table must change **in place**, with its rows still inside:

```java
private boolean pinned;      // new field on Note: true when the note is pinned
```

```sql
ALTER TABLE note ADD COLUMN pinned BOOLEAN DEFAULT FALSE NOT NULL;
```

A **migration** is a small SQL script like that one: it moves the tables from one version to the next. **Flyway** is a library that runs your migrations in order, exactly once each, and records which ones have run. Spring Boot starts it for you at startup, before Hibernate.

## 2. Why it matters

- **The tables outlive the code.** A notes app keeps its data for years, while its classes change every few weeks.
- **Every copy of the database must follow the same steps.** Your laptop, a test server and production all need the same changes, in the same order, with their rows kept safe.
- **Guessing isn't good enough.** Hibernate can try to change the tables for you, but it guesses from your classes, and section 3.1 shows what happens when it guesses wrong.

## 3. How it works

### 3.1 Break it: keep the data, let Hibernate change the tables

Point the app at a database **file** instead of memory, so the data survives a restart. `create-drop` would wipe that file at every start, so switch Hibernate to `update`. It promises to add whatever is missing and keep what's there:

```yaml
spring:
  datasource:
    url: jdbc:h2:file:./data/notes   # a file in the project folder: survives restarts
  jpa:
    hibernate:
      ddl-auto: update               # Hibernate adds missing tables and columns
```

Start the app, create "Personal" and its "Groceries" note with the curls from lesson 5.2, and restart. The note is still there:

```bash
curl -i http://localhost:8080/notes
```

```
HTTP/1.1 200
Content-Type: application/json

[{"id":1,"title":"Groceries","content":"Milk, eggs","createdAt":"2026-12-21T23:53:13.246939Z","notebookId":1}]
```

Now add the new field to `Note`, `private boolean pinned;`, and restart. Read the startup log carefully:

```
Hibernate: alter table if exists note add column pinned boolean not null
WARN 54548 --- [demo] [           main] o.h.t.s.i.ExceptionHandlerLoggedImpl     : GenerationTarget encountered exception accepting command : Error executing DDL "alter table if exists note add column pinned boolean not null" via JDBC [NULL not allowed for column "PINNED";]
INFO 54548 --- [demo] [           main] com.example.demo.DemoApplication         : Started DemoApplication in 3.134 seconds (process running for 3.36)
```

A `WARN`, then "Started". Everything looks fine until someone asks for the notes:

```bash
curl -i http://localhost:8080/notes
```

```
HTTP/1.1 500
Content-Type: application/json

{"timestamp":"2026-12-21T23:53:28.668Z","status":500,"error":"Internal Server Error","path":"/notes"}
```

```
WARN 54548 --- [demo] [nio-8080-exec-1] org.hibernate.orm.jdbc.error             : Column "N1_0.PINNED" not found; SQL statement:
```

### 3.2 Why: update guesses, and gives up quietly

- **A `boolean` can't be empty, so Hibernate asked for a `NOT NULL` column.** The table already held "Groceries", and the database can't invent a value for that row. It refused the change.
- **Hibernate logged a `WARN` and started anyway.** The column never arrived, so every query that reads notes now fails.
- **Nothing records what changed, or when.** There's no history to review, and no way to replay the same steps on another database.

A rename goes wrong even more quietly. Rename the `content` field to `body`, and `update` doesn't rename anything. It adds a brand-new, empty column next to the old one:

```
Hibernate: alter table if exists note add column body varchar(2000)
```

`GET /notes` now shows `"content":null` for "Groceries". "Milk, eggs" is still in the old `content` column, where the app no longer looks. Undo both changes before you go on.

### 3.3 Fix it: write the changes yourself, as numbered SQL files

Instead of letting Hibernate guess, you write each change as a SQL file, and Flyway runs them. Four steps.

**1. Add Flyway.** In Spring Boot 4 it has its own starter. H2 needs nothing else; for PostgreSQL you'd also add `flyway-database-postgresql`.

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-flyway</artifactId>
</dependency>
```

**2. Write the first migration.** Flyway reads `src/main/resources/db/migration`. Create `V1__create_notebook_and_note.sql` there with the SQL you typed in lesson 5.1 and put in `schema.sql` in lesson 5.2, unchanged:

```sql
CREATE TABLE notebook (
    id    BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    name  VARCHAR(100) NOT NULL
);

CREATE TABLE note (
    id           BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    title        VARCHAR(100) NOT NULL,
    content      VARCHAR(2000),
    created_at   TIMESTAMP WITH TIME ZONE NOT NULL,
    notebook_id  BIGINT NOT NULL REFERENCES notebook (id)
);
```

**3. Stop Hibernate from changing tables.** It should only check them:

```yaml
spring:
  jpa:
    hibernate:
      ddl-auto: validate      # check the tables against the entities; never change them
```

**4. Start from a fresh database, once.** Delete the `data` folder. Its tables were built by `update`, and Flyway won't take over tables it didn't create. If you skip this, startup stops with:

```
Found non-empty schema(s) "PUBLIC" but no schema history table. Use baseline() or set baselineOnMigrate to true to initialize the schema history table.
```

Start the app. Flyway runs first and says what it did (timestamps and logger names trimmed):

```
Schema history table "PUBLIC"."flyway_schema_history" does not exist yet
Successfully validated 1 migration (execution time 00:00.005s)
Creating Schema History table "PUBLIC"."flyway_schema_history" ...
Current version of schema "PUBLIC": << Empty Schema >>
Migrating schema "PUBLIC" to version "1 - create notebook and note"
Successfully applied 1 migration to schema "PUBLIC", now at version v1 (execution time 00:00.004s)
```

Then Hibernate checks the tables against `Notebook` and `Note`, finds they match, and the app starts. Create "Personal" and "Groceries" again. They now live in a table that Flyway built.

### 3.4 Re-run the change that broke: V2 adds pinned

Add `private boolean pinned;` to `Note` again, plus `boolean pinned` to `NoteResponse`. Restart **before** writing any SQL:

```
Schema validation: missing column [pinned] in table [note]
```

This time the app refuses to start, and the message names the exact problem. That's `validate` doing its job: a mismatch stops you at startup, not with a `500` later. Now add `V2__add_pinned_to_note.sql` next to V1:

```sql
ALTER TABLE note ADD COLUMN pinned BOOLEAN DEFAULT FALSE NOT NULL;
```

`DEFAULT FALSE` is the value Hibernate couldn't come up with in section 3.1. Every existing row gets it, so `NOT NULL` holds. Restart:

```
Successfully validated 2 migrations (execution time 00:00.010s)
Current version of schema "PUBLIC": 1
Migrating schema "PUBLIC" to version "2 - add pinned to note"
Successfully applied 1 migration to schema "PUBLIC", now at version v2 (execution time 00:00.007s)
```

```bash
curl -i http://localhost:8080/notes
```

```
HTTP/1.1 200
Content-Type: application/json

[{"id":1,"title":"Groceries","content":"Milk, eggs","createdAt":"2026-12-21T23:54:53.919372Z","pinned":false,"notebookId":1}]
```

"Groceries" survived, and it has `"pinned":false`. Restart once more, and Flyway runs nothing:

```
Current version of schema "PUBLIC": 2
Schema "PUBLIC" is up to date. No migration necessary.
```

### 3.5 Verify: read the history table

How does Flyway know V1 already ran? It keeps a table, `flyway_schema_history`, with one row per migration. Peek at it with the `JdbcTemplate` and `RowMapper` from lesson 5.2, in a throwaway class:

```java
@Component
public class MigrationHistoryPrinter implements CommandLineRunner {
    private final JdbcTemplate jdbcTemplate;

    public MigrationHistoryPrinter(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @Override
    public void run(String... args) {
        jdbcTemplate.query("SELECT * FROM \"flyway_schema_history\"", (rs, rowNum) -> rs.getString("version")
                + " | " + rs.getString("description") + " | " + rs.getString("script") + " | " + rs.getBoolean("success"))
            .forEach(System.out::println);
    }
}
```

```
null | << Flyway Schema History table created >> |  | true
1 | create notebook and note | V1__create_notebook_and_note.sql | true
2 | add pinned to note | V2__add_pinned_to_note.sql | true
```

The first row is Flyway noting that it created the table. Then one row per migration. Flyway created the table name in lower case inside quotes, so H2 needs the quotes too. Each row also stores a **checksum**: a number calculated from the file's contents. Delete the class when you're done.

At every startup, Flyway compares the files in `db/migration` with these rows. It runs the files it hasn't recorded yet, in version order, and checks that the ones it has recorded haven't changed.

### 3.6 The rules that keep migrations safe

**Never edit a migration that has run.** Add a comment to V1 and restart:

```
Migration checksum mismatch for migration version 1
-> Applied to database : -727605596
-> Resolved locally    : 441446457
Either revert the changes to the migration, or run repair to update the schema history.
```

Every database that already ran V1 would refuse to start. Undo the edit. To fix a mistake, write the **next** migration instead. This is called **rolling forward**, and the history shows both the mistake and the fix.

**Rename with a migration, not a guess.** The rename that lost "Milk, eggs" in section 3.2 is one line as `V3__rename_content_to_body.sql`. The data moves with the column:

```sql
ALTER TABLE note RENAME COLUMN content TO body;
```

**Name every file `V<version>__<description>.sql`.** Two underscores. With one, like `V3_rename.sql`, Flyway doesn't treat it as a migration. Versions sort as numbers, so `V10` runs after `V9`.

When several copies of an app run at once, a rename in one step breaks the copies still on the old code. Big teams split it: add the new column and copy the data, switch the code over, and drop the old column in a later release.

## 4. Notes app example

The Notes app after this lesson: the same classes as lesson 5.4, plus `pinned`, with Flyway owning every table change.

```
src/main/resources
├── application.yml
└── db
    └── migration
        ├── V1__create_notebook_and_note.sql   <- the tables from lesson 5.1
        └── V2__add_pinned_to_note.sql         <- adds note.pinned
```

**`application.yml`:**

```yaml
spring:
  application:
    name: demo
  datasource:
    url: jdbc:h2:file:./data/notes     # data survives restarts
  jpa:
    hibernate:
      ddl-auto: validate               # Flyway changes the tables; Hibernate only checks them
    show-sql: true
    open-in-view: false
```

**`V1__create_notebook_and_note.sql`** is section 3.3's SQL. **`V2__add_pinned_to_note.sql`:**

```sql
ALTER TABLE note ADD COLUMN pinned BOOLEAN DEFAULT FALSE NOT NULL;
```

**`Note`** gains the field and its getter. Each line of SQL matches a line of Java, and `validate` checks every one at startup:

```java
private boolean pinned;                     // V2: pinned BOOLEAN DEFAULT FALSE NOT NULL

public boolean isPinned() { return pinned; }
```

| `Note` in Java | `note` in V1 and V2 |
|---|---|
| `@Id @GeneratedValue(strategy = GenerationType.IDENTITY) Long id` | `id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY` |
| `@Column(nullable = false, length = 100) String title` | `title VARCHAR(100) NOT NULL` |
| `@Column(length = 2000) String content` | `content VARCHAR(2000)` |
| `@Column(nullable = false) Instant createdAt` | `created_at TIMESTAMP WITH TIME ZONE NOT NULL` |
| `@ManyToOne @JoinColumn(name = "notebook_id", nullable = false)` | `notebook_id BIGINT NOT NULL REFERENCES notebook (id)` |
| `boolean pinned` | `pinned BOOLEAN DEFAULT FALSE NOT NULL` |

**`NoteResponse`** shows it:

```java
public record NoteResponse(Long id, String title, String content, Instant createdAt,
                           boolean pinned, Long notebookId) {

    public static NoteResponse from(Note note) {
        return new NoteResponse(note.getId(), note.getTitle(), note.getContent(),
                note.getCreatedAt(), note.isPinned(), note.getNotebook().getId());
    }
}
```

**On PostgreSQL**, only the settings change. The same V1 and V2 run there too. The password comes from an environment variable, never from a file in Git (lesson [2.6](../02-spring-core/06-profiles-and-configuration.md)):

```yaml
spring:
  datasource:
    url: jdbc:postgresql://localhost:5432/notes
    username: notes
    password: ${DB_PASSWORD}
```

**What Part 5 built, end to end:**

| Lesson | What changed in the Notes app |
|---|---|
| 5.1 | The `notebook` and `note` tables, typed by hand in SQL and queried with `SELECT`, joins and transactions |
| 5.2 | `notebook` and `note` tables, linked by `notebook_id`; `POST /notebooks`, `GET /notebooks`, `POST /notes` |
| 5.3 | `POST /notebooks/{id}/notes` adds several notes, all or nothing; `PUT /notebooks/{id}` renames with no `save()` |
| 5.4 | `GET /notebooks` and the new `GET /notes` each send one query |
| 5.5 | The tables come from V1 and V2, the data survives restarts, and Hibernate only validates |

## 5. Common beginner mistakes

- **Using `ddl-auto: update` on data you care about.** It can't fill new `NOT NULL` columns or rename anything, and it carries on after a failure with only a `WARN`.
- **Keeping `update` next to Flyway.** Two tools changing the same tables leads to surprises. With Flyway, use `validate`.
- **Editing a migration that already ran.** Every database that ran it stops with a checksum mismatch. Write the next version instead.
- **Adding a `NOT NULL` column with no default to a table with rows.** The database can't fill the existing rows. Add a `DEFAULT`, or add the column as nullable, fill it, then make it `NOT NULL` in a later migration.
- **One underscore instead of two.** `V2_add_pinned.sql` is not a migration to Flyway. Use `V2__`.
- **Testing migrations only on H2 when production runs PostgreSQL.** SQL differs between databases. Run the same files against the real one before you ship.
- **Forgetting the PostgreSQL module.** Without `flyway-database-postgresql`, Flyway can't talk to PostgreSQL and stops at startup.

## 6. Interview corner

### Q1. Why use Flyway instead of ddl-auto: update?
- **What it is:** Flyway runs versioned SQL scripts in order and records each one. `update` lets Hibernate guess changes from the entities.
- **The goal:** Reviewed, repeatable changes with a history, applied the same way on every database.
- **Notes example:** `update` failed to add `pinned` to a table that had rows, logged a `WARN` and started anyway. `V2__add_pinned_to_note.sql` added it with `DEFAULT FALSE`, and the old notes survived.

### Q2. How does Flyway know which migrations to run?
- **What it is:** It compares the files in `db/migration` with the rows in `flyway_schema_history`, checks the checksums of the ones already run, then runs the new ones in version order.
- **The goal:** Each migration runs exactly once on each database, and an edited old one is caught.
- **Notes example:** With V1 recorded, adding V2 made Flyway run only V2. The next restart ran nothing: "Schema is up to date".

### Q3. What does ddl-auto: validate do, and why pair it with Flyway?
- **What it is:** At startup, Hibernate checks that every entity matches a table and column, and fails if one doesn't. It never changes anything.
- **The goal:** Flyway changes the tables; Hibernate only confirms the code still matches them.
- **Notes example:** Adding `pinned` to `Note` before writing V2 stopped startup with `missing column [pinned] in table [note]`.

### Q4. How do you fix a migration that already ran in production?
- **What it is:** Roll forward: leave the old file untouched and add a new migration that makes the fix.
- **The goal:** Every database keeps a matching history, and nothing stops at startup with a checksum mismatch.
- **Notes example:** To rename `content` to `body`, add `V3__rename_content_to_body.sql` with `ALTER TABLE note RENAME COLUMN content TO body`. V1 never changes.

## 7. Quick recap

- Once data must survive restarts, the tables must change in place, with their rows still inside.
- `ddl-auto: update` guesses: it can't fill a new `NOT NULL` column or rename one, and it carries on after a failure with a `WARN`.
- A migration is a versioned SQL file, `V<version>__<description>.sql`, in `db/migration`. Flyway runs new ones in order at startup, before Hibernate.
- `flyway_schema_history` records what ran, with checksums. Never edit a migration that ran; roll forward with the next version.
- With Flyway, set `ddl-auto: validate`: Hibernate checks the tables and refuses to start on a mismatch.

## 8. Next up

That completes the data layer: tables you understand down to the SQL, transactions that never leave half the work saved, lists that load in one query, and a schema that changes safely. Part 6 opens up the trick behind `@Transactional` itself: [6.1 AOP and proxies](../06-mid-level/01-aop-and-proxies.md).
