# Part 9 · Testing

Identification items for [learning/09-testing](../learning/09-testing). Format: see [README.md](README.md).

## assert-that

- lesson: 9.4
- answer: `assertThat`
- aliases: `Assertions.assertThat`
- v1: AssertJ's entry point: you pass in the actual result, then chain readable checks like isEqualTo, hasSize or contains.
- v2: Which AssertJ static method starts the check in ___(account.getBalance()).isEqualByComparingTo("150.00")?
- explanation: Fluent checks read like sentences and give clear failure messages.

## parameterized-test

- lesson: 9.7
- answer: `@ParameterizedTest`
- v1: JUnit 5 annotation that runs one test method many times, once for each set of inputs from a source like @CsvSource.
- v2: You want to check the fee rule for amounts 0, 1, 999 and 1000 without writing four test methods. Which annotation replaces @Test?
- explanation: One method, many cases, and each input shows up as its own test in the report.

## mock

- lesson: 9.9
- answer: `@Mock`
- v1: Mockito annotation that turns a field into a fake object whose methods return empty defaults until you stub them with when(...).thenReturn(...).
- v2: In a plain unit test of TransferService (with MockitoExtension), the AccountRepository field should be a fake you control with when(...). Which Mockito annotation goes on the field?
- explanation: It keeps unit tests fast and focused: no Spring context and no database.

## inject-mocks

- lesson: 9.9
- answer: `@InjectMocks`
- v1: Mockito annotation that creates the class under test and passes the test's fake fields into its constructor.
- v2: With a fake AccountRepository and a fake Clock declared in the test, which annotation on the TransferService field builds it with those fakes inside?
- explanation: It saves writing new TransferService(repo, clock) by hand; constructor injection makes it reliable.

## web-mvc-test

- lesson: 9.11
- answer: `@WebMvcTest`
- v1: Spring Boot test slice that starts only the web layer (controllers, JSON, validation, error advice) without services or the database.
- v2: You want to test that AccountController returns 404 JSON for an unknown account, with the service faked and no database started. Which annotation goes on the test class?
- explanation: Fast and focused; fake the service with @MockitoBean and call the endpoints with MockMvc.

## mock-mvc

- lesson: 9.11
- answer: `MockMvc`
- v1: The test tool that sends fake HTTP requests through the whole Spring MVC stack without starting a real server, then checks the status and the JSON.
- v2: In a web-layer test you write perform(get("/accounts/42")).andExpect(status().isOk()). Which injected object are you calling perform on?
- explanation: It runs routing, validation, JSON and error handling exactly as a real request would.

## mockito-bean

- lesson: 9.11
- answer: `@MockitoBean`
- v1: Spring Boot test annotation that puts a Mockito fake in place of a real bean inside the test's application context.
- v2: In a web-layer test for AccountController, the AccountService bean must be replaced by a fake you stub with when(...). Which annotation goes on the field in Spring Boot 4?
- explanation: It replaced @MockBean in Spring Boot 4; a plain @Mock never touches the Spring context.

## data-jpa-test

- lesson: 9.12
- answer: `@DataJpaTest`
- v1: Spring Boot test slice that starts only JPA (entities, repositories, the DataSource) and rolls back each test's transaction.
- v2: You want to check that your custom query findByOwnerEmail really works against a database, without loading controllers or services. Which test annotation do you use?
- explanation: Each test rolls back, so tests don't affect each other; pair it with Testcontainers for a real PostgreSQL.

## spring-boot-test

- lesson: 9.13
- answer: `@SpringBootTest`
- v1: Starts the whole application context, every bean and optionally a real server, for an integration test.
- v2: You want one test that goes controller, service, repository, database with every real bean wired together. Which test annotation starts all of that?
- explanation: The slowest but most realistic kind of test; keep only a few, at the top of the pyramid.

## testcontainers

- lesson: 9.14
- answer: `Testcontainers`
- v1: The library that starts real services, like PostgreSQL, in throwaway Docker containers for your tests.
- v2: Your repository tests pass on H2 but fail on the production PostgreSQL. Which library runs a real PostgreSQL in Docker for the tests instead?
- explanation: Tests run against the same database as production, and every run starts clean.

## service-connection

- lesson: 9.14
- answer: `@ServiceConnection`
- v1: Spring Boot annotation on a test container field that wires the app to that container automatically, with no URL or password properties.
- v2: Your @Container PostgreSQLContainer is running, and you want Boot to point the DataSource at it with no connection settings at all. Which annotation do you add to the field?
- explanation: Boot reads the container's host, port and credentials itself, so tests need no connection properties.
