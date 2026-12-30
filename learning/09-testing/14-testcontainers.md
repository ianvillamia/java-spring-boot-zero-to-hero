# 9.14 Testcontainers

> Builds on: [9.13 Integration tests with @SpringBootTest](13-integration-tests-springboottest.md), [9.12 Repository tests with @DataJpaTest](12-repository-tests-datajpatest.md), and the Testcontainers section of [6.3 Testing](../06-mid-level/03-testing.md). Lesson 6.3 explained why the bank tests on real PostgreSQL instead of an in-memory database. This lesson looks inside: what happens when a container starts, what each annotation does, how Spring finds the database, and how to share one container across the whole test suite.

## 1. What it is

**Testcontainers** is a Java library that starts real software in throwaway **Docker containers** (isolated boxes that run a program with everything it needs) from your tests, and removes them afterwards.

The three annotations:

| Annotation | From | What it does |
|---|---|---|
| `@Testcontainers` | Testcontainers' JUnit 5 module | A JUnit extension that finds `@Container` fields and starts and stops them |
| `@Container` | Testcontainers' JUnit 5 module | Marks a field holding a container to be managed |
| `@ServiceConnection` | Spring Boot's Testcontainers support | Tells Boot to connect the app to this container, with no properties needed |

The dependencies, described in words: Spring Boot's Testcontainers support module, Testcontainers' JUnit 5 module, and Testcontainers' PostgreSQL module, all with `test` scope. Spring Boot manages their versions.

## 2. Why it matters

The bank's queries, Flyway migrations, `NUMERIC(19, 4)` money columns, and pessimistic locks (lesson [8.3](../08-senior/03-concurrency-and-consistency.md)) are written for PostgreSQL. A test against anything else checks a different database.

Before Testcontainers, the options were all poor:

- **An in-memory database**: fast, but a different engine, so tests could pass while production failed.
- **A shared test database**: real PostgreSQL, but tests from different developers and CI runs got in each other's way, and leftover data made tests fail at random.
- **A database installed on every machine**: different versions everywhere, and a setup guide nobody kept up to date.

With Testcontainers, every test run gets a **fresh, private** PostgreSQL of the **exact version** you name, and it disappears afterwards. The only thing a machine needs is Docker.

## 3. How it works

### 3.1 What happens when a container starts, step by step

```java
static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17");
```

Creating the object does nothing yet. When it is **started**:

1. **Find Docker.** Testcontainers looks for a running Docker engine on the machine. If there isn't one, the test fails with a clear error.
2. **Start the reaper**, once per test run. Testcontainers starts a small helper container called **Ryuk**. Its only job is to delete the test containers when the test JVM ends, **even if it crashes**. So you don't end up with forgotten databases running on your machine.
3. **Get the image.** If `postgres:17` isn't on the machine yet, Docker downloads it. This is why the very first run is slow; later runs use the local copy.
4. **Start the container** with a test database, user, and password, and map PostgreSQL's port 5432 to a **random free port** on your machine. Random ports mean several test runs can work side by side without clashing.
5. **Wait until it's ready.** A container can be running before PostgreSQL inside it accepts connections. Testcontainers waits until the database reports that it's ready, so the first query doesn't fail.
6. **Expose the connection details.** The object now knows its JDBC URL (with the random port), username, and password: `getJdbcUrl()`, `getUsername()`, `getPassword()`.

When the container is **stopped**, Docker removes it, with all its data.

### 3.2 `@Testcontainers` and `@Container`: when containers start and stop

`@Testcontainers` registers an extension (lesson [9.9](09-mockito-in-practice.md) explained JUnit extensions) that looks for `@Container` fields:

- A **`static`** `@Container` field is started **once**, before the first test in the class, and stopped after the last one. All tests in the class share it.
- A **non-static** `@Container` field is started and stopped **for every test**. That's a fresh database per test, at the cost of several seconds each time. You almost never want it.

### 3.3 `@ServiceConnection`: how Spring finds the database

Without help, Spring Boot connects to whatever `spring.datasource.url` says in `application.yml`, not to the container. `@ServiceConnection` fixes that:

1. While building the test context, Boot finds the container marked `@ServiceConnection`.
2. From the container's **type**, it works out what kind of service this is. A `PostgreSQLContainer` is a JDBC database.
3. It creates a **`ConnectionDetails`** bean: a small object that answers "what's the URL, username, and password?", by asking the container.
4. Boot's `DataSource` auto-configuration (lesson [2.5](../02-spring-core/05-how-auto-configuration-works.md)) uses a `ConnectionDetails` bean **in preference to** the `spring.datasource.*` properties. So the app's connection pool points at the container.
5. Flyway, JPA, and the repositories all use that `DataSource`, so everything talks to the container.

The same mechanism works for other services Boot supports, such as Kafka (lesson [8.6](../08-senior/06-messaging-event-driven.md)) and Redis.

### 3.4 The older way: `@DynamicPropertySource`

Before `@ServiceConnection`, tests copied the container's details into properties by hand:

```java
@DynamicPropertySource
static void databaseProperties(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", postgres::getJdbcUrl);
    registry.add("spring.datasource.username", postgres::getUsername);
    registry.add("spring.datasource.password", postgres::getPassword);
}
```

It still works, and you'll see it in older code. It's also the fallback for a container Boot has no service connection for. For PostgreSQL, prefer `@ServiceConnection`: less code, and no property names to mistype.

### 3.5 One container for the whole suite

A `static @Container` field belongs to **one** test class. With ten test classes, that's ten PostgreSQL containers, one after another.

The fix is to make the container a **bean** in a shared test configuration:

```java
@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfig {

    @Bean
    @ServiceConnection
    PostgreSQLContainer postgres() {
        return new PostgreSQLContainer("postgres:17");
    }
}
```

What happens:

1. Each test class adds `@Import(TestcontainersConfig.class)`.
2. When Spring builds the context, it creates the container bean, and Boot **starts** it. When the context is closed, Boot stops it.
3. All test classes with the same configuration share **one cached context** (lesson [9.13](13-integration-tests-springboottest.md)), and so share **one container**.

`@TestConfiguration` marks a configuration class meant only for tests; it isn't picked up by normal component scanning. `proxyBeanMethods = false` tells Spring not to wrap the class in a proxy, which isn't needed here and makes startup a little faster.

Sharing a container means sharing a database, so tests must clean up after themselves or roll back (lessons 9.12 and 9.13).

### 3.6 Using the container while developing

The same configuration can run the **app** against a container on your machine, with no local PostgreSQL install. A small class in the **test** source folder:

```java
public class TestBankApplication {

    public static void main(String[] args) {
        SpringApplication.from(BankApplication::main)
                         .with(TestcontainersConfig.class)
                         .run(args);
    }
}
```

`SpringApplication.from(...)` starts the real app's `main`, and `.with(...)` adds the test configuration. Running this class starts PostgreSQL in Docker, then the bank against it.

## 4. Banking example

The shared configuration, in `src/test/java/com/example/bank`:

```java
package com.example.bank;

// Imports left out for Boot's test and Testcontainers support packages.

@TestConfiguration(proxyBeanMethods = false)
public class TestcontainersConfig {

    @Bean
    @ServiceConnection
    PostgreSQLContainer postgres() {
        return new PostgreSQLContainer("postgres:17");
    }
}
```

Lesson 9.13's integration test, now using it instead of its own `@Container` field:

```java
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfig.class)
class TransferIntegrationTest {
    // same fields and tests as in lesson 9.13, without the @Container field
}
```

Lesson 9.12's repository test does the same:

```java
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(TestcontainersConfig.class)
class AccountRepositoryTest {
    // same tests as in lesson 9.12, without the @Container field
}
```

`@Testcontainers` and `@Container` are no longer needed: Spring starts and stops the container as a bean. (The two classes still have different contexts, because a JPA slice and a full app are different configurations, so they each get one container. Every `@SpringBootTest` class with the same setup shares one.)

A quick test that proves the tests really run on PostgreSQL 17, and that Flyway ran:

```java
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(TestcontainersConfig.class)
class DatabaseSetupTest {

    @Autowired TestEntityManager entityManager;

    @Test
    void testsRunOnPostgres17() {
        // Arrange: the container from TestcontainersConfig

        // Act
        Object version = entityManager.getEntityManager()
                                      .createNativeQuery("SELECT version()")
                                      .getSingleResult();

        // Assert
        assertThat(version.toString()).startsWith("PostgreSQL 17");
    }

    @Test
    void flywayCreatedTheAccountsTable() {
        // Arrange: Flyway ran when the context started

        // Act
        Object tables = entityManager.getEntityManager()
                .createNativeQuery("SELECT count(*) FROM information_schema.tables WHERE table_name = 'accounts'")
                .getSingleResult();

        // Assert
        assertThat(((Number) tables).intValue()).isEqualTo(1);
    }
}
```

`SELECT version()` is PostgreSQL's built-in way to report its version. `information_schema.tables` is the standard SQL list of tables in the database, so the second test proves Flyway ran against this container. The class has the same configuration as `AccountRepositoryTest`, so the two share one context and one container.

## 5. Common beginner mistakes

- **Docker not running.** Every container test fails at the start. Check Docker first when all of them fail at once.
- **A non-static `@Container` field.** A new database for every test makes the suite very slow.
- **Using the `latest` image tag.** Tests could suddenly run on a new PostgreSQL version. Name the version you run in production, like `postgres:17`.
- **A container per test class.** Share one through a `@TestConfiguration` bean and the context cache.
- **Forgetting `replace = NONE` in `@DataJpaTest`.** The slice may try to swap in an in-memory database instead of using the container.
- **Assuming a shared container means an empty database.** Earlier tests may have left committed rows. Clean up, or roll back.
- **Writing `spring.datasource.*` properties for the container by hand** when `@ServiceConnection` can do it.

## 6. Interview corner

### Q1. What does Testcontainers do when a test starts a PostgreSQL container?
- **What it is:** It finds Docker, starts the Ryuk reaper, pulls the image if needed, starts the container on a random port, waits until PostgreSQL is ready, and exposes the JDBC URL, username, and password.
- **The goal:** A fresh, private database of the exact production version for every test run, cleaned up even if the run crashes.
- **Banking example:** `postgres:17` starts before the bank's tests, Flyway creates `accounts` and `transactions`, and the container is removed afterwards.

### Q2. What does `@ServiceConnection` do?
- **What it is:** Boot creates a `ConnectionDetails` bean from the container, and its auto-configuration uses it in preference to `spring.datasource.*` properties.
- **The goal:** Connect the app to the container with no properties to write or mistype.
- **Banking example:** The bank's `DataSource`, Flyway, and repositories all point at the container's random port automatically.

### Q3. How do you share one container across many test classes?
- **What it is:** Declare the container as a `@Bean @ServiceConnection` in a `@TestConfiguration`, and `@Import` it in each test class. Boot starts it with the context, and the context cache shares it.
- **The goal:** Start PostgreSQL once per configuration instead of once per class.
- **Banking example:** `TestcontainersConfig` is imported by every integration test, so they share one cached context and one container.

### Q4. `@ServiceConnection` or `@DynamicPropertySource`?
- **What it is:** `@ServiceConnection` lets Boot read the connection from the container; `@DynamicPropertySource` copies values into properties by hand.
- **The goal:** Prefer `@ServiceConnection` where Boot supports the service; fall back to `@DynamicPropertySource` where it doesn't.
- **Banking example:** PostgreSQL uses `@ServiceConnection`; older code in the bank might still register `spring.datasource.url` with `@DynamicPropertySource`.

## 7. Quick recap

- Testcontainers runs real services in throwaway Docker containers; Ryuk removes them even after a crash.
- A `static @Container` field starts once per class; `@ServiceConnection` connects Boot to it with no properties.
- Share one container across the suite with a `@TestConfiguration` bean and `@Import`.
- `SpringApplication.from(BankApplication::main).with(...)` runs the app against the container during development.
- Pin the image version, keep Docker running, and clean up shared data.

## 8. Next up

Every test so far has built its accounts by hand: `new Customer(...)`, `new Account(...)`, `deposit(...)`. [9.15 Test data builders and fixtures](15-test-data-builders-and-fixtures.md) moves that into one helper so tests show only what matters.
