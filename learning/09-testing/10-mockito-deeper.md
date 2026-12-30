# 9.10 Mockito deeper: captors, spies, and when not to mock

> Builds on: [9.9 Mockito in practice](09-mockito-in-practice.md). This lesson explains how an `ArgumentCaptor` works, checks every field of the saved rows, introduces spies, and spends the second half on the most important skill of all: knowing when not to mock.

## 1. What it is

- An **`ArgumentCaptor`** catches the value that was passed to a mock, so the test can look inside it. `verify` tells you *that* `save` was called; a captor tells you *what* was saved.
- `@Captor` is the annotation form of an `ArgumentCaptor`, prepared by `MockitoExtension` like a `@Mock` field.
- A **spy** is a real object wrapped by Mockito. Calls go to the real methods, and Mockito records them, so you can verify them or replace single methods.
- **When not to mock** is a set of rules for keeping tests honest: mock only the slow edges of your system, keep everything else real, and check results rather than every call.

## 2. Why it matters

`AccountService.deposit` builds a `Transaction` with five values: the account, the type, the amount, the balance after, and the time. A test that only says `verify(transactionRepository).save(any())` would still pass if the service saved `TRANSFER_IN` instead of `DEPOSIT`, the old balance instead of the new one, or `Instant.now()` instead of the clock's time. Every one of those bugs shows up on a customer's statement.

The second half matters just as much. Mocks make it easy to write tests that pass while the code is broken, or that break whenever the code is tidied up. Tests like that cost more than they protect, and they're the main reason teams lose trust in their test suite.

## 3. How it works

### 3.1 How an `ArgumentCaptor` works, step by step

```java
ArgumentCaptor<Transaction> saved = ArgumentCaptor.forClass(Transaction.class);
verify(transactionRepository).save(saved.capture());
Transaction row = saved.getValue();
```

1. **`ArgumentCaptor.forClass(Transaction.class)`** creates an empty captor for `Transaction` values.
2. **`saved.capture()`** is an argument matcher (lesson [9.8](08-mockito-basics.md)) that matches **any** value, and **remembers** every value it matches.
3. **`verify(...).save(saved.capture())`** searches the recorded calls on the mock. Each matching `save` call hands its argument to the captor.
4. **`saved.getValue()`** returns the **last** captured value. **`saved.getAllValues()`** returns all of them, in call order, for when `save` was called several times.

So a captor never changes what the mock does. It only lets you look at what was passed, **after** the Act step. That keeps the Arrange, Act, Assert order intact: capturing belongs in Assert.

### 3.2 `@Captor`

```java
@Captor ArgumentCaptor<Transaction> savedTransaction;
```

`MockitoExtension` creates it before each test, exactly like a `@Mock` field. It's shorter, and for **generic** types such as `ArgumentCaptor<List<Transaction>>` it avoids the compiler warning you'd get from `forClass(List.class)`.

### 3.3 Spies

```java
StandardFeeCalculator calculator = spy(new StandardFeeCalculator());
```

A **spy** wraps a real object. Unlike a mock, an un-stubbed call on a spy runs the **real** method. Mockito still records every call, so `verify` works on it.

You can also replace a single method. Here's the trap: `when(spy.calculateFee(amount))` **calls the real method** while stubbing, because Java runs the code inside `when(...)` first (lesson 9.8, section 3.4). If the real method has side effects or throws, stubbing itself goes wrong. For spies, use the `do...` form, which never calls the real method:

```java
doReturn(new BigDecimal("0.00")).when(calculator).calculateFee(any());
```

A spy with some methods replaced is called a **partial mock**. Needing one is usually a sign that the class does too much: the part you want to replace should probably be its own collaborator, passed in through the constructor. Spies have a few honest uses, mostly with older code you can't change yet.

In Spring tests, `@MockitoSpyBean` wraps a real **bean** in a spy. It replaces `@SpyBean`, which was removed in Spring Boot 4 (lesson [1.4](../01-history-and-why/04-where-things-stand-today.md)).

### 3.4 When not to mock

These rules matter more than any Mockito feature.

**1. Don't mock values and simple objects.** `Account`, `Customer`, `TransferRequest`, `BankProperties`, `BigDecimal`, and `Clock` are cheap to create and have no slow parts. Use real ones. A mocked `Account` returns whatever balance you tell it, so a test using one can't prove anything about balances.

**2. Mock at the boundaries.** A **boundary** is where your code meets something slow or outside your control: the database, another service over HTTP, an email server, a message broker. Inside the boundary, use real objects.

**3. Don't mock types you don't own.** Mocking library classes, such as Spring's `JdbcTemplate` or an HTTP client, means writing down *your guess* of how they behave. If your guess is wrong, the test passes and production fails. Instead, wrap the library in a small class of your own, mock that class in service tests, and test the wrapper itself against the real thing (Testcontainers, lesson [9.14](14-testcontainers.md)). Repositories are a reasonable exception: `AccountRepository` is your interface, even though Spring Data implements it, and it has its own `@DataJpaTest` (lesson 9.12).

**4. Don't over-verify.** Verifying every call a service makes copies the service's code into the test. Then any refactoring, even one that keeps behavior the same, breaks the test. Verify what matters to the outside world: rows saved, events published, things that must not happen. Lesson 9.9 already showed the simplest form: stub reads, verify writes.

**5. If a test needs many mocks, listen to it.** Five mocks and twenty stubs for one test usually means the class has too many jobs. Splitting the class is often easier than writing the test.

### 3.5 BDDMockito: the same thing in Given/When/Then words

Mockito also ships **BDDMockito**, with method names that match the "given, when, then" style (lesson [9.3](03-arrange-act-assert.md)):

```java
given(accountRepository.findById(1L)).willReturn(Optional.of(account));   // instead of when/thenReturn
then(transactionRepository).should(never()).save(any());                  // instead of verify
```

It does exactly the same thing; only the names change. Pick one style per project and stick to it. This course uses `when` and `verify`.

## 4. Banking example

### Checking every field of the saved deposit row

```java
@ExtendWith(MockitoExtension.class)
class AccountServiceTest {

    @Mock AccountRepository accountRepository;
    @Mock TransactionRepository transactionRepository;
    @Captor ArgumentCaptor<Transaction> savedTransaction;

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
    void depositSavesARowWithTheRightDetails() {
        // Arrange
        when(accountRepository.findById(1L)).thenReturn(Optional.of(account));

        // Act
        accountService.deposit(1L, new BigDecimal("50.00"));

        // Assert
        verify(transactionRepository).save(savedTransaction.capture());
        Transaction row = savedTransaction.getValue();
        assertThat(row.getAccount()).isSameAs(account);
        assertThat(row.getType()).isEqualTo(TransactionType.DEPOSIT);
        assertThat(row.getAmount()).isEqualByComparingTo("50.00");
        assertThat(row.getBalanceAfter()).isEqualByComparingTo("150.00");
        assertThat(row.getCreatedAt()).isEqualTo(Instant.parse("2026-03-01T10:00:00Z"));
    }
}
```

Each line catches a different bug: the wrong account, the wrong type, the wrong amount, the balance from **before** the deposit, and a time taken from the system clock instead of the injected `Clock`. The last check only works because the clock is fixed.

### Checking both rows of a transfer

A simpler `TransferServiceTest` would check only the types of the two rows. With `getAllValues()`, one test can check that each row belongs to the right account and shows that account's balance afterwards. Using a `from` account with 200.00 and an empty `to` account:

```java
@Test
void transferSavesAnOutRowAndAnInRowWithEachBalance() {
    // Arrange
    when(accountRepository.findById(1L)).thenReturn(Optional.of(from));
    when(accountRepository.findById(2L)).thenReturn(Optional.of(to));

    // Act
    transferService.transfer(new TransferRequest(1L, 2L, new BigDecimal("50.00")));

    // Assert
    verify(transactionRepository, times(2)).save(savedTransaction.capture());
    List<Transaction> rows = savedTransaction.getAllValues();

    assertThat(rows).extracting(Transaction::getAccount, Transaction::getType)
                    .containsExactly(tuple(from, TransactionType.TRANSFER_OUT),
                                     tuple(to, TransactionType.TRANSFER_IN));
    assertThat(rows.get(0).getBalanceAfter()).isEqualByComparingTo("150.00");
    assertThat(rows.get(1).getBalanceAfter()).isEqualByComparingTo("50.00");
    assertThat(rows).allSatisfy(row ->
            assertThat(row.getAmount()).isEqualByComparingTo("50.00"));
}
```

`extracting` with two functions and `tuple` were covered in lesson [9.4](04-assertions-with-assertj.md).

### The same deposit test, over-mocked

Here is what a test looks like when everything is mocked, including the entity:

```java
@Test
void depositCallsDepositOnTheAccount() {
    // Arrange
    Account account = mock(Account.class);
    when(accountRepository.findById(1L)).thenReturn(Optional.of(account));

    // Act
    accountService.deposit(1L, new BigDecimal("50.00"));

    // Assert
    verify(account).deposit(new BigDecimal("50.00"));
}
```

What's wrong with it:

- **It can't catch a balance bug.** The mocked `deposit` does nothing, so nobody checks that 100.00 + 50.00 is 150.00.
- **It doesn't even run.** `AccountService.deposit` ends with `AccountResponse.from(account)`, which calls `account.getOwner().getFullName()`. The mocked `getOwner()` returns `null`, so the test fails with a `NullPointerException`. To "fix" it, you'd stub `getOwner()`, then `getFullName()` on a mocked `Customer`, and so on: each stub is a guess about the code's insides.
- **It breaks on harmless changes.** If the service were changed to build the response differently, with the same result, the stubs would have to change too.

The version earlier in this section uses a real `Account` and mocks only the repositories. It's shorter, it checks real arithmetic, and it survives refactoring.

## 5. Common beginner mistakes

- **Calling `capture()` in the Arrange step**, inside `when(...)`. Capture belongs in `verify`, after the Act step. Using captors for stubbing makes tests confusing; use `any()` there.
- **Using `getValue()` when there were several calls.** It returns only the last one. Use `getAllValues()` and check the count with `times(n)`.
- **Stubbing a spy with `when(...)`.** The real method runs during stubbing. Use `doReturn(...).when(spy).method(...)`.
- **Mocking entities and records.** A mocked `Account` can't test balances and fails on un-stubbed getters. Create real ones.
- **Mocking library classes you don't own.** You test your guess of the library, not the library. Wrap it, and test the wrapper for real.
- **Verifying every call.** The test becomes a copy of the code and breaks on every refactoring.

## 6. Interview corner

### Q1. What is an `ArgumentCaptor`, and when do you use it?
- **What it is:** A matcher used in `verify` that remembers the arguments passed to a mock, so the test can inspect them with `getValue()` or `getAllValues()`.
- **The goal:** Check *what* was passed to a dependency, not only *that* it was called.
- **Banking example:** Capturing the `Transaction` passed to `TransactionRepository.save` proves its type is `DEPOSIT`, its balance after is 150.00, and its time comes from the fixed `Clock`.

### Q2. What is the difference between a mock and a spy?
- **What it is:** A mock's methods do nothing unless stubbed; a spy's methods run the real code unless stubbed. Both record calls.
- **The goal:** Use mocks for dependencies at the boundaries; use spies rarely, mostly for older code, since needing a partial mock suggests the class should be split.
- **Banking example:** `spy(new StandardFeeCalculator())` runs the real 1% fee calculation while recording each call. To replace its result, use `doReturn(...)`, because `when(...)` would call the real method first.

### Q3. What shouldn't you mock?
- **What it is:** Value objects and simple classes, the class under test, and library types you don't own. Mock only slow or external boundaries.
- **The goal:** Tests that check real behavior and survive refactoring.
- **Banking example:** Keep `Account`, `TransferRequest`, `BankProperties`, and `Clock` real; mock `AccountRepository` and `TransactionRepository`.

### Q4. What is over-verification?
- **What it is:** Verifying every call the code makes, including reads and harmless internal steps.
- **The goal:** Avoid tests that copy the implementation and break when it changes, even though the behavior is the same.
- **Banking example:** Verify that a refused withdrawal never calls `save`; don't verify that `getAccount` called `findById`, because the stub already proves it.

## 7. Quick recap

- `ArgumentCaptor` (or `@Captor`) captures arguments inside `verify`; check them with `getValue()` or `getAllValues()`.
- A spy runs real methods and records calls; stub it with `doReturn`, and treat partial mocks as a design smell.
- `@MockitoSpyBean` replaces `@SpyBean` in Spring Boot 4.
- Mock boundaries only; keep values like `Account` and `Clock` real, and don't mock types you don't own.
- Verify what matters to the outside world, not every call.

## 8. Next up

So far, every test has called Java methods directly. Clients call the bank over HTTP, with JSON. [9.11 Controller tests with @WebMvcTest](11-controller-tests-webmvctest.md) tests `TransferController` the way a client sees it: status codes, JSON fields, and validation errors.
