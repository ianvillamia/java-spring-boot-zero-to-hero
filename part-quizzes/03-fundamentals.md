# Part 3 · Fundamentals — Part Quiz

Questions for [learning/03-fundamentals](../learning/03-fundamentals). Format: see [README.md](README.md).

## pq3-spring-initializr

- type: identification
- lesson: 3.1
- clue: The Spring team's website that generates a new, ready-to-open Spring Boot project as a zip, from a few choices like the build tool, the Java version and the dependencies.
- answer: `Spring Initializr`
- aliases: `Initializr`, `start.spring.io`
- explanation: It gives you a working pom.xml, main class, application file and test in seconds, with every starter version already aligned.

## pq3-what-is-a-starter

- type: recall
- lesson: 3.1
- question: What is a Spring Boot starter?
- model_answer: One dependency that brings in a curated bundle of libraries that are known to work together, at versions
  Spring Boot picks. Having those classes on the classpath is also what triggers the matching auto-configuration.
  For example, the web starter brings Spring MVC, embedded Tomcat and Jackson in one line of pom.xml.
- key_points:
  - One dependency for a curated bundle of compatible libraries
  - Spring Boot picks the versions, not you
  - Its classes on the classpath trigger auto-configuration

## pq3-starter-versions

- type: recall
- lesson: 3.1
- question: A Spring Boot pom.xml lists its starters and the PostgreSQL driver with no version numbers. Why does that work?
- model_answer: The project inherits spring-boot-starter-parent, which imports Spring Boot's BOM (bill of materials):
  one tested list of library versions that work together. Maven fills in each missing version from that list, so
  every starter and driver matches the Spring Boot version, and upgrading Spring Boot moves them all together.
- key_points:
  - The parent brings in Spring Boot's BOM, a tested list of versions
  - Maven fills in each missing version from it
  - Upgrading Spring Boot upgrades every library together

## pq3-spring-boot-application

- type: identification
- lesson: 3.2
- clue: The one annotation on the main class that combines @SpringBootConfiguration, @EnableAutoConfiguration and @ComponentScan.
- answer: `@SpringBootApplication`
- explanation: Scanning starts at the main class's package, so the main class goes in the base package, com.example.demo.

## pq3-dispatcher-servlet

- type: identification
- lesson: 3.3
- clue: The Spring MVC front controller that receives every HTTP request, routes it to the right controller method and converts JSON in and out.
- answer: `DispatcherServlet`
- explanation: Your controllers never see raw servlet plumbing; this one object does the routing and conversion for them.

## pq3-response-entity

- type: identification
- lesson: 3.3
- clue: The return type a controller method uses when it needs to choose the status code and the headers of its response, not just the body.
- answer: `ResponseEntity`
- explanation: Return the plain object for 200; wrap it in this for 201 Created with a Location header, or for 204 with no body.

## pq3-thin-controller

- type: recall
- lesson: 3.3
- question: Why should a controller stay thin, with no business rules and no repository calls?
- model_answer: A controller only does HTTP work: it reads the input, calls one service method, and returns the
  result with the right status. Rules in the controller are skipped by other entry points, such as a scheduled
  job, or copied until the copies drift apart. A direct repository call skips the service's rules and its
  database transaction.
- key_points:
  - Reads input, calls one service method, returns the result
  - Rules in the controller are skipped by other entry points
  - A repository call skips the service's rules and transaction

## pq3-transactional

- type: identification
- lesson: 3.4
- clue: Put it on a service method so that all of its database changes are committed together, or all rolled back if it throws a runtime exception.
- answer: `@Transactional`
- explanation: Spring hands the controller a proxy of the service that starts the transaction before the method runs and commits or rolls back after it.

## pq3-transaction-on-service

- type: recall
- lesson: 3.4
- question: Why does the transaction boundary belong on the service method instead of the controller or each repository call?
- model_answer: A service method is exactly one business action, and it's what every entry point calls. On the
  controller, a scheduled job or message handler that calls the service directly would get no transaction. On
  each repository call, every call commits on its own, so a create could check a title without saving the note.
- key_points:
  - The service method is one whole business action
  - Every entry point calls the service, not only web requests
  - Separate commits per repository call can save half an action

## pq3-stereotypes

- type: recall
- lesson: 3.4
- question: What is the difference between @Component, @Service and @Repository?
- model_answer: All three mark a class for component scanning, so Spring makes it a bean. @Service and
  @Repository are @Component with a role name. @Service says the business rules live here. @Repository marks
  data access and also turns on translation of database exceptions into Spring's DataAccessException family.
  @Component is for helpers with no specific role.
- key_points:
  - All three make the class a bean through component scanning
  - @Service and @Repository are @Component with a role name
  - Only @Repository adds behavior: database exception translation

## pq3-jpa-repository

- type: identification
- lesson: 3.5
- clue: The Spring Data interface that NoteRepository extends, with Note and Long as its types, to get findById, save, findAll and deleteById without writing a class.
- answer: `JpaRepository`
- explanation: You write only the interface; Spring Data generates the class behind it at startup and registers it as a bean.

## pq3-repository-implementation

- type: recall
- lesson: 3.5
- question: Who creates the object behind NoteRepository when you only write the interface?
- model_answer: Spring Data JPA does, during SpringApplication.run. Its repository scanning starts at the main
  class's package and finds every interface that extends a Spring Data repository interface. For each one it
  generates a proxy that implements the interface and registers it as a bean, and Spring injects that bean into
  NoteService's constructor.
- key_points:
  - Spring Data generates a proxy that implements the interface at startup
  - The proxy is registered as a bean
  - Spring injects it into the service's constructor

## pq3-derived-query

- type: recall
- lesson: 3.5
- question: How does Spring Data run a repository method like existsByTitleIgnoreCase that has no code?
- model_answer: It reads the method name and builds the query from it: existsBy means check for a match, and
  Title means where the title field equals the first parameter. IgnoreCase compares without caring about case.
  This is a derived query method. Every name is checked at startup, so a typo that matches no field stops the
  app before any request runs.
- key_points:
  - The query is built from the method name
  - existsBy means check; Title means where title equals the parameter
  - Names are checked at startup, so a typo fails fast

## pq3-dto

- type: identification
- lesson: 3.6
- clue: A small class, usually a Java record, that defines the shape of the API's request or response and is kept separate from the database entity. (an acronym)
- answer: `DTO`
- aliases: `Data Transfer Object`
- explanation: The entity is the shape of the database; this is the shape of the API. The service maps one to the other.

## pq3-no-entities-in-controllers

- type: recall
- lesson: 3.6
- question: Why should a controller never accept or return a JPA entity directly?
- model_answer: Returning entities leaks internal data. Accepting them enables mass assignment, where a client sets fields
  it should never control. Serializing them also causes lazy-loading and endless-loop problems. Use Java records for the
  API shapes and map the entity to them inside the service, for now with NoteResponse.from(note).
- key_points:
  - Leaks internal data to clients
  - Mass assignment: clients set fields they shouldn't
  - Lazy-loading and loop problems; map to records in the service

## pq3-valid

- type: identification
- lesson: 3.7
- clue: Put it on a controller method's request-body parameter so the constraints on the record's fields are checked before your method is called.
- answer: `@Valid`
- explanation: On failure Spring throws MethodArgumentNotValidException and answers 400 without calling your method.

## pq3-validation-vs-rules

- type: recall
- lesson: 3.7
- question: What is the difference between input validation and a business rule?
- model_answer: Validation checks the shape of the input with constraints on the request fields, like @NotNull
  @Positive. It runs while Spring prepares the arguments, so a failure returns 400 before your method runs. A business
  rule such as a duplicate title needs real data, so it lives in the service and the entity.
- key_points:
  - Validation: the shape of the input, checked before the method runs (400)
  - Business rules need real data; they live in the service and entity

## pq3-rest-controller-advice

- type: identification
- lesson: 3.8
- clue: Goes on a class like GlobalExceptionHandler so its @ExceptionHandler methods apply to every controller, mapping exceptions to HTTP responses in one place.
- answer: `@RestControllerAdvice`
- explanation: Services throw plain business exceptions; this one class decides the status codes.

## pq3-problem-detail

- type: identification
- lesson: 3.8
- clue: Spring's class for the standard JSON error body, with type, title, status and detail, and room for extra fields such as errors.
- answer: `ProblemDetail`
- explanation: Every error then has the same shape, so clients handle all of them the same way.

## pq3-status-codes

- type: recall
- lesson: 3.8
- question: Which HTTP status does the course use for malformed input, a missing resource, a business-rule refusal and an unexpected error?
- model_answer: 400 for malformed input, 404 for something that doesn't exist, 422 for a business-rule refusal like
  pinning an archived note, and 500 for anything unexpected.
- key_points:
  - 400 malformed input, 404 not found
  - 422 business-rule refusal, 500 unexpected error

## pq3-no-stack-trace

- type: recall
- lesson: 3.8
- question: Why must the response to an unexpected error never include the stack trace?
- model_answer: A raw stack trace, or the exception's message, can reveal class names, library versions, table names and
  SQL, which helps an attacker. Log the unexpected error in full on the server and send the client a generic 500
  message.
- key_points:
  - It leaks internals: class names, library versions, SQL
  - Log it in full on the server; send the client a generic message

## pq3-package-by-feature

- type: recall
- lesson: 3.9
- question: How is the Notes app organized into packages?
- model_answer: By feature: note, plus a small common package, and a tag package in a team app. Each feature holds
  its own controller, service, repository, entity, DTOs and exceptions, and package-private visibility hides its
  internals.
- key_points:
  - One package per feature, each with its own layers
  - Small config and common packages beside them
  - Package-private hides a feature's internals

## pq3-dependency-rule

- type: identification
- lesson: 3.10
- clue: The layering rule that every call points down to the layer directly below: never up to a layer above, and never skipping a layer.
- answer: `dependency rule`
- aliases: `the dependency rule`, `downward dependency rule`
- explanation: Controller calls service, service calls repository. A controller that calls a repository directly skips the business rules and the transaction.

## pq3-layers-inside-features

- type: recall
- lesson: 3.10
- question: How does layered architecture fit together with package by feature?
- model_answer: They split the code in two directions. Features are the vertical slices: one package per business
  area, like note or tag. Layers are the horizontal roles inside every feature: controller, service and
  repository. The package says which feature a class belongs to; the layer says what job it does and which way its
  calls go.
- key_points:
  - Features are vertical slices, one package each
  - Layers are horizontal roles inside every feature
  - The feature says where a class lives; the layer says its job

## pq3-request-end-to-end

- type: recall
- lesson: 3.10
- question: What happens, layer by layer, when a well-formed POST /notes request creates a new note?
- model_answer: The controller receives the JSON as a CreateNoteRequest, and @Valid checks it before any business
  code runs. The controller calls one service method. The service applies the business rules, turns the request
  into a new Note entity and asks the repository to save it. It then maps the saved entity to a
  NoteResponse, and the controller returns it with 201 Created.
- key_points:
  - Controller receives the request record; @Valid checks it first
  - Service applies the rules and builds the Note entity
  - Repository saves it; the service maps it to a NoteResponse
