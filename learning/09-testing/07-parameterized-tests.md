# 9.7 Parameterized tests

> Builds on: [9.6 Test lifecycle and setup](06-test-lifecycle-and-setup.md) and [9.5 Testing edge cases and exceptions](05-edge-cases-and-exceptions.md). Edge-case testing produces many tests that differ only in their numbers. This lesson shows how one test method can run once per row of input, and how JUnit does it.

## 1. What it is

A **parameterized test** is one test method that JUnit runs several times, each time with different **arguments** (input values). You write the logic once and list the inputs separately.

```java
@ParameterizedTest
@ValueSource(strings = {"0", "-0.01", "-50.00"})
void nonPositiveDepositIsRejected(BigDecimal amount) { ... }
```

This runs three times, once per amount. The report shows three separate results.

The pieces:

- `@ParameterizedTest` replaces `@Test` and says "run me once per set of arguments".
- A **source annotation** supplies the arguments. The common ones are `@ValueSource` (one value per run), `@CsvSource` (a row of several values per run), and `@MethodSource` (arguments built by a method).

These come from the `junit-jupiter-params` module, which `spring-boot-starter-test` already includes.

## 2. Why it matters

Boundary testing (lesson 9.5) asks for 99.99, 100.00, 100.01 for withdrawals; 10,000.00 and 10,000.01 for the transfer limit; and 0, -0.01, -50.00, and `null` for validation. Written as separate tests, that's a dozen near-copies of the same method:

- A reader has to compare them line by line to spot what differs.
- A change to the setup has to be made a dozen times.
- Adding one more case means copying a whole method.

A parameterized test puts the cases in a small table right above the logic. Adding a case is adding a line. The table itself documents the rule: "these amounts are allowed, these are refused".

## 3. How it works

### 3.1 What JUnit does with a parameterized test, step by step

1. **Discovery.** JUnit finds the method marked `@ParameterizedTest`. It treats it as a **template**: a recipe for several test runs, rather than a single test.
2. **Read the source.** It asks the source annotation for the argument sets. `@ValueSource(strings = {"0", "-0.01", "-50.00"})` gives three sets of one argument each.
3. **Convert each argument.** The method takes a `BigDecimal`, but the source provides text. JUnit has built-in **implicit conversion** from `String` to many common types, including numbers, `BigDecimal`, enums, and `java.time` types such as `Instant`. So `"-0.01"` becomes `new BigDecimal("-0.01")`.
4. **Run once per set.** For each set, JUnit runs the full lifecycle from lesson [9.6](06-test-lifecycle-and-setup.md): a **new test instance**, `@BeforeEach`, the method with these arguments, `@AfterEach`. Each run is called an **invocation**.
5. **Report each invocation separately.** If the second amount fails, the first and third still run and still report their own results.

Point 4 matters: each row gets fresh state, so rows can't affect each other.

### 3.2 `@ValueSource`: one value per run

`@ValueSource` takes an array of simple values: `strings`, `ints`, `longs`, `doubles`, `booleans`, and a few more. There is no `BigDecimal` option, so for money, pass **strings** and let JUnit convert them. Never pass money as `doubles`: `0.1` can't be stored exactly as a `double` (lesson [3.4](../03-fundamentals/04-service-layer.md)).

To add `null` or empty values, combine it with:

- `@NullSource`: one extra run with `null`.
- `@EmptySource`: one extra run with an empty value (an empty string, list, and so on).
- `@NullAndEmptySource`: both.

### 3.3 `@CsvSource`: several values per run

**CSV** means "comma-separated values". Each string is one row; commas separate the columns, and the columns are matched to the method parameters by position:

```java
@ParameterizedTest
@CsvSource({
        "100.00,  30.00,  70.00",
        "100.00, 100.00,   0.00",
        "  0.01,   0.01,   0.00"
})
void withdrawLeavesTheRest(BigDecimal start, BigDecimal amount, BigDecimal expectedRest) { ... }
```

Spaces around values are trimmed, so you can line the columns up. A few rules:

- Put text containing a comma in single quotes: `'Test, Customer'`.
- An **empty unquoted** column becomes `null`. `''` (two single quotes) is an empty string.
- For long tables, the `textBlock` attribute takes a Java text block (a multi-line string between `"""`) instead of an array, which is easier to read.

### 3.4 `@MethodSource`: when values aren't simple

When each run needs a whole object, such as a `TransferRequest`, a `static` method can build the arguments. It returns a `Stream` of `Arguments`, one per run:

```java
static Stream<Arguments> invalidTransfers() {
    return Stream.of(
            Arguments.of(new TransferRequest(null, 2L, new BigDecimal("10.00")), "fromAccountId"),
            Arguments.of(new TransferRequest(1L, null, new BigDecimal("10.00")), "toAccountId"),
            Arguments.of(new TransferRequest(1L, 2L, null), "amount"),
            Arguments.of(new TransferRequest(1L, 2L, new BigDecimal("-1.00")), "amount"));
}
```

`@MethodSource("invalidTransfers")` points the test at it. Each `Arguments.of(...)` becomes one invocation.

There are other sources too, such as `@EnumSource`, which runs once per value of an enum (for example, once per `TransactionType`).

### 3.5 Readable names for each run

By default, the report shows each invocation with its index and arguments, like `[2] -0.01`. The `name` attribute changes that:

```java
@ParameterizedTest(name = "withdrawing {1} from {0} leaves {2}")
```

`{0}`, `{1}`, `{2}` are the arguments by position, and `{index}` is the run number. Then the report reads "withdrawing 30.00 from 100.00 leaves 70.00".

### 3.6 Keep one behavior per parameterized test

The table should hold cases that all expect the **same kind** of result. If some rows should pass and some should throw, don't add an `expectedToFail` column with an `if` in the test: that's logic in a test (lesson [9.3](03-arrange-act-assert.md)). Write two parameterized tests instead: "these amounts are allowed" and "these amounts are refused".

## 4. Banking example

### Withdrawals that are allowed, and what they leave

```java
class AccountTest {

    private final Customer owner = new Customer("Test Customer", "test@example.com", Instant.EPOCH);

    @ParameterizedTest(name = "withdrawing {1} from {0} leaves {2}")
    @CsvSource(textBlock = """
            100.00,  30.00,  70.00
            100.00,  99.99,   0.01
            100.00, 100.00,   0.00
              0.01,   0.01,   0.00
            """)
    void allowedWithdrawalLeavesTheRest(BigDecimal start, BigDecimal amount, BigDecimal expectedRest) {
        // Arrange
        Account account = new Account("ACC-1001", owner, Instant.EPOCH);
        account.deposit(start);

        // Act
        account.withdraw(amount);

        // Assert
        assertThat(account.getBalance()).isEqualByComparingTo(expectedRest);
    }

    @ParameterizedTest(name = "withdrawing {1} from {0} is refused")
    @CsvSource(textBlock = """
            100.00, 100.01
              0.00,   0.01
             50.00, 500.00
            """)
    void withdrawalAboveBalanceIsRefused(BigDecimal start, BigDecimal amount) {
        // Arrange
        Account account = new Account("ACC-1001", owner, Instant.EPOCH);
        account.deposit(start);

        // Act
        Throwable thrown = catchThrowable(() -> account.withdraw(amount));

        // Assert
        assertThat(thrown).isInstanceOf(InsufficientFundsException.class);
        assertThat(account.getBalance()).isEqualByComparingTo(start);
    }
}
```

Two tests, seven runs, every boundary from lesson 9.5. The report shows lines like "withdrawing 100.01 from 100.00 is refused".

Note `account.deposit(start)` with `start` of `0.00`: depositing zero doesn't change anything, so that row gives an empty account. (Through the API, a zero deposit is rejected by validation; on the entity itself, as lesson 9.5 noted, it's allowed.)

### Invalid deposit amounts, plus `null`

```java
class DepositRequestTest {

    private static Validator validator;

    @BeforeAll
    static void createValidator() {
        validator = Validation.buildDefaultValidatorFactory().getValidator();
    }

    @ParameterizedTest(name = "amount {0} is rejected")
    @ValueSource(strings = {"0", "0.00", "-0.01", "-50.00"})
    @NullSource
    void invalidAmountIsRejected(BigDecimal amount) {
        // Arrange
        DepositRequest request = new DepositRequest(amount);

        // Act
        Set<ConstraintViolation<DepositRequest>> violations = validator.validate(request);

        // Assert
        assertThat(violations).extracting(v -> v.getPropertyPath().toString())
                              .containsExactly("amount");
    }
}
```

Five runs: four from `@ValueSource`, one from `@NullSource`. The `null` run proves `@NotNull` is present, and the zero runs prove the rule is "greater than zero", not "zero or more".

### Every way a transfer request can be malformed

```java
class TransferRequestTest {

    private static Validator validator;

    @BeforeAll
    static void createValidator() {
        validator = Validation.buildDefaultValidatorFactory().getValidator();
    }

    static Stream<Arguments> invalidTransfers() {
        return Stream.of(
                Arguments.of(new TransferRequest(null, 2L, new BigDecimal("10.00")), "fromAccountId"),
                Arguments.of(new TransferRequest(1L, null, new BigDecimal("10.00")), "toAccountId"),
                Arguments.of(new TransferRequest(1L, 2L, null), "amount"),
                Arguments.of(new TransferRequest(1L, 2L, new BigDecimal("-1.00")), "amount"));
    }

    @ParameterizedTest(name = "{index}: problem reported on {1}")
    @MethodSource("invalidTransfers")
    void malformedTransferIsRejectedOnTheRightField(TransferRequest request, String badField) {
        // Arrange: the request comes from invalidTransfers()

        // Act
        Set<ConstraintViolation<TransferRequest>> violations = validator.validate(request);

        // Assert
        assertThat(violations).extracting(v -> v.getPropertyPath().toString())
                              .containsExactly(badField);
    }
}
```

The `@DifferentAccounts` case (from and to the same) has its own test in lesson 9.6, because its error is about the whole object, not one field (lesson [3.8](../03-fundamentals/08-error-handling.md)).

## 5. Common beginner mistakes

- **Passing money as `doubles`.** `@ValueSource(doubles = 0.1)` is already inexact. Use `strings` and let JUnit convert to `BigDecimal`.
- **Mixing passing and failing rows in one test with an `if`.** Write one parameterized test per expected outcome.
- **Using `@Test` together with `@ParameterizedTest`.** Use only `@ParameterizedTest`. With both, JUnit tries to run the method as a plain test too and complains that the parameters can't be filled.
- **Huge tables nobody can read.** Keep the rows that test real partitions and boundaries (lesson 9.5). Ten rows that all test "comfortably inside" add run time, not confidence.
- **Unclear run names.** `[3] 100.00, 100.01` is hard to read in a report. Add a `name` that explains the row.
- **Forgetting that empty unquoted CSV values are `null`.** `"100.00, , 0.00"` passes `null` for the middle column.

## 6. Interview corner

### Q1. What is a parameterized test?
- **What it is:** One test method that JUnit runs once per set of arguments supplied by a source annotation, reporting each run separately.
- **The goal:** Test many inputs for the same rule without copying the test, with the cases listed as a readable table.
- **Banking example:** `allowedWithdrawalLeavesTheRest` runs four rows of start, amount, and expected rest from a `@CsvSource`.

### Q2. What's the difference between `@ValueSource`, `@CsvSource`, and `@MethodSource`?
- **What it is:** `@ValueSource` gives one simple value per run; `@CsvSource` gives a row of several values; `@MethodSource` calls a static method that builds any objects you need.
- **The goal:** Pick the simplest source that can express the inputs.
- **Banking example:** Invalid deposit amounts use `@ValueSource(strings = ...)`; withdrawal tables use `@CsvSource`; malformed `TransferRequest` objects use `@MethodSource`.

### Q3. How does a `String` in the source become a `BigDecimal` parameter?
- **What it is:** JUnit's implicit argument conversion turns strings into common types, including numbers, `BigDecimal`, enums, and `java.time` types.
- **The goal:** Keep source tables simple text while the test gets properly typed values.
- **Banking example:** `@ValueSource(strings = "-0.01")` arrives in the test as `new BigDecimal("-0.01")`, with no rounding.

## 7. Quick recap

- `@ParameterizedTest` plus a source annotation runs one method once per set of arguments.
- Each run is a full, separate invocation: new instance, `@BeforeEach`, the test, `@AfterEach`.
- `@ValueSource` for single values, `@CsvSource` for rows, `@MethodSource` for objects, plus `@NullSource` and `@EmptySource`.
- Pass money as strings; JUnit converts them to `BigDecimal` exactly.
- One expected outcome per parameterized test, with readable `name`s.

## 8. Next up

So far, every class under test has worked on its own. `AccountService` needs an `AccountRepository`, which needs a database. [9.8 Mockito basics](08-mockito-basics.md) explains how to test it without one.
