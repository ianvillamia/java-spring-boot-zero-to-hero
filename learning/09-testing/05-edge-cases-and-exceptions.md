# 9.5 Testing edge cases and exceptions

> Builds on: [9.4 Assertions with AssertJ](04-assertions-with-assertj.md), [3.7 Validation](../03-fundamentals/07-validation.md), and [3.8 Error handling](../03-fundamentals/08-error-handling.md). The bank refuses bad requests in two places: validation rejects malformed input, and business rules reject actions that aren't allowed right now. This lesson shows how to find the cases worth testing, and how to test each refusal at the right level.

## 1. What it is

An **edge case** is an input or situation at the limit of what the code handles: an amount of exactly the balance, one cent over it, zero, a missing account. Bugs gather at these edges, because that's where the code makes a decision.

The "no" cases end in an **exception**: an object the code throws to say "I can't do this". In the bank:

| Refusal | Thrown by | Exception |
|---|---|---|
| Not enough money | `Account.withdraw` | `InsufficientFundsException` |
| Account doesn't exist | `AccountService`, `TransferService` | `AccountNotFoundException` |
| Above the transfer limit | `TransferService.transfer` | `IllegalArgumentException` |
| Negative or zero amount | Validation on `DepositRequest`, `WithdrawRequest`, `TransferRequest` | A constraint violation, which becomes a `400` |

Testing an exception means checking three things: **that** it was thrown, **which type** it was, and often **what it says**. It also means checking a fourth thing people forget: **nothing changed** because of the refused action.

## 2. Why it matters

The happy path gets tested by accident, every time anyone uses the app. The edges don't. And in a bank, the edges are where the money is:

- If "exactly the balance" is wrongly refused, customers can't empty their own accounts.
- If "one cent over" is wrongly allowed, customers can overdraw.
- If a refused withdrawal throws but still subtracts the money first, the balance is wrong even though the customer got an error.
- If a negative deposit slips through, "deposit -500.00" quietly takes money out (lesson [3.7](../03-fundamentals/07-validation.md)).

None of these show up when you test "withdraw 30 from 100". You have to go looking for them.

## 3. How it works

### 3.1 Finding the cases: partitions and boundaries

Two simple techniques find most of the cases worth testing.

**Equivalence partitioning.** Split all possible inputs into groups that the code should treat the same way. You only need one test per group. For a withdrawal from a balance of 100.00:

| Group | Example | Expected |
|---|---|---|
| Less than the balance | 30.00 | Allowed |
| Exactly the balance | 100.00 | Allowed, leaves 0.00 |
| More than the balance | 150.00 | Refused |

**Boundary value analysis.** Test right at the line between groups, and one step either side of it. Most "off by one" bugs live here, for example writing `<=` where the rule needs `<`. For money, one step is one cent:

| Amount | Why |
|---|---|
| 99.99 | Just under the balance |
| 100.00 | Exactly the balance (the boundary) |
| 100.01 | Just over the balance |

`Account.withdraw` refuses when `balance.compareTo(amount) < 0`. If someone changed it to `<= 0`, "exactly the balance" would be refused. Only a test at exactly 100.00 catches that.

The same thinking applies to the transfer limit, `bank.max-transfer-amount` (10,000.00). `TransferService` refuses when `amount.compareTo(max) > 0`, so exactly 10,000.00 is allowed and 10,000.01 is refused. Both deserve a test.

### 3.2 Testing each refusal at the right level

From lesson [9.1](01-why-we-test-and-the-test-pyramid.md): test each rule at the lowest level that can prove it.

- **Insufficient funds** is a rule inside `Account`. Test it on `Account` directly, with no fakes.
- **Account not found** happens when the repository returns nothing. Test it on the service, with a fake repository that returns `Optional.empty()`.
- **Above the limit** is a rule in `TransferService`. Test it on the service.
- **Negative or zero amounts** are rejected by validation annotations (`@NotNull @Positive`) on the request records, before the service is ever called. Test those annotations directly with a `Validator` (below). Lesson [9.11](11-controller-tests-webmvctest.md) then checks once that the controller turns them into a `400`.

Notice that `Account.deposit` itself doesn't check for negative amounts. In the course so far, validation at the edge is what stops them. Lesson [9.16](16-what-makes-a-good-test.md) uses exactly this gap as its test-driven development example.

### 3.3 Two ways to check an exception

**JUnit's `assertThrows`** runs the code, checks the type, and **returns** the exception so you can look at it:

```java
InsufficientFundsException ex = assertThrows(InsufficientFundsException.class,
        () -> account.withdraw(new BigDecimal("100.01")));
```

Behind the scenes, step by step:

1. `assertThrows` calls the lambda inside a `try` block.
2. If the lambda throws an exception of the given type (or a subclass of it), `assertThrows` catches it and returns it.
3. If the lambda throws a **different** type, the test fails, and the report shows which type was really thrown.
4. If the lambda throws **nothing**, the test fails with a message saying an exception was expected.

**AssertJ's `assertThatThrownBy`** does the same catching, and then gives you a chain of checks:

```java
assertThatThrownBy(() -> account.withdraw(new BigDecimal("100.01")))
        .isInstanceOf(InsufficientFundsException.class);
```

Both are fine. This course uses AssertJ to keep one assertion style, and uses `catchThrowable` (lesson [9.3](03-arrange-act-assert.md)) when it wants Act and Assert as separate steps.

`isInstanceOf(X.class)` also passes for subclasses of `X`. Use `isExactlyInstanceOf(X.class)` when the exact type matters, and never check for something as broad as `RuntimeException`: almost any bug would pass that test.

### 3.4 Check that nothing changed

A refusal has two halves: the exception, and **no side effects**. A **side effect** is any change the code makes beyond returning a value: a changed balance, a saved row, a sent message. A good "no" test checks both:

- For an entity: the balance is the same as before.
- For a service: no history row was saved (Mockito's `verify(..., never())`, lesson [9.9](09-mockito-in-practice.md)).
- For the whole app: the database still holds the old balances (lesson [9.13](13-integration-tests-springboottest.md)).

### 3.5 Testing validation rules without Spring

The constraint annotations on `DepositRequest` are checked by Hibernate Validator (lesson [3.7](../03-fundamentals/07-validation.md)). In a plain unit test, you can build a validator yourself and call it directly. Inside the running app you should inject Spring's `Validator` bean instead, but in a test with no Spring this is the simple way:

```java
private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();
```

`validator.validate(request)` returns a set of violations. An empty set means "valid". Each violation knows which property failed (`getPropertyPath()`) and why (`getMessage()`). This runs in milliseconds and proves the annotations are really there and say what you think.

### 3.6 Patterns to avoid

- **`try` / `catch` / `fail()`**, an older pattern: call the code in a `try`, call `fail()` after it, and do nothing in the `catch`. It's long, easy to get wrong (forgetting `fail()` makes the test always pass), and hides the intent.
- **`@Test(expected = X.class)`**, from JUnit 4. It doesn't exist in JUnit Jupiter. It also passed if **any** line in the test threw `X`, even a setup line.

## 4. Banking example

### Insufficient funds and the balance boundary (no fakes)

```java
class AccountTest {

    private final Customer owner = new Customer("Test Customer", "test@example.com", Instant.EPOCH);

    @Test
    void withdrawingOneCentOverTheBalanceIsRefused() {
        // Arrange
        Account account = new Account("ACC-1001", owner, Instant.EPOCH);
        account.deposit(new BigDecimal("100.00"));

        // Act
        Throwable thrown = catchThrowable(() -> account.withdraw(new BigDecimal("100.01")));

        // Assert
        assertThat(thrown).isExactlyInstanceOf(InsufficientFundsException.class);
        assertThat(account.getBalance()).isEqualByComparingTo("100.00");   // nothing changed
    }

    @Test
    void withdrawingExactlyTheBalanceIsAllowed() {
        // Arrange
        Account account = new Account("ACC-1001", owner, Instant.EPOCH);
        account.deposit(new BigDecimal("100.00"));

        // Act
        account.withdraw(new BigDecimal("100.00"));

        // Assert
        assertThat(account.getBalance()).isEqualByComparingTo("0.00");
    }

    @Test
    void anEmptyAccountRefusesAnyWithdrawal() {
        // Arrange
        Account account = new Account("ACC-1001", owner, Instant.EPOCH);

        // Act + Assert
        assertThatThrownBy(() -> account.withdraw(new BigDecimal("0.01")))
                .isInstanceOf(InsufficientFundsException.class);
    }
}
```

### Negative and zero amounts (validation, no Spring)

```java
package com.example.bank.account.dto;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class DepositRequestTest {

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    @Test
    void negativeAmountIsRejected() {
        // Arrange
        DepositRequest request = new DepositRequest(new BigDecimal("-50.00"));

        // Act
        Set<ConstraintViolation<DepositRequest>> violations = validator.validate(request);

        // Assert
        assertThat(violations).extracting(v -> v.getPropertyPath().toString())
                              .containsExactly("amount");
    }

    @Test
    void zeroAmountIsRejected() {
        // Arrange
        DepositRequest request = new DepositRequest(BigDecimal.ZERO);

        // Act
        Set<ConstraintViolation<DepositRequest>> violations = validator.validate(request);

        // Assert
        assertThat(violations).isNotEmpty();
    }

    @Test
    void missingAmountIsRejected() {
        // Arrange
        DepositRequest request = new DepositRequest(null);

        // Act
        Set<ConstraintViolation<DepositRequest>> violations = validator.validate(request);

        // Assert
        assertThat(violations).isNotEmpty();
    }
}
```

`zeroAmountIsRejected` matters: `@Positive` means "greater than zero", so zero is refused. If someone swapped it for `@PositiveOrZero`, this test would catch it. `missingAmountIsRejected` proves that `@NotNull` is there, since `@Positive` alone lets `null` through (lesson 3.7).

### Account not found and the transfer limit (with fake repositories)

These use a `TransferServiceTest` setup with mocked repositories, real `BankProperties` with a 10,000.00 limit, a fixed `Clock`, and two accounts `from` and `to`. Lesson [9.9](09-mockito-in-practice.md) explains each Mockito line.

```java
@Test
void transferToUnknownAccountIsRefused() {
    // Arrange
    when(accountRepository.findById(1L)).thenReturn(Optional.of(from));
    when(accountRepository.findById(99L)).thenReturn(Optional.empty());
    TransferRequest request = new TransferRequest(1L, 99L, new BigDecimal("50.00"));

    // Act
    Throwable thrown = catchThrowable(() -> transferService.transfer(request));

    // Assert
    assertThat(thrown).isInstanceOf(AccountNotFoundException.class)
                      .hasMessage("Account 99 was not found");
    verify(transactionRepository, never()).save(any());
}

@Test
void transferOfExactlyTheLimitIsAllowed() {
    // Arrange
    from.deposit(new BigDecimal("10000.00"));
    when(accountRepository.findById(1L)).thenReturn(Optional.of(from));
    when(accountRepository.findById(2L)).thenReturn(Optional.of(to));

    // Act
    transferService.transfer(new TransferRequest(1L, 2L, new BigDecimal("10000.00")));

    // Assert
    assertThat(to.getBalance()).isEqualByComparingTo("10000.00");
}

@Test
void transferOneCentAboveTheLimitIsRefused() {
    // Arrange
    TransferRequest request = new TransferRequest(1L, 2L, new BigDecimal("10000.01"));

    // Act + Assert
    assertThatThrownBy(() -> transferService.transfer(request))
            .isInstanceOf(IllegalArgumentException.class)
            .hasMessageContaining("limit");
}
```

The last test stubs nothing. `TransferService` checks the limit before it loads any account (lesson [5.3](../05-data/03-transactions.md)), so the repositories are never asked.

## 5. Common beginner mistakes

- **Only testing "comfortably inside" values.** 30 from 100 tells you little. Test exactly the balance and one cent over.
- **Checking only that "something" was thrown.** `isInstanceOf(RuntimeException.class)` passes for a `NullPointerException` caused by a bug. Check the real type.
- **Forgetting the "nothing changed" half.** An exception with a half-changed balance is still a bug.
- **Testing validation rules only through the full app.** A `Validator` unit test checks every amount in milliseconds.
- **Matching the full message when only part matters.** `hasMessage` breaks if the wording is polished. Use `hasMessageContaining` for the important part, like the account id.
- **Using `try`/`catch`/`fail()` or JUnit 4's `expected`.** Use `assertThatThrownBy`, `assertThrows`, or `catchThrowable`.

## 6. Interview corner

### Q1. How do you choose which cases to test?
- **What it is:** Equivalence partitioning (one test per group of inputs that behave the same) and boundary value analysis (test exactly at each limit and one step either side).
- **The goal:** Cover the decisions in the code with few tests, focusing on where off-by-one bugs hide.
- **Banking example:** For a 100.00 balance, test withdrawals of 99.99, 100.00, and 100.01; for the 10,000.00 limit, test 10,000.00 and 10,000.01.

### Q2. What's the difference between `assertThrows` and `assertThatThrownBy`?
- **What it is:** `assertThrows` (JUnit) checks the type and returns the exception; `assertThatThrownBy` (AssertJ) catches it and gives a fluent chain for type, message, and cause.
- **The goal:** Prove that code fails in the expected way, with a clear message when it doesn't.
- **Banking example:** `assertThatThrownBy(() -> accountService.getAccount(99L)).isInstanceOf(AccountNotFoundException.class).hasMessage("Account 99 was not found")`.

### Q3. Besides the exception, what should a failure test check?
- **What it is:** That the refused action had no side effects.
- **The goal:** Catch code that throws only after it has already changed something.
- **Banking example:** After a refused withdrawal, assert the balance is still 100.00; after a refused transfer, `verify(transactionRepository, never()).save(any())`.

### Q4. Where would you test that negative amounts are rejected?
- **What it is:** Directly on the request record's constraint annotations with a `Validator`, then once through the controller.
- **The goal:** Fast checks of every amount, plus one proof that the web layer returns `400`.
- **Banking example:** `DepositRequestTest` checks `-50.00`, `0`, and `null`; `TransferControllerTest` checks that a negative amount gives a `400` with an `errors` entry for `amount`.

## 7. Quick recap

- Find cases with partitions (one test per group) and boundaries (exactly at the limit, and one cent either side).
- Test each refusal where it lives: `Account` for funds, services for missing accounts and limits, validators for bad input.
- Check the exact exception type, and the message when it matters.
- Always check that a refused action changed nothing.
- Prefer `assertThatThrownBy` or `catchThrowable`; avoid `try`/`catch`/`fail()` and JUnit 4's `expected`.

## 8. Next up

These tests repeat the same setup lines again and again. [9.6 Test lifecycle and setup](06-test-lifecycle-and-setup.md) shows how JUnit runs setup and cleanup for you, and how to group related tests.
