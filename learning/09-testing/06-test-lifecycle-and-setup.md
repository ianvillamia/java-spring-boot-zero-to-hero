# 9.6 Test lifecycle and setup

> Builds on: [9.5 Testing edge cases and exceptions](05-edge-cases-and-exceptions.md). This lesson covers `@BeforeEach`, `@DisplayName`, and `@Nested`: exactly when JUnit calls each one, and how to use them to keep `AccountTest` short and well organized.

## 1. What it is

The **test lifecycle** is the order in which JUnit creates test objects and calls methods around your tests. You can hook into it with annotations:

| Annotation | Runs | Typical use |
|---|---|---|
| `@BeforeEach` | Before **every** test method | Create a fresh account for each test |
| `@AfterEach` | After **every** test method | Clean up something a test changed outside the test object |
| `@BeforeAll` | Once, before **all** tests in the class | Build something slow and safe to share |
| `@AfterAll` | Once, after **all** tests in the class | Close what `@BeforeAll` opened |

Two more annotations shape how tests are organized and reported:

- `@DisplayName("...")` gives a test or a class a readable name in the report.
- `@Nested` marks an inner class as a group of related tests that share a situation, such as "an account with 100.00".

## 2. Why it matters

Look at the tests from lesson 9.5. Almost every one starts with the same lines:

```java
Account account = new Account("ACC-1001", owner, Instant.EPOCH);
account.deposit(new BigDecimal("100.00"));
```

Repeating them has costs. A reader has to check every copy to see whether one is slightly different. If the `Account` constructor changes, you edit twenty tests. And the line that really matters in each test, the amount being withdrawn, gets lost in the setup.

The lifecycle annotations move shared setup into one place. `@Nested` goes further: it groups tests by situation, so the report reads like a specification of the bank's rules.

## 3. How it works

### 3.1 One new test object per test

The most important fact: by default, JUnit creates a **new instance** of the test class for **each** test method. This default is called the **per-method lifecycle**.

So fields are never shared between tests. A test that withdraws money from the `account` field can't affect the next test, because the next test gets a new object with its own `account`. This is what makes tests **independent**: they can run in any order and still give the same result.

Because of this, a field with an initializer (`private final Customer owner = new Customer(...)`) behaves just like setup in `@BeforeEach`: it runs again for every test.

### 3.2 The order of calls, step by step

For a class with two tests, `a` and `b`:

1. JUnit calls the `@BeforeAll` method, once.
2. For test `a`:
   1. Create a new instance of the test class (field initializers run).
   2. Call `@BeforeEach`.
   3. Call test `a`.
   4. Call `@AfterEach`, even if test `a` failed.
3. For test `b`: the same four steps, with another new instance.
4. JUnit calls the `@AfterAll` method, once.

`@AfterEach` and `@AfterAll` run even when a test fails, so cleanup always happens.

JUnit does run test methods in a fixed order, but the order is deliberately not obvious, and it isn't the order they're written in the file. Never write a test that needs another test to run first. (`@TestMethodOrder` can force an order, but needing it is almost always a sign that tests share state they shouldn't.)

### 3.3 Why `@BeforeAll` must be `static`

`@BeforeAll` runs **before any test instance exists**, because there is a new instance per test. So it can't be an instance method. It must be `static`, and anything it sets up must be stored in `static` fields.

That's also a warning sign: a `static` field is shared by **all** tests in the class. Only put things there that tests can't change, or that are safe to share, such as a `Validator`, which is thread-safe and doesn't hold any per-test data.

(You can switch a class to one shared instance with `@TestInstance(TestInstance.Lifecycle.PER_CLASS)`, and then `@BeforeAll` may be non-static. Use it rarely: shared instance fields bring back the risk of tests affecting each other.)

### 3.4 When you need `@AfterEach`

In plain unit tests, you rarely need `@AfterEach`: the test object, with all its fields, is simply thrown away. It's useful when a test changes something **outside** itself:

- A `static` field or a global setting.
- A file or folder on disk.
- Rows in a real database, in integration tests that don't roll back (lesson [9.13](13-integration-tests-springboottest.md)).

### 3.5 `@DisplayName`

By default, the report shows method names: `withdrawingOneCentOverTheBalanceIsRefused()`. `@DisplayName` replaces that with any text you like:

```java
@Test
@DisplayName("withdrawing one cent more than the balance is refused")
void withdrawingOneCentOverTheBalanceIsRefused() { ... }
```

It's optional. A good method name is often enough. `@DisplayName` helps most on `@Nested` classes, where the class name would otherwise be something like `WithBalanceOf100`.

### 3.6 `@Nested`: grouping tests by situation

A `@Nested` class is a **non-static inner class** inside the test class. Each nested class is a group of tests that share a situation.

How setup works with nesting, step by step, for one test inside a nested class:

1. JUnit creates an instance of the **outer** class, then an instance of the **inner** class that belongs to it. (A non-static inner class always has an outer instance, so the inner tests can use the outer fields.)
2. It calls the **outer** `@BeforeEach`.
3. It calls the **inner** `@BeforeEach`.
4. It calls the test.
5. It calls the **inner** `@AfterEach`, then the **outer** `@AfterEach`.

So setup builds up from the outside in: the outer class creates the account, and each nested class adds what's special about its situation, such as a deposit of 100.00.

The report shows the groups as a tree, using the display names.

### 3.7 Skipping a test

`@Disabled("reason")` skips a test or a whole class. The report lists it as skipped, not passed. Always give a reason, and treat a disabled test as a small debt to pay back soon: a skipped test protects nothing.

## 4. Banking example

`AccountTest`, reorganized with a shared owner, `@BeforeEach`, and `@Nested` groups:

```java
package com.example.bank.account;

import com.example.bank.customer.Customer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

@DisplayName("Account")
class AccountTest {

    private final Customer owner = new Customer("Test Customer", "test@example.com", Instant.EPOCH);
    private Account account;

    @BeforeEach
    void createAccount() {
        account = new Account("ACC-1001", owner, Instant.EPOCH);
    }

    @Nested
    @DisplayName("when it is new")
    class WhenNew {

        @Test
        @DisplayName("has a zero balance")
        void hasZeroBalance() {
            // Arrange: done by createAccount()

            // Act
            BigDecimal balance = account.getBalance();

            // Assert
            assertThat(balance).isEqualByComparingTo("0.00");
        }

        @Test
        @DisplayName("refuses any withdrawal")
        void refusesAnyWithdrawal() {
            // Arrange: done by createAccount()

            // Act
            Throwable thrown = catchThrowable(() -> account.withdraw(new BigDecimal("0.01")));

            // Assert
            assertThat(thrown).isInstanceOf(InsufficientFundsException.class);
        }
    }

    @Nested
    @DisplayName("with a balance of 100.00")
    class WithBalanceOf100 {

        @BeforeEach
        void depositHundred() {
            account.deposit(new BigDecimal("100.00"));
        }

        @Test
        @DisplayName("allows withdrawing exactly the balance")
        void allowsWithdrawingExactlyTheBalance() {
            // Arrange: done by createAccount() and depositHundred()

            // Act
            account.withdraw(new BigDecimal("100.00"));

            // Assert
            assertThat(account.getBalance()).isEqualByComparingTo("0.00");
        }

        @Test
        @DisplayName("refuses one cent more than the balance, and keeps the balance")
        void refusesOneCentMore() {
            // Arrange: done by createAccount() and depositHundred()

            // Act
            Throwable thrown = catchThrowable(() -> account.withdraw(new BigDecimal("100.01")));

            // Assert
            assertThat(thrown).isInstanceOf(InsufficientFundsException.class);
            assertThat(account.getBalance()).isEqualByComparingTo("100.00");
        }
    }
}
```

When the Arrange step lives in `@BeforeEach`, the `// Arrange` label says where it happens, so a reader never has to guess.

The report reads like a specification:

```
Account
├── when it is new
│   ├── has a zero balance
│   └── refuses any withdrawal
└── with a balance of 100.00
    ├── allows withdrawing exactly the balance
    └── refuses one cent more than the balance, and keeps the balance
```

For `refusesOneCentMore`, JUnit makes a new `AccountTest` and a new `WithBalanceOf100`, calls `createAccount()`, then `depositHundred()`, then the test. The account other tests used is long gone.

**`@BeforeAll` for something slow and safe to share.** Building a `Validator` (lesson [9.5](05-edge-cases-and-exceptions.md)) does real work: it sets up the validation engine. A `Validator` is thread-safe and holds no per-test data, so one per class is enough:

```java
class TransferRequestTest {

    private static ValidatorFactory factory;
    private static Validator validator;

    @BeforeAll
    static void createValidator() {
        factory = Validation.buildDefaultValidatorFactory();
        validator = factory.getValidator();
    }

    @AfterAll
    static void closeFactory() {
        factory.close();
    }

    @Test
    void sameFromAndToAccountIsRejected() {
        // Arrange
        TransferRequest request = new TransferRequest(1L, 1L, new BigDecimal("50.00"));

        // Act
        Set<ConstraintViolation<TransferRequest>> violations = validator.validate(request);

        // Assert
        assertThat(violations).extracting(ConstraintViolation::getMessage)
                              .containsExactly("fromAccountId and toAccountId must be different");
    }
}
```

That message comes from the `@DifferentAccounts` constraint in lesson [3.7](../03-fundamentals/07-validation.md).

## 5. Common beginner mistakes

- **Putting changeable data in `static` fields.** Every test shares them, so one test's changes leak into the next. Keep per-test data in instance fields set in `@BeforeEach`.
- **Forgetting `static` on `@BeforeAll`.** JUnit reports an error, because no instance exists yet when it runs.
- **Hiding the important value in `@BeforeEach`.** If a test's meaning depends on "the balance is exactly 100.00", that should be visible: in the nested class name, a display name, or the test itself.
- **Relying on test order.** JUnit's order isn't the file order. Each test must set up everything it needs.
- **Huge `@BeforeEach` methods that set up things only some tests use.** Split the class with `@Nested`, or move the extra setup into the tests that need it.
- **Making `@Nested` classes `static`.** A static nested class isn't treated as a `@Nested` test group, and it loses access to the outer fields.
- **Disabling tests and forgetting them.** Give a reason, and fix or delete them soon.

## 6. Interview corner

### Q1. What is the difference between `@BeforeEach` and `@BeforeAll`?
- **What it is:** `@BeforeEach` runs before every test on a fresh test instance; `@BeforeAll` runs once per class, before any instance exists, so it must be `static`.
- **The goal:** Fresh, independent state for each test, and a place for slow setup that is safe to share.
- **Banking example:** `@BeforeEach` creates a new `Account` for every test; `@BeforeAll` builds one `Validator` for all `TransferRequestTest` tests.

### Q2. Why does JUnit create a new test instance for each test?
- **What it is:** The per-method lifecycle: each test method runs on its own object.
- **The goal:** Tests can't affect each other through fields, so they can run in any order.
- **Banking example:** A test that withdraws 100.00 from the `account` field can't leave the next test with a zero balance, because the next test gets a new `account`.

### Q3. What is `@Nested` for?
- **What it is:** A non-static inner test class whose tests share a situation. Outer `@BeforeEach` runs first, then inner `@BeforeEach`.
- **The goal:** Group tests by situation, share setup without repeating it, and get a report that reads like a specification.
- **Banking example:** `AccountTest` has "when it is new" and "with a balance of 100.00" groups; the second adds the deposit in its own `@BeforeEach`.

## 7. Quick recap

- JUnit makes a new test instance per test, so instance fields are never shared.
- Order: `@BeforeAll` once, then for each test a new instance, `@BeforeEach`, the test, `@AfterEach`; finally `@AfterAll`.
- `@BeforeAll` and `@AfterAll` are `static`; use them only for slow setup that is safe to share.
- `@Nested` groups tests by situation; setup runs from the outer class inwards.
- `@DisplayName` makes the report readable; never rely on test order.

## 8. Next up

Many of these tests differ only in their numbers: 99.99, 100.00, 100.01. [9.7 Parameterized tests](07-parameterized-tests.md) runs one test method with many rows of input.
