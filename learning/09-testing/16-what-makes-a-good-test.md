# 9.16 What makes a good test

> Builds on: all of Part 9, especially [9.1 Why we test](01-why-we-test-and-the-test-pyramid.md), [9.3 Arrange, Act, Assert](03-arrange-act-assert.md), and [9.5 Testing edge cases and exceptions](05-edge-cases-and-exceptions.md). You've seen every kind of test the bank needs. This lesson steps back: what good tests have in common, how test-driven development works on a real gap in `Account`, and what code coverage does and doesn't tell you.

## 1. What it is

Three ideas that decide whether a test suite is worth having:

- **The qualities of a good test**: what makes a single test trustworthy, readable, and cheap to keep.
- **Test-driven development (TDD)**: a way of working where you write a failing test **before** the code that makes it pass, in short cycles of **red, green, refactor**.
- **Code coverage**: a measurement of which lines and branches of your code ran during the tests. Useful as a map; harmful as a target.

## 2. Why it matters

A test suite is code that the team must keep, run, and trust. Bad tests have real costs:

- A test that **fails at random** (a **flaky** test) teaches people to re-run and ignore failures, until a real failure is ignored too.
- A test that **breaks on every refactoring** makes people afraid to improve the code, which is the opposite of why tests exist.
- A test that **can't fail** (no real assertion, or everything mocked) gives false confidence: green, while the bank loses money.

Good tests are the reason a team can change a payment system on a Friday afternoon and know, within minutes, that nothing broke.

## 3. How it works

### 3.1 The qualities of a good test

A common way to remember them is **FIRST**:

| Letter | Quality | What it means for the bank |
|---|---|---|
| **F** | Fast | `AccountTest` runs in milliseconds, so developers run it after every change |
| **I** | Independent | Each test sets up its own data; no test needs another to run first (lesson [9.6](06-test-lifecycle-and-setup.md)) |
| **R** | Repeatable | Same result on every machine, every time: a fixed `Clock`, a fresh container, no shared rows |
| **S** | Self-validating | The test passes or fails on its own; nobody reads logs to decide |
| **T** | Timely | Written with the code, not months later when nobody remembers the rules |

And a few more that this part has shown along the way:

- **One behavior per test.** A test named `withdrawalAboveBalanceIsRefused` checks that, and nothing else. When it fails, its name says what's broken (lesson [9.3](03-arrange-act-assert.md)).
- **Names that state the situation and the result.** `transferToUnknownAccountIsRefused` is a sentence about the bank. `testTransfer3` is not.
- **Test behavior, not implementation.** Check what comes out and what the outside world sees, such as the balance, the response, or the saved row, not which private steps ran (lesson [9.10](10-mockito-deeper.md)).
- **No logic in tests.** No `if`, no loops that compute the expected value. A test with logic can have bugs of its own (lesson 9.3).
- **A clear failure message.** AssertJ's messages show expected and actual values (lesson [9.4](04-assertions-with-assertj.md)); `assertTrue(a == b)` only says "false".

### 3.2 Where flaky tests come from

A **flaky** test sometimes passes and sometimes fails with no code change. The usual causes, and the fixes from this part:

| Cause | Fix |
|---|---|
| The real time, like `Instant.now()` | Inject a `Clock` and use `Clock.fixed(...)` in tests |
| Test order, shared `static` data | Fresh data per test; no shared mutable state |
| Data left in a shared database | Rollback in slices; cleanup in `@BeforeEach` for integration tests |
| Waiting for async work with `Thread.sleep` | Test the logic synchronously; for async paths, wait for a condition, not a fixed time |
| Different machines, different languages | Check validation fields, not default messages (lesson [9.11](11-controller-tests-webmvctest.md)) |

Fix a flaky test the day you notice it, or delete it. A suite with known flaky tests stops being trusted.

### 3.3 Test-driven development: red, green, refactor

TDD reverses the usual order. The cycle has three steps, and each one is short, often just a few minutes:

1. **Red.** Write **one** small test for behavior that doesn't exist yet. Run it and **watch it fail**. The failure proves the test can fail, and that it tests something new.
2. **Green.** Write the **simplest** code that makes the test pass. Not the best code; just enough. Run all the tests.
3. **Refactor.** Now that the tests are green, improve the code: better names, removed duplication, a clearer structure. Run the tests after each change. They protect you while you clean up.

Then pick the next small behavior and repeat.

Why it helps:

- Every piece of code exists because a test needed it, so nothing is untested.
- Writing the test first makes you think about how the code is **used** before how it works.
- Watching the test fail first catches tests that can't fail.

TDD is a habit, not a law. It works best for business rules with clear inputs and outputs, like the ones in `Account`. Many developers use it for rules and logic, and write tests after for glue code like controllers.

### 3.4 Code coverage

**Code coverage** tools record which parts of your code ran while the tests ran. **JaCoCo** is the usual coverage tool for Java; it runs as a Maven plugin and produces an HTML report that colors each line.

Two numbers matter:

- **Line coverage**: the share of lines that ran at least once.
- **Branch coverage**: the share of **branches** that ran. A branch is one path out of a decision: an `if` has two, the `true` path and the `false` path. Branch coverage is stricter. `if (balance.compareTo(amount) < 0)` can show 100% line coverage when only the `false` path ever ran.

### 3.5 Why 100% coverage isn't the goal

Coverage measures what **ran**, not what was **checked**. This test gives `Account.withdraw` full line coverage:

```java
@Test
void withdrawRuns() {
    // Arrange
    Account account = anAccount().withBalance("100.00").build();

    // Act
    account.withdraw(new BigDecimal("30.00"));

    // Assert: nothing
}
```

It would still pass if `withdraw` added the money instead of subtracting it. Coverage can't tell the difference.

Chasing 100% has other costs too:

- **Diminishing returns.** The last few percent are usually getters, configuration classes, and `main` methods. Tests for them protect almost nothing.
- **Tests written for the number**, not for a behavior, tend to be the fragile, over-mocked kind (lesson 9.10).
- **A target changes behavior.** When coverage is the goal, people write tests that raise the number.

Use coverage the other way round: as a **map of what isn't tested**. A red line in `GlobalExceptionHandler` or a branch in `TransferService` that never ran is a question worth asking. A rising number is not, by itself, a sign of better tests.

**Mutation testing** goes one step further. A tool makes small changes to your code, called **mutants**, such as turning `< 0` into `<= 0` in `withdraw`, then runs the tests. If no test fails, the tests didn't really check that line. **PIT** is a common mutation testing tool for Java. The boundary tests from lesson 9.5 are exactly what "kills" a mutant like that: `withdrawingExactlyTheBalanceIsAllowed` fails the moment `<` becomes `<=`.

## 4. Banking example

### TDD on a real gap: negative deposits

Lesson 9.5 noted that `Account.deposit` doesn't check its amount (lesson [5.2](../05-data/02-jpa-hibernate-entities-relationships.md)):

```java
public void deposit(BigDecimal amount) {
    this.balance = this.balance.add(amount);
}
```

Validation on `DepositRequest` stops negative amounts at the API. But `Account` is called from other places too, like `TransferService` and file imports. The entity should protect its own balance. Here's the TDD cycle.

**Red: write the test first.**

```java
@Test
void negativeDepositIsRefusedAndTheBalanceIsUnchanged() {
    // Arrange
    Account account = anAccount().withBalance("100.00").build();

    // Act
    Throwable thrown = catchThrowable(() -> account.deposit(new BigDecimal("-50.00")));

    // Assert
    assertThat(thrown).isInstanceOf(IllegalArgumentException.class)
                      .hasMessage("Deposit amount must not be negative");
    assertThat(account.getBalance()).isEqualByComparingTo("100.00");
}
```

Run it. It fails: no exception is thrown, and the balance drops to 50.00. That's the bug, written down, and proof that the test can catch it.

**Green: the simplest code that passes.**

```java
public void deposit(BigDecimal amount) {
    if (amount.signum() < 0) {
        throw new IllegalArgumentException("Deposit amount must not be negative");
    }
    this.balance = this.balance.add(amount);
}
```

`signum()` returns -1, 0, or 1 for a negative, zero, or positive number. Run **all** the tests: the new one passes, and nothing else broke.

Zero is deliberately left alone here. The API already rejects it, and lesson [9.7](07-parameterized-tests.md) has a test that deposits zero to make an empty account. Refusing zero in the entity is a separate decision, and in TDD it would start with its own failing test.

**Refactor: and a second gap appears.** While looking at `Account` to tidy up, the same question applies to `withdraw`:

```java
public void withdraw(BigDecimal amount) {
    if (balance.compareTo(amount) < 0) {
        throw new InsufficientFundsException(accountNumber, balance, amount);
    }
    this.balance = this.balance.subtract(amount);
}
```

With an amount of -50.00, the check passes (100.00 isn't less than -50.00), and subtracting -50.00 **adds** 50.00 to the balance. A negative withdrawal is a hidden deposit.

Refactoring must not change behavior, so this isn't fixed during the refactor step. It starts a **new cycle**, with a red test first:

```java
@Test
void negativeWithdrawalIsRefusedAndTheBalanceIsUnchanged() {
    // Arrange
    Account account = anAccount().withBalance("100.00").build();

    // Act
    Throwable thrown = catchThrowable(() -> account.withdraw(new BigDecimal("-50.00")));

    // Assert
    assertThat(thrown).isInstanceOf(IllegalArgumentException.class);
    assertThat(account.getBalance()).isEqualByComparingTo("100.00");
}
```

It fails (the balance becomes 150.00). Make it green with the same kind of check in `withdraw`. Then, with both tests green, refactor: the two checks are the same, so move them into one private method:

```java
public void deposit(BigDecimal amount) {
    requireNotNegative(amount, "Deposit");
    this.balance = this.balance.add(amount);
}

public void withdraw(BigDecimal amount) {
    requireNotNegative(amount, "Withdrawal");
    if (balance.compareTo(amount) < 0) {
        throw new InsufficientFundsException(accountNumber, balance, amount);
    }
    this.balance = this.balance.subtract(amount);
}

private static void requireNotNegative(BigDecimal amount, String action) {
    if (amount.signum() < 0) {
        throw new IllegalArgumentException(action + " amount must not be negative");
    }
}
```

Run all the tests again. Still green, so the refactor kept the behavior. The message for deposits is the same as before, so the first test's `hasMessage` still holds.

Three short cycles found and fixed two bugs, and each fix came with a test that keeps it fixed.

### Reading a coverage report

Run JaCoCo on the bank's tests from this part, and look for the gaps, not the total:

- A line in `GlobalExceptionHandler` that never ran points at an untested error response. Lesson 9.11 found one: the over-limit transfer that ends up as a 500.
- A branch in `TransferService` that only ran one way points at a missing edge-case test.
- Uncovered getters in DTOs don't need tests of their own. The controller tests already show the JSON is right.

## 5. Common beginner mistakes

- **Skipping the red step in TDD.** A test that never failed might not be able to fail.
- **Writing a lot of code in the green step.** Write the least code that passes, then improve it in the refactor step, with the tests watching.
- **Changing behavior during refactoring.** If you notice a bug while tidying up, write a failing test for it first.
- **Treating a coverage number as quality.** A test with no assertions covers code too. Read the report for gaps.
- **Ignoring flaky tests.** Fix them or remove them, quickly.
- **Testing implementation details.** Tests should survive a refactor that keeps the behavior the same.
- **Tests that read like puzzles.** Clear names, Arrange/Act/Assert labels, and test data builders (lesson [9.15](15-test-data-builders-and-fixtures.md)) make a test easy to read.

## 6. Interview corner

### Q1. What makes a good unit test?
- **What it is:** Fast, independent, repeatable, self-validating, and timely (FIRST), checking one behavior through the public methods, with a name that states the situation and the result.
- **The goal:** Tests people trust, run often, and don't have to fix after every refactoring.
- **Banking example:** `withdrawalAboveBalanceIsRefused` builds its own account, uses no real time, checks one rule, and fails with a clear message.

### Q2. What is TDD, and what are red, green, and refactor?
- **What it is:** Writing a failing test first (red), then the simplest code that passes (green), then improving the code with the tests still passing (refactor), in short cycles.
- **The goal:** Every behavior is tested, tests are proven able to fail, and the design is shaped by how the code is used.
- **Banking example:** A failing test for a negative deposit, then a `signum()` check in `Account.deposit`, then a shared `requireNotNegative` method once `withdraw` needs the same check.

### Q3. Is 100% code coverage a good goal?
- **What it is:** Coverage measures which lines and branches ran, not whether their results were checked.
- **The goal:** Use coverage as a map of untested code, not as a target, and prefer branch coverage to line coverage.
- **Banking example:** A test that calls `withdraw` with no assertion gives full line coverage and would pass even if `withdraw` added money.

### Q4. What is a flaky test, and how do you fix one?
- **What it is:** A test that passes or fails without any code change, usually because of real time, shared data, test order, or timing.
- **The goal:** Repeatable results, so a failure always means something.
- **Banking example:** A history test that used `Instant.now()` fails around midnight; injecting `Clock.fixed(...)` makes it repeatable.

## 7. Quick recap

- Good tests are fast, independent, repeatable, self-validating, and timely, and test one behavior each.
- Flaky tests come from real time, shared data, order, and timing; fix them quickly.
- TDD: red (a failing test), green (the simplest pass), refactor (improve with tests green).
- Coverage shows what ran, not what was checked; use it to find gaps, not as a target.
- Mutation testing checks whether tests would notice a small change in the code.

## 8. Next up

That's the end of the testing part. Part 10 opens up the `@` labels you've used all along, starting with who reads them and when: [10.1 How annotations actually work](../10-common-annotations/01-how-annotations-actually-work.md).
