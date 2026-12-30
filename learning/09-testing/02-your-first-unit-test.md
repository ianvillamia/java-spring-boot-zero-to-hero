# 9.2 Your first unit test with JUnit 5

> Builds on: [9.1 Why we test, and the test pyramid](01-why-we-test-and-the-test-pyramid.md) and [6.3 Testing](../06-mid-level/03-testing.md). Lesson 6.3 used JUnit's `@Test` without explaining it. This lesson writes a first test from an empty file, names it well, runs it three different ways, and reads the result when it fails.

## 1. What it is

**JUnit 5** is the library that runs Java tests. Its parts have names you'll see in error messages and build files:

- The **JUnit Platform** is the launcher. Your IDE and Maven talk to it to start tests and collect results.
- **JUnit Jupiter** is the part you write against: `@Test`, `@BeforeEach`, `assertThrows`, and the rest. It also contains the **engine** that runs Jupiter tests on the Platform.

(The newest major version, JUnit 6, keeps the same Jupiter API, so everything in this part applies to it too.)

A **unit test** for the bank is a normal Java class in `src/test/java` with at least one method marked `@Test`. Inside the method you create the object you want to check, call a method on it, and check the result.

The class you're testing is often called the **class under test**, or the **SUT** (system under test).

## 2. Why it matters

`Account` holds the bank's most important rule: you can't take out more money than you have. That rule lives in `Account.withdraw`, a plain Java method. A unit test can check it in a few milliseconds, with no Spring, no database, and no server.

If you only ever check it by hand, two things go wrong:

- You check the obvious case (withdraw 50 from 100) and forget the edge (withdraw exactly 100, or 100.01).
- You check it once. Six months later someone changes `withdraw`, and nobody checks again.

A unit test checks every case, every time anyone builds the project.

## 3. How it works

### 3.1 The classes this part uses

Part 9 uses the banking classes as they were built in earlier lessons:

- `Account` and `Customer` from lesson [5.2](../05-data/02-jpa-hibernate-entities-relationships.md): `new Customer(fullName, email, createdAt)` and `new Account(accountNumber, owner, createdAt)`. A new account starts with a balance of zero and status `ACTIVE`. `deposit(amount)` adds; `withdraw(amount)` throws `InsufficientFundsException` if the balance is too small.
- `AccountService` from lesson [3.4](../03-fundamentals/04-service-layer.md): it takes an `AccountRepository`, a `TransactionRepository`, and a `Clock`, and has `getAccount`, `deposit`, and `withdraw`.
- `TransferService` from lesson [5.3](../05-data/03-transactions.md): it takes an `AccountRepository`, a `TransactionRepository`, `BankProperties`, and a `Clock`.
- `AccountNotFoundException` and `InsufficientFundsException` from lesson [3.8](../03-fundamentals/08-error-handling.md).

### 3.2 Where test files go

Maven projects keep tests apart from the real code:

```
src/main/java/com/example/bank/account/Account.java        <- the real code
src/test/java/com/example/bank/account/AccountTest.java    <- its test
```

Two rules:

1. **Mirror the package.** `AccountTest` lives in the same package as `Account`: `com.example.bank.account`. This lets the test use package-private methods (methods with no `public` keyword), which lesson [3.9](../03-fundamentals/09-package-structure-by-feature.md) uses to hide a feature's helpers from other features.
2. **Test code never ships.** Code in `src/test/java` and libraries with `test` scope (such as `spring-boot-starter-test`) are left out of the jar that goes to production.

### 3.3 Naming the class

Name a test class after the class it tests, plus `Test`: `AccountTest`, `TransferServiceTest`, `TransferControllerTest`.

This is more than style. Maven runs tests with a plugin called **Surefire**. By default, Surefire only runs classes whose names match patterns such as `*Test`, `Test*`, `*Tests`, and `*TestCase`. A class named `AccountChecks` will run when you click it in the IDE, but `./mvnw test` will silently skip it, and so will CI.

### 3.4 Naming the methods

A test method name should say **what behavior** it checks, so the test report reads like a list of the bank's rules. Two common styles:

| Style | Example |
|---|---|
| A short sentence in camel case | `depositAddsToBalance`, `withdrawalLargerThanBalanceIsRefused` |
| `method_condition_result` | `withdraw_moreThanBalance_throwsInsufficientFunds` |

Pick one style for the project. Avoid names like `test1`, `testWithdraw`, or `withdrawWorks`. When `testWithdraw` fails, you still don't know which rule broke.

### 3.5 The rules for a test method

JUnit Jupiter has a few rules for `@Test` methods:

- It must return `void`.
- It must not be `private` and must not be `static`.
- It needs no `public` keyword. JUnit 5 can run package-private test classes and methods, so most teams leave `public` off.
- It may declare `throws Exception` if the code it calls throws checked exceptions.

### 3.6 What decides pass or fail

Behind the scenes, JUnit creates a **new instance** of the test class for every test method, calls the method, and watches what happens.

1. If the method finishes normally, the test **passes**.
2. If an assertion fails, it throws an `AssertionError`. JUnit catches it and marks the test **failed**, with the assertion's message.
3. If the code under test throws any other exception that the test didn't expect, the test also fails, and the report shows that exception and its stack trace.

A test with no assertion at all passes as long as nothing throws. That is why every test needs at least one real check.

### 3.7 Running tests

There are three everyday ways:

- **In the IDE.** Click the green arrow next to a test method (runs one test) or the class (runs all its tests). This is the fastest loop while you work.
- **All tests with Maven:** `./mvnw test`. This is what CI runs. The build fails if any test fails.
- **Some tests with Maven:** `./mvnw test -Dtest=AccountTest` runs one class, and `./mvnw test -Dtest=AccountTest#depositAddsToBalance` runs one method.

Surefire writes a report for each test class into `target/surefire-reports`, which CI tools read to show which tests failed.

### 3.8 Make sure the test can fail

A test that can never fail protects nothing. A simple habit: after writing a new test and seeing it pass, break the expectation on purpose (change `"150.00"` to `"151.00"`), run it, and check that it fails with a clear message. Then put it back. Lesson [9.16](16-what-makes-a-good-test.md) turns this habit into a whole way of working: test-driven development.

## 4. Banking example

### Step 1: the empty test class

```java
package com.example.bank.account;

import org.junit.jupiter.api.Test;

class AccountTest {
}
```

Note the import: `org.junit.jupiter.api.Test`. Old JUnit 4 code uses `org.junit.Test`. That annotation belongs to a different engine and won't run as a Jupiter test.

### Step 2: the first test

```java
package com.example.bank.account;

import com.example.bank.customer.Customer;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

class AccountTest {

    @Test
    void depositAddsToBalance() {
        // Arrange
        Customer owner = new Customer("Test Customer", "test@example.com", Instant.EPOCH);
        Account account = new Account("ACC-1001", owner, Instant.EPOCH);

        // Act
        account.deposit(new BigDecimal("150.00"));

        // Assert
        assertThat(account.getBalance()).isEqualByComparingTo("150.00");
    }
}
```

`Instant.EPOCH` is a fixed moment (the start of 1970 in UTC). Using a fixed time instead of `Instant.now()` keeps the test the same on every run.

### Step 3: a second rule

```java
    @Test
    void newAccountStartsWithZeroBalanceAndIsActive() {
        // Arrange
        Customer owner = new Customer("Test Customer", "test@example.com", Instant.EPOCH);

        // Act
        Account account = new Account("ACC-1001", owner, Instant.EPOCH);

        // Assert
        assertThat(account.getBalance()).isEqualByComparingTo("0.00");
        assertThat(account.getStatus()).isEqualTo(AccountStatus.ACTIVE);
    }
```

Two assertions are fine here, because both check **one behavior**: what a new account looks like.

### Step 4: run it and read a failure

Suppose someone changes `deposit` by mistake so it does nothing. Running the class shows `depositAddsToBalance` failing, with an AssertJ message that says the expected value was `150.00` but the actual value was `0`.

The report gives you three facts at once: **which rule** broke (the method name), **what was expected**, and **what really happened**. That's why the name and the assertion both matter.

### What the report looks like when all is well

The IDE lists both tests under `AccountTest` with a green mark: `depositAddsToBalance()` and `newAccountStartsWithZeroBalanceAndIsActive()`. Read them out loud: "Deposit adds to balance. New account starts with zero balance and is active." It's a short list of the bank's rules.

## 5. Common beginner mistakes

- **Naming the class so Surefire ignores it.** `AccountChecks` runs in the IDE but not in `./mvnw test` or CI. End test class names with `Test`.
- **Importing `org.junit.Test`.** That's JUnit 4. Use `org.junit.jupiter.api.Test`.
- **Making a test method `private` or `static`.** JUnit won't run it as a test.
- **A test with no assertion.** It passes as long as nothing throws, which proves almost nothing.
- **Using `Instant.now()` or random data in tests.** The result changes from run to run. Use fixed values like `Instant.EPOCH`.
- **Names like `test1` or `testWithdraw`.** When they fail, the report tells you nothing. Name the behavior.
- **Never seeing the test fail.** A test that can't fail is decoration. Break it once on purpose.

## 6. Interview corner

### Q1. How does JUnit 5 decide whether a test passed?
- **What it is:** JUnit calls the `@Test` method on a fresh instance of the test class. If the method returns normally, it passes; if it throws (a failed assertion throws `AssertionError`), it fails.
- **The goal:** Turn "is this right?" into a yes/no answer a machine can check on every build.
- **Banking example:** `depositAddsToBalance` passes when the balance is 150.00; if `deposit` breaks, the assertion throws and the report shows `expected: 150.00 but was: 0`.

### Q2. How should you name test classes and methods?
- **What it is:** The class is named after the class under test plus `Test`; each method name describes one behavior.
- **The goal:** Maven's Surefire plugin finds the class, and a failing test name tells you which rule broke.
- **Banking example:** `AccountTest.withdrawalLargerThanBalanceIsRefused` says exactly what failed, without opening the code.

### Q3. What is the difference between the JUnit Platform and JUnit Jupiter?
- **What it is:** The Platform is the launcher that IDEs and build tools use to run tests. Jupiter is the programming model (`@Test`, `@BeforeEach`, and so on) plus the engine that runs those tests on the Platform.
- **The goal:** Let tools run tests the same way, whatever engine they're written for.
- **Banking example:** `./mvnw test` asks the Platform to run all tests; the Jupiter engine runs `AccountTest` because it uses `org.junit.jupiter.api.Test`.

## 7. Quick recap

- Test classes live in `src/test/java`, in the same package as the class they test, and never ship.
- Name classes `SomethingTest` so Surefire runs them; name methods after the behavior they check.
- `@Test` methods return `void` and aren't `private` or `static`; `public` isn't needed.
- A test passes if it returns normally and fails if it throws, so every test needs a real assertion.
- Run tests in the IDE, with `./mvnw test`, or with `-Dtest=Class#method`, and see each new test fail once.

## 8. Next up

Every test above has the same three parts, marked with comments. [9.3 Arrange, Act, Assert](03-arrange-act-assert.md) explains why that shape keeps tests readable.
