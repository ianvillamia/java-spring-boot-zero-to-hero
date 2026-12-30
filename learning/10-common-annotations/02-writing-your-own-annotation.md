# 10.2 Writing your own custom annotation

> Builds on: [10.1 How annotations actually work](01-how-annotations-actually-work.md) and `TimingAspect` from [6.1 AOP and proxies](../06-mid-level/01-aop-and-proxies.md). `TimingAspect` times every `NoteService` method, so the log fills up with cheap reads nobody asked to time. This lesson lets you pick the methods yourself, with one small label.

## 1. What it is

Here is what you'd like to write in `NoteService`: a label on the one method worth timing, and nothing on the rest:

```java
@Service
public class NoteService {

    @LogExecutionTime                   // time this one, please
    @Transactional
    public NoteResponse createNote(CreateNoteRequest request) { ... }

    @Transactional(readOnly = true)     // no label: leave it alone
    public NoteResponse getNote(Long id) { ... }
}
```

`@LogExecutionTime` doesn't exist yet. This lesson writes it, writes the code that reads it, and checks both with curl.

A **custom annotation** is a label you declare yourself, with `@interface`. Like every label in lesson 10.1, it does nothing on its own. It needs a reader. Here the reader is `TimingAspect`, and the rule in `@Around` that picks the methods is its **pointcut** (lesson 6.1).

## 2. Why it matters

- **You choose what gets timed.** `within(com.example.demo.note.NoteService)` times every method in one class. A label times exactly the methods you mark, in any bean.
- **The code says what it needs.** Open `NoteService` and you see `@LogExecutionTime` right on `createNote`. You don't have to read the aspect to know it's timed.
- **The easy mistakes are silent.** A label without a reader, or one the reader can't see, compiles and starts with no warning (sections 3.1 and 3.5).
- **It's the same recipe Spring uses.** `@Transactional` is a label plus a reader. Once you've built one, theirs stop looking like magic.

## 3. How it works

### 3.1 Break it: a label nobody reads

Declare the label in the `common` package, next to `TimingAspect`:

```java
package com.example.demo.common;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

@Target(ElementType.METHOD)              // only on methods (lesson 10.1)
@Retention(RetentionPolicy.RUNTIME)      // still there while the app runs
public @interface LogExecutionTime {
}
```

Put `@LogExecutionTime` on `createNote` exactly as in section 1, with `import com.example.demo.common.LogExecutionTime;` at the top of `NoteService`. Restart, create a note, then read it back:

```bash
curl -s -u "ana:$ANA_PASSWORD" -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" -d '{"title": "Groceries", "content": "Milk, eggs"}'
curl -s -u "ana:$ANA_PASSWORD" http://localhost:8080/notes/1
```

```
INFO ... [nio-8080-exec-1] com.example.demo.note.NoteService        : Created note 1
INFO ... [nio-8080-exec-1] com.example.demo.common.TimingAspect     : NoteService.createNote(..) took 302 ms
INFO ... [nio-8080-exec-3] com.example.demo.common.TimingAspect     : NoteService.getNote(..) took 9 ms
```

`getNote` has no label, yet it's still timed. The label changed nothing, because `TimingAspect` never looks for it. Its rule is still `within(com.example.demo.note.NoteService)`: every method in the class.

### 3.2 Fix it: teach the reader to look for the label

Change one line in `TimingAspect`, the rule inside `@Around`:

```java
@Around("@annotation(com.example.demo.common.LogExecutionTime)")   // was within(...NoteService)
public Object time(ProceedingJoinPoint call) throws Throwable {
```

`@annotation(...)` means "every method that carries this label". Give it the full name, package included, so the rule doesn't depend on where the aspect lives.

Restart, then create a note, read it, and create a second one:

```bash
curl -s -u "ana:$ANA_PASSWORD" -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" -d '{"title": "Groceries", "content": "Milk, eggs"}'
curl -s -u "ana:$ANA_PASSWORD" http://localhost:8080/notes/1
curl -s -u "ana:$ANA_PASSWORD" -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" -d '{"title": "Books", "content": "Dune"}'
```

```
INFO ... [nio-8080-exec-1] com.example.demo.note.NoteService        : Created note 1
INFO ... [nio-8080-exec-1] com.example.demo.common.TimingAspect     : NoteService.createNote(..) took 247 ms
INFO ... [nio-8080-exec-5] com.example.demo.note.NoteService        : Created note 2
INFO ... [nio-8080-exec-5] com.example.demo.common.TimingAspect     : NoteService.createNote(..) took 1 ms
```

- **`getNote` is quiet now.** No label, no timing.
- **The first `createNote` is slow; the second takes 1 ms.** The first call after a restart pays one-time setup costs. Your numbers will differ.

### 3.3 Break it: a setting the label doesn't have

You'd like a warning when `createNote` gets slow, say over 200 ms. Write that setting where you use the label:

```java
@LogExecutionTime(warnAboveMs = 200)
@Transactional
public NoteResponse createNote(CreateNoteRequest request) { ... }
```

```bash
./mvnw compile
```

```
[ERROR] COMPILATION ERROR :
[ERROR] .../note/NoteService.java:[20,23] cannot find symbol
  symbol:   method warnAboveMs()
  location: @interface com.example.demo.common.LogExecutionTime
[ERROR] BUILD FAILURE
```

A label's settings are called **attributes**. Each one is declared inside the `@interface`, written like a method with no body. `LogExecutionTime` declares none, so the compiler can't find `warnAboveMs()`.

### 3.4 Fix it: declare the attribute, then read it

**1. Declare it, with a default**, so a plain `@LogExecutionTime` still compiles:

```java
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface LogExecutionTime {

    long warnAboveMs() default 500;     // optional: 500 ms unless the method says otherwise
}
```

Attribute types are limited to primitives, `String`, `Class`, enums, other annotations, and arrays of those. Values must be constants the compiler knows, so `warnAboveMs = 200` works, but a variable doesn't.

**2. Read it in `TimingAspect`.** Put a parameter name in the rule, and Spring passes the label in as that parameter:

```java
@Around("@annotation(label)")                      // "label" is the parameter below
public Object time(ProceedingJoinPoint call, LogExecutionTime label) throws Throwable {
    long start = System.currentTimeMillis();
    try {
        return call.proceed();
    } finally {
        long ms = System.currentTimeMillis() - start;
        if (ms > label.warnAboveMs()) {
            log.warn("{} took {} ms (limit {} ms)", call.getSignature().toShortString(), ms, label.warnAboveMs());
        } else {
            log.info("{} took {} ms", call.getSignature().toShortString(), ms);
        }
    }
}
```

Restart and create two notes:

```bash
curl -s -u "ana:$ANA_PASSWORD" -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" -d '{"title": "Groceries", "content": "Milk, eggs"}'
curl -s -u "ana:$ANA_PASSWORD" -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" -d '{"title": "Books", "content": "Dune"}'
```

```
WARN ... [nio-8080-exec-1] com.example.demo.common.TimingAspect     : NoteService.createNote(..) took 251 ms (limit 200 ms)
INFO ... [nio-8080-exec-3] com.example.demo.common.TimingAspect     : NoteService.createNote(..) took 1 ms
```

`label` is the very `@LogExecutionTime(warnAboveMs = 200)` written on `createNote`, so `label.warnAboveMs()` returns 200.

### 3.5 Break it: drop the @Retention line

Copy a label from a blog post and the `@Retention` line is an easy one to lose. Delete `@Retention(RetentionPolicy.RUNTIME)` from `LogExecutionTime`:

```java
@Target(ElementType.METHOD)
public @interface LogExecutionTime {          // no @Retention: the default, CLASS

    long warnAboveMs() default 500;
}
```

```bash
./mvnw compile
curl -s -u "ana:$ANA_PASSWORD" -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" -d '{"title": "Groceries", "content": "Milk, eggs"}'
```

```
{"id":1,"title":"Groceries","content":"Milk, eggs","createdAt":"2026-12-22T05:28:47.962092Z"}

INFO ... [nio-8080-exec-1] com.example.demo.note.NoteService        : Created note 1
```

The app compiled, started and saved the note, with no error anywhere. The timing line is simply gone.

`CLASS` keeps the label in the `.class` file but hides it from reflection (lesson 10.1). To hand `label` to `time(...)`, Spring needs the label as an object while the app runs. A `CLASS` label can't be handed over, so the rule never matches.

### 3.6 Fix it: keep the label until runtime

Put the line back:

```java
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)           // back: reflection can see it again
public @interface LogExecutionTime {
```

```bash
./mvnw compile
curl -s -u "ana:$ANA_PASSWORD" -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" -d '{"title": "Groceries", "content": "Milk, eggs"}'
```

```
WARN ... [nio-8080-exec-1] com.example.demo.common.TimingAspect     : NoteService.createNote(..) took 269 ms (limit 200 ms)
```

Rule of thumb: every custom annotation that Spring or Hibernate Validator must read gets `@Retention(RetentionPolicy.RUNTIME)`. Section 4 adds a test, so nobody can drop it quietly again.

### 3.7 How the pieces meet

1. **Compiling.** `javac` checks `@Target`, so `@LogExecutionTime` on a class fails the build. Because of `RUNTIME`, it writes the label into `NoteService.class` as one that reflection may read.
2. **Startup.** Spring sees that `TimingAspect` is an `@Aspect` bean. For every other bean it asks: "does any method match `@annotation(label)`?" `createNote` does, so `NoteService` gets a proxy (lesson 10.1).
3. **Each call.** The proxy finds the label on `createNote`, passes it to `time(...)` as `label`, and `call.proceed()` runs the real method.

The proxy rules from lesson 6.1 still apply: a call on `this`, a `private` method, or an object made with `new` skips the timer.

There's a second kind of custom annotation, with a different reader. `@PublishedNeedsContent` in lesson 3.7 names its reader with `@Constraint(validatedBy = ...)`, and Hibernate Validator runs it on every `@Valid` request. Same recipe: a label, plus code that reads it.

## 4. Notes app example

**`LogExecutionTime`**, in `com.example.demo.common`:

```java
package com.example.demo.common;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface LogExecutionTime {

    long warnAboveMs() default 500;
}
```

**`TimingAspect`**, now reading the label instead of timing a whole class:

```java
package com.example.demo.common;

import lombok.extern.slf4j.Slf4j;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.springframework.stereotype.Component;

@Slf4j
@Aspect
@Component
public class TimingAspect {

    @Around("@annotation(label)")
    public Object time(ProceedingJoinPoint call, LogExecutionTime label) throws Throwable {
        long start = System.currentTimeMillis();
        try {
            return call.proceed();
        } finally {
            long ms = System.currentTimeMillis() - start;
            if (ms > label.warnAboveMs()) {
                log.warn("{} took {} ms (limit {} ms)", call.getSignature().toShortString(), ms, label.warnAboveMs());
            } else {
                log.info("{} took {} ms", call.getSignature().toShortString(), ms);
            }
        }
    }
}
```

**`NoteService`**, with labels only where timing helps:

```java
package com.example.demo.note;

import com.example.demo.common.LogExecutionTime;       // new; the other imports as before

@Slf4j
@Service
public class NoteService {

    // noteRepository and the constructor as before

    @LogExecutionTime(warnAboveMs = 200)          // timed; warns above 200 ms
    @Transactional
    public NoteResponse createNote(CreateNoteRequest request) { ... }

    @LogExecutionTime                              // timed; warns above the default 500 ms
    @Transactional
    public List<NoteResponse> importNotes(List<CreateNoteRequest> requests) { ... }

    @Transactional(readOnly = true)                // not timed
    public NoteResponse getNote(Long id) { ... }
}
```

Importing three notes logs one line, for `importNotes`. Its inner `createNote` calls go through `this`, so they skip the proxy (lesson 6.1).

**A test that catches section 3.5 for good.** It needs no Spring and runs in milliseconds:

```java
package com.example.demo.common;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.demo.note.NoteService;
import com.example.demo.note.dto.CreateNoteRequest;
import java.lang.reflect.Method;
import org.junit.jupiter.api.Test;

class LogExecutionTimeTest {

    @Test
    void createNoteCarriesTheLabelWhileTheAppRuns() throws Exception {
        Method createNote = NoteService.class.getMethod("createNote", CreateNoteRequest.class);

        LogExecutionTime label = createNote.getAnnotation(LogExecutionTime.class);

        assertThat(label).isNotNull();                   // null without @Retention(RetentionPolicy.RUNTIME)
        assertThat(label.warnAboveMs()).isEqualTo(200);
    }
}
```

```bash
./mvnw test -Dtest=LogExecutionTimeTest
```

```
[INFO] Tests run: 1, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
```

Drop the `@Retention` line again, and the same command fails right away:

```
[ERROR]   LogExecutionTimeTest.createNoteCarriesTheLabelWhileTheAppRuns:18
Expecting actual not to be null
[ERROR] Tests run: 1, Failures: 1, Errors: 0, Skipped: 0
[ERROR] BUILD FAILURE
```

## 5. Common beginner mistakes

- **A label with no reader.** Declaring `@LogExecutionTime` and putting it on methods does nothing until an aspect's rule looks for it.
- **Forgetting `@Retention(RetentionPolicy.RUNTIME)`.** The default, `CLASS`, compiles and starts fine, and the aspect never gets the label. Keep the test from section 4.
- **An attribute with no default.** `long warnAboveMs();` forces every use to set it, so a plain `@LogExecutionTime` no longer compiles. Give optional settings a `default`.
- **Too wide a `@Target`.** Allow only what the reader handles. `TimingAspect` times methods, so `ElementType.METHOD` alone.
- **Business rules in the aspect.** Timing and logging belong there. "Titles are unique" stays in `NoteService`, where people look for it.
- **A label for a single method.** A custom annotation pays off when the same need repeats. For one method, a plain log line is clearer.

## 6. Interview corner

### Q1. How do you create a custom annotation in Java?
- **What it is:** a type declared with `@interface`, with `@Target` for where it may go, `@Retention` for how long it's kept, and optional attributes with defaults.
- **The goal:** a reusable label that says what a method needs, read by one piece of shared code.
- **Notes example:** `@LogExecutionTime` has `@Target(ElementType.METHOD)`, `@Retention(RetentionPolicy.RUNTIME)` and `long warnAboveMs() default 500`.

### Q2. What gives a custom annotation its behavior in a Spring app?
- **What it is:** a reader. Usually an aspect whose `@Around` rule matches the label, or a `ConstraintValidator` for a validation constraint.
- **The goal:** keep cross-cutting work like timing in one class instead of every method.
- **Notes example:** until `TimingAspect` used `@annotation(...)`, the label on `createNote` changed nothing, and `getNote` was still timed.

### Q3. Why does a custom annotation need RUNTIME retention?
- **What it is:** only `RUNTIME` labels can be read with reflection while the app runs. The default, `CLASS`, is kept in the file but hidden.
- **The goal:** let Spring hand the label, with its settings, to the code that reads it.
- **Notes example:** without the `@Retention` line, `POST /notes` still answered and saved, but the timing line vanished, and `getAnnotation(...)` returned `null` in the test.

### Q4. How does an aspect read an annotation's attribute?
- **What it is:** name a parameter in the rule, like `@annotation(label)`, and add a parameter of the annotation's type to the method.
- **The goal:** one aspect, tuned per method by the label's settings.
- **Notes example:** `time(ProceedingJoinPoint call, LogExecutionTime label)` reads `label.warnAboveMs()`, so `createNote` warns above 200 ms and `importNotes` above 500.

## 7. Quick recap

- A custom annotation is declared with `@interface`, plus `@Target` and `@Retention(RetentionPolicy.RUNTIME)`.
- It does nothing until something reads it: here, `TimingAspect` with `@annotation(...)`.
- Attributes are settings written like methods. Give optional ones a `default`.
- Bind the label as a parameter, `@annotation(label)`, to read its settings.
- Without `RUNTIME`, everything compiles and starts, and the label is silently ignored. A one-line test guards it.

## 8. Next up

You now know how labels are read and how to write your own. [10.3 Everyday annotations cheat sheet](03-everyday-annotations-cheat-sheet.md) gathers the ones you've used across the course into one page, grouped by job, for quick lookup.
