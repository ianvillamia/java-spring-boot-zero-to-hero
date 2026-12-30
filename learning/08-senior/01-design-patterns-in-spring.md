# 8.1 Design patterns inside Spring

> Builds on: the Note app from [3.3 Controller layer](../03-fundamentals/03-controller-layer.md) to [3.9 Package structure by feature](../03-fundamentals/09-package-structure-by-feature.md), map injection from [2.3 Dependency injection](../02-spring-core/03-dependency-injection.md), [4.1 Lombok](../04-common-libraries/01-lombok.md), [6.1 AOP and proxies](../06-mid-level/01-aop-and-proxies.md), and `@Async` from [6.6 Async work and scheduling](../06-mid-level/06-async-and-scheduling.md). This lesson shows the patterns Spring teams use every day, each one on the Notes app.

## 1. What it is

Open almost any Spring Boot codebase at work and you'll find lines like these:

```java
String text = formatters.get("MARKDOWN").format(title, content);   // pick a bean by name
eventPublisher.publishEvent(new NoteCreatedEvent(noteId, title));   // announce, don't call
return ResponseEntity.status(HttpStatus.CREATED).body(created);     // build a response step by step
```

Each line is a **design pattern**: a proven way to arrange a few classes so a common problem stays easy to change. Patterns are ideas, not libraries. Their names are a shortcut in code reviews: "make it a Strategy" says a whole paragraph in three words.

You meet them in two ways:

- **Spring runs many for you.** `@Transactional`, `@Bean` and `JdbcTemplate` are patterns you already use.
- **You write a few yourself.** Strategy, Builder, Observer and Adapter come up every week.

## 2. Why it matters

- **You stop editing working code.** Without Strategy, every new note format is one more `else if` inside `NoteService`, and every edit risks breaking the formats that already work.
- **Your services stay focused.** Without Observer, `NoteService` grows a call for every side effect: audit log, email, search index. With events, it saves the note and announces it.
- **Spring stops feeling like magic.** Once you know `@Transactional` is a proxy, "`this.method()` skips the transaction" makes sense.
- **Reviews get faster.** "Put the SDK behind an adapter" is a complete instruction when the whole team knows the name.

## 3. How it works

Each pattern below follows the same shape: the problem, the code, and how teams use it on the job. All code lives in `com.example.demo.note`, next to the Part 3 classes.

### 3.1 Strategy: one class per variant

Say a note can be saved as `PLAIN` text, or as `MARKDOWN` with the title as a heading. The quick fix is an `if` inside `NoteService`:

```java
public NoteResponse createNote(CreateNoteRequest request, String format) {
    String content;
    if (format.equals("PLAIN")) {
        content = request.content().strip();
    } else if (format.equals("MARKDOWN")) {
        content = "# " + request.title() + "\n\n" + request.content().strip();
    } else {
        throw new IllegalArgumentException("Unknown format: " + format);
    }
    // ... save the note with this content (NoteService from Part 3)
}
```

It works until next month brings `HTML`, then `CHECKLIST`. Each one is another branch in the same method, so `NoteService` keeps changing for reasons that have nothing to do with saving notes.

**The fix is Strategy:** one `NoteFormatter` interface and one small bean per format, named like `@Component("PLAIN")`. Spring fills a `Map<String, NoteFormatter>` with every `NoteFormatter` bean, keyed by **bean name**. It's the map trick from lesson [2.3](../02-spring-core/03-dependency-injection.md). Section 4 builds it.

**On the job:** Strategy replaces any growing `if` or `switch` on a type: export formats (CSV, PDF), notification channels (email, SMS, push), pricing rules, or which storage a file goes to.

### 3.2 Factory: one place that knows how to build it

Building an object is often more than `new`: a response copies fields from an entity, and a library object needs settings. A **factory** is the one method that knows how, so callers don't repeat it.

```java
public record NoteResponse(Long id, String title, String content, Instant createdAt) {
    public static NoteResponse from(Note note) {                 // a static factory method
        return new NoteResponse(note.getId(), note.getTitle(), note.getContent(), note.getCreatedAt());
    }
}

@Configuration
public class ClockConfig {
    @Bean                                                        // a factory method Spring calls once
    public Clock clock() {
        return Clock.systemUTC();
    }
}
```

**On the job:** `from(...)` and `of(...)` methods on DTOs, and `@Bean` methods for library objects you can't annotate, such as a `Clock`, a tuned JSON mapper, or a vendor SDK client.

### 3.3 Builder: set the parts by name, then build

A constructor with six parameters is hard to read: was the third one `page` or `size`? A **builder** sets one named part at a time and creates the object at the end. You've used one since Part 3:

```java
return ResponseEntity.status(HttpStatus.CREATED)    // start building
        .header("X-Note-Format", format)            // add a part
        .body(created);                             // finish: the built response
```

For your own classes, Lombok's `@Builder` writes the builder (lesson [4.1](../04-common-libraries/01-lombok.md)):

```java
@Builder
public record NoteSearch(String text, boolean archived, int page, int size) { }

NoteSearch search = NoteSearch.builder().text("milk").size(20).build(); // archived=false, page=0
```

**On the job:** builders for HTTP responses, test data, and objects with many optional settings. Entities are the exception: build them through a constructor that keeps them valid, so a half-filled `Note` can't exist.

### 3.4 Observer: announce, don't call

The team wants an audit line for every new note, then an email, then a search index update. Calling each one from `createNote` makes `NoteService` know about all of them. **Observer** turns it around: `NoteService` publishes one event, and any bean that cares listens:

```java
eventPublisher.publishEvent(new NoteCreatedEvent(saved.getId(), saved.getTitle())); // in NoteService

@EventListener                                    // in any other bean: Spring calls it for each event
public void onNoteCreated(NoteCreatedEvent event) { /* react */ }
```

**On the job:** audit logs, emails after signup, clearing a cache when data changes, and later (lesson 8.6) messages to other services. Use `@TransactionalEventListener` when the reaction must wait for the commit.

### 3.5 Repository and Adapter: your interface in front of someone else's code

A **repository** hides how data is stored behind a collection-like interface. You've written one since lesson [3.5](../03-fundamentals/05-repository-layer.md), and Spring Data writes the class:

```java
public interface NoteRepository extends JpaRepository<Note, Long> {
    List<Note> findByTitleContainingIgnoreCase(String text);    // Spring writes the SQL
}
```

An **adapter** does the same for a third-party SDK. Say the team adds a vendor's spell checker. Its client has its own types and exceptions (`SpellApiClient` stands in for whichever SDK you use). You write the interface you wish you had, and one class translates:

```java
public interface SpellChecker {                                 // ours: small and easy to fake
    List<String> mistakes(String text);
}

public class VendorSpellChecker implements SpellChecker {       // the adapter
    private final SpellApiClient client;                        // the vendor's SDK class
    public VendorSpellChecker(SpellApiClient client) { this.client = client; }

    @Override
    public List<String> mistakes(String text) {
        return client.check(text).getIssues().stream().map(SpellApiIssue::word).toList();
    }
}
```

**On the job:** one adapter per outside system: payment provider, email provider, search engine. Services depend only on your interface, so swapping vendors or faking the SDK in a test touches one class.

### 3.6 Proxy and Decorator: wrap the real object

A **proxy** stands in front of your bean and does extra work before and after each call. Spring builds one for every bean with `@Transactional`, `@Cacheable` or `@Async` (lesson [6.1](../06-mid-level/01-aop-and-proxies.md)). You can see it by logging the class Spring injected, with a `Logger` field as in lesson [6.4](../06-mid-level/04-logging-and-actuator.md):

```java
public NoteController(NoteService noteService) {
    this.noteService = noteService;
    log.info("NoteService bean class: {}", noteService.getClass().getName());
}
```

Start the app and the log shows a class Spring generated at startup, not your `NoteService`:

```text
NoteService bean class: com.example.demo.note.NoteService$$SpringCGLIB$$0
```

That subclass opens and commits the transaction around `createNote`. It only sees calls from outside, so `this.otherMethod()` inside `NoteService` skips it.

A **decorator** is the same idea written by hand: it implements the same interface, wraps the real object, and adds one behavior. Here it times every spell check:

```java
public class TimedSpellChecker implements SpellChecker {
    private static final Logger log = LoggerFactory.getLogger(TimedSpellChecker.class);
    private final SpellChecker inner;                           // the real one, wrapped
    public TimedSpellChecker(SpellChecker inner) { this.inner = inner; }

    @Override
    public List<String> mistakes(String text) {
        long start = System.nanoTime();
        List<String> result = inner.mistakes(text);             // the same call, passed through
        log.info("spell check took {} ms", (System.nanoTime() - start) / 1_000_000);
        return result;
    }
}
```

A `@Bean` method stacks the patterns: `return new TimedSpellChecker(new VendorSpellChecker(client));` is a factory building a decorator around an adapter.

**On the job:** you rely on Spring's proxies every day. You write decorators to add timing, caching or logging around a client without editing it.

### 3.7 Template Method: Spring runs the steps, you fill in one

Plain SQL means: borrow a connection, prepare the statement, run it, loop over rows, close everything, and turn `SQLException` into something useful. A **template method** runs those fixed steps and asks you only for the part that changes:

```java
List<String> titles = jdbcTemplate.query(
        "select title from note order by created_at desc",
        (row, rowNumber) -> row.getString("title"));    // your only part: turn one row into a value
```

`jdbcTemplate` is the `JdbcTemplate` bean Spring Boot creates when you use JPA. `TransactionTemplate` and `RestTemplate` follow the same idea.

**On the job:** a quick report query that doesn't fit JPA, or a Spring base class where you override one method and Spring runs everything around it.

### 3.8 Cheat sheet: the patterns Spring runs for you

| Pattern | Where you meet it | In plain English |
|---|---|---|
| **Singleton** | Default bean scope | One `NoteService` object, shared by every request. Keep it stateless. |
| **Proxy** | `@Transactional`, `@Cacheable`, `@Async` | A stand-in does extra work (transaction, cache, thread switch), then calls your method. |
| **Factory** | `ApplicationContext`, `@Bean` methods | Spring builds your objects and keeps them. |
| **Front Controller** | `DispatcherServlet` | One entry point routes `POST /notes` to `NoteController` (lesson 3.3). |
| **Template Method** | `JdbcTemplate`, `RestTemplate`, `TransactionTemplate` | Spring runs the fixed steps; you supply the part that changes. |
| **Decorator / Chain** | Wrapped beans, Spring Security's filter chain | Wrappers add behavior; each security filter does one check, then passes the request on. |
| **Observer** | `ApplicationEventPublisher`, `@EventListener` | Publish once; any number of listeners react. |
| **Repository** | `JpaRepository` | Spring Data writes the data-access class for your interface. |

## 4. Notes app example

Strategy and Observer, built for real. Every class is its own file in `package com.example.demo.note;`, next to `NoteService` from Part 3. Your IDE adds the imports.

### Strategy: one bean per format

```java
public interface NoteFormatter {                               // NoteFormatter.java
    String format(String title, String content);
}

@Component("PLAIN")                                            // PlainNoteFormatter.java
public class PlainNoteFormatter implements NoteFormatter {
    @Override
    public String format(String title, String content) {
        return content.strip();
    }
}
```

```java
@Component("MARKDOWN")                                         // MarkdownNoteFormatter.java
public class MarkdownNoteFormatter implements NoteFormatter {
    @Override
    public String format(String title, String content) {
        return "# " + title + "\n\n" + content.strip();
    }
}
```

`NoteService` asks for the whole map. There's no `if` and no `else`. Lombok's `@RequiredArgsConstructor` writes the constructor for the `final` fields:

```java
@Service
@RequiredArgsConstructor
public class NoteService {
    private final NoteRepository noteRepository;
    private final Map<String, NoteFormatter> formatters; // {"PLAIN"=..., "MARKDOWN"=...}
    @Transactional
    public NoteResponse createNote(CreateNoteRequest request, String format) {
        NoteFormatter formatter = Optional.ofNullable(formatters.get(format))
                .orElseThrow(() -> new IllegalArgumentException("Unknown format: " + format));
        String title = request.title().trim();
        String content = formatter.format(title, request.content());
        Note saved = noteRepository.save(new Note(title, content));
        return NoteResponse.from(saved);
    }
}
```

The duplicate-title check from Part 3 stays right after `title` is trimmed. `NoteController` reads the format from the URL. With a default of `PLAIN`, the Part 3 curl without `?format=` still works:

```java
@PostMapping
public ResponseEntity<NoteResponse> createNote(@Valid @RequestBody CreateNoteRequest request,
                                               @RequestParam(defaultValue = "PLAIN") String format) {
    NoteResponse created = noteService.createNote(request, format);
    return ResponseEntity.status(HttpStatus.CREATED).body(created);
}
```

Try both formats. Use two different titles, because the Part 3 app refuses a duplicate title with `409`:

```bash
curl -i -X POST "http://localhost:8080/notes?format=PLAIN" \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "  Milk, eggs, bread  "}'
curl -i -X POST "http://localhost:8080/notes?format=MARKDOWN" \
  -H "Content-Type: application/json" \
  -d '{"title": "Weekend", "content": "Clean the garage"}'
```

The URL is in quotes because `?` is special to the shell. You get back (headers trimmed):

```
HTTP/1.1 201
{"id":1,"title":"Groceries","content":"Milk, eggs, bread","createdAt":"2026-12-21T09:40:12.581734Z"}
HTTP/1.1 201
{"id":2,"title":"Weekend","content":"# Weekend\n\nClean the garage","createdAt":"2026-12-21T09:40:15.102398Z"}
```

An `HTML` format later is one new `@Component("HTML")` class, and `NoteService` doesn't change. An unknown format such as `?format=TEXT` finds no bean and throws. Give it its own exception and a `400` handler, the way lesson [3.8](../03-fundamentals/08-error-handling.md) does.

### Observer: an audit line for every new note

The event is a plain record. `NoteService` gets one more `final` field, the `ApplicationEventPublisher` bean that Spring provides, and publishes after the save:

```java
public record NoteCreatedEvent(Long noteId, String title) {}    // NoteCreatedEvent.java

private final ApplicationEventPublisher eventPublisher;    // a new field in NoteService

// the end of createNote: one new line between the save and the return
Note saved = noteRepository.save(new Note(title, content));
eventPublisher.publishEvent(new NoteCreatedEvent(saved.getId(), saved.getTitle()));
return NoteResponse.from(saved);
```

The listener is its own bean. `NoteService` never mentions it:

```java
@Component
public class NoteAuditListener {
    private static final Logger log = LoggerFactory.getLogger(NoteAuditListener.class);   // org.slf4j

    @EventListener
    public void onNoteCreated(NoteCreatedEvent event) {
        log.info("AUDIT note created: id={} title={}", event.noteId(), event.title());
    }
}
```

Send one more note, titled `Shopping`, and the log shows `AUDIT note created: id=3 title=Shopping`. `@EventListener` runs right away, on the same thread, inside the `createNote` transaction. For a side effect that must wait until the save commits, such as an email, use `@TransactionalEventListener` instead.

## 5. Common beginner mistakes

- **Pattern hunting.** Adding a `NoteFormatter` interface when there is one format and no second in sight. Patterns cost classes, so add one when the second case actually arrives.
- **Wrong map keys.** A plain `@Component` gets the bean name `plainNoteFormatter`, so `formatters.get("PLAIN")` returns `null`. Name the beans: `@Component("PLAIN")`.
- **Hiding an unknown key.** `getOrDefault(format, plain)` quietly accepts typos like `MARKDWON`. Fail loudly and answer `400`.
- **Expecting the proxy on `this.method()`.** A call inside the same bean skips `@Transactional`, `@Cacheable` and `@Async`. Call the method from another bean.
- **Leaking the vendor's types.** If `SpellApiIssue` appears in `NoteService`, the adapter isn't doing its job.

## 6. Interview corner

### Q1. Which design patterns do Spring teams use most, and where does Spring use them for you?
- **What it is:** you write Strategy, Factory, Builder, Observer, Repository and Adapter. Spring runs Singleton, Proxy, Factory, Front Controller (`DispatcherServlet`), Template Method (`JdbcTemplate`) and Decorator/Chain for you.
- **The goal:** keep plumbing such as transactions, routing and resource cleanup in one place, so your code holds only business logic.
- **Notes app example:** `DispatcherServlet` routes `POST /notes` to `NoteController`, which holds a proxy of `NoteService`. The proxy opens the transaction around `createNote`.

### Q2. Explain the Strategy pattern with a Spring example.
- **What it is:** one interface, one class per variant, and the right one picked at runtime.
- **The goal:** replace a growing `if/else` with classes, so a new variant is a new class, not an edit to working code.
- **Notes app example:** `PlainNoteFormatter` is `@Component("PLAIN")` and `MarkdownNoteFormatter` is `@Component("MARKDOWN")`. `NoteService` injects `Map<String, NoteFormatter>` and calls `formatters.get(format)`.

### Q3. How do Spring events keep a service decoupled?
- **What it is:** the Observer pattern. A bean publishes an event through `ApplicationEventPublisher`, and `@EventListener` methods react. The publisher doesn't know who listens.
- **The goal:** add side effects such as audit, email or a search index without touching the code that triggers them.
- **Notes app example:** `NoteService` publishes `NoteCreatedEvent`, and `NoteAuditListener` logs it. An email listener would use `@TransactionalEventListener`, so it runs only after the commit.

### Q4. Why does `@Transactional` do nothing when a method calls another method in the same class?
- **What it is:** the transaction lives in a proxy, a generated subclass such as `NoteService$$SpringCGLIB$$0`. `this.otherMethod()` goes straight to the real object and never passes through it.
- **The goal:** know where the proxy sits. Put `@Transactional` on the public method callers use, or move the inner method to another bean.
- **Notes app example:** the controller calls `noteService.createNote(...)` through the proxy, so it runs in a transaction. If `createNote` called `this.importNotes()`, the `@Transactional` settings on `importNotes` would be ignored.

## 7. Quick recap

- **Strategy:** one interface, one `@Component("KEY")` per variant, and an injected `Map<String, NoteFormatter>`. A new format is one new class.
- **Factory and Builder:** `NoteResponse.from(note)` and `@Bean` methods build objects in one place; builders set parts by name.
- **Observer:** `publishEvent(new NoteCreatedEvent(...))` plus an `@EventListener` bean. `NoteService` never knows who reacts.
- **Repository and Adapter:** your own interface in front of the database or a third-party SDK.
- **Proxy, Decorator, Template Method:** wrappers add behavior; templates run the fixed steps. Spring runs these for you, so recognize them.

## 8. Next up

The cheat sheet showed `JdbcTemplate` and the `@Transactional` proxy borrowing database connections for you. The next lesson shows where those connections come from, and which threads wait for them: [8.2 Performance: connection pools, thread pools, virtual threads](02-performance-pools-virtual-threads.md).
