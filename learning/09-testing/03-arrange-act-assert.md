# 9.3 Arrange, Act, Assert

> Builds on: [9.2 Your first unit test with JUnit 5](02-your-first-unit-test.md). A good test has three steps. This lesson explains each step properly, why the shape keeps tests readable, and what to do in the awkward cases. From here on, every example in Part 9 labels its steps `// Arrange`, `// Act`, `// Assert`.

## 1. What it is

**Arrange, Act, Assert** (often written **AAA**) is a simple shape for the inside of a test method. Every test has three parts, in this order:

1. **Arrange**: set up everything the test needs. Create the objects, give them their starting data, and prepare any fakes.
2. **Act**: do the one thing you are testing. Usually this is a single method call on the class under test.
3. **Assert**: check the result. Compare what happened with what should have happened.

You'll also meet the same idea under another name: **Given, When, Then**. "Given an account with 100.00, when I withdraw 30.00, then the balance is 70.00." Given is Arrange, When is Act, Then is Assert. It's the same shape with different words.

## 2. Why it matters

A test is read far more often than it is written. People read it when it fails, when they change the code it covers, and when they want to learn a rule of the bank.

Without a clear shape, tests drift into a mess like this:

```java
@Test
void transferTest() {
    Account a = new Account("ACC-1001", owner, Instant.EPOCH);
    a.deposit(new BigDecimal("100.00"));
    assertThat(a.getBalance()).isEqualByComparingTo("100.00");
    Account b = new Account("ACC-1002", owner, Instant.EPOCH);
    a.withdraw(new BigDecimal("30.00"));
    b.deposit(new BigDecimal("30.00"));
    assertThat(a.getBalance()).isEqualByComparingTo("70.00");
    a.withdraw(new BigDecimal("70.00"));
    assertThat(a.getBalance()).isEqualByComparingTo("0.00");
    assertThat(b.getBalance()).isEqualByComparingTo("30.00");
}
```

When this fails, which rule broke? It checks setup, a withdrawal, a deposit, and a second withdrawal, all mixed together. The name, `transferTest`, doesn't help. You have to read and run every line in your head.

AAA fixes this by making each test answer three questions at a glance: *What is the starting situation? What happens? What should be true afterwards?*

## 3. How it works

### 3.1 Arrange: build the starting situation

Arrange creates the **test fixture**: the objects and data the test works with. In a unit test that means:

- Creating real objects with `new` (a `Customer`, an `Account`).
- Putting them in the right state (`account.deposit(new BigDecimal("100.00"))`).
- Preparing fakes when the class needs other classes, such as a fake `AccountRepository` that returns this account (lesson [9.8](08-mockito-basics.md)).

Arrange often takes the most lines. Keep it focused on what matters to **this** test. If many tests need the same setup, move it into a `@BeforeEach` method ([9.6](06-test-lifecycle-and-setup.md)) or a test data helper ([9.15](15-test-data-builders-and-fixtures.md)). That way a reader sees only the details that make this test special, such as "the balance is exactly 100.00".

### 3.2 Act: one action

Act is **one** call to the behavior you are testing:

```java
// Act
account.withdraw(new BigDecimal("30.00"));
```

If you find yourself writing several actions, you are probably testing several behaviors. Split them into separate tests. When you need to keep the result, store it in a variable with a clear name, such as `response` or `thrown`, so the Assert step can refer to it.

The Act step is also the easiest way to check the test's name. The name should describe what happens in Act and what is checked in Assert: `withdrawReducesBalance`.

### 3.3 Assert: check the outcome

Assert checks what the Act changed or returned:

- **A returned value**: the `AccountResponse` has the right balance.
- **A changed state**: the account's balance is now 70.00.
- **A thrown exception**: `InsufficientFundsException` was thrown.
- **A call to another object**: the service asked the repository to save a history row (checked with Mockito's `verify`, lesson [9.9](09-mockito-in-practice.md)).

Several assertions are fine **if they all check the same behavior**. "After a refused withdrawal, an exception is thrown **and** the balance is unchanged" is one behavior: a refused withdrawal changes nothing. "The deposit worked **and** the withdrawal worked" is two behaviors, so it's two tests.

### 3.4 Why the three labels help, step by step

When a test fails, a reader works through it like this:

1. **Read the name.** It says what rule was being checked.
2. **Read Arrange.** It says the starting situation. If the failure is in here, the test setup itself is broken, not the code.
3. **Read Act.** It shows the exact call that's being tested.
4. **Read Assert.** It shows what was expected. The failure message shows what really happened.

With the labels, each step is easy to find. Without them, the reader has to guess where setup ends and the real test begins.

The labels also act as a quick check while writing. If you can't decide what goes under `// Act`, the test probably isn't focused on one behavior yet.

### 3.5 The awkward case: exceptions

When the Act throws, the test still needs to check it. There are two common ways.

**Keep three steps with `catchThrowable`.** AssertJ's `catchThrowable` runs the code, catches anything it throws, and hands it back (or `null` if nothing was thrown):

```java
// Act
Throwable thrown = catchThrowable(() -> account.withdraw(new BigDecimal("100.01")));

// Assert
assertThat(thrown).isInstanceOf(InsufficientFundsException.class);
```

**Combine Act and Assert in one statement.** `assertThatThrownBy` (AssertJ) and `assertThrows` (JUnit) run the code **and** check the exception in one line. That is very common and perfectly fine. Label it honestly:

```java
// Act + Assert
assertThatThrownBy(() -> account.withdraw(new BigDecimal("100.01")))
        .isInstanceOf(InsufficientFundsException.class);
```

This is the only place in Part 9 where two labels share one statement, because the code really does both at once. Lesson [9.5](05-edge-cases-and-exceptions.md) compares these styles in depth.

### 3.6 Things that don't belong in a test

- **No `if`, loops, or `try/catch` around the logic.** A test with branches can take a path that checks nothing, and then a test is needed for the test. If you want the same check with many inputs, use a parameterized test ([9.7](07-parameterized-tests.md)).
- **No copying the code's math into the test.** `assertThat(balance).isEqualTo(start.subtract(amount))` repeats the code under test, so a bug in the formula would be copied into the expectation too. Write the expected value as a plain number: `"70.00"`.
- **No "Act, Assert, Act, Assert" chains.** That's several tests squeezed into one, like `transferTest` above.

## 4. Banking example

Here is `transferTest` from section 2, rewritten as three focused AAA tests:

```java
package com.example.bank.account;

import com.example.bank.customer.Customer;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

class AccountTest {

    private final Customer owner = new Customer("Test Customer", "test@example.com", Instant.EPOCH);

    @Test
    void withdrawReducesBalance() {
        // Arrange
        Account account = new Account("ACC-1001", owner, Instant.EPOCH);
        account.deposit(new BigDecimal("100.00"));

        // Act
        account.withdraw(new BigDecimal("30.00"));

        // Assert
        assertThat(account.getBalance()).isEqualByComparingTo("70.00");
    }

    @Test
    void withdrawingExactlyTheBalanceLeavesZero() {
        // Arrange
        Account account = new Account("ACC-1001", owner, Instant.EPOCH);
        account.deposit(new BigDecimal("100.00"));

        // Act
        account.withdraw(new BigDecimal("100.00"));

        // Assert
        assertThat(account.getBalance()).isEqualByComparingTo("0.00");
    }

    @Test
    void refusedWithdrawalLeavesBalanceUnchanged() {
        // Arrange
        Account account = new Account("ACC-1001", owner, Instant.EPOCH);
        account.deposit(new BigDecimal("100.00"));

        // Act
        Throwable thrown = catchThrowable(() -> account.withdraw(new BigDecimal("100.01")));

        // Assert
        assertThat(thrown).isInstanceOf(InsufficientFundsException.class);
        assertThat(account.getBalance()).isEqualByComparingTo("100.00");
    }
}
```

What changed:

- **Each test has one Act**, so a failure points at one rule.
- **Each name describes the behavior**, so the report is readable without opening the file.
- **The third test has two assertions** that together describe one behavior: a refused withdrawal throws *and* changes nothing.
- **The expected values are plain numbers**, not formulas.

The same shape with a fake repository, from a service test (lesson [9.9](09-mockito-in-practice.md) explains every line):

```java
@Test
void depositSavesOneHistoryRow() {
    // Arrange
    Account account = new Account("ACC-1001", owner, Instant.EPOCH);
    when(accountRepository.findById(1L)).thenReturn(Optional.of(account));

    // Act
    accountService.deposit(1L, new BigDecimal("50.00"));

    // Assert
    verify(transactionRepository, times(1)).save(any(Transaction.class));
}
```

Arrange now also prepares the fake. Assert now also checks a call to another object. The shape is the same.

## 5. Common beginner mistakes

- **Several Acts in one test.** Split them. One behavior per test.
- **Asserting in the middle of Arrange.** If you need to check that the setup worked, the setup is too complicated. Simplify it or move it to a helper.
- **Huge Arrange blocks full of details that don't matter.** The reader can't tell which value is the important one. Hide the defaults in a helper ([9.15](15-test-data-builders-and-fixtures.md)) and keep only the values that matter visible.
- **Logic in the test.** `if`, loops, and formulas make tests that can be wrong themselves.
- **Missing labels or blank lines.** The three blocks should be visible at a glance.
- **Forgetting the Assert.** A test that arranges and acts but never checks proves only that nothing threw.

## 6. Interview corner

### Q1. What is the Arrange, Act, Assert pattern?
- **What it is:** A shape for test methods: set up the situation, perform one action, then check the result.
- **The goal:** Make every test easy to read and make a failure point at exactly one behavior.
- **Banking example:** Arrange an account with 100.00; Act: withdraw 30.00; Assert: the balance is 70.00.

### Q2. How many assertions should a test have?
- **What it is:** As many as you need to check **one** behavior, and no more.
- **The goal:** When the test fails, you know which rule broke.
- **Banking example:** `refusedWithdrawalLeavesBalanceUnchanged` asserts both the exception and the unchanged balance, because together they describe one rule. Checking a deposit in the same test would be a second behavior.

### Q3. How does Given-When-Then relate to AAA?
- **What it is:** The same three-step shape with different words: Given is Arrange, When is Act, Then is Assert. Given-When-Then comes from behavior-driven development, which writes tests in business language.
- **The goal:** Describe a test as a small story about the system's behavior.
- **Banking example:** "Given a balance of 100.00, when the customer withdraws 100.01, then the withdrawal is refused and the balance stays 100.00."

## 7. Quick recap

- Arrange sets up the situation, Act does one thing, Assert checks the outcome.
- Label each block, keep Arrange focused on what matters, and keep Act to one call.
- Several assertions are fine when they describe one behavior.
- For exceptions, use `catchThrowable` to keep three steps, or `assertThatThrownBy` labeled `// Act + Assert`.
- No logic, no formulas, and no Act-Assert chains inside tests.

## 8. Next up

The Assert step is only as good as the checks you can write. [9.4 Assertions with AssertJ](04-assertions-with-assertj.md) covers the checks you'll use for values, lists, optionals, and objects.
