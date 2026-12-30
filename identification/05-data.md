# Part 5 · Data

Identification items for [learning/05-data](../learning/05-data). Format: see [README.md](README.md).

## foreign-key

- lesson: 5.1
- answer: `foreign key`
- aliases: `FOREIGN KEY`, `FK`
- v1: A column rule that only allows values that already exist as the primary key of another table. (two words)
- v2: note.notebook_id may only hold the id of a real notebook, so a note for notebook 99 is refused. What is the notebook_id column called? (two words)
- explanation: Declared with REFERENCES notebook (id). The database checks it on every insert, update and delete, so no writer can skip it.

## left-join

- lesson: 5.1
- answer: `LEFT JOIN`
- aliases: `LEFT OUTER JOIN`
- v1: The join that keeps every row of the table after FROM, filling the other side with NULL when nothing matches. (two words)
- v2: Listing every notebook with its notes, the empty Trip notebook disappears with an inner join. Which join keeps it, with null for the note columns? (two words)
- explanation: INNER JOIN keeps only rows that found a partner. Start FROM the table you want every row of.

## rollback

- lesson: 5.1
- answer: `ROLLBACK`
- v1: The SQL statement that throws away every change made since BEGIN, as if none of them happened.
- v2: Inside BEGIN, an UPDATE with no WHERE just renamed all four notes. Which statement undoes it before anything is kept?
- explanation: It only helps inside a transaction. With auto-commit, each statement is already saved, and there is nothing left to undo.

## row-mapper

- lesson: 5.2
- answer: `RowMapper`
- v1: The Spring interface whose one method turns the current row of a query result into a Java object, used with JdbcTemplate.
- v2: Your hand-written SELECT on the note and notebook tables returns rows, and you need a NoteRow record for each one. What do you pass to jdbcTemplate.query to build each record?
- explanation: It copies each column into a field by hand, which is the repetitive work JPA takes off your hands.

## entity

- lesson: 5.2
- answer: `@Entity`
- v1: JPA annotation that marks a class whose objects are stored as rows of a database table and managed by Hibernate.
- v2: The Notebook class should be saved to and loaded from the notebook table by JPA. Which annotation goes on the class first?
- explanation: It needs a primary-key field and a no-args constructor; import it from jakarta.persistence, not javax.

## id

- lesson: 5.2
- answer: `@Id`
- v1: JPA annotation that marks the field holding the table's primary key.
- v2: In the Notebook class, the Long field that maps to the primary key needs which annotation?
- explanation: Every entity needs exactly one; pair it with @GeneratedValue to let the database create the key.

## generated-value

- lesson: 5.2
- answer: `@GeneratedValue`
- v1: JPA annotation that lets the database (or a sequence) create the primary key, with a strategy such as IDENTITY.
- v2: You don't want to pick note ids yourself; the database should hand out 1, 2, 3 from an identity column. Which annotation with strategy = GenerationType.IDENTITY goes on the id field?
- explanation: With IDENTITY the database assigns the key on insert, so the field is null until the row is saved.

## column

- lesson: 5.2
- answer: `@Column`
- v1: JPA annotation that customises how one field is stored: its database name, nullable, length, unique, precision and scale.
- v2: A note's title must be stored as VARCHAR(100) NOT NULL, the same as in the hand-written SQL. Which annotation with nullable = false and length = 100 goes on the title field?
- explanation: Without it JPA uses defaults from the field name; use it to make the schema explicit and match your migration.

## many-to-one

- lesson: 5.2
- answer: `@ManyToOne`
- v1: JPA relationship annotation for "lots of these belong to one of those"; the owning side, which holds the foreign key.
- v2: Many notes belong to one notebook, and each note row stores notebook_id. Which annotation goes on the notebook field in Note?
- explanation: It loads eagerly by default, so set fetch = FetchType.LAZY to avoid surprise queries.

## join-column

- lesson: 5.2
- answer: `@JoinColumn`
- v1: JPA annotation, placed next to @ManyToOne, that names the foreign key the link is stored in and can forbid it from being empty.
- v2: The Note.notebook field must be stored in notebook_id, and a note may never be saved without one. Which annotation sets name = "notebook_id" and nullable = false?
- explanation: It marks the owning side: Hibernate fills that foreign key from this field only.

## one-to-many

- lesson: 5.2
- answer: `@OneToMany`
- v1: JPA relationship annotation for "one of these has a list of those", usually the inverse side of a two-way link.
- v2: Notebook should hold a List of its notes, read from the notebook_id link that Note.notebook already maps. Which annotation goes on the notes list, with mappedBy = "notebook"?
- explanation: Its list is lazy by default and is never read when saving; the owning side fills the foreign key.

## jpa-repository

- lesson: 5.2
- answer: `JpaRepository`
- v1: The Spring Data interface you extend to get save, findById, findAll, delete and paging for an entity without writing any implementation.
- v2: You write interface NotebookRepository extends ___<Notebook, Long> and can call findById straight away. Which interface fills the blank?
- explanation: Spring Data builds the implementation at startup, including queries derived from method names like existsByTitleIgnoreCase.

## query

- lesson: 5.2
- answer: `@Query`
- v1: Spring Data annotation that holds hand-written JPQL for a repository method, for questions too long for a method name.
- v2: A name like findByNotebookNameOrderByCreatedAtDesc is getting silly, so you write the JPQL yourself on a NoteRepository method. Which annotation holds it?
- explanation: JPQL talks about classes and fields, like n.notebook.name, and Hibernate turns it into SQL with the joins.

## create-drop

- lesson: 5.2
- answer: `create-drop`
- v1: The ddl-auto value that builds the tables from the entities at startup and removes them again at shutdown.
- v2: Every start of the Notes app on in-memory H2 begins with empty notebook and note tables, and stopping it removes them. Which ddl-auto value does that?
- explanation: Fine on your own machine. Production uses validate or none, and Flyway, Liquibase or a DBA's scripts change the tables.

## sequence-generator

- lesson: 5.2
- answer: `@SequenceGenerator`
- aliases: `SequenceGenerator`
- v1: JPA annotation that names the database sequence an id comes from, and how many ids Hibernate takes per call with allocationSize.
- v2: Note ids should come from the note_seq sequence, 50 at a time. Which annotation, next to @GeneratedValue(strategy = GenerationType.SEQUENCE), names note_seq?
- explanation: Hibernate fetches a block of ids ahead of time, so inserts can be batched. The sequence's INCREMENT BY must match allocationSize.

## transient

- lesson: 5.2
- answer: `@Transient`
- v1: JPA annotation for a field that has no column: Hibernate never saves it or loads it.
- v2: Note gets a preview field built in Java from its content, and it must never become a column. Which annotation goes on it?
- explanation: Without it, Hibernate expects a column for the field. Import it from jakarta.persistence.

## big-decimal

- lesson: 5.2
- answer: `BigDecimal`
- v1: The Java type for exact decimal values, such as money, mapped to a NUMERIC(19,2) column instead of a double.
- v2: A note in the Trip notebook records a cost of 249.99, and 0.1 + 0.2 must never come out as 0.30000000000000004. Which Java type holds the cost?
- explanation: Build it from a string, like new BigDecimal("249.99"). A double can't hold most decimal fractions exactly.

## transactional

- lesson: 5.3
- answer: `@Transactional`
- v1: Wraps a method in a database transaction: all its changes commit together, or a runtime exception rolls every one of them back.
- v2: addNotes saves three notes into a notebook; if the third title is taken, the first two must disappear too. Which annotation goes on addNotes?
- explanation: It works through a proxy, so it applies to public methods called from another bean, and by default rolls back on unchecked exceptions.

## n-plus-one

- lesson: 5.4
- answer: `N+1`
- aliases: `N+1 problem`, `N+1 query problem`, `N plus 1`
- v1: The performance bug where one query loads a list, then one more query runs for each item in it to load a lazy relation.
- v2: GET /notebooks with 50 notebooks sends 51 SELECT statements: one for the list, then one per notebook for its notes. What is this problem called?
- explanation: It hides in loops over lazy relations; fix it with JOIN FETCH, @EntityGraph or a DTO query.

## join-fetch

- lesson: 5.4
- answer: `JOIN FETCH`
- aliases: `fetch join`
- v1: The JPQL keyword pair that loads a relation in the same query as its parent, instead of one extra query per row. (two words)
- v2: You rewrite the query as select nb from Notebook nb left ___ nb.notes so the notes arrive in the same SELECT. Which two keywords fill the blank?
- explanation: It is the most direct fix for N+1; take care when combining it with paging.

## entity-graph

- lesson: 5.4
- answer: `@EntityGraph`
- v1: Spring Data annotation that names the relationships to load together with the entity, for one repository method only, through attributePaths.
- v2: You want NotebookRepository.findAll() to bring each notebook's notes in the same SELECT, without writing any JPQL. Which annotation with attributePaths = "notes" goes on it?
- explanation: The mapping stays lazy everywhere else; only this method loads more.

## lazy-initialization-exception

- lesson: 5.4
- answer: `LazyInitializationException`
- v1: The Hibernate error thrown when code touches a lazy relation after the persistence context (the session) has already closed.
- v2: listNotebooks lost its @Transactional, Open Session in View is off, and NotebookResponse.from(notebook) reads notebook.getNotes(). Which exception is thrown?
- explanation: Load what you need inside the transaction, with JOIN FETCH or a DTO query, instead of relying on an open session.

## osiv

- lesson: 5.4
- answer: `Open Session in View`
- aliases: `OSIV`, `open-in-view`, `spring.jpa.open-in-view`
- v1: The Spring Boot behaviour, true by default, that keeps the persistence context open for the whole web request until the response is written.
- v2: A notebook's notes still load lazily in your controller after the service's transaction has ended, and Boot logs a WARN about it at every startup. Which default behaviour is doing that?
- explanation: It hides N+1 queries and holds a database connection for the whole request; the course turns it off.

## flyway

- lesson: 5.5
- answer: `Flyway`
- v1: The database migration tool that runs versioned SQL scripts like V1__create_notebook_and_note.sql in order and records which ones already ran.
- v2: You need to add a pinned column to the note table on every database, in a tracked, repeatable way, instead of ddl-auto: update. Which migration tool does the course use?
- explanation: Each migration runs once and is recorded in a history table, so every database ends up with the same schema.
