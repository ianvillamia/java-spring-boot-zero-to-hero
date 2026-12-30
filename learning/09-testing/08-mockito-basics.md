# 9.8 Mockito basics: testing without a real database

> Builds on: [9.7 Parameterized tests](07-parameterized-tests.md) and [3.4 Service layer](../03-fundamentals/04-service-layer.md). This lesson asks why we need it at all, names the kinds of stand-in objects, and walks through what `when(...).thenReturn(...)` really does, one step at a time.

## 1. What it is

A **test double** is any object that stands in for a real dependency during a test, the way a stunt double stands in for an actor. **Mockito** is a library that creates test doubles for you, while the test runs, from just an interface or class name.

The class we want to test is `AccountService` from lesson 3.4. It needs three things in its constructor:

- an `AccountRepository`, which talks to PostgreSQL;
- a `TransactionRepository`, which also talks to PostgreSQL;
- a `Clock`, which tells the time.

With Mockito, the test gives it doubles for the two repositories, and a real but fixed `Clock`. No database is involved.

## 2. Why it matters

`AccountService.getAccount(id)` contains one decision: if the account exists, turn it into an `AccountResponse`; if it doesn't, throw `AccountNotFoundException`. To test that decision with a real `AccountRepository`, you'd need a running database, a schema, and rows inserted before each test. Then:

- **The test is slow.** Starting Spring and a database takes seconds; a plain unit test takes milliseconds (lesson [9.1](01-why-we-test-and-the-test-pyramid.md)).
- **Some situations are hard to create.** How do you make a real database fail in the middle of a test, to check the error path?
- **A failure is hard to place.** Did the test fail because of the service's logic, the SQL, or the database setup?

With a test double, the test decides exactly what the repository "returns", and the only real code running is the code being tested. Repositories still need their own tests against a real database; that's lesson [9.12](12-repository-tests-datajpatest.md).

## 3. How it works

### 3.1 The five kinds of test double

These names come from the book *xUnit Test Patterns* by Gerard Meszaros, and you'll hear them in interviews:

| Kind | What it does | Banking example |
|---|---|---|
| **Dummy** | Is passed in only to fill a parameter; never used | A `TransactionRepository` passed to `AccountService` in a `getAccount` test, which never saves anything |
| **Stub** | Returns answers you prepared | An `AccountRepository` whose `findById(1L)` returns a prepared `Account` |
| **Spy** | A real object that also records how it was called | A real `StandardFeeCalculator` whose calls you check afterwards (lesson [9.10](10-mockito-deeper.md)) |
| **Mock** | Records calls so the test can check them afterwards | A `TransactionRepository` where the test checks that `save` was called once |
| **Fake** | A simpler working version of the real thing | An in-memory map that behaves like a repository |

People often say "mock" for all of them. In Mockito, one object made with `mock(...)` can act as a dummy, a stub, and a mock in the same test, depending on how you use it.

### 3.2 Why not write a fake repository by hand?

A fake can be a good choice for a **small** interface. `FeeCalculator` from lesson [2.3](../02-spring-core/03-dependency-injection.md) has a single method, so a lambda (a short inline function) is a complete fake:

```java
FeeCalculator flatFee = amount -> new BigDecimal("1.00");
```

No library needed. But `AccountRepository` extends `JpaRepository`, which brings dozens of methods: `findById`, `findAll`, `save`, `saveAll`, `delete`, `count`, `existsById`, paging and sorting versions, and more. A hand-written fake would have to implement all of them, mostly with code nobody uses. Worse, it might behave differently from the real one in small ways, and tests would pass against the fake while the app fails against PostgreSQL.

Mockito avoids both problems: it implements every method for you, and each one does nothing unless the test says otherwise.

### 3.3 What a fresh mock does

`mock(AccountRepository.class)` creates a class at runtime that sends every call to Mockito's handler. Before you set anything up, each method returns an "empty" default: `null` for most objects, `0` for numbers, `false` for booleans, empty lists, and `Optional.empty()` for `Optional`.

That last default matters for `AccountService`. An un-stubbed `findById` returns `Optional.empty()`, so the service throws `AccountNotFoundException`. If you forget to stub, or stub the wrong id, the failure looks like "account not found", not like a forgotten stub.

### 3.4 What `when(...).thenReturn(...)` does, step by step

```java
when(accountRepository.findById(1L)).thenReturn(Optional.of(account));
```

Java evaluates the code inside the brackets first, so this line runs in this order:

1. **`accountRepository.findById(1L)` runs on the mock.** The mock's handler records the call: "method `findById`, argument `1L`". It remembers this as the **most recent call**, and returns the default, `Optional.empty()`.
2. **`when(...)` receives that `Optional.empty()`.** It ignores the value. What it really uses is the call Mockito just remembered. It returns an object that waits for the answer.
3. **`.thenReturn(Optional.of(account))` attaches the answer** to the remembered call. Mockito stores the rule: "when `findById` is called with an argument equal to `1L`, return this".
4. **Later, the service calls `findById(1L)`.** The handler looks through the stored rules, finds one whose method and arguments match, and returns the prepared `Optional`.

Two consequences follow from this:

- `when(...)` must contain a call **on a mock**. On a real object, there's no handler to remember the call, so Mockito reports an error.
- A `void` method returns nothing, so it can't go inside `when(...)`. For those, Mockito uses a different order: `doThrow(...).when(mock).method(...)`. Lesson 9.9 shows it.

### 3.5 How Mockito decides whether a call matches

When the service calls the mock, Mockito compares each argument with the stored rule using `equals`. For `Long` ids, that works as expected.

For `BigDecimal`, it's a trap. `equals` on `BigDecimal` also compares the **scale** (the number of digits after the point), so `new BigDecimal("50")` and `new BigDecimal("50.00")` are **not** equal (lesson [9.4](04-assertions-with-assertj.md)). A stub or check written with `50` won't match a call made with `50.00`.

When you need "any value" or a custom rule, use **argument matchers**:

- `any()` or `any(Account.class)`: any value.
- `eq(1L)`: equal to this value.
- `argThat(amount -> amount.compareTo(new BigDecimal("50")) == 0)`: any value for which this check is true.

### 3.6 The matcher rule: all or nothing

If one argument in a call uses a matcher, **every** argument in that call must use one:

```java
when(accountRepository.findOwnerAccountsByStatus(1L, any()))         // wrong: mixes 1L and a matcher
when(accountRepository.findOwnerAccountsByStatus(eq(1L), any()))     // right
```

Why: matchers like `any()` don't pass a real value. Behind the scenes, each matcher call puts a rule on Mockito's internal list and returns a placeholder such as `null`. When the mock is then called, Mockito counts the rules on that list. If there are fewer rules than arguments, it can't tell which argument each rule belongs to, so it throws an `InvalidUseOfMatchersException`.

### 3.7 How Mockito creates mocks: the inline mock maker

Since Mockito 5, the default way Mockito builds mocks is the **inline mock maker**. Instead of generating a subclass, it changes the bytecode of the real class while the test runs, using the Java **instrumentation** API (a JVM feature that lets an agent modify classes after they're loaded). An **agent** is a small add-on loaded into the JVM. This is what allows Mockito to mock `final` classes, which a subclass can't extend.

On Java 21, loading an agent while the program is already running prints a warning in the test output, and future Java versions plan to block it by default. Mockito's documentation explains how to load it as an agent from the start, through the Maven Surefire plugin configuration. The warning doesn't fail your tests, but don't be surprised when you see it.

## 4. Banking example

A complete test of `AccountService`, creating the mocks by hand so every step is visible. (Lesson 9.9 shows the shorter annotation style.)

```java
package com.example.bank.account;

import com.example.bank.account.dto.AccountResponse;
import com.example.bank.customer.Customer;
import com.example.bank.transaction.TransactionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AccountServiceTest {

    private final Clock clock = Clock.fixed(Instant.parse("2026-03-01T10:00:00Z"), ZoneOffset.UTC);
    private final Customer owner = new Customer("Test Customer", "test@example.com", Instant.EPOCH);

    private AccountRepository accountRepository;
    private TransactionRepository transactionRepository;
    private AccountService accountService;

    @BeforeEach
    void setUp() {
        accountRepository = mock(AccountRepository.class);         // stub: will return accounts
        transactionRepository = mock(TransactionRepository.class); // dummy in these tests
        accountService = new AccountService(accountRepository, transactionRepository, clock);
    }

    @Test
    void getAccountReturnsTheAccountAsAResponse() {
        // Arrange
        Account account = new Account("ACC-1001", owner, Instant.EPOCH);
        account.deposit(new BigDecimal("250.00"));
        when(accountRepository.findById(1L)).thenReturn(Optional.of(account));

        // Act
        AccountResponse response = accountService.getAccount(1L);

        // Assert
        assertThat(response.accountNumber()).isEqualTo("ACC-1001");
        assertThat(response.ownerName()).isEqualTo("Test Customer");
        assertThat(response.balance()).isEqualByComparingTo("250.00");
        assertThat(response.status()).isEqualTo(AccountStatus.ACTIVE);
    }

    @Test
    void getAccountForUnknownIdThrowsNotFound() {
        // Arrange
        when(accountRepository.findById(99L)).thenReturn(Optional.empty());

        // Act
        Throwable thrown = catchThrowable(() -> accountService.getAccount(99L));

        // Assert
        assertThat(thrown).isInstanceOf(AccountNotFoundException.class)
                          .hasMessage("Account 99 was not found");
    }
}
```

What each piece is doing:

- **`accountRepository` is a stub.** The test prepares its answers, and the assertions check the **result** (`response`), not the calls. This is called **state verification**: checking what came out.
- **`transactionRepository` is a dummy here.** `getAccount` never uses it, but the constructor needs one.
- **The `Account`, the `Customer`, and the `Clock` are real.** They're simple, fast objects. Mocking them would only make the test harder to read (lesson 9.10 explains when not to mock).
- **The `Optional.empty()` stub in the second test isn't strictly needed**, because that's the default (section 3.3). Writing it anyway makes the situation, "no such account", visible in the Arrange step.
- **`account.getId()` is `null`** in these tests, because no database gave the account an id. That's why the test doesn't check `response.id()`. Checking ids belongs in repository tests.

**A stub that never matches, and what it looks like.** If the Arrange step said `findById(1L)` but the Act step called `getAccount(2L)`, the mock would return its default `Optional.empty()`, and the test would fail with `AccountNotFoundException`. The message would point at the service, not at the mismatched stub. When a mocked test fails with "not found" or a `NullPointerException`, check the stubbed arguments first. (Lesson 9.9 shows how Mockito's strict stubs catch this for you.)

## 5. Common beginner mistakes

- **Calling `when(...)` on a real object.** Only mocks remember calls. Mockito reports an error saying the argument to `when()` must be a method call on a mock.
- **Mixing matchers and plain values** in one call, like `findOwnerAccountsByStatus(1L, any())`. Use `eq(1L)` for the plain value.
- **Stubbing with a `BigDecimal` of a different scale.** `50` and `50.00` don't match by `equals`. Use the same scale or `argThat(...)` with `compareTo`.
- **Forgetting the defaults.** An un-stubbed method returns `null`, `0`, `false`, empty, or `Optional.empty()`. That can make a missing stub look like a bug in the service.
- **Mocking simple objects** like `Account`, `TransferRequest`, or `Clock`. Create real ones; they're cheap and they make tests honest.
- **Trusting a mocked test to prove the SQL works.** A stubbed `findById` proves nothing about the real query. That needs a repository test.

## 6. Interview corner

### Q1. What is a test double, and what kinds are there?
- **What it is:** An object that stands in for a real dependency in a test. The common kinds are dummy, stub, spy, mock, and fake.
- **The goal:** Test one class on its own, fast, with full control over what its dependencies do.
- **Banking example:** In `AccountServiceTest`, `AccountRepository` is a stub returning a prepared `Account`, and `TransactionRepository` is a dummy that only fills the constructor.

### Q2. What is the difference between a stub and a mock?
- **What it is:** A stub supplies answers, and the test checks the result. A mock records calls, and the test checks the calls.
- **The goal:** Use a stub when the result tells you enough; use a mock when the important effect is a call to a dependency, such as saving a row.
- **Banking example:** `findById` is stubbed to test `getAccount`'s response; `TransactionRepository.save` is verified to prove `deposit` wrote a history row (lesson 9.9).

### Q3. Why must all arguments use matchers if one does?
- **What it is:** Each matcher puts a rule on Mockito's internal list and passes a placeholder value. Mockito pairs the rules with the arguments by position, so it needs one rule per argument.
- **The goal:** Avoid ambiguous stubs, and the `InvalidUseOfMatchersException` that Mockito throws for them.
- **Banking example:** `findOwnerAccountsByStatus(eq(1L), any())` works; `findOwnerAccountsByStatus(1L, any())` doesn't.

### Q4. Why not hand-write a fake `AccountRepository`?
- **What it is:** `AccountRepository` inherits dozens of methods from `JpaRepository`, and a fake must implement all of them.
- **The goal:** Keep tests short, and avoid a fake that behaves subtly differently from the real database.
- **Banking example:** A one-method interface like `FeeCalculator` is easy to fake with a lambda; a repository is better mocked in unit tests and tested for real in `@DataJpaTest`.

## 7. Quick recap

- A test double stands in for a real dependency: dummy, stub, spy, mock, or fake.
- Mock only the slow edges, like repositories; keep `Account`, `Customer`, and `Clock` real.
- `when(mock.call(...))` works by remembering the most recent call on the mock, then attaching an answer to it.
- Arguments are matched with `equals` (watch `BigDecimal` scale); with matchers, use one for every argument.
- An un-stubbed method returns an empty default, which can make a wrong stub look like "not found".

## 8. Next up

Creating mocks by hand works, but it's repetitive, and so far we've only stubbed. [9.9 Mockito in practice](09-mockito-in-practice.md) adds the annotations, error stubs, and `verify` to check what the service did.
