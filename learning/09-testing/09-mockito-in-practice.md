# 9.9 Mockito in practice

> Builds on: [9.8 Mockito basics](08-mockito-basics.md). Lesson 9.8 created mocks by hand and only stubbed them. This lesson adds the annotations that remove the setup code, explains what they do behind the scenes, and shows how to make a mock throw and how to check what the service did with `verify`.

## 1. What it is

These are the Mockito tools you'll use in almost every service test:

| Tool | What it does |
|---|---|
| `@ExtendWith(MockitoExtension.class)` | Plugs Mockito into JUnit, so it prepares the annotated fields before each test and checks for mistakes after it |
| `@Mock` | "Create a mock of this field's type" |
| `@InjectMocks` | "Create the class under test, and pass the mocks into its constructor" |
| `when(...).thenReturn(...)` | Make a call return a prepared value |
| `when(...).thenThrow(...)` | Make a call throw an exception |
| `verify(mock).method(...)` | Check that a call happened |
| `times(n)`, `never()` | Check how many times it happened |
| `verifyNoInteractions(mock)` | Check that a mock wasn't used at all |

## 2. Why it matters

A service method does two kinds of work:

- It **returns** something: an `AccountResponse` with the new balance. You check that by looking at the result, as in lesson 9.8.
- It **causes effects** in its dependencies: `deposit` must save exactly one `Transaction` row. If it forgets, the balance changes but the history is wrong. If it saves twice, the statement shows a deposit that didn't happen. The return value can't tell you either way.

`verify` checks these effects. Just as important, it checks that **nothing** happens on error paths: a refused withdrawal must write no history at all. And `thenThrow` lets you test what happens when the database fails, which you can't easily make a real database do on demand.

## 3. How it works

### 3.1 What `MockitoExtension` does, step by step

`@ExtendWith` is JUnit's way of plugging in an **extension**: a class that JUnit calls at certain moments in the lifecycle from lesson [9.6](06-test-lifecycle-and-setup.md). `MockitoExtension` hooks in like this:

1. **JUnit creates the test instance** (a new one per test).
2. **Before `@BeforeEach`, the extension scans the fields.** For each `@Mock` field, it creates a fresh mock and puts it in the field.
3. **For the `@InjectMocks` field, it builds the class under test** (section 3.2).
4. **JUnit runs `@BeforeEach` and the test.** The mocks are ready to use.
5. **After the test, the extension checks how Mockito was used** and fails the test if it finds a mistake, such as an unused stub (section 3.3).

Because the mocks are new for every test, a stub set up in one test can never leak into another.

### 3.2 How `@InjectMocks` builds the object, and its trap

`@InjectMocks` tries **constructor injection** first:

1. It picks the constructor with the **most parameters**.
2. For each parameter, it looks for a `@Mock` (or `@Spy`) field of a matching type.
3. If it finds one, it passes it. **If it doesn't, it passes `null`**, and carries on without any error.

`AccountService` takes an `AccountRepository`, a `TransactionRepository`, and a `Clock`. If the test has mocks for the two repositories and a plain `Clock` field (not a mock), `@InjectMocks` passes `null` for the clock. The test compiles and starts. Then `deposit` calls `Instant.now(clock)` and fails with a `NullPointerException`.

So the rule is:

- When **every** constructor parameter can be a mock, `@InjectMocks` is fine.
- When the class needs a **real** object, such as a fixed `Clock` or a `BankProperties` record, build it yourself in `@BeforeEach`. It's one line, and nothing is hidden.

### 3.3 Strict stubs: Mockito catches your mistakes

By default, `MockitoExtension` uses **strict stubs**. It fails the test in two situations:

- **An unused stub.** You stubbed `findById(1L)`, and the test never called it. Mockito reports an `UnnecessaryStubbingException` after the test. An unused stub is either leftover noise or a sign that the code didn't take the path you think.
- **A stub called with different arguments.** You stubbed `findById(1L)`, and the code called `findById(2L)`. Mockito throws a `PotentialStubbingProblem` right at the call, pointing at both the stub and the real call.

That second one solves the confusing failure from lesson 9.8, where a mismatched stub looked like "account not found".

You can turn strictness off with `lenient()` or `@MockitoSettings(strictness = Strictness.LENIENT)`. Avoid it unless you have a clear reason: it hides exactly the mistakes above.

### 3.4 Making a mock throw

`thenThrow` makes a stubbed call throw instead of returning:

```java
when(accountRepository.findById(1L))
        .thenThrow(new DataAccessResourceFailureException("Database is down"));
```

`DataAccessResourceFailureException` is one of Spring's data-access exceptions, the kind a repository throws when it can't reach the database. With this stub, the test can check that the service doesn't swallow the error or save half the work.

For a `void` method, `when(...)` can't work, because there's no return value to pass to it (lesson 9.8). Use the `do...` family, which names the answer first and the call second:

```java
doThrow(new DataAccessResourceFailureException("Database is down"))
        .when(someMock).someVoidMethod(any());
```

### 3.5 What `verify` does, step by step

Every call to a mock is **recorded**: the method, the arguments, and the order.

```java
verify(transactionRepository, times(1)).save(any(Transaction.class));
```

1. `verify(transactionRepository, times(1))` doesn't check anything yet. It returns the mock in a special **verification mode**.
2. The next call, `.save(any(Transaction.class))`, isn't executed. Mockito treats it as a **description** of the call you're looking for.
3. Mockito searches the recorded calls for ones that match the description, and counts them.
4. If the count isn't what you asked for, the test fails. The message lists the calls that did happen, which helps a lot when debugging.

The counting options:

- `verify(mock).save(...)` is the same as `times(1)`.
- `times(2)`: exactly twice.
- `never()`: not at all, the same as `times(0)`.
- `atLeastOnce()`: one or more.

And for whole mocks:

- `verifyNoInteractions(mock)`: the mock wasn't called at all.
- `verifyNoMoreInteractions(mock)`: every call made was already verified. Use it rarely, because it makes a test fail when harmless calls change (lesson [9.10](10-mockito-deeper.md) covers over-verification).

### 3.6 Stub or verify? Not both for the same call

If you stub `findById(1L)` and the test only passes when the service uses that account, the stub is already proven. Adding `verify(accountRepository).findById(1L)` repeats it. Verify calls that **change** something (`save`, sending an email, publishing an event), or calls that must **not** happen. Stub calls that **read** something.

## 4. Banking example

`AccountServiceTest` with the extension. The repositories are `@Mock` fields. Because `AccountService` also needs a real fixed `Clock`, the service is built in `@BeforeEach` (section 3.2).

```java
package com.example.bank.account;

import com.example.bank.account.dto.AccountResponse;
import com.example.bank.customer.Customer;
import com.example.bank.transaction.Transaction;
import com.example.bank.transaction.TransactionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataAccessResourceFailureException;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AccountServiceTest {

    @Mock AccountRepository accountRepository;
    @Mock TransactionRepository transactionRepository;

    private final Clock clock = Clock.fixed(Instant.parse("2026-03-01T10:00:00Z"), ZoneOffset.UTC);
    private AccountService accountService;
    private Account account;

    @BeforeEach
    void setUp() {
        accountService = new AccountService(accountRepository, transactionRepository, clock);

        Customer owner = new Customer("Test Customer", "test@example.com", Instant.EPOCH);
        account = new Account("ACC-1001", owner, Instant.EPOCH);
        account.deposit(new BigDecimal("100.00"));
    }

    @Test
    void depositAddsToBalanceAndSavesOneHistoryRow() {
        // Arrange
        when(accountRepository.findById(1L)).thenReturn(Optional.of(account));

        // Act
        AccountResponse response = accountService.deposit(1L, new BigDecimal("50.00"));

        // Assert
        assertThat(response.balance()).isEqualByComparingTo("150.00");
        verify(transactionRepository, times(1)).save(any(Transaction.class));
    }

    @Test
    void depositToUnknownAccountSavesNothing() {
        // Arrange
        when(accountRepository.findById(99L)).thenReturn(Optional.empty());

        // Act
        Throwable thrown = catchThrowable(() -> accountService.deposit(99L, new BigDecimal("50.00")));

        // Assert
        assertThat(thrown).isInstanceOf(AccountNotFoundException.class);
        verify(transactionRepository, never()).save(any());
    }

    @Test
    void withdrawalAboveBalanceSavesNothingAndKeepsBalance() {
        // Arrange
        when(accountRepository.findById(1L)).thenReturn(Optional.of(account));

        // Act
        Throwable thrown = catchThrowable(() -> accountService.withdraw(1L, new BigDecimal("500.00")));

        // Assert
        assertThat(thrown).isInstanceOf(InsufficientFundsException.class);
        assertThat(account.getBalance()).isEqualByComparingTo("100.00");
        verify(transactionRepository, never()).save(any());
    }

    @Test
    void databaseFailureIsPassedOnAndNothingIsSaved() {
        // Arrange
        DataAccessResourceFailureException databaseDown =
                new DataAccessResourceFailureException("Database is down");
        when(accountRepository.findById(1L)).thenThrow(databaseDown);

        // Act
        Throwable thrown = catchThrowable(() -> accountService.deposit(1L, new BigDecimal("50.00")));

        // Assert
        assertThat(thrown).isSameAs(databaseDown);
        verifyNoInteractions(transactionRepository);
    }

    @Test
    void readingAnAccountWritesNothing() {
        // Arrange
        when(accountRepository.findById(1L)).thenReturn(Optional.of(account));

        // Act
        accountService.getAccount(1L);

        // Assert
        verifyNoInteractions(transactionRepository);
    }
}
```

What each test proves:

- **`depositAddsToBalanceAndSavesOneHistoryRow`** checks both kinds of work: the result (state verification) and the save (**interaction verification**: checking the calls made to a dependency). It doesn't check *what* was saved; lesson 9.10 does that with an `ArgumentCaptor`.
- **`depositToUnknownAccountSavesNothing`** and **`withdrawalAboveBalanceSavesNothingAndKeepsBalance`** prove that error paths leave no history behind. `InsufficientFundsException` comes from the real `Account.withdraw`, not from a mock: the service and the entity are tested together, and only the database is replaced.
- **`databaseFailureIsPassedOnAndNothingIsSaved`** uses `isSameAs` to prove the service passes on the **same** exception, rather than wrapping or swallowing it. `GlobalExceptionHandler` (lesson [3.8](../03-fundamentals/08-error-handling.md)) turns it into a 500 later.
- **`readingAnAccountWritesNothing`** protects a promise: `getAccount` is read-only. It doesn't verify `findById`, because the stub already proves that (section 3.6).

**What these tests can't prove.** Each test runs without Spring, so `@Transactional` does nothing. In the real app, if `save` failed after `account.deposit`, the transaction would roll back the balance change. That rollback can only be tested with a real database and Spring: lesson [9.13](13-integration-tests-springboottest.md).

**The `@InjectMocks` version, and why it's risky here.** This would compile and start:

```java
@Mock AccountRepository accountRepository;
@Mock TransactionRepository transactionRepository;
@InjectMocks AccountService accountService;   // clock is passed as null
```

`getAccount` tests would pass, because `getAccount` never uses the clock. The first `deposit` test would fail with a `NullPointerException` inside `Instant.now(clock)`, far from the real cause. When a class takes a real collaborator, build it by hand.

## 5. Common beginner mistakes

- **Forgetting `@ExtendWith(MockitoExtension.class)`.** The `@Mock` fields stay `null`, and the first stub fails with a `NullPointerException`.
- **Trusting `@InjectMocks` with a non-mock dependency.** It quietly passes `null`. Build the class yourself when it needs a real `Clock` or properties record.
- **Turning off strict stubs to make a test pass.** The `UnnecessaryStubbingException` is usually telling you the test doesn't do what you think.
- **Verifying every stubbed read.** It repeats what the stub already proves and makes tests fragile. Verify writes and must-not-happen calls.
- **Using `when(...)` for a `void` method.** It doesn't compile. Use `doThrow(...).when(mock).method(...)`.
- **Only checking `never()` without checking the exception.** A test that verifies "nothing was saved" should also check *why*, by asserting the exception type.

## 6. Interview corner

### Q1. What do `@Mock`, `@InjectMocks`, and `@ExtendWith(MockitoExtension.class)` do?
- **What it is:** The extension plugs Mockito into JUnit. Before each test, it creates a fresh mock for every `@Mock` field, and builds the `@InjectMocks` object by passing those mocks into its largest constructor.
- **The goal:** Remove repetitive setup code, and get fresh mocks for every test.
- **Banking example:** `@Mock AccountRepository` and `@Mock TransactionRepository` replace the two `mock(...)` calls in `AccountServiceTest`.

### Q2. What happens when `@InjectMocks` can't find a mock for a constructor parameter?
- **What it is:** It passes `null` for that parameter, without an error.
- **The goal:** Know the trap, so you build the object by hand when it needs real collaborators.
- **Banking example:** `AccountService`'s `Clock` would be `null`, and `deposit` would fail with a `NullPointerException` at `Instant.now(clock)`.

### Q3. What is the difference between `verify`, `never()`, and `verifyNoInteractions`?
- **What it is:** `verify(mock).call()` checks a call happened once; `verify(mock, never()).call()` checks a specific call didn't happen; `verifyNoInteractions(mock)` checks the mock wasn't touched at all.
- **The goal:** Check a service's effects on its dependencies, especially that error paths write nothing.
- **Banking example:** A successful deposit verifies one `save`; a deposit to an unknown account verifies `never()` for `save`; `getAccount` verifies no interactions with `TransactionRepository`.

### Q4. What are strict stubs?
- **What it is:** `MockitoExtension`'s default setting, which fails a test for a stub that's never used, or a stubbed method called with different arguments.
- **The goal:** Catch tests that set up the wrong thing, and keep tests free of leftover stubs.
- **Banking example:** Stubbing `findById(1L)` while the service calls `findById(2L)` throws a `PotentialStubbingProblem` that points at both lines.

## 7. Quick recap

- `MockitoExtension` creates fresh `@Mock` fields before each test and checks for stubbing mistakes after it.
- `@InjectMocks` passes `null` for parameters with no matching mock; build the class by hand when it needs a real `Clock` or properties.
- `thenThrow` tests failure paths; `doThrow(...).when(...)` is for `void` methods.
- `verify` with `times`, `never()`, and `verifyNoInteractions` checks effects; stub reads, verify writes.
- Strict stubs report unused and mismatched stubs; don't switch them off to make a test pass.

## 8. Next up

`verify(...).save(any())` proves a row was saved, but not that it was the **right** row. [9.10 Mockito deeper](10-mockito-deeper.md) captures the saved `Transaction` to check its fields, introduces spies, and explains when not to mock at all.
