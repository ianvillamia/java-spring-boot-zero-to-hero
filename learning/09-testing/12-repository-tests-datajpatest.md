# 9.12 Repository tests with @DataJpaTest

> Builds on: [9.11 Controller tests with @WebMvcTest](11-controller-tests-webmvctest.md), the `AccountRepositoryTest` in [6.3 Testing](../06-mid-level/03-testing.md), [5.2 JPA and Hibernate](../05-data/02-jpa-hibernate-entities-relationships.md), and [5.5 Flyway migrations](../05-data/05-flyway-migrations.md). Lesson 6.3 showed one repository test. This lesson explains what the JPA slice loads, why each test rolls back, the persistence-context trap that makes repository tests lie, and what is worth testing in a repository at all.

## 1. What it is

A **repository test** checks that your queries return the right rows from a **real database**. `@DataJpaTest` starts the **JPA slice** of Spring: only what's needed to talk to the database.

The pieces:

- **`@DataJpaTest`** loads entities, repositories, the `EntityManager`, a `DataSource` (the object that hands out database connections), the transaction manager, and Flyway. No controllers, no services.
- **`TestEntityManager`** is a test helper around JPA's `EntityManager` (lesson 5.2). It lets you insert rows and control the **persistence context**, JPA's in-memory cache of loaded entities.
- **Testcontainers** provides a real PostgreSQL in Docker, so the queries run on the same database engine as production (lesson [9.14](14-testcontainers.md) covers it fully).

## 2. Why it matters

Every service test so far has **stubbed** the repository. `when(accountRepository.findByOwnerId(1L)).thenReturn(...)` says "pretend the query returns this". Nothing has checked that the query really does.

Things only a repository test can catch:

- A JPQL `@Query` with a mistake in its logic, like `or` where `and` was meant. It starts fine and returns the wrong accounts.
- A derived query whose name means something different from what you thought. `findByAccountIdOrderByCreatedAtDesc` must give the **newest** row first; one wrong word and statements are upside down.
- A migration that forgot a constraint. Without a `UNIQUE` on `account_number`, two accounts can share a number.
- SQL that works on one database and fails on PostgreSQL. That's why lesson 6.3 insists on the real engine.

## 3. How it works

### 3.1 What `@DataJpaTest` does, step by step

1. **Build a small context** with JPA, Spring Data repositories, a `DataSource`, a transaction manager, Flyway, and a `TestEntityManager`. Your `@Service`, `@Controller`, and other `@Component` beans are left out.
2. **Choose a database.** By default, `@DataJpaTest` tries to replace your database with an in-memory one. The bank wants real PostgreSQL, so the test says `@AutoConfigureTestDatabase(replace = Replace.NONE)`, as in lesson 6.3, and a Testcontainers PostgreSQL provides the connection.
3. **Run Flyway.** The migrations from lesson 5.5 create the tables, exactly as they would in production. So the test also checks the migrations.
4. **For each test, open a transaction.** `@DataJpaTest` is itself `@Transactional`. Every test method runs inside a transaction (lesson [5.3](../05-data/03-transactions.md)).
5. **After each test, roll it back.** Every row the test inserted disappears. The next test starts with empty tables.
6. **Log the SQL.** `@DataJpaTest` prints the SQL Hibernate sends, which helps you see what a query really does.

Steps 4 and 5 are why repository tests don't need cleanup code, and why they can't affect each other.

### 3.2 The persistence-context trap

Within one transaction, JPA keeps every entity it has loaded or saved in the **persistence context** (also called the **first-level cache**). If you ask for the same entity again, you get the **same Java object** back, and `findById` may not even run SQL.

In a test, that means this can pass without proving anything:

```java
Account saved = accountRepository.save(new Account("ACC-1001", owner, Instant.EPOCH));
Account found = accountRepository.findById(saved.getId()).orElseThrow();   // same object, from memory
```

`found` is the object you just saved, straight from memory. The test would pass even if a column were missing from the table.

The fix uses two `TestEntityManager` methods:

- **`flush()`** sends all pending changes to the database now, as SQL `INSERT` and `UPDATE` statements, inside the still-open transaction.
- **`clear()`** empties the persistence context, so the next read must go to the database and build **new** objects from the rows.

`persistAndFlush(entity)` does the insert and the flush in one call. After `clear()`, whatever the test reads really came from PostgreSQL.

### 3.3 The rollback trap

The automatic rollback is convenient, but it hides one thing: the transaction **never commits**. Anything that only happens at commit time isn't tested. With PostgreSQL, the constraints in the bank's migrations (`NOT NULL`, `UNIQUE`, `CHECK`, foreign keys) are checked when the SQL runs, so a `flush()` is enough to trigger them. But commit-time behavior, such as `@TransactionalEventListener` handlers (lesson [6.6](../06-mid-level/06-async-and-scheduling.md)), needs a test that really commits: lesson [9.13](13-integration-tests-springboottest.md).

### 3.4 What to test in a repository, and what not

**Test:**

- Your own `@Query` methods.
- Derived queries with ordering, several conditions, or joins (`findByOwnerId` follows `owner` to its `id`).
- Database constraints that protect important rules, like a unique account number.

**Don't test:**

- `save`, `findById`, `delete` themselves. They come from Spring Data's `SimpleJpaRepository` (lesson 5.2), which has its own tests.
- That a derived query **name** is valid. Spring Data checks method names at startup, so a typo already fails every Spring test.

### 3.5 Setting up rows that the entity won't let you create

`Account` has no method to freeze an account, so a test can't create a `FROZEN` account through the entity. For test data like that, write the row directly with SQL. `TestEntityManager.getEntityManager()` gives the real `EntityManager`, which can run a **native query** (plain SQL, not JPQL). Spring's `@Sql` annotation, which runs a SQL file before a test, is another option (lesson [9.15](15-test-data-builders-and-fixtures.md)).

## 4. Banking example

```java
package com.example.bank.account;

// Imports left out: the Boot test annotations live in Boot 4's JPA test module,
// and PostgreSQLContainer in the Testcontainers PostgreSQL module.

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Testcontainers
class AccountRepositoryTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17");

    @Autowired TestEntityManager entityManager;
    @Autowired AccountRepository accountRepository;

    private Customer owner;
    private Customer otherOwner;

    @BeforeEach
    void createCustomers() {
        owner = entityManager.persist(new Customer("Test Customer", "test@example.com", Instant.EPOCH));
        otherOwner = entityManager.persist(new Customer("Other Customer", "other@example.com", Instant.EPOCH));
    }

    @Test
    void findByAccountNumberReadsTheRowFromTheDatabase() {
        // Arrange
        Account account = new Account("ACC-1001", owner, Instant.EPOCH);
        account.deposit(new BigDecimal("250.00"));
        entityManager.persistAndFlush(account);
        entityManager.clear();

        // Act
        Optional<Account> found = accountRepository.findByAccountNumber("ACC-1001");

        // Assert
        assertThat(found).hasValueSatisfying(a -> {
            assertThat(a).isNotSameAs(account);
            assertThat(a.getBalance()).isEqualByComparingTo("250.00");
            assertThat(a.getStatus()).isEqualTo(AccountStatus.ACTIVE);
        });
    }

    @Test
    void findByAccountNumberForUnknownNumberIsEmpty() {
        // Arrange: no accounts saved

        // Act
        Optional<Account> found = accountRepository.findByAccountNumber("ACC-9999");

        // Assert
        assertThat(found).isEmpty();
    }

    @Test
    void findByOwnerIdReturnsOnlyThatOwnersAccounts() {
        // Arrange
        entityManager.persist(new Account("ACC-1001", owner, Instant.EPOCH));
        entityManager.persist(new Account("ACC-1002", owner, Instant.EPOCH));
        entityManager.persist(new Account("ACC-2001", otherOwner, Instant.EPOCH));
        entityManager.flush();
        entityManager.clear();

        // Act
        List<Account> accounts = accountRepository.findByOwnerId(owner.getId());

        // Assert
        assertThat(accounts).extracting(Account::getAccountNumber)
                            .containsExactlyInAnyOrder("ACC-1001", "ACC-1002");
    }

    @Test
    void findOwnerAccountsByStatusFiltersOnOwnerAndStatus() {
        // Arrange
        entityManager.persist(new Account("ACC-1001", owner, Instant.EPOCH));
        Account frozen = entityManager.persist(new Account("ACC-1002", owner, Instant.EPOCH));
        entityManager.persist(new Account("ACC-2001", otherOwner, Instant.EPOCH));
        entityManager.flush();
        entityManager.getEntityManager()
                     .createNativeQuery("UPDATE accounts SET status = 'FROZEN' WHERE id = :id")
                     .setParameter("id", frozen.getId())
                     .executeUpdate();
        entityManager.clear();

        // Act
        List<Account> active = accountRepository.findOwnerAccountsByStatus(owner.getId(), AccountStatus.ACTIVE);

        // Assert
        assertThat(active).extracting(Account::getAccountNumber)
                          .containsExactly("ACC-1001");
    }

    @Test
    void twoAccountsCannotShareANumber() {
        // Arrange
        accountRepository.saveAndFlush(new Account("ACC-1001", owner, Instant.EPOCH));

        // Act
        Throwable thrown = catchThrowable(() ->
                accountRepository.saveAndFlush(new Account("ACC-1001", otherOwner, Instant.EPOCH)));

        // Assert
        assertThat(thrown).isInstanceOf(DataIntegrityViolationException.class);
    }
}
```

What each test proves:

- **`findByAccountNumberReadsTheRowFromTheDatabase`** uses `persistAndFlush` and `clear` (section 3.2). `isNotSameAs(account)` proves the result is a new object built from the row, so the balance really made the trip through the `NUMERIC(19, 4)` column and back. `isEqualByComparingTo` matters here: the column has 4 decimal places, so the value read back is `250.0000`, which isn't `equals` to `250.00` (lesson [9.4](04-assertions-with-assertj.md)).
- **`findByOwnerIdReturnsOnlyThatOwnersAccounts`** includes an account of another customer as a **distractor**: a row that must **not** come back. Without it, a query that returned every account would pass too.
- **`findOwnerAccountsByStatusFiltersOnOwnerAndStatus`** has three rows that test the two conditions: one matches both, one has the wrong status, one has the wrong owner. Only the first may come back. The frozen account is set up with SQL, because the entity has no way to freeze itself (section 3.5).
- **`twoAccountsCannotShareANumber`** proves the `UNIQUE` constraint from the Flyway migration exists. `saveAndFlush` forces the `INSERT` to run now. The repository's proxy translates the database error into Spring's `DataIntegrityViolationException`.

And the history query on `TransactionRepository`, where **order** is the whole point. It fits in the same class, with `@Autowired TransactionRepository transactionRepository` added next to the other fields:

```java
@Test
void historyComesBackNewestFirst() {
    // Arrange
    Account account = entityManager.persist(new Account("ACC-1001", owner, Instant.EPOCH));
    entityManager.persist(new Transaction(account, TransactionType.DEPOSIT,
            new BigDecimal("100.00"), new BigDecimal("100.00"), Instant.parse("2026-03-01T09:00:00Z")));
    entityManager.persist(new Transaction(account, TransactionType.TRANSFER_OUT,
            new BigDecimal("30.00"), new BigDecimal("70.00"), Instant.parse("2026-03-01T10:00:00Z")));
    entityManager.flush();
    entityManager.clear();

    // Act
    List<Transaction> history = transactionRepository.findByAccountIdOrderByCreatedAtDesc(account.getId());

    // Assert
    assertThat(history).extracting(Transaction::getType)
                       .containsExactly(TransactionType.TRANSFER_OUT, TransactionType.DEPOSIT);
}
```

The rows are inserted **oldest first**, so a query that forgot `Desc`, or returned rows in insert order, would fail. `containsExactly` checks the order (lesson 9.4).

## 5. Common beginner mistakes

- **Forgetting `flush()` and `clear()`.** The test reads from the persistence context, not the database, and passes without proving anything.
- **Testing on an in-memory database.** The default replacement gives you a different engine from production. Use `replace = NONE` and PostgreSQL in a container.
- **No distractor rows.** A filter test where every row should match can't catch a missing filter.
- **Testing Spring Data's own methods.** `save` and `findById` already work. Spend the time on your queries and constraints.
- **Expecting data from one test in the next.** Every test is rolled back. Each one inserts what it needs.
- **Assuming rollback tests commit-time behavior.** It doesn't. Event listeners that run after commit need a test that commits.
- **Comparing money read from the database with `isEqualTo`.** The column's scale changes the `BigDecimal`. Use `isEqualByComparingTo`.

## 6. Interview corner

### Q1. What does `@DataJpaTest` load, and how does it keep tests independent?
- **What it is:** A slice with JPA, repositories, a `DataSource`, a transaction manager, Flyway, and `TestEntityManager`. Each test runs in a transaction that is rolled back afterwards.
- **The goal:** Test queries against a real database quickly, with no cleanup code.
- **Banking example:** `AccountRepositoryTest` inserts accounts for two customers in each test; the rollback removes them before the next test.

### Q2. Why call `flush()` and `clear()` in a repository test?
- **What it is:** `flush()` sends pending SQL to the database; `clear()` empties the persistence context so the next read builds new objects from the rows.
- **The goal:** Make sure the test checks what the database returns, not the Java object still in memory.
- **Banking example:** After `persistAndFlush` and `clear`, `findByAccountNumber("ACC-1001")` returns a new `Account` whose balance came from the `NUMERIC` column.

### Q3. What should you test in a repository?
- **What it is:** Your own `@Query` methods, derived queries with ordering or several conditions, and important database constraints. Not Spring Data's built-in methods.
- **The goal:** Spend test effort where your code can be wrong.
- **Banking example:** `findOwnerAccountsByStatus` with a distractor for each condition, history ordered newest first, and the unique account number.

### Q4. Why use a real PostgreSQL instead of an in-memory database?
- **What it is:** Testcontainers runs the production engine in Docker for the test, and Flyway runs the real migrations on it.
- **The goal:** Queries, types, and constraints behave exactly as in production.
- **Banking example:** The `UNIQUE` on `account_number` and the `NUMERIC(19, 4)` money column are tested exactly as PostgreSQL enforces them.

## 7. Quick recap

- `@DataJpaTest` loads only the JPA slice and rolls back every test; use `replace = NONE` with PostgreSQL in a container.
- Flush and clear before reading, or the test reads from memory instead of the database.
- Test your own queries and constraints; add distractor rows that must not come back.
- Rollback means no commit, so commit-time behavior needs an integration test.
- Use `isEqualByComparingTo` for money read back from a `NUMERIC` column.

## 8. Next up

Each layer is now tested on its own. [9.13 Integration tests with @SpringBootTest](13-integration-tests-springboottest.md) starts the whole bank and sends a real transfer through every layer at once.
