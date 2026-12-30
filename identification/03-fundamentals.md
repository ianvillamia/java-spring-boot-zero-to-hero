# Part 3 · Fundamentals

Identification items for [learning/03-fundamentals](../learning/03-fundamentals). Format: see [README.md](README.md).

## spring-boot-application

- lesson: 3.2
- answer: `@SpringBootApplication`
- v1: The one annotation on the main class that combines three others: it makes the class a config class, turns on auto-configuration and scans its package and every package below.
- v2: You create BankApplication with a main method that calls SpringApplication.run. Which single annotation goes on the class?
- explanation: It is @SpringBootConfiguration + @EnableAutoConfiguration + @ComponentScan, which is why the main class sits in the root package.

## spring-boot-configuration

- lesson: 3.2
- answer: `@SpringBootConfiguration`
- v1: The Boot version of @Configuration that sits inside the main-class annotation; it also marks the class tests look for to start the app.
- v2: @SpringBootTest searches up the packages for the class carrying this marker to learn how to start the app. Which of the three annotations inside @SpringBootApplication is it?
- explanation: It makes the main class a config class and is how tests and test slices find the app's setup.

## enable-auto-configuration

- lesson: 3.2
- answer: `@EnableAutoConfiguration`
- v1: Turns on Boot's feature that looks at the classpath and your settings and creates sensible default beans for you.
- v2: Because the JPA starter is on the classpath, Boot builds a DataSource and an EntityManagerFactory you never declared. Which annotation inside @SpringBootApplication switched that on?
- explanation: It loads Boot's auto-configuration classes, each guarded by conditions like @ConditionalOnClass and @ConditionalOnMissingBean.

## component-scan

- lesson: 3.2
- answer: `@ComponentScan`
- v1: Tells Spring which packages to search for stereotype-annotated classes; by default the package of the annotated class and everything below it.
- v2: A @Service you put in com.other.utils, outside the main class's package, is never created. Whose search area does it fall outside?
- explanation: It is why the main class belongs in the root package: everything below it gets found.

## rest-controller

- lesson: 3.3
- answer: `@RestController`
- v1: Marks a web class whose handler methods return objects that are written straight into the HTTP response as JSON, not view names.
- v2: NoteController should return NoteResponse objects as JSON to the mobile app. Which class-level annotation does it need?
- explanation: It is @Controller plus @ResponseBody, the standard choice for REST APIs.

## dispatcher-servlet

- lesson: 3.3
- answer: `DispatcherServlet`
- v1: The front controller of Spring MVC: the single servlet that receives every HTTP request and routes it to the right handler method.
- v2: GET /notes/42 arrives at Tomcat. Which Spring MVC class receives it first and picks NoteController.getNote to handle it?
- explanation: Every request passes through it; it finds the handler, converts JSON in and out, and calls your exception handlers.

## request-body

- lesson: 3.3
- answer: `@RequestBody`
- v1: Tells Spring MVC to read the JSON sent with a request and turn it into a Java object for one method parameter.
- v2: POST /notes sends {"title": "Groceries", "content": "Milk"} and you want it as a CreateNoteRequest parameter. Which annotation goes on that parameter?
- explanation: Jackson does the conversion; put @Valid next to it so the validation rules run.

## service

- lesson: 3.4
- answer: `@Service`
- v1: The stereotype for the business-logic layer, where rules, calculations and transaction boundaries live, between the web layer and data access.
- v2: NoteService trims titles and refuses duplicate ones. Which stereotype annotation goes on the class?
- explanation: It works like @Component but tells readers this class holds business logic.

## repository

- lesson: 3.5
- answer: `@Repository`
- v1: The stereotype for data-access classes; Spring also turns their database exceptions into its own DataAccessException family.
- v2: A hand-written JdbcNoteDao talks to the database with SQL. Which stereotype annotation marks it as the data-access layer?
- explanation: Spring Data interfaces like JpaRepository don't need it; Spring creates their implementation for you.

## dto

- lesson: 3.6
- answer: `DTO`
- aliases: `Data Transfer Object`
- v1: A small object, often a record, shaped for an API's input or output and kept separate from the database entity. (acronym)
- v2: Instead of returning the Note entity with its lazy relations and internal flags, you return a NoteResponse record. What kind of object is NoteResponse? (acronym)
- explanation: It keeps the API contract stable and stops entities, lazy fields and secrets from leaking out.

## valid

- lesson: 3.7
- answer: `@Valid`
- v1: Placed on a parameter, it makes Spring run the Bean Validation rules, like @NotNull or @Positive, on that object before the method runs.
- v2: CreateNoteRequest has @NotBlank on title, yet a blank title still reaches the service. Which annotation did you forget next to @RequestBody?
- explanation: Without it the constraints are just labels; with it a bad body fails with MethodArgumentNotValidException (400).

## rest-controller-advice

- lesson: 3.8
- answer: `@RestControllerAdvice`
- v1: Marks one central class whose exception-handling methods apply to every controller and write their error responses as JSON.
- v2: Every NoteNotFoundException from any controller should become the same 404 JSON error, handled in one class. Which class-level annotation do you use?
- explanation: It centralises error handling, so controllers stay clean and every error has the same shape.

## exception-handler

- lesson: 3.8
- answer: `@ExceptionHandler`
- v1: Marks a method that catches one exception type thrown by controllers and builds the error response for it.
- v2: In your global error class you write a method that turns NoteAlreadyArchivedException into a 422 ProblemDetail. Which annotation goes on that method?
- explanation: Put these methods in a @RestControllerAdvice class so they apply to every controller.
