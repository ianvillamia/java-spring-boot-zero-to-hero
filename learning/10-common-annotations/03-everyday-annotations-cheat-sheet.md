# 10.3 Everyday annotations cheat sheet

> Builds on: [10.2 Writing your own custom annotation](02-writing-your-own-annotation.md) and everything since Part 2. You've met a lot of labels on the way here. This page puts the everyday ones side by side, so you can look one up in seconds instead of hunting through old lessons.

## 1. What it is

Here is `createNote` in `NoteController`. Four labels in four lines, each doing a different job:

```java
@PostMapping                                        // which request: POST /notes
@ResponseStatus(HttpStatus.CREATED)                 // which answer: 201 instead of 200
public NoteResponse createNote(@Valid @RequestBody CreateNoteRequest request) {
    return noteService.createNote(request);         // @Valid: check the rules first
}                                                   // @RequestBody: read the JSON body
```

When you read code like this, you need each label's meaning fast. This page is that lookup: the annotation's name first, then one line on what it does, grouped by job. Each group ends with a short Notes example and links the lesson that taught it in full.

Nothing here is new. If a row puzzles you, follow its group's link back to the full lesson.

## 2. Why it matters

- **You read labels far more often than you write them.** In a code review, `@Transactional(readOnly = true)` or `@JsonInclude` should make sense at a glance.
- **Look-alikes do different jobs.** `@Valid` and `@Validated`, `@Component` and `@Bean`, `@Controller` and `@RestController`. Section 5 lists the usual mix-ups.
- **Many labels need a partner.** `@Positive` needs `@NotNull`, `@Cacheable` needs `@EnableCaching`, `@PreAuthorize` needs `@EnableMethodSecurity`. Without the partner, nothing warns you.
- **Interviewers love "what does this annotation do?"** One crisp sentence per label is exactly what this page trains.

## 3. How it works

### 3.1 Web and REST

They map HTTP requests to controller methods, and shape the answer. Full lessons: [3.3 Controller layer](../03-fundamentals/03-controller-layer.md) and [3.8 Error handling](../03-fundamentals/08-error-handling.md).

| Annotation | What it does | Lesson |
|---|---|---|
| `@RestController` | A controller whose return values are written as the JSON body | 3.3 |
| `@RequestMapping("/notes")` | On the class: a path prefix shared by every method | 3.3 |
| `@GetMapping`, `@PostMapping`, `@PutMapping`, `@DeleteMapping` | Map one HTTP method and path to one Java method | 3.3 |
| `@PathVariable` | Reads a `{id}` part of the path into a parameter | 3.3 |
| `@RequestParam` | Reads `?search=milk` from the URL; required unless `required = false` | 3.3 |
| `@RequestBody` | Turns the JSON body into a Java object, usually a request record | 3.3 |
| `@RequestHeader("Idempotency-Key")` | Reads one request header into a parameter | 8.3 |
| `@ResponseStatus(HttpStatus.CREATED)` | Sets the success status: 201 created, 204 no body | 3.3 |
| `@RestControllerAdvice` | A class whose exception handlers cover every controller | 3.8 |
| `@ExceptionHandler` | Turns one exception type into one error response | 3.8 |

```java
@RestController
@RequestMapping("/notes")                           // every path below starts with /notes
class NoteController {

    @GetMapping("/{id}")                            // GET /notes/7
    public NoteResponse getNote(@PathVariable @Positive Long id) { ... }

    @PostMapping                                    // POST /notes, with a JSON body
    @ResponseStatus(HttpStatus.CREATED)             // 201 instead of 200
    public NoteResponse createNote(@Valid @RequestBody CreateNoteRequest request) { ... }

    @DeleteMapping("/{id}")                         // DELETE /notes/7
    @ResponseStatus(HttpStatus.NO_CONTENT)          // 204: done, nothing to send back
    public void deleteNote(@PathVariable Long id) { ... }
}
```

**The HTTP methods behind the mapping labels.** "Safe to repeat" means sending it twice has the same effect as once. The formal word is **idempotent**.

| Method | What it means | Notes example |
|---|---|---|
| `GET` | Read; change nothing. Safe to repeat | `GET /notes/1`, `200` |
| `POST` | Create something or run an action. Not safe to repeat: twice makes two notes | `POST /notes`, `201` |
| `PUT` | Replace the whole thing with what's sent. Safe to repeat | `PUT /notes/1`, `200` |
| `PATCH` | Change only the fields sent. Safe to repeat or not, depending on the change | not used in the Notes app |
| `DELETE` | Remove it. Safe to repeat | `DELETE /notes/1`, `204` |

**404 or 405?** No path matches: `404`. The path exists, but not for that method: `405`. In the Notes app, `GET /nots/1` gets `404`, and `PATCH /notes/1` gets `405`.

### 3.2 Core and dependency injection

They create beans, wire them together, and add behaviour around methods. Full lessons: [2.2 Beans](../02-spring-core/02-beans-component-bean-configuration.md), [2.3 Dependency injection](../02-spring-core/03-dependency-injection.md) and [6.1 AOP and proxies](../06-mid-level/01-aop-and-proxies.md).

| Annotation | What it does | Lesson |
|---|---|---|
| `@SpringBootApplication` | On the main class: configuration, auto-configuration and component scanning in one | 3.2 |
| `@Component` | "Create this class as a bean" | 2.2 |
| `@Service`, `@Repository` | A `@Component` with a job title: business layer, data layer | 3.4, 3.5 |
| `@Configuration` with `@Bean` | A class of factory methods; each `@Bean` method's result becomes a bean | 2.2 |
| `@Primary`, `@Qualifier("name")` | Pick one bean when several of the same type fit | 2.3 |
| `@Value("${ANA_PASSWORD}")` | Injects one setting from configuration or the environment | 2.6 |
| `@ConfigurationProperties` | Binds a whole group of settings to one object | 2.6 |
| `@Profile("dev")` | Creates the bean only when that profile is active | 2.6 |
| `@Transactional` | Runs the method in one transaction; a runtime exception rolls it back | 3.4, 5.3 |
| `@Aspect` with `@Around` | Wraps the methods a rule picks with your own code | 6.1 |
| `@Cacheable("notes")`, `@CacheEvict` | Remember a method's result; forget it when the data changes | 6.5 |
| `@Async`, `@Scheduled` | Run on another thread; run on a timer | 6.6 |
| `@EnableCaching`, `@EnableAsync`, `@EnableScheduling` | Switch the feature on; without it, the method labels are silently ignored | 6.5, 6.6 |

```java
@Service                                            // a bean, found by component scanning
public class NoteService {

    @Transactional                                  // one transaction per call
    public NoteResponse createNote(CreateNoteRequest request) { ... }

    @Cacheable("notes")                             // the second read comes from the cache
    @Transactional(readOnly = true)
    public NoteResponse getNote(Long id) { ... }

    @CacheEvict(cacheNames = "notes", key = "#id")  // forget the cached copy
    @Transactional
    public void deleteNote(Long id) { ... }
}
```

### 3.3 Validation

They check incoming data before your code uses it. Full lesson: [3.7 Validation](../03-fundamentals/07-validation.md).

| Annotation | What it does | Lesson |
|---|---|---|
| `@Valid` | On a parameter: check that object's rules before the method runs | 3.7 |
| `@Validated` | Spring's version, on a class: checks method parameters too, and supports groups | 3.7 |
| `@NotNull` | The value must be present | 3.7 |
| `@NotBlank` | Text with at least one character that isn't a space | 3.7 |
| `@NotEmpty` | Text or a list that isn't `null` or empty | 3.7 |
| `@Size(max = 100)` | Limits the length of text or the size of a list | 3.7 |
| `@Positive`, `@PositiveOrZero` | A number above zero; zero or more | 3.7 |
| `@Min`, `@Max` | Lower and upper limits for a number | 3.7 |
| `@Email` | Text that looks like an email address | 3.7 |
| `@Pattern(regexp = "...")` | Text that matches a regular expression | 3.7 |
| `@Constraint(validatedBy = ...)` | Marks your own rule annotation and names the class that checks it | 3.7 |

**`null` passes every rule except the not-null family.** `@Positive` alone lets a missing `notebookId` through. Presence is its own rule, so write `@NotNull @Positive`.

```java
public record CreateNoteRequest(
        @NotBlank @Size(max = 100) String title,      // required, at most 100 characters
        @Size(max = 2000) String content,             // optional, at most 2000
        @NotNull @Positive Long notebookId) {         // required, and above zero
}
```

### 3.4 JPA and data

They map classes to tables and shape the queries. Full lessons: [5.2 JPA and Hibernate basics](../05-data/02-jpa-hibernate-entities-relationships.md) and [5.4 N+1, lazy and eager](../05-data/04-n-plus-one-lazy-eager.md).

| Annotation | What it does | Lesson |
|---|---|---|
| `@Entity` | This class is stored as rows of a table | 3.5 |
| `@Id` | The primary key field | 3.5 |
| `@GeneratedValue(strategy = GenerationType.IDENTITY)` | The database picks the id on each insert | 3.5 |
| `@Column(nullable = false, length = 100)` | Column details: `NOT NULL`, `VARCHAR(100)` | 3.5, 5.2 |
| `@ManyToOne` with `@JoinColumn(name = "notebook_id")` | Many notes belong to one notebook, through a foreign key column | 5.2 |
| `@OneToMany(mappedBy = "notebook")` | The other side of the link; `mappedBy` avoids an extra join table | 5.2 |
| `@Query("select ...")` | Write the JPQL for a repository method yourself | 3.5, 5.2 |
| `@EntityGraph(attributePaths = "notes")` | Load a relation in the same query, to stop N+1 | 5.4 |
| `@Version` | A stale update fails instead of silently overwriting a newer one | 8.3 |

```java
@Entity
public class Note {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)   // the database numbers the notes
    private Long id;

    @Column(nullable = false, length = 100)               // NOT NULL, VARCHAR(100)
    private String title;

    @ManyToOne(fetch = FetchType.LAZY)                    // many notes, one notebook
    @JoinColumn(name = "notebook_id", nullable = false)   // the foreign key column
    private Notebook notebook;
}
```

### 3.5 Lombok and Jackson

Lombok writes code while you compile; Jackson reads labels while it turns objects into JSON. Full lessons: [4.1 Lombok vs Java records](../04-common-libraries/01-lombok.md) and [4.3 Jackson](../04-common-libraries/03-jackson.md).

| Annotation | What it does | Lesson |
|---|---|---|
| `@Getter` | Lombok writes one getter per field | 4.1 |
| `@RequiredArgsConstructor` | Lombok writes a constructor for the `final` fields | 4.1 |
| `@Builder` | Lombok writes a builder; put it on a constructor, not the class | 4.1 |
| `@Slf4j` | Lombok adds a `log` field for logging | 6.1 |
| `@Data` | Getters, setters, `equals`, `hashCode` and `toString` at once; avoid it on entities | 4.1 |
| `@JsonProperty("content")` | The name a field has in the JSON | 4.3 |
| `@JsonIgnore` | Leaves a field or getter out of the JSON completely | 4.3 |
| `@JsonInclude(JsonInclude.Include.NON_NULL)` | Leaves out fields that are `null` when writing | 4.3 |
| `@JsonFormat` | Controls how one value is written, like a date's pattern | 4.3 |

```java
@Slf4j                                              // Lombok: a log field
@Service
@RequiredArgsConstructor                            // Lombok: constructor for the final field
public class NoteService {

    private final NoteRepository noteRepository;
}

@JsonInclude(JsonInclude.Include.NON_NULL)          // Jackson: skip null fields
public record NoteResponse(Long id, String title, String content, Instant createdAt) {
}
```

### 3.6 Security

They switch on method checks and fake a user in tests. Full lessons: [6.2 Spring Security basics](../06-mid-level/02-spring-security-basics.md) and [6.3 Testing](../06-mid-level/03-testing.md).

| Annotation | What it does | Lesson |
|---|---|---|
| `@EnableMethodSecurity` | On a configuration class: turns `@PreAuthorize` checks on | 6.2 |
| `@PreAuthorize("hasRole('ADMIN')")` | Checks a rule before the method runs; a refusal answers `403` | 6.2 |
| `@WithMockUser(roles = "USER")` | In a test, runs the request as a fake signed-in user | 6.3 |
| `@Import(SecurityConfig.class)` | In a `@WebMvcTest`, loads your real security rules | 6.3 |

```java
@Configuration
@EnableMethodSecurity                               // without it, @PreAuthorize is ignored
public class SecurityConfig { ... }

@PreAuthorize("hasRole('ADMIN')")                   // only an admin may delete a note
@Transactional
public void deleteNote(Long id) { ... }
```

### 3.7 Plain Java

The compiler's own labels, and the two you put on your own annotations. Full lessons: [10.1 How annotations actually work](01-how-annotations-actually-work.md) and [10.2 Writing your own custom annotation](02-writing-your-own-annotation.md).

| Annotation | What it does | Lesson |
|---|---|---|
| `@Override` | Fails the build if the method doesn't override one | 10.1 |
| `@Deprecated` | Warns everyone who still calls this | 10.1 |
| `@SuppressWarnings("unchecked")` | Hides one named compiler warning, in this spot only | 10.1 |
| `@FunctionalInterface` | Fails the build unless the interface has exactly one abstract method | 10.1 |
| `@Target(ElementType.METHOD)` | Where your annotation may go | 10.1, 10.2 |
| `@Retention(RetentionPolicy.RUNTIME)` | How long it's kept; `RUNTIME` for anything Spring must read | 10.1, 10.2 |

```java
@Target(ElementType.METHOD)                         // only on methods
@Retention(RetentionPolicy.RUNTIME)                 // Spring can read it while the app runs
public @interface LogExecutionTime {
    long warnAboveMs() default 500;
}

@Override                                           // build fails if isValid overrides nothing
public boolean isValid(UpdateNoteRequest request, ConstraintValidatorContext context) { ... }
```

## 4. Notes app example

The whole `NoteController`, with the group of each label written next to it:

```java
package com.example.demo.note;

import com.example.demo.note.dto.CreateNoteRequest;
import com.example.demo.note.dto.NoteResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController                                         // Web: return values become JSON
@RequestMapping("/notes")                               // Web: shared path prefix
class NoteController {

    private final NoteService noteService;

    NoteController(NoteService noteService) {           // Core: the only constructor, so Spring injects it
        this.noteService = noteService;
    }

    @GetMapping("/{id}")                                // Web
    public NoteResponse getNote(@PathVariable @Positive Long id) {          // Web + Validation
        return noteService.getNote(id);
    }

    @PostMapping                                        // Web
    @ResponseStatus(HttpStatus.CREATED)                 // Web: 201
    public NoteResponse createNote(@Valid @RequestBody CreateNoteRequest request) {   // Validation + Web
        return noteService.createNote(request);
    }

    @DeleteMapping("/{id}")                             // Web; the admin check is on NoteService
    @ResponseStatus(HttpStatus.NO_CONTENT)              // Web: 204
    public void deleteNote(@PathVariable Long id) {
        noteService.deleteNote(id);
    }
}
```

**Labels that need a partner.** Most "it does nothing" bugs are a missing partner:

| Label | Its partner | Without the partner |
|---|---|---|
| Rules on `CreateNoteRequest` | `@Valid` on the controller parameter | The rules are never checked |
| `@Positive`, `@Size`, `@Email` | `@NotNull` or `@NotBlank` | A missing value passes |
| `@Cacheable`, `@CacheEvict` | `@EnableCaching` | Nothing is cached |
| `@Async`, `@Scheduled` | `@EnableAsync`, `@EnableScheduling` | Runs on the caller's thread; never runs |
| `@PreAuthorize` | `@EnableMethodSecurity` | No check at all |
| `@Aspect` | `@Component`, and the AspectJ starter | The aspect never runs |
| `@LogExecutionTime` | `@Retention(RetentionPolicy.RUNTIME)` and a reader | Compiles, starts, and never times anything |

## 5. Common beginner mistakes

- **`@Valid` vs `@Validated`.** `@Valid` on a controller parameter is the everyday one. `@Validated` goes on a class, for method validation and groups.
- **`@Component` vs `@Bean`.** `@Component` goes on your own class. `@Bean` goes on a method in a `@Configuration` class, for objects you build yourself, like a `PasswordEncoder`.
- **`@Controller` vs `@RestController`.** A plain `@Controller` expects a view name back. For a JSON API, use `@RestController`.
- **`@NotNull` where you mean `@NotBlank`.** A title of `"   "` passes `@NotNull`. Text needs `@NotBlank`.
- **`@Data` on an entity.** It adds setters for `id` and `createdAt`, and an `equals` that changes with every field. Use `@Getter` (lesson 4.1).
- **A method label without its switch.** `@Cacheable`, `@Async`, `@Scheduled` and `@PreAuthorize` are silently ignored without their `@Enable...` annotation.

## 6. Interview corner

### Q1. What's the difference between @Component and @Bean?
- **What it is:** `@Component` marks your own class, which component scanning finds. `@Bean` marks a method in a `@Configuration` class whose return value becomes a bean.
- **The goal:** use `@Bean` for objects you can't annotate or must configure in code.
- **Notes example:** `NoteService` is a `@Service`, so a `@Component`. The `PasswordEncoder` in `SecurityConfig` comes from a `@Bean` method (lesson 6.2).

### Q2. What's the difference between @Valid and @Validated?
- **What it is:** `@Valid` is Jakarta's: it starts validation, and cascades into nested objects. `@Validated` is Spring's: on a class it validates method parameters, and it supports groups.
- **The goal:** reject bad input at the edge, before the business code runs.
- **Notes example:** `@Valid @RequestBody CreateNoteRequest` turns a blank title into a `400`, and `NoteService.createNote` never runs.

### Q3. Which HTTP methods are idempotent?
- **What it is:** `GET`, `PUT` and `DELETE`: sending them twice has the same effect as once. `POST` isn't, and `PATCH` depends on the change.
- **The goal:** clients and proxies know which requests are safe to retry.
- **Notes example:** two identical `PUT /notes/1` calls leave one note with that text. Two `POST /notes` calls would try to create two notes.

### Q4. Why does @Positive still need @NotNull?
- **What it is:** every constraint except the not-null family treats `null` as valid.
- **The goal:** presence and range are two separate rules, so you state both.
- **Notes example:** `@Positive Long notebookId` lets a request with no `notebookId` through. `@NotNull @Positive` rejects it with a `400`.

## 7. Quick recap

- Web labels map requests (`@GetMapping`, `@PathVariable`, `@RequestBody`) and shape answers (`@ResponseStatus`).
- Core labels make beans (`@Service`, `@Bean`) and add behaviour through proxies (`@Transactional`, `@Cacheable`, `@Async`).
- Validation labels guard the edge, but only with `@Valid`, and `null` passes everything except `@NotNull` and `@NotBlank`.
- JPA labels map tables; Lombok writes code at compile time; Jackson shapes JSON at runtime.
- Many labels need a partner switch. When a label "does nothing", look for the missing partner first.

## 8. Next up

That's Part 10. Check yourself with the Part 10 Quiz, then move on to [11.1 Security basics: see how an API gets exposed](../11-secure-coding/01-security-basics-and-automated-attacks.md), where you attack the Notes API with curl and fix each hole you find.
