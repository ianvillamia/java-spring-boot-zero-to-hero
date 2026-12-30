# 9.1 Why we test, and the test pyramid

> Builds on: [6.3 Testing](../06-mid-level/03-testing.md). Lesson 6.3 wrote a first unit test with JUnit, Mockito and AssertJ, and a first web test. Part 9 goes deeper, one topic at a time. This first lesson explains why tests exist at all, and how to decide how many of each kind to write.

## 1. What it is

An **automated test** is a small program that runs a piece of your code and checks that it did the right thing. A test **passes** when the result matches what you expected, and **fails** when it doesn't.

A **test suite** is the full set of tests for a project. You run it with one command, such as `./mvnw test`.

Tests come in different sizes, depending on how much of the app they run:

- A **unit test** checks one small piece, usually one class, on its own. No Spring, no database, no network.
- An **integration test** checks that several pieces work together, for example a service with a real database, or a controller with Spring's web layer.
- An **end-to-end test** (often written **E2E**) checks the whole running system from the outside, the way a real client uses it: real HTTP requests to a deployed app, with a real database behind it.

The **test pyramid** is a guideline for how many tests of each size to write: many unit tests at the bottom, fewer integration tests in the middle, and only a few end-to-end tests at the top.

## 2. Why it matters

The banking app has rules that must never break:

- A withdrawal larger than the balance must be refused.
- A transfer above `bank.max-transfer-amount` must be refused.
- A failed transfer must leave both balances exactly as they were.
- An unknown account must give a clean `404`, not a `500`.

Without tests, the only way to check these is by hand: start the app, open Swagger UI (lesson [4.4](../04-common-libraries/04-springdoc-openapi.md)), and try each case. That is slow, and nobody does it for every case after every change. So the day someone "just tidies up" `Account.withdraw`, nothing tells them they broke the overdraft rule. A customer finds out first.

Automated tests fix several real problems at once:

1. **They catch mistakes early.** A broken rule shows up minutes after the change, on the developer's machine, not weeks later in production.
2. **They stop old bugs from coming back.** A test written for a fixed bug fails if the bug ever returns. A bug that comes back after being fixed is called a **regression**, and a test that guards against it is a **regression test**.
3. **They make changes safe.** **Refactoring** means changing how code is written without changing what it does. With good tests, you can rename, split, and simplify `TransferService` and know within seconds whether its behavior changed.
4. **They document behavior.** A test named `withdrawalLargerThanBalanceIsRefused` tells a new teammate a rule of the bank, and unlike a comment, it can't go out of date without failing.
5. **They let a team move fast.** **CI** (continuous integration) is a server that builds the app and runs the whole test suite on every change. If the suite passes, the team can release with confidence.

## 3. How it works

### 3.1 What each size of test runs

Take the same rule, "a transfer of more than the balance is refused", and look at how each kind of test checks it.

**Unit test.** The test creates an `Account` with `new`, gives it 100.00, calls `withdraw(150.00)`, and checks that `InsufficientFundsException` is thrown. Nothing else runs: no Spring, no database, no web server.

**Integration test.** The test starts Spring with a real PostgreSQL database, saves two accounts, calls `TransferService.transfer(...)`, and checks that the balances in the database didn't change. This proves something a unit test can't: that the real `@Transactional` proxy rolled back the database changes (lesson [5.3](../05-data/03-transactions.md)).

**End-to-end test.** The test sends a real HTTP request, `POST /api/transfers`, with a real token, to the app running as it would in production. It checks the `422` response and then asks `GET /api/accounts/1` to confirm the balance. This proves the whole chain: security, JSON, validation, the service, the database, and the error handler.

In Spring Boot, the middle layer is often split in two. **Slice tests** start only one layer of Spring, such as the web layer (`@WebMvcTest`) or the data layer (`@DataJpaTest`). **Full integration tests** start the whole app (`@SpringBootTest`). Lesson 6.3 introduced both. This part covers each one in its own lesson.

### 3.2 The trade-off: confidence versus cost

Bigger tests prove more, but they cost more. Here is the trade-off in plain words:

| | Unit | Integration (slice or full) | End-to-end |
|---|---|---|---|
| What it proves | One class's logic is right | Parts work together, including Spring and the database | The whole system works for a real client |
| Speed | Very fast | Slower: Spring and the database must start | Slowest: the whole system must be running |
| When it fails, you know... | Exactly which rule broke | Which area broke | Only that *something* broke |
| How often it fails for no real reason | Almost never | Sometimes | More often |
| Cost to write and keep working | Low | Medium | High |

The fourth row matters a lot. A **flaky test** is a test that sometimes passes and sometimes fails without any code change, for example because of timing, network delays, or leftover data. End-to-end tests have many moving parts, so they are the most likely to be flaky. A flaky test is dangerous: once people get used to "just run it again", they also ignore real failures.

### 3.3 The pyramid, and why most tests should be unit tests

```
              /\
             /  \        few:   end-to-end tests
            /----\
           /      \      some:  integration tests (slices and @SpringBootTest)
          /--------\
         /          \    many:  unit tests
        /------------\
```

The shape follows from the trade-off:

1. **Unit tests are cheap, so you can have many.** You can test every rule and every edge case of `Account` and `TransferService`: exactly the balance, one cent over, zero, above the limit, exactly the limit. Hundreds of these run in a few seconds.
2. **Unit tests point at the problem.** When `withdrawalOfExactlyTheBalanceLeavesZero` fails, you know which method and which case broke. When an end-to-end test fails, you start digging.
3. **Fast tests get run.** Developers run a fast suite after every small change. They run a slow suite only before pushing, or not at all. The faster the feedback, the cheaper the fix.
4. **Integration tests cover what units can't.** URL mapping, JSON, validation, security rules, SQL, and transactions are done by Spring and the database. A few well-chosen integration tests prove that the wiring works. They don't need to repeat every rule the unit tests already checked.
5. **End-to-end tests prove the main journeys.** A handful of them, for the paths the bank can't afford to break (open an account, deposit, transfer), are enough.

A useful habit: **test each rule at the lowest level that can prove it.** "One cent over the balance is refused" is a unit test. "The refusal comes back as a 422 `ProblemDetail`" is a controller slice test. "A failed transfer changes nothing in PostgreSQL" is an integration test.

### 3.4 The pyramid is a guideline, not a law

Some teams draw other shapes. For example, an app that is mostly a thin layer over a database has little logic to unit test, so it may have more integration tests. The idea underneath stays the same: put each check where it is cheapest and still proves what you need. The bank has real business rules in `Account` and `TransferService`, so the classic pyramid fits it well.

The shape to avoid is the **ice cream cone**: an upside-down pyramid with many slow end-to-end tests and few unit tests. Suites like that are slow, flaky, and hard to debug, and teams stop trusting them.

### 3.5 What tests can't do

Tests show that the cases you thought of work. They can't prove there are no bugs, because nobody can think of every case. That's why the edge cases lesson ([9.5](05-edge-cases-and-exceptions.md)) teaches a way to find the cases that matter most, and why the last lesson ([9.16](16-what-makes-a-good-test.md)) explains why chasing "100% coverage" is not the goal.

## 4. Banking example

Here is how the banking app's tests line up on the pyramid, and which lesson in this part covers each:

| Level | Test class | What it checks | Lesson |
|---|---|---|---|
| Unit | `AccountTest` | `deposit` and `withdraw` rules, including exactly the balance and one cent over | [9.2](02-your-first-unit-test.md) to [9.7](07-parameterized-tests.md) |
| Unit (with mocks) | `AccountServiceTest`, `TransferServiceTest` | Business steps, with fake repositories | [9.8](08-mockito-basics.md) to [9.10](10-mockito-deeper.md) |
| Slice | `TransferControllerTest` | URLs, JSON, validation errors, status codes | [9.11](11-controller-tests-webmvctest.md) |
| Slice | `AccountRepositoryTest` | Queries against real PostgreSQL | [9.12](12-repository-tests-datajpatest.md) |
| Full integration | `TransferIntegrationTest` | A whole transfer through HTTP, security, and a real database | [9.13](13-integration-tests-springboottest.md), [9.14](14-testcontainers.md) |
| End-to-end | (a few smoke checks against a deployed copy) | The app starts, accepts a token, and answers | Mentioned here only |

A **smoke test** is a tiny check that the system is up and answering at all, run right after a deployment. End-to-end testing of a deployed system depends on the team's environments and tools, so this part focuses on the tests that live inside the project.

One rule, tested at three levels:

```java
// Unit: the rule itself (AccountTest)
// Arrange
Account account = new Account("ACC-1001", owner, Instant.EPOCH);
account.deposit(new BigDecimal("100.00"));

// Act
Throwable thrown = catchThrowable(() -> account.withdraw(new BigDecimal("100.01")));

// Assert
assertThat(thrown).isInstanceOf(InsufficientFundsException.class);
```

```java
// Slice: the HTTP answer for that rule (TransferControllerTest)
// Arrange
when(transferService.transfer(any()))
        .thenThrow(new InsufficientFundsException("Account ACC-1001 has insufficient funds"));

// Act
ResultActions result = mockMvc.perform(post("/api/transfers")
        .contentType(MediaType.APPLICATION_JSON).content(json));

// Assert
result.andExpect(status().is(422));
```

```java
// Integration: nothing changed in the real database (TransferIntegrationTest)
// Arrange: two saved accounts, the "from" account holding 100.00
// Act: POST /api/transfers for 150.00
// Assert
assertThat(accountRepository.findById(fromId).orElseThrow().getBalance())
        .isEqualByComparingTo("100.00");
```

Each test proves a different thing, and none of them repeats the others' work. The `// Arrange`, `// Act`, `// Assert` labels are explained in [9.3](03-arrange-act-assert.md). Every example in this part uses them.

## 5. Common beginner mistakes

- **Writing no tests "until the code is finished".** By then, the code is often hard to test, and the tests never get written.
- **Testing only through the full app.** Starting Spring for every rule makes the suite slow, and slow suites stop being run.
- **Only testing the happy path.** The **happy path** is the case where everything goes right. In a bank, most real bugs hide in the "no" cases: not enough money, unknown account, above the limit.
- **Repeating the same check at every level.** If the unit test already covers every amount, the controller test only needs to check one failure's status code and body.
- **Ignoring flaky tests.** "Run it again until it's green" teaches the team to ignore red. Fix or remove a flaky test quickly.
- **Thinking passing tests mean "no bugs".** They mean "the cases we wrote work". Choose those cases carefully.

## 6. Interview corner

### Q1. Why do we write automated tests?
- **What it is:** Code that runs your code and checks the result automatically, on every change.
- **The goal:** Catch mistakes early, stop regressions, make refactoring safe, and document how the system should behave.
- **Banking example:** `withdrawalLargerThanBalanceIsRefused` fails the build the moment someone breaks the overdraft check in `Account.withdraw`, long before a customer could overdraw.

### Q2. What is the test pyramid?
- **What it is:** A guideline to write many fast unit tests, fewer integration tests, and only a few end-to-end tests.
- **The goal:** Get high confidence with a suite that is fast, reliable, and points straight at problems.
- **Banking example:** Every balance rule is a unit test on `Account`; one `@WebMvcTest` checks that a refusal becomes a `422`; one `@SpringBootTest` proves a failed transfer rolls back in PostgreSQL.

### Q3. What is the difference between a unit, an integration, and an end-to-end test?
- **What it is:** A unit test checks one class alone. An integration test checks several parts together, such as Spring and a database. An end-to-end test checks the whole running system from a client's point of view.
- **The goal:** Use each where it is cheapest and still proves what matters.
- **Banking example:** `AccountTest` (unit) checks the withdraw rule; `AccountRepositoryTest` (integration slice) checks a query on real PostgreSQL; a smoke test after deployment checks that `GET /api/accounts/1` answers with a valid token.

### Q4. What is a flaky test, and why is it harmful?
- **What it is:** A test that passes or fails at random, without any code change.
- **The goal of fixing it:** Keep a red build meaning "something is really broken".
- **Banking example:** An end-to-end transfer test that sometimes times out teaches the team to rerun it, and one day a real failure in the transfer flow gets rerun and ignored too.

## 7. Quick recap

- Automated tests catch mistakes early, stop regressions, make refactoring safe, and document rules.
- Unit tests check one class, integration tests check parts together, end-to-end tests check the whole system.
- Bigger tests prove more but are slower, flakier, and harder to debug.
- The pyramid: many unit tests, some integration tests, a few end-to-end tests. Test each rule at the lowest level that can prove it.

## 8. Next up

Time to write one. [9.2 Your first unit test with JUnit 5](02-your-first-unit-test.md) builds `AccountTest` from an empty file.
