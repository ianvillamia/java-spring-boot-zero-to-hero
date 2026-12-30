# Part 5 · Data — Part Quiz

Questions for [learning/05-data](../learning/05-data). Format: see [README.md](README.md).

## pq5-foreign-key

- type: identification
- lesson: 5.1
- clue: The rule on note.notebook_id that made the database refuse a note for notebook 99, because no notebook has that id. (two words)
- answer: `foreign key`
- aliases: `FOREIGN KEY`, `FK`
- explanation: It may only hold a value from another table's primary key. The database checks it on every insert, update and delete, whoever sends them.

## pq5-left-join

- type: recall
- lesson: 5.1
- question: Listing every notebook with its note titles, why did the empty Trip notebook vanish with an INNER JOIN?
- model_answer: An INNER JOIN keeps only rows that found a partner on both sides. Trip has no notes, so it had nothing
  to pair with. A LEFT JOIN from notebook keeps every notebook row and fills the note columns with NULL when
  nothing matches, so Trip comes back with a null title.
- key_points:
  - INNER JOIN keeps only rows with a match on both sides
  - LEFT JOIN keeps every row of the table after FROM
  - A missing match comes back as NULL

## pq5-auto-commit

- type: recall
- lesson: 5.1
- question: In the H2 shell, why couldn't ROLLBACK undo an UPDATE on the note table that had no WHERE?
- model_answer: The shell runs in auto-commit: each statement is saved as soon as it finishes, as a transaction of its
  own. The UPDATE was already committed, so ROLLBACK had nothing left to undo. Start with BEGIN instead, read the
  update count, then COMMIT or ROLLBACK.
- key_points:
  - Auto-commit saves each statement as soon as it runs
  - The UPDATE was already committed, so ROLLBACK had nothing to undo
  - BEGIN keeps changes open until COMMIT or ROLLBACK

## pq5-index

- type: recall
- lesson: 5.1
- question: What does an index on note.created_at change for a query that filters on created_at?
- model_answer: Without it, the database reads every row of note and checks each one, a table scan. The index keeps
  created_at sorted with a pointer to each row, so the database jumps straight to the matches. The price is that
  every INSERT and UPDATE must keep the index up to date too.
- key_points:
  - Without an index, every row is read (a table scan)
  - With it, the database jumps straight to the matching rows
  - Each index makes every write a little slower

## pq5-sql-by-hand

- type: recall
- lesson: 5.2
- question: What does JPA save you from, compared with writing every query by hand with JdbcTemplate?
- model_answer: With JdbcTemplate you write each INSERT and SELECT as a string and copy every column into a field
  with a RowMapper, so each column is repeated in many places and a typo only fails when the query runs. JPA maps
  the class to the table once with annotations, and Hibernate writes the SQL.
- key_points:
  - Hand-written SQL repeats every column in each query and RowMapper
  - Typos in SQL strings only fail at runtime
  - JPA maps once with annotations, and Hibernate writes the SQL

## pq5-jpa-hibernate-spring-data

- type: recall
- lesson: 5.2
- question: What is the difference between JPA, Hibernate and Spring Data JPA?
- model_answer: JPA is the standard: the annotations and rules for mapping classes to tables. Hibernate is the
  implementation that writes the SQL and builds the objects. Spring Data JPA writes your repositories for you,
  including queries built from method names like existsByTitleIgnoreCase.
- key_points:
  - JPA is the standard
  - Hibernate is the implementation that writes the SQL
  - Spring Data JPA writes repositories and derived queries

## pq5-mapped-by

- type: identification
- lesson: 5.2
- clue: The attribute on the list side of a two-way link, like Notebook.notes, saying the link is already mapped by a field on the other class.
- answer: `mappedBy`
- explanation: Forget it, and Hibernate invents an extra table for what it thinks is a second link.

## pq5-owning-side

- type: recall
- lesson: 5.2
- question: A note was added to notebook.getNotes(), yet saving it failed with NULL not allowed for column NOTEBOOK_ID. Why?
- model_answer: Hibernate fills the notebook_id column only from the owning side, Note.notebook, the field with
  @JoinColumn. The list on Notebook only mirrors the link and is ignored when saving. Note.notebook was still null,
  so the INSERT sent null and the NOT NULL rule refused it.
- key_points:
  - Only Note.notebook, the field with @JoinColumn, fills notebook_id
  - The list on Notebook only mirrors the link and is ignored on save
  - Set the note's notebook, for example in its constructor

## pq5-ddl-auto-production

- type: recall
- lesson: 5.2
- question: Which ddl-auto settings belong in production?
- model_answer: validate or none, because neither ever changes a table. validate checks at startup that the tables
  match the entities and stops the app if not; none skips the check. create-drop and update are for your own
  machine: create-drop drops every table at shutdown, and update guesses. Production tables change through reviewed
  scripts, run by Flyway or Liquibase or handed to a DBA.
- key_points:
  - validate or none: Hibernate never changes production tables
  - create-drop and update are for local development only
  - Flyway, Liquibase or a DBA's scripts change the tables

## pq5-prod-profile

- type: recall
- lesson: 5.2
- question: How do you stop the Note app's laptop settings, create-drop and show-sql: true, from reaching the production PostgreSQL database?
- model_answer: Put the production settings in application-prod.yml and start the server with
  SPRING_PROFILES_ACTIVE=prod. That file loads on top of application.yml and sets ddl-auto: validate, show-sql: false,
  and a URL, username and password from placeholders like ${DB_PASSWORD}. Write ddl-auto there explicitly: leave it
  out and the create-drop from application.yml still applies.
- key_points:
  - application-prod.yml, switched on with SPRING_PROFILES_ACTIVE=prod, overrides application.yml
  - It sets ddl-auto: validate and show-sql: false
  - Credentials come from placeholders like ${DB_PASSWORD}, never from the file
  - Leaving ddl-auto out lets the create-drop from application.yml still apply

## pq5-version

- type: recall
- lesson: 5.2
- question: How does @Version stop a stale edit of a note from overwriting a newer one?
- model_answer: Hibernate keeps a version number in the row, adds it to every UPDATE as where id=? and version=?, and
  bumps it. If someone else saved first, the version no longer matches, no row is updated, and Spring throws
  ObjectOptimisticLockingFailureException instead of overwriting. Answer it with 409 Conflict.
- key_points:
  - Every UPDATE checks the version and bumps it
  - A stale version matches no row
  - The save throws instead of silently overwriting

## pq5-bigdecimal

- type: recall
- lesson: 5.2
- question: Why does a note's cost of 249.99 belong in a BigDecimal with a NUMERIC(19,2) column, not a double?
- model_answer: A double stores binary fractions, so most decimals are only close: 0.1 + 0.2 prints
  0.30000000000000004. BigDecimal and NUMERIC(19,2) keep exact decimal digits, 19 in all with 2 after the point.
  Build the BigDecimal from a string, because new BigDecimal(249.99) copies the double's error.
- key_points:
  - A double can't hold most decimals exactly
  - BigDecimal and NUMERIC(19,2) keep the exact digits
  - Build a BigDecimal from a string, not from a double

## pq5-half-saved

- type: recall
- lesson: 5.3
- question: Without @Transactional, adding three notes failed on the third title with a 409. Why were the first two notes still saved?
- model_answer: Each repository call, like save, ran in its own small transaction and committed as soon as it
  returned. The exception on the third title stopped the loop, but it could not undo the two commits that had
  already happened. One @Transactional service method makes all three a single transaction, so the failure rolls
  everything back.
- key_points:
  - Each save committed in its own transaction
  - An exception can't undo earlier commits
  - One @Transactional method makes it all or nothing

## pq5-rollback-rules

- type: recall
- lesson: 5.3
- question: By default, which exceptions make a @Transactional method roll back?
- model_answer: Runtime (unchecked) exceptions and Errors roll back. Checked exceptions do not roll back by default;
  the transaction commits. And an exception you catch and swallow inside the method never rolls back, because the
  transaction proxy never sees it.
- key_points:
  - Runtime exceptions roll back
  - Checked exceptions commit by default
  - A caught, swallowed exception never rolls back

## pq5-dirty-checking

- type: identification
- lesson: 5.3
- clue: Hibernate compares each loaded entity with a copy of its original values just before commit, which is why notebook.rename(...) needs no save() call. What is this called? (two words)
- answer: `dirty checking`
- explanation: It only works inside a transaction. Without one, the change stays in memory and is lost.

## pq5-requires-new

- type: identification
- lesson: 5.3
- clue: The propagation setting that pauses the caller's transaction and starts a completely separate one, which commits or rolls back on its own.
- answer: `REQUIRES_NEW`
- aliases: `Propagation.REQUIRES_NEW`
- explanation: The default, REQUIRED, joins the existing transaction instead.

## pq5-n-plus-one

- type: recall
- lesson: 5.4
- question: What is the N+1 problem?
- model_answer: Loading a list takes 1 query, then touching a lazy relation on each item fires 1 more query per item.
  So GET /notebooks with N notebooks sends N+1 queries, and the page gets slower as the data grows.
- key_points:
  - 1 query loads the list
  - Then 1 more query per item when its lazy relation is touched

## pq5-spot-n-plus-one

- type: recall
- lesson: 5.4
- question: How do you spot an N+1 problem?
- model_answer: Turn on show-sql in development, send the request, and count the SQL lines in the console. N+1 is
  invisible in Java code. Test with realistic amounts of data too, because three rows still look fast.
- key_points:
  - Turn on show-sql and count the queries per request
  - N+1 is invisible in Java; tiny test data hides it

## pq5-n-plus-one-fix

- type: recall
- lesson: 5.4
- question: How do you fix an N+1 problem?
- model_answer: Load the relation together with the list, in one query: a left join fetch in a @Query, or an
  @EntityGraph on the repository method. Batch fetching and DTO queries also cut the number of queries.
- key_points:
  - JOIN FETCH or @EntityGraph load it in the same query
  - Batch fetching or a DTO query also help

## pq5-eager-many-to-one

- type: recall
- lesson: 5.4
- question: Why did GET /notes send one extra query per notebook, when NoteResponse only needs the notebook's id?
- model_answer: A @ManyToOne is eager by default, so Hibernate loaded each note's notebook straight away, needed or
  not. With fetch = FetchType.LAZY it puts a proxy in note.notebook that already knows the id, so the list takes one
  query.
- key_points:
  - @ManyToOne is eager by default
  - FetchType.LAZY puts in a proxy that knows the id

## pq5-lazy-initialization-exception

- type: identification
- lesson: 5.4
- clue: The exception you get when code touches a lazy relationship, like notebook.getNotes(), after the persistence context has already closed.
- answer: `LazyInitializationException`
- explanation: Load what you need inside a transactional service method; don't switch the relation to EAGER.

## pq5-ddl-update-risk

- type: recall
- lesson: 5.5
- question: Why did ddl-auto: update fail to add a NOT NULL pinned column to a note table that already had rows?
- model_answer: The existing rows had no value for the new column, and the database can't invent one, so it refused
  the change. Hibernate only logged a WARN and started anyway, so the first query that read notes failed with a
  missing column.
- key_points:
  - Existing rows can't get a value for a new NOT NULL column
  - Hibernate logs a WARN and starts anyway, so queries fail later

## pq5-flyway-history

- type: identification
- lesson: 5.5
- clue: The table Flyway creates on its first run, with one row per applied migration: its version, description, script and a checksum.
- answer: `flyway_schema_history`
- explanation: Flyway compares the checksums at startup to notice an edited migration.

## pq5-never-edit-migration

- type: recall
- lesson: 5.5
- question: Why must you never edit a migration that has already run?
- model_answer: Flyway stores a checksum of every applied migration. Editing the file changes its checksum, so every
  database that already ran it stops at startup with a checksum mismatch.
- key_points:
  - Applied migrations are recorded with checksums
  - Editing one makes startup fail with a checksum mismatch

## pq5-roll-forward

- type: recall
- lesson: 5.5
- question: A migration that already ran has a mistake. How do you fix the schema?
- model_answer: Roll forward. Treat the applied migration as frozen and add a new versioned migration, like
  V3__rename_content_to_body.sql, that makes the change. Flyway runs it once on every database at the next startup.
- key_points:
  - Treat applied migrations as frozen
  - Add a new versioned migration with the change

## pq5-ddl-auto-validate

- type: recall
- lesson: 5.5
- question: Once Flyway manages the schema, which ddl-auto setting should Hibernate use?
- model_answer: validate. Hibernate then only checks at startup that the tables match the entities and never changes the
  schema, because Flyway owns every schema change through versioned SQL scripts.
- key_points:
  - ddl-auto: validate
  - It checks the schema against the entities but never changes it
