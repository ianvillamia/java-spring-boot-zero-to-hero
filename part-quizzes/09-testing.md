# Part 9 · Testing — Part Quiz

Questions for [learning/09-testing](../learning/09-testing). Format: see [README.md](README.md).

## pq9-test-pyramid

- type: recall
- lesson: 9.1
- question: At which level of the test pyramid should each business rule be tested?
- model_answer: At the lowest level that can prove it. "One cent over the balance is refused" is a unit test; "the
  refusal comes back as a 422" is a controller slice test. Bigger tests prove more, but they are slower, flakier and
  harder to debug.
- key_points:
  - The lowest level that can prove it
  - Bigger tests are slower, flakier and harder to debug

## pq9-arrange-act-assert

- type: recall
- lesson: 9.3
- question: What goes in each of the three steps of Arrange, Act, Assert?
- model_answer: Arrange sets up the situation, with only what matters for this test. Act does one thing: one call.
  Assert checks the outcome; several assertions are fine when they describe one behavior.
- key_points:
  - Arrange: set up only what matters
  - Act: one call
  - Assert: check the outcome of that one behavior

## pq9-no-logic-in-tests

- type: recall
- lesson: 9.3
- question: Why must a test contain no if statements, loops, or formulas?
- model_answer: if, loops, and formulas make tests that can be wrong themselves. A test should be a straight list of
  values and checks, so a failure always means the production code broke.
- key_points:
  - Logic in a test can itself be wrong
  - A failure should mean the production code broke

## pq9-is-equal-by-comparing-to

- type: identification
- lesson: 9.4
- clue: The AssertJ check to use for money held in a BigDecimal, so that 100.0 and 100.00 count as the same amount.
- answer: `isEqualByComparingTo`
- explanation: It compares with compareTo, which ignores the scale; isEqualTo uses equals, which does not.

## pq9-edge-cases

- type: recall
- lesson: 9.5
- question: How do you find the edge cases worth testing for a rule like a withdrawal limit?
- model_answer: Use partitions: one test per group of inputs that behave the same. Then test the boundaries: exactly at
  the limit and one cent either side.
- key_points:
  - Partitions: one test per group of inputs that behave the same
  - Boundaries: at the limit and one cent either side

## pq9-nothing-changed

- type: recall
- lesson: 9.5
- question: After a refused action, what else must the test check besides the error?
- model_answer: That nothing changed: the balance is still the old amount, and no history row was saved. An exception
  with a half-changed balance is still a bug.
- key_points:
  - A refusal has two halves: the error, and no side effects
  - Assert the balance (or the database) is unchanged

## pq9-nested

- type: identification
- lesson: 9.6
- clue: The JUnit annotation on an inner test class that groups tests by situation; setup runs from the outer class inwards.
- answer: `@Nested`
- explanation: With @DisplayName it makes the test report read like a specification.

## pq9-parameterized-test

- type: identification
- lesson: 9.7
- clue: Together with a source annotation such as @CsvSource or @ValueSource, it runs one test method once per set of arguments.
- answer: `@ParameterizedTest`
- explanation: Each run is a full, separate invocation with a new instance and its own @BeforeEach.

## pq9-wrong-stub-not-found

- type: recall
- lesson: 9.8
- question: Why can a wrong stub make a service act as if the account was not found?
- model_answer: Mockito matches stub arguments with equals, so a small mismatch, like the wrong id or BigDecimal 50
  versus 50.00, means the stub doesn't apply. An un-stubbed method returns an empty default, and for findById that is
  Optional.empty(), so the service throws AccountNotFoundException.
- key_points:
  - Stub arguments are matched with equals
  - An un-stubbed findById returns Optional.empty()

## pq9-verify-no-interactions

- type: recall
- lesson: 9.9
- question: What does verifyNoInteractions prove?
- model_answer: That a mock was not touched at all. Use it when a rejection must happen before that collaborator runs,
  for example a validation failure that never calls the service.
- key_points:
  - The mock was not called at all
  - Proves a rejection happened before that collaborator

## pq9-argument-captor

- type: identification
- lesson: 9.10
- clue: The Mockito type (or @Captor field) that grabs the argument passed to a mock inside verify, so you can check it with getValue() or getAllValues().
- answer: `ArgumentCaptor`
- explanation: Use it to check what was saved or sent, not every call the code makes.

## pq9-webmvc-what-runs

- type: recall
- lesson: 9.11
- question: In a controller test with MockMvc, which parts of handling a request run for real?
- model_answer: Only the web layer loads. MockMvc runs the real filters, JSON reading, validation, controller, exception
  handler and JSON writing, without starting a server. The service behind the controller is a @MockitoBean.
- key_points:
  - Real filters, JSON, validation, controller and exception handler
  - No server is started
  - The service is a @MockitoBean, not real

## pq9-data-jpa-test

- type: identification
- lesson: 9.12
- clue: The slice-test annotation that loads only the JPA layer and rolls back every test; use replace = NONE with PostgreSQL in a container.
- answer: `@DataJpaTest`
- explanation: Flush and clear before reading back, or the test reads from memory instead of the database.

## pq9-testcontainers

- type: identification
- lesson: 9.14
- clue: The library that runs real services like PostgreSQL in throwaway Docker containers during tests; its Ryuk helper removes them even after a crash.
- answer: `Testcontainers`
- explanation: With @ServiceConnection, Spring Boot connects to the container with no properties.

## pq9-what-coverage-shows

- type: recall
- lesson: 9.16
- question: What does code coverage really tell you?
- model_answer: Which lines and branches ran during the tests, not what was checked. A test with no real assertion can
  still give full coverage, so use coverage as a map to find untested code, not as a target.
- key_points:
  - It shows what ran, not what was checked
  - Use it to find gaps, not as a target

## pq9-red-green-refactor

- type: recall
- lesson: 9.16
- question: What are the three steps of the red-green-refactor cycle?
- model_answer: Red: write one small failing test and watch it fail. Green: write the simplest code that makes it pass.
  Refactor: improve the code while the tests stay green.
- key_points:
  - Red: a failing test, watched fail
  - Green: the simplest pass
  - Refactor: improve with tests still green
