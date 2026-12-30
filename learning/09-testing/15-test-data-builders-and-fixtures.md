# 9.15 Test data builders and fixtures

> Builds on: [9.14 Testcontainers](14-testcontainers.md), [9.6 Test lifecycle and setup](06-test-lifecycle-and-setup.md), and the `@Builder` section of [4.1 Lombok](../04-common-libraries/01-lombok.md). Every test in this part has built its data by hand. This lesson moves that work into one helper, `AccountTestData`, and shows the two classic patterns for it, plus SQL fixtures for database tests.

## 1. What it is

**Test data** is the objects and rows a test needs before it can run: a customer, an account with a balance, a transfer request. Three tools help manage it:

- An **Object Mother** is a class with static methods that return ready-made objects: `AccountTestData.accountWithBalance("100.00")`.
- A **Test Data Builder** is an object that starts with sensible defaults, lets a test change only the values it cares about, then builds the real object: `anAccount().withNumber("ACC-1002").withBalance("250.00").build()`.
- A **fixture** is the fixed starting state a test runs against. It can be built in code (in `@BeforeEach`, lesson 9.6) or loaded from a SQL file with Spring's `@Sql` annotation.

## 2. Why it matters

Look at the Arrange step of a typical service test from this part:

```java
Customer owner = new Customer("Test Customer", "test@example.com", Instant.EPOCH);
Account from = new Account("ACC-1001", owner, Instant.EPOCH);
from.deposit(new BigDecimal("200.00"));
Account to = new Account("ACC-1002", owner, Instant.EPOCH);
```

Four lines, and only one detail matters to the test: `from` holds 200.00. The name, email, creation time, and account numbers are **noise**: values the test needs to compile but doesn't care about. Noise hides the important value, and a reader has to guess which details matter.

It also costs time later. If `Account`'s constructor gets a new parameter, say a currency, every test that calls `new Account(...)` must change. With a builder, **one** method changes.

## 3. How it works

### 3.1 Object Mother

The simplest helper: static methods that return common objects.

```java
public static Account accountWithBalance(String balance) { ... }
public static Account emptyAccount() { ... }
```

It works well while there are only a few kinds of object. The problem shows up as tests grow: `accountWithBalanceForOwner`, `accountWithBalanceAndNumber`, `accountWithBalanceAndNumberForOwner`... one method for every combination. That's when a builder is a better fit.

### 3.2 Test Data Builder, step by step

A builder holds one field per value, each with a **default**:

1. `anAccount()` creates a builder with defaults: number `ACC-1001`, a default owner, balance zero.
2. Each `with...` method changes one field and returns the **same builder**, so calls can be chained.
3. `build()` creates the object through the **real** constructor and methods: `new Account(...)`, then `deposit(balance)` if the balance isn't zero.

Step 3 matters. `Account` has no `setBalance` on purpose (lesson [5.2](../05-data/02-jpa-hibernate-entities-relationships.md)): the only ways to change a balance are `deposit` and `withdraw`. A builder that used reflection to set the balance field directly could create accounts the app never could. Going through the real methods keeps test data **valid by construction**.

It also sets the builder's limits honestly. `Account` has no method to freeze an account, so the builder can't make a `FROZEN` one. For that, database tests use SQL (section 3.5).

### 3.3 Good defaults, and when to say a value anyway

Defaults should be **valid and boring**: an active account, a positive balance or zero, a fixed time like `Instant.EPOCH`. A test that doesn't mention a value is saying "this value doesn't matter here".

The reverse is the important rule: **if the test's result depends on a value, write it in the test**, even if it equals the default. `anAccount().withBalance("0.00")` is better than relying on "the default balance is zero" in a test about withdrawing from an empty account. Someone may change the default later, and the test would then fail for a reason nobody can see.

### 3.4 Why not Lombok's `@Builder` on the entity?

Lombok's `@Builder` (lesson 4.1) can generate a builder for any class. On `Account`, it would be a poor choice for test data:

- It needs a constructor with **every** field, including `balance` and `status`. That would let any code, not only tests, create an account with any balance or status, which skips the rules in `deposit` and `withdraw`.
- It adds test-only convenience to production code.
- It has no defaults unless you add `@Builder.Default` to each field.

A hand-written builder in `src/test/java` keeps production code strict and puts the defaults where tests can see them.

### 3.5 Entities that need an id

In unit tests, entities have no id, because only the database assigns one (`getId()` returns `null`). Most tests don't need one. When one does, for example to check `AccountResponse.id()`, Spring's test support has `ReflectionTestUtils.setField(account, "id", 1L)`, which sets a private field by name. Use it sparingly, inside the builder, so only one place knows the field name.

### 3.6 SQL fixtures with `@Sql`

For database tests, a fixture can be a SQL file:

```java
@Test
@Sql("/sql/accounts-with-one-frozen.sql")
void frozenAccountsAreLeftOut() { ... }
```

Step by step:

1. Before the test method runs, Spring reads the file from the test resources folder.
2. It runs each SQL statement against the test's `DataSource`.
3. If the test runs in a transaction, as in `@DataJpaTest`, the script runs **inside** that transaction, so the rollback removes its rows too.
4. With `executionPhase = Sql.ExecutionPhase.AFTER_TEST_METHOD`, a script runs **after** the test instead, which is useful for cleanup in integration tests.

SQL fixtures can create rows the entities won't, like a `FROZEN` account. Their downside: they must be kept in step with the Flyway migrations by hand, and a reader has to open another file to see the data.

One trap: the bank's id columns are `GENERATED BY DEFAULT AS IDENTITY` (lesson [5.5](../05-data/05-flyway-migrations.md)). If a script inserts a row with an explicit `id` of 1, the database's id counter doesn't move. The next insert through JPA also gets id 1 and fails. So scripts should leave ids to the database, and tests should look rows up by something stable, like the account number.

## 4. Banking example

`AccountTestData`, in `src/test/java/com/example/bank/account`:

```java
package com.example.bank.account;

import com.example.bank.customer.Customer;

import java.math.BigDecimal;
import java.time.Instant;

public final class AccountTestData {

    private AccountTestData() {
    }

    public static Customer aCustomer() {
        return new Customer("Test Customer", "test@example.com", Instant.EPOCH);
    }

    public static AccountBuilder anAccount() {
        return new AccountBuilder();
    }

    public static final class AccountBuilder {

        private String accountNumber = "ACC-1001";
        private Customer owner = aCustomer();
        private BigDecimal balance = BigDecimal.ZERO;
        private Instant createdAt = Instant.EPOCH;

        private AccountBuilder() {
        }

        public AccountBuilder withNumber(String accountNumber) {
            this.accountNumber = accountNumber;
            return this;
        }

        public AccountBuilder ownedBy(Customer owner) {
            this.owner = owner;
            return this;
        }

        public AccountBuilder withBalance(String balance) {
            this.balance = new BigDecimal(balance);
            return this;
        }

        public AccountBuilder createdAt(Instant createdAt) {
            this.createdAt = createdAt;
            return this;
        }

        public Account build() {
            Account account = new Account(accountNumber, owner, createdAt);
            if (balance.signum() > 0) {
                account.deposit(balance);   // through the real method, never a setter
            }
            return account;
        }
    }
}
```

The class is `final` with a private constructor, because it's only a holder for static methods. `withBalance` takes a `String`, so tests can't pass a `double` by accident (lesson [9.7](07-parameterized-tests.md)).

A `TransferServiceTest` Arrange step, before and after:

```java
// Before
Customer owner = new Customer("Test Customer", "test@example.com", Instant.EPOCH);
from = new Account("ACC-1001", owner, Instant.EPOCH);
to = new Account("ACC-1002", owner, Instant.EPOCH);
from.deposit(new BigDecimal("200.00"));

// After
from = anAccount().withNumber("ACC-1001").withBalance("200.00").build();
to = anAccount().withNumber("ACC-1002").withBalance("0.00").build();
```

The test now says exactly what matters: two accounts, one with 200.00 and one empty. The owner, email, and creation time are defaults.

A test using it:

```java
@Test
void transferOfTheWholeBalanceLeavesTheSourceEmpty() {
    // Arrange
    Account from = anAccount().withNumber("ACC-1001").withBalance("200.00").build();
    Account to = anAccount().withNumber("ACC-1002").withBalance("0.00").build();
    when(accountRepository.findById(1L)).thenReturn(Optional.of(from));
    when(accountRepository.findById(2L)).thenReturn(Optional.of(to));

    // Act
    transferService.transfer(new TransferRequest(1L, 2L, new BigDecimal("200.00")));

    // Assert
    assertThat(from.getBalance()).isEqualByComparingTo("0.00");
    assertThat(to.getBalance()).isEqualByComparingTo("200.00");
}
```

In a `@DataJpaTest`, the builder works too, as long as the owner is saved first:

```java
Customer owner = entityManager.persist(aCustomer());
entityManager.persist(anAccount().ownedBy(owner).withBalance("250.00").build());
```

**A SQL fixture for a frozen account**, in `src/test/resources/sql/accounts-with-one-frozen.sql`:

```sql
INSERT INTO customers (full_name, email, created_at)
VALUES ('Test Customer', 'test@example.com', '2026-03-01T09:00:00Z');

INSERT INTO accounts (account_number, owner_id, balance, status, created_at)
SELECT 'ACC-1001', id, 100.00, 'ACTIVE', '2026-03-01T09:00:00Z'
FROM customers WHERE email = 'test@example.com';

INSERT INTO accounts (account_number, owner_id, balance, status, created_at)
SELECT 'ACC-1002', id, 0.00, 'FROZEN', '2026-03-01T09:00:00Z'
FROM customers WHERE email = 'test@example.com';
```

No ids are written; each account finds its owner through the email. The test that uses it:

```java
@Test
@Sql("/sql/accounts-with-one-frozen.sql")
void frozenAccountsAreLeftOutOfTheActiveList() {
    // Arrange: the accounts come from the @Sql script
    Long ownerId = accountRepository.findByAccountNumber("ACC-1001").orElseThrow()
                                    .getOwner().getId();

    // Act
    List<Account> active = accountRepository.findOwnerAccountsByStatus(ownerId, AccountStatus.ACTIVE);

    // Assert
    assertThat(active).extracting(Account::getAccountNumber).containsExactly("ACC-1001");
}
```

Compared with lesson 9.12's version, which froze the account with a native `UPDATE` inside the test, the data is easier to read in one place, at the cost of a second file.

## 5. Common beginner mistakes

- **Builders that bypass the entity's rules**, by setting the balance field with reflection. Build through the real constructor and `deposit`.
- **Relying on a default the test depends on.** If the balance matters, write `withBalance(...)` in the test.
- **Defaults that are unusual or invalid**, like a negative balance or a `null` owner. Every test then has to fix them.
- **One Object Mother method per combination.** When the method names get long, switch to a builder.
- **Putting a Lombok `@Builder` on the entity for tests.** It opens up production code. Keep builders in `src/test/java`.
- **Hard-coding ids in SQL fixtures.** The identity counter doesn't move, and later JPA inserts fail. Look rows up by a stable value.
- **Shared mutable fixtures.** A `static` account changed by one test breaks the next. Builders create a new object every time.

## 6. Interview corner

### Q1. What is a Test Data Builder?
- **What it is:** A helper with a default for every value, `with...` methods to change only what a test cares about, and a `build()` that creates the real object.
- **The goal:** Short tests that show only the values that matter, with one place to change when a constructor changes.
- **Banking example:** `anAccount().withBalance("200.00").build()` creates a valid `Account` through the real constructor and `deposit`.

### Q2. What is the difference between an Object Mother and a Test Data Builder?
- **What it is:** An Object Mother has static methods that each return a fixed, ready-made object; a builder starts from defaults and lets each test change any value.
- **The goal:** Use a mother for a few common cases; use a builder when tests need many combinations.
- **Banking example:** `AccountTestData.aCustomer()` is a mother method; `anAccount().ownedBy(owner).withNumber("ACC-1002")` is a builder.

### Q3. What is a fixture, and what does `@Sql` do?
- **What it is:** A fixture is the fixed starting state for a test. `@Sql` runs a SQL script before (or after) a test method, inside the test's transaction if it has one.
- **The goal:** Set up database state that is hard or impossible to create through the entities.
- **Banking example:** `accounts-with-one-frozen.sql` inserts a `FROZEN` account, which `Account` has no method to create, to test `findOwnerAccountsByStatus`.

## 7. Quick recap

- Noise in the Arrange step hides what matters; move it into a test data helper.
- An Object Mother returns ready objects; a Test Data Builder uses defaults plus `with...` methods.
- Build through the real constructor and methods, so test data is always valid.
- Write the values a test depends on in the test, even when they match a default.
- `@Sql` fixtures can create rows the entities can't; leave ids to the database.

## 8. Next up

You now have every tool this part covers. [9.16 What makes a good test](16-what-makes-a-good-test.md) puts them together: what good tests have in common, test-driven development, and why 100% coverage isn't the goal.
