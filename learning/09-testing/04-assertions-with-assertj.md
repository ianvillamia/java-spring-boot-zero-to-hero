# 9.4 Assertions with AssertJ

> Builds on: [9.3 Arrange, Act, Assert](03-arrange-act-assert.md). Lesson 6.3 checked a result with `assertThat(...).isEqualTo(...)`. This lesson explains how AssertJ chooses which checks you can use, and covers the checks you'll need for lists, optionals, records, exceptions, and several fields at once.

## 1. What it is

An **assertion** is a check in a test: "this value should be that". If the check fails, the assertion throws an `AssertionError` and the test fails.

**AssertJ** is a library of assertions written in a **fluent** style. Fluent means you chain method calls so the line reads almost like a sentence:

```java
assertThat(account.getBalance()).isEqualByComparingTo("70.00");
assertThat(history).hasSize(2).extracting(TransactionResponse::type).containsExactly(TRANSFER_OUT, DEPOSIT);
```

Every AssertJ check starts with `assertThat(actual)`, where **actual** is the value your code produced. The method after it says what you **expected**.

JUnit has its own assertions too (`assertEquals`, `assertTrue`). This course uses AssertJ because its failure messages are clearer and its checks for lists and objects are much richer. Pick one style per project and stick to it.

## 2. Why it matters

A test is only as useful as its failure message. Compare two ways to check a history list:

```java
assertTrue(history.size() == 2 && history.get(0).type() == TransactionType.TRANSFER_OUT);
```

When this fails, the message is `expected: <true> but was: <false>`. Was the list empty? Too long? Wrong order? You have to debug the test to find out.

```java
assertThat(history).extracting(TransactionResponse::type)
                   .containsExactly(TransactionType.TRANSFER_OUT, TransactionType.DEPOSIT);
```

When this fails, AssertJ prints the whole actual list, the expected list, and which elements were missing or out of order. You see the problem without running anything again.

In a bank, the checks also have to be **right** for money. `BigDecimal` has traps that plain `equals` falls into. AssertJ gives you checks that avoid them.

## 3. How it works

### 3.1 How `assertThat` knows which checks to offer

`Assertions.assertThat` is not one method. It is many **overloads**: methods with the same name but different parameter types. Java picks one at compile time, based on the type of the value you pass:

| You pass a... | You get a... | With checks like |
|---|---|---|
| `BigDecimal` | `BigDecimalAssert` | `isEqualByComparingTo`, `isPositive`, `isGreaterThan` |
| `String` | `StringAssert` | `startsWith`, `contains`, `matches`, `isBlank` |
| `List<T>` | `ListAssert<T>` | `hasSize`, `containsExactly`, `extracting`, `allSatisfy` |
| `Optional<T>` | `OptionalAssert<T>` | `isPresent`, `isEmpty`, `hasValueSatisfying` |
| an enum or any other object | `ObjectAssert<T>` | `isEqualTo`, `isNull`, `usingRecursiveComparison` |

That is why your IDE's autocomplete after `assertThat(balance).` shows only number checks. A check that makes no sense for the type, like `hasSize` on a `BigDecimal`, doesn't compile.

Each check returns the same assert object, so you can chain several. They run left to right. The **first** failing check throws, and the rest are skipped.

### 3.2 Values and money

```java
assertThat(account.getStatus()).isEqualTo(AccountStatus.ACTIVE);
assertThat(response.ownerName()).isNotNull();
assertThat(account.getBalance()).isEqualByComparingTo("70.00");
assertThat(account.getBalance()).isGreaterThan(BigDecimal.ZERO);
```

`isEqualTo` uses `equals`. For `BigDecimal`, `equals` also compares the **scale** (the number of digits after the decimal point), so `70.00` and `70.0` are not "equal". `isEqualByComparingTo` uses `compareTo`, which compares only the value. For money, always use `isEqualByComparingTo`. Checks like `isGreaterThan` and `isLessThanOrEqualTo` already use `compareTo`, so they're safe.

### 3.3 Text

```java
assertThat(account.getAccountNumber()).startsWith("ACC-");
assertThat(account.getAccountNumber()).matches("ACC-\\d{4}");   // a regular expression
assertThat(ex.getMessage()).contains("99");
```

A **regular expression** (or **regex**) is a small pattern language for text. `ACC-\d{4}` means "the letters ACC, a dash, then exactly four digits". In Java strings, the backslash is written twice.

### 3.4 Lists

Lists have the richest checks, and they're where AssertJ saves the most time.

| Check | Passes when |
|---|---|
| `hasSize(2)` | The list has exactly 2 elements |
| `isEmpty()` / `isNotEmpty()` | The list has no / some elements |
| `contains(a, b)` | Both are in the list, in any order, other elements allowed |
| `containsExactly(a, b)` | The list is exactly `a, b`, in that order, nothing else |
| `containsExactlyInAnyOrder(a, b)` | The list is exactly `a` and `b`, in any order |
| `doesNotContain(c)` | `c` is not in the list |

**`extracting`** is the most useful list tool. It turns a list of objects into a list of one field, so you can check just that field:

```java
assertThat(history).extracting(TransactionResponse::type)
                   .containsExactly(TransactionType.TRANSFER_OUT, TransactionType.DEPOSIT);
```

Behind the scenes, `extracting` calls `type()` on each element, collects the results into a new list, and returns a new `ListAssert` for that list. You can extract several fields at once and compare them as **tuples** (small groups of values):

```java
assertThat(history).extracting(TransactionResponse::type, TransactionResponse::id)
                   .containsExactly(tuple(TransactionType.TRANSFER_OUT, 2L),
                                    tuple(TransactionType.DEPOSIT, 1L));
```

**`allSatisfy`** runs a block of checks on every element, and **`filteredOn`** keeps only the elements that match a condition before checking:

```java
assertThat(history).allSatisfy(row -> assertThat(row.amount()).isPositive());

assertThat(history).filteredOn(row -> row.type() == TransactionType.DEPOSIT)
                   .hasSize(1);
```

### 3.5 Optionals

Repositories return `Optional<Account>`. Check it without calling `get()` by hand:

```java
assertThat(accountRepository.findByAccountNumber("ACC-1001")).isPresent();
assertThat(accountRepository.findByAccountNumber("ACC-9999")).isEmpty();

assertThat(accountRepository.findByAccountNumber("ACC-1001"))
        .hasValueSatisfying(found -> assertThat(found.getBalance()).isEqualByComparingTo("100.00"));
```

### 3.6 Records and whole objects

Records get an `equals` method from Java that compares every component. So `isEqualTo` on a record compares all fields at once:

```java
assertThat(response).isEqualTo(expected);
```

But records hide the same `BigDecimal` trap: a record's `equals` compares its `BigDecimal` component with `BigDecimal.equals`, so a balance of `150.0` and an expected `150.00` make the whole record "not equal".

**Recursive comparison** solves this. It compares two objects field by field, using rules you choose, without relying on their `equals` method:

```java
assertThat(response)
        .usingRecursiveComparison()
        .withComparatorForType(BigDecimal::compareTo, BigDecimal.class)
        .isEqualTo(expected);
```

Step by step, AssertJ:

1. Reads every field of `response` and of `expected`.
2. For each pair of fields, checks whether a special comparator was set for that type. For `BigDecimal` it uses `compareTo`.
3. For other fields, it compares with `equals`, or goes one level deeper if the field is itself an object.
4. Collects **every** difference and reports them all in one message.

`ignoringFields("id", "completedAt")` leaves out fields that the test can't or shouldn't control, such as database ids or timestamps.

### 3.7 Exceptions

`assertThatThrownBy` runs a piece of code and checks what it threw. You can check the type and the message:

```java
assertThatThrownBy(() -> accountService.getAccount(99L))
        .isInstanceOf(AccountNotFoundException.class)
        .hasMessage("Account 99 was not found");
```

Other forms you'll see:

| Form | When to use it |
|---|---|
| `assertThatThrownBy(() -> ...)` | The usual choice |
| `assertThatExceptionOfType(X.class).isThrownBy(() -> ...)` | Reads well when the type is the main point |
| `catchThrowable(() -> ...)` | Keep Act and Assert as separate steps ([9.3](03-arrange-act-assert.md)) |
| `assertThatNoException().isThrownBy(() -> ...)` | Prove that code does **not** throw |

`hasMessage` checks the full text exactly, and `hasMessageContaining` checks part of it. Prefer `hasMessageContaining` when the full message might reasonably change. Lesson [9.5](05-edge-cases-and-exceptions.md) uses these for every "no" case in the bank.

### 3.8 Describing a check, and checking many things at once

**`as(...)`** adds a description to the failure message. It must come **before** the check:

```java
assertThat(from.getBalance()).as("balance of the account money left").isEqualByComparingTo("150.00");
```

**Soft assertions** collect all failures instead of stopping at the first one. They're useful when you check several independent fields of one result:

```java
SoftAssertions.assertSoftly(softly -> {
    softly.assertThat(response.accountNumber()).isEqualTo("ACC-1001");
    softly.assertThat(response.ownerName()).isEqualTo("Test Customer");
    softly.assertThat(response.status()).isEqualTo(AccountStatus.ACTIVE);
});
```

Behind the scenes, each `softly.assertThat(...)` check records its failure instead of throwing. When the block ends, `assertSoftly` throws one error that lists every failure. You fix them all in one go instead of one per test run.

## 4. Banking example

`AccountResponse.from(account)` (lesson [3.6](../03-fundamentals/06-dtos-vs-entities.md)) is a pure method, so it's easy to test with no fakes:

```java
package com.example.bank.account.dto;

import com.example.bank.account.Account;
import com.example.bank.account.AccountStatus;
import com.example.bank.customer.Customer;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

class AccountResponseTest {

    @Test
    void mapsAccountToResponseWithOwnerName() {
        // Arrange
        Customer owner = new Customer("Test Customer", "test@example.com", Instant.EPOCH);
        Account account = new Account("ACC-1001", owner, Instant.EPOCH);
        account.deposit(new BigDecimal("150"));

        // Act
        AccountResponse response = AccountResponse.from(account);

        // Assert
        assertThat(response)
                .usingRecursiveComparison()
                .withComparatorForType(BigDecimal::compareTo, BigDecimal.class)
                .isEqualTo(new AccountResponse(null, "ACC-1001", "Test Customer",
                        new BigDecimal("150.00"), AccountStatus.ACTIVE));
    }
}
```

The `id` is `null` because the account was never saved. The balance was deposited as `150` and expected as `150.00`; the recursive comparison with `compareTo` treats them as the same amount, which is what the bank means.

`TransactionService.getHistory` (lesson [5.3](../05-data/03-transactions.md)) returns a list. Here its repository is a Mockito fake, as in lesson [6.3](../06-mid-level/03-testing.md) (lesson [9.8](08-mockito-basics.md) explains fakes in depth):

```java
@Test
void historyIsReturnedNewestFirstWithPositiveAmounts() {
    // Arrange
    Account account = new Account("ACC-1001", owner, Instant.EPOCH);
    Transaction deposit = new Transaction(account, TransactionType.DEPOSIT,
            new BigDecimal("100.00"), new BigDecimal("100.00"), Instant.parse("2026-03-01T09:00:00Z"));
    Transaction transferOut = new Transaction(account, TransactionType.TRANSFER_OUT,
            new BigDecimal("30.00"), new BigDecimal("70.00"), Instant.parse("2026-03-01T10:00:00Z"));
    when(transactionRepository.findByAccountIdOrderByCreatedAtDesc(1L))
            .thenReturn(List.of(transferOut, deposit));

    // Act
    List<TransactionResponse> history = transactionService.getHistory(1L);

    // Assert
    assertThat(history).hasSize(2);
    assertThat(history).extracting(TransactionResponse::type)
                       .containsExactly(TransactionType.TRANSFER_OUT, TransactionType.DEPOSIT);
    assertThat(history).allSatisfy(row -> assertThat(row.amount()).isPositive());
    assertThat(history.get(0).balanceAfter()).isEqualByComparingTo("70.00");
}
```

If the service ever reversed the order, the failure message would show the actual list `[DEPOSIT, TRANSFER_OUT]`, the expected list `[TRANSFER_OUT, DEPOSIT]`, and the first position where they differ. You'd know the order was wrong without running the test again.

An exception with its message:

```java
@Test
void unknownAccountIsReportedWithItsId() {
    // Arrange
    when(accountRepository.findById(99L)).thenReturn(Optional.empty());

    // Act + Assert
    assertThatThrownBy(() -> accountService.getAccount(99L))
            .isInstanceOf(AccountNotFoundException.class)
            .hasMessageContaining("99");
}
```

## 5. Common beginner mistakes

- **Writing `assertThat(x);` with no check after it.** It compiles and checks nothing. Every `assertThat` needs a check such as `.isEqualTo(...)`.
- **`isEqualTo` on `BigDecimal`, or on records holding `BigDecimal`.** Scale differences make equal amounts fail. Use `isEqualByComparingTo`, or recursive comparison with `compareTo`.
- **`contains` when order matters.** `contains` ignores order and allows extras. History order matters, so use `containsExactly`.
- **Calling `.get()` on an `Optional` in the test.** If it's empty, the test fails with `NoSuchElementException` instead of a clear message. Use `isPresent` or `hasValueSatisfying`.
- **Putting `as(...)` after the check.** The check has already run, so the description is ignored. Put it first.
- **Mixing JUnit and AssertJ assertions in one project.** It works, but readers have to know two styles. JUnit's `assertEquals(expected, actual)` also makes it easy to swap the two arguments, which garbles the failure message.

## 6. Interview corner

### Q1. Why use AssertJ instead of plain JUnit assertions?
- **What it is:** A fluent assertion library whose `assertThat` overloads give type-specific checks, with detailed failure messages.
- **The goal:** Tests that read like sentences and failures that explain themselves.
- **Banking example:** `assertThat(history).extracting(TransactionResponse::type).containsExactly(TRANSFER_OUT, DEPOSIT)` prints both lists when the order is wrong; `assertTrue(...)` would only say `false`.

### Q2. How do you compare two objects that contain `BigDecimal` fields?
- **What it is:** AssertJ's recursive comparison, with `withComparatorForType(BigDecimal::compareTo, BigDecimal.class)`.
- **The goal:** Compare amounts by value, not by scale, and see every differing field at once.
- **Banking example:** An `AccountResponse` with balance `150.0` matches an expected one with `150.00`, while a wrong owner name is still reported.

### Q3. What are soft assertions?
- **What it is:** Assertions that record failures instead of stopping at the first one, then report all of them at the end of the block.
- **The goal:** See every wrong field of a result in one run.
- **Banking example:** Checking an `AccountResponse`'s number, owner name, and status with `assertSoftly` reports both a wrong name and a wrong status together.

### Q4. How do you check the elements of a list?
- **What it is:** `hasSize`, `containsExactly`, `containsExactlyInAnyOrder`, and `extracting` to pull out one field (or several, as tuples).
- **The goal:** Check exactly what matters about each element, with clear messages.
- **Banking example:** `extracting(Account::getAccountNumber).containsExactlyInAnyOrder("ACC-1001", "ACC-1002")` checks a customer's accounts without caring about their order.

## 7. Quick recap

- `assertThat` has an overload per type, so each value gets only the checks that make sense for it.
- Use `isEqualByComparingTo` for money; `isGreaterThan` and friends already compare by value.
- For lists, use `containsExactly` when order matters, and `extracting` to check fields.
- For records and objects with `BigDecimal`, use recursive comparison with `compareTo`.
- Use `assertThatThrownBy` for exceptions, `as(...)` for descriptions, and `assertSoftly` to see every failure at once.

## 8. Next up

The most important bank tests are the "no" cases. [9.5 Testing edge cases and exceptions](05-edge-cases-and-exceptions.md) shows how to find them, and how to check each one.
