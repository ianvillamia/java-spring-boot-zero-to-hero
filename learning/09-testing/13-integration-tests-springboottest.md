# 9.13 Integration tests with @SpringBootTest

> Builds on: [9.12 Repository tests with @DataJpaTest](12-repository-tests-datajpatest.md), [9.11 Controller tests with @WebMvcTest](11-controller-tests-webmvctest.md), and the `TransferIntegrationTest` and context-caching section in [6.3 Testing](../06-mid-level/03-testing.md). Lesson 6.3 called `TransferService` directly inside a full context. This lesson sends a real transfer through **every** layer, from HTTP to PostgreSQL, and deals with the hard parts: cleaning up data that really committed, the two ways to run the web layer, and keeping the suite fast.

## 1. What it is

An **integration test** checks that several real parts work together. `@SpringBootTest` starts the **whole** application context: every bean, every configuration class, every auto-configuration, just as `BankApplication` does at startup (lesson [3.2](../03-fundamentals/02-main-class-and-springbootapplication.md)).

Combined with:

- **`@AutoConfigureMockMvc`**, which adds a `MockMvc` bean so the test can send HTTP requests to the full app;
- **Testcontainers**, which provides a real PostgreSQL;

a test can do what a client does: send `POST /api/transfers`, then look in the database to see that the money really moved.

## 2. Why it matters

Each slice test so far replaced something with a mock. The controller test mocked `TransferService`; the service test mocked the repositories; the repository test had no service. Every test passed, but nobody checked the **joins between them**:

- Does the real `TransferService` bean get the real `BankProperties` from `application.yml`?
- Does the `@Transactional` proxy (lessons [5.3](../05-data/03-transactions.md) and [6.1](../06-mid-level/01-aop-and-proxies.md)) wrap the transfer, so both balances and both history rows are saved together?
- Do the JSON names in the request match what the service expects, with the real security rules in front?

An integration test answers these in one go. It's slower, so a bank keeps only a few, for the paths where a failure costs the most: transfers, deposits, withdrawals.

## 3. How it works

### 3.1 What `@SpringBootTest` does, step by step

1. **Find the configuration.** Spring looks for a class marked `@SpringBootConfiguration` (which `@SpringBootApplication` includes), starting in the test's package and moving up. It finds `BankApplication` in `com.example.bank`.
2. **Build the full context.** Component scanning, all auto-configuration, `application.yml`, profiles: everything the real app does.
3. **Connect to the database.** The Testcontainers PostgreSQL, through `@ServiceConnection` (lesson [9.14](14-testcontainers.md)).
4. **Run Flyway**, which creates the tables.
5. **Cache the context** (section 3.4), then inject `@Autowired` fields into the test and run it.

### 3.2 Two ways to run the web layer

`@SpringBootTest` has a `webEnvironment` setting:

| Setting | What it starts | How the test sends requests |
|---|---|---|
| `MOCK` (the default) | No real server; a mock servlet environment | `MockMvc`, with `@AutoConfigureMockMvc` |
| `RANDOM_PORT` | A real embedded server on a free port | A real HTTP client, with the port from `@LocalServerPort` |
| `DEFINED_PORT` | A real server on the configured port | A real HTTP client |
| `NONE` | No web environment at all | Call beans directly |

`MOCK` with `MockMvc` is enough for most bank tests: everything from the security filters to the database is real, and it's faster than a real server. `RANDOM_PORT` is worth it when you need to test what only a real server does, such as real network timeouts or the actual HTTP connection.

### 3.3 Cleanup: data that really commits

In `@DataJpaTest`, each test rolled back (lesson 9.12). An integration test is different, and that difference is the point.

You **could** put `@Transactional` on the test. With `MOCK`, MockMvc runs the request on the **same thread** as the test, so the service's `@Transactional` would **join** the test's transaction instead of starting its own, and everything would roll back at the end. But then the transfer **never commits**, which is exactly the thing a bank wants to test. Commit-time checks and after-commit listeners would never run.

With `RANDOM_PORT`, it's worse: the server handles the request on **its own thread**, with its own transaction, which commits. The test's `@Transactional` can't roll it back, so the data stays even though the test looks transactional.

So integration tests usually **don't** use `@Transactional`. They clean up themselves:

- **Delete rows before each test**, in foreign-key order (history, then accounts, then customers). Doing it in `@BeforeEach` instead of `@AfterEach` means a crashed earlier test can't leave the next one with dirty tables.
- Or run a SQL script with `@Sql` (lesson [9.15](15-test-data-builders-and-fixtures.md)).

### 3.4 Keeping it fast: the context cache, in more depth

Lesson 6.3 explained that Spring reuses a context when a test class has **exactly the same** configuration. What counts as configuration is the **cache key**. It includes:

- the configuration classes, and anything added with `@Import`;
- active profiles (`@ActiveProfiles`) and test properties (`@TestPropertySource`, the `properties` attribute of `@SpringBootTest`);
- the set of `@MockitoBean` and `@MockitoSpyBean` fields;
- the `webEnvironment` setting.

Change any of these, and Spring starts another context. The cache holds up to 32 contexts by default; when it's full, the least recently used one is closed.

Practical rules for the bank:

- Put the shared setup for all integration tests in **one place**, such as a common base class or a shared `@TestConfiguration` with the container (lesson 9.14), so every class has the same cache key.
- Keep `@MockitoBean` out of integration tests where you can. Each different mock set is a new context, and a mocked bean also means the test isn't fully integrated anymore.
- Avoid `@DirtiesContext`, which throws a context away after use.

## 4. Banking example

```java
package com.example.bank.transfer;

// Imports left out for the Boot 4 test annotations and the Testcontainers PostgreSQL module.

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class TransferIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17");

    @Autowired MockMvc mockMvc;
    @Autowired CustomerRepository customerRepository;
    @Autowired AccountRepository accountRepository;
    @Autowired TransactionRepository transactionRepository;

    @MockitoBean JwtDecoder jwtDecoder;   // jwt() skips decoding; no identity provider needed

    private Account from;
    private Account to;

    @BeforeEach
    void cleanTablesAndCreateAccounts() {
        transactionRepository.deleteAllInBatch();
        accountRepository.deleteAllInBatch();
        customerRepository.deleteAllInBatch();

        Customer owner = customerRepository.save(
                new Customer("Test Customer", "test@example.com", Instant.EPOCH));
        Account fromAccount = new Account("ACC-1001", owner, Instant.EPOCH);
        fromAccount.deposit(new BigDecimal("200.00"));
        from = accountRepository.save(fromAccount);
        to = accountRepository.save(new Account("ACC-1002", owner, Instant.EPOCH));
    }

    private ResultActions postTransfer(Long fromId, Long toId, String amount) throws Exception {
        String body = """
                {"fromAccountId": %d, "toAccountId": %d, "amount": %s}
                """.formatted(fromId, toId, amount);
        return mockMvc.perform(post("/api/transfers")
                .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_CUSTOMER")))
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    @Test
    void transferMovesMoneyAndWritesHistoryInTheDatabase() throws Exception {
        // Arrange: done by cleanTablesAndCreateAccounts()

        // Act
        ResultActions result = postTransfer(from.getId(), to.getId(), "50.00");

        // Assert
        result.andExpect(status().isOk())
              .andExpect(jsonPath("$.amount").value(50.00));
        assertThat(accountRepository.findById(from.getId()).orElseThrow().getBalance())
                .isEqualByComparingTo("150.00");
        assertThat(accountRepository.findById(to.getId()).orElseThrow().getBalance())
                .isEqualByComparingTo("50.00");
        assertThat(transactionRepository.findByAccountIdOrderByCreatedAtDesc(from.getId()))
                .extracting(Transaction::getType)
                .containsExactly(TransactionType.TRANSFER_OUT);
        assertThat(transactionRepository.findByAccountIdOrderByCreatedAtDesc(to.getId()))
                .extracting(Transaction::getType)
                .containsExactly(TransactionType.TRANSFER_IN);
    }

    @Test
    void refusedTransferReturns422AndChangesNothingInTheDatabase() throws Exception {
        // Arrange: done by cleanTablesAndCreateAccounts()

        // Act
        ResultActions result = postTransfer(from.getId(), to.getId(), "500.00");

        // Assert
        result.andExpect(status().is(422));
        assertThat(accountRepository.findById(from.getId()).orElseThrow().getBalance())
                .isEqualByComparingTo("200.00");
        assertThat(accountRepository.findById(to.getId()).orElseThrow().getBalance())
                .isEqualByComparingTo("0.00");
        assertThat(transactionRepository.count()).isZero();
    }
}
```

Points to notice:

- **The Arrange step uses repositories, the Act step uses HTTP, and the Assert step uses both.** The response shows what the client sees; the repositories show what's really in the database **after the commit**. Each `findById` runs in its own short transaction, so it reads committed data.
- **Nothing in the bank's code is mocked.** The only mock is the `JwtDecoder`, which stands in for the identity provider: a system outside the bank. `jwt()` provides the logged-in user, exactly as in lesson 9.11.
- **The cleanup runs first**, in foreign-key order, so a previous crash can't break this test, and the unique email and account numbers can be reused.
- **`refusedTransferReturns422AndChangesNothingInTheDatabase`** goes through the whole chain: real validation, the real service, the real `Account.withdraw` throwing, the real `GlobalExceptionHandler` returning 422, and the real database left as it was.

**What this test doesn't prove.** In `TransferService`, the balance check in `withdraw` happens **before** anything is written. So the refused transfer would leave the database unchanged even without `@Transactional`. To prove that a rollback undoes work **already done**, a test needs a failure that happens **after** the first write, and this transfer path has none. Don't claim more for a test than it really checks.

**Which tests belong here.** The rule from lesson [9.1](01-why-we-test-and-the-test-pyramid.md) holds: if a slice or unit test can prove it, put it there. Every validation error and every exception mapping is already covered by `TransferControllerTest`. Here, only the paths where the layers' **cooperation** is the risk.

## 5. Common beginner mistakes

- **Using `@SpringBootTest` for everything.** It's the slowest kind. Most behavior belongs in unit and slice tests.
- **Putting `@Transactional` on integration tests and thinking it proves commits.** It rolls back instead, and the service joins the test's transaction. With `RANDOM_PORT`, it doesn't even roll back the server's work.
- **No cleanup.** Data from one test makes another fail, often only when tests run in a certain order.
- **Cleaning up in the wrong order.** Deleting accounts before their history rows breaks the foreign key.
- **Different mock sets in every integration test class.** Each set starts a new context and slows the suite down.
- **Reading back data through the same object you saved.** Always reload with `findById` after the Act step, so you see what the database holds.

## 6. Interview corner

### Q1. When is a `@SpringBootTest` worth its cost?
- **What it is:** A test that starts the full application context, usually with a real database, to check that the layers work together.
- **The goal:** Cover a few critical paths end to end, and leave the details to faster tests.
- **Banking example:** `TransferIntegrationTest` sends `POST /api/transfers` through security, validation, the service, and PostgreSQL, then checks both balances and both history rows.

### Q2. What is the difference between `MOCK` and `RANDOM_PORT`?
- **What it is:** `MOCK` runs no real server and uses MockMvc on the test's thread; `RANDOM_PORT` starts a real server on a free port, which handles requests on its own threads.
- **The goal:** Use `MOCK` for speed; use `RANDOM_PORT` when you need real HTTP behavior.
- **Banking example:** The transfer test uses `MOCK` with `@AutoConfigureMockMvc`; a test of real connection timeouts would need `RANDOM_PORT`.

### Q3. Why don't integration tests usually use `@Transactional` for cleanup?
- **What it is:** A test-level transaction is rolled back, so the code under test never commits; with a real server, it doesn't even cover the server's transaction.
- **The goal:** Test real commits, and clean up explicitly instead.
- **Banking example:** `TransferIntegrationTest` deletes history, accounts, and customers in `@BeforeEach`, so each transfer really commits and the test can read the committed balances.

### Q4. How do you keep a suite of Spring tests fast?
- **What it is:** Spring caches contexts by their configuration; every different combination of imports, profiles, properties, and mock beans starts a new one.
- **The goal:** Share one configuration across many test classes so they reuse the same context.
- **Banking example:** All integration tests use the same container setup and the same single `@MockitoBean JwtDecoder`, so they share one context.

## 7. Quick recap

- `@SpringBootTest` starts the whole app; add `@AutoConfigureMockMvc` to send requests with MockMvc.
- Arrange with repositories, act through HTTP, assert on both the response and the reloaded database rows.
- Don't rely on `@Transactional` for cleanup; delete rows in foreign-key order in `@BeforeEach`.
- `MOCK` is faster; `RANDOM_PORT` runs a real server on its own threads.
- Keep one shared configuration so the context cache works; keep integration tests few.

## 8. Next up

Three lessons have used `@Container` and `@ServiceConnection` without looking inside. [9.14 Testcontainers](14-testcontainers.md) explains how the container starts, how Spring finds it, and how to share one container across the whole suite.
