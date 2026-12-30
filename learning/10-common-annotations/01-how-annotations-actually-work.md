# 10.1 How annotations actually work

> Builds on: [9.16 What makes a good test](../09-testing/16-what-makes-a-good-test.md), and the Notes app as Part 6 left it, with `TimingAspect` from [6.1 AOP and proxies](../06-mid-level/01-aop-and-proxies.md). You've typed dozens of `@` labels in this course. This lesson opens them up: who reads each one, and when. All three lessons in Part 10 use the same Notes app.

## 1. What it is

Here is `NoteService` from the Notes app. Look at the four labels that start with `@`:

```java
@Slf4j                                  // write a logger field for me
@Service                                // make this class a bean
public class NoteService {

    @Transactional                      // run this method in a transaction
    public NoteResponse createNote(CreateNoteRequest request) { ... }

    @Transactional(readOnly = true)     // the same label, with a setting
    public NoteResponse getNote(Long id) { ... }
}
```

None of these labels contains any code. `@Transactional` doesn't open a transaction, and `@Slf4j` doesn't write a logger. Each label is a note for someone else, who has to read it and act on it.

That kind of label is an **annotation**: extra information attached to a class, method, field or parameter. Information about code, rather than data the code works with, is called **metadata**.

Three kinds of readers pick annotations up, at two different moments:

| Reader | When it reads | What it does with the label |
|---|---|---|
| The Java compiler, `javac` | While compiling | `@Override`: fails the build if the method doesn't override anything |
| An annotation processor, a plug-in inside the compiler (lesson [4.1](../04-common-libraries/01-lombok.md)) | While compiling | Lombok reads `@Slf4j` and `@Getter`, and writes the code they ask for |
| A framework, like Spring or Hibernate | While the app runs | Spring reads `@Service` and `@Transactional`; Hibernate reads `@Entity` |

Frameworks read annotations with **reflection**: Java's way of looking at classes, methods and their annotations while the program runs.

## 2. Why it matters

Annotations are how you talk to Spring. Knowing who reads them turns "Spring magic" into things you can debug:

- **Some mistakes fail the build; others fail silently.** A label in the wrong place stops `./mvnw compile` (section 3.1). A label nobody reads compiles, starts, and does nothing.
- **Lombok's labels are gone once a class is compiled; Spring's stay.** That decides who can see what, and when (section 3.3).
- **`@Service` makes a bean, yet Spring scans for `@Component`.** Section 3.5 shows why, and why your own code can miss it.
- **A label changes behaviour only through a proxy.** Section 3.6 shows where `NoteService$$SpringCGLIB$$0` comes from.
- **Lesson 10.2 builds on all of it**, when you write a label of your own.

## 3. How it works

### 3.1 Break it: a mapping label on the wrong spot

Every endpoint in `NoteController` starts with `/notes`. It's tempting to set that path with the label you already use on methods. Swap the class's `@RequestMapping` for `@GetMapping`:

```java
@RestController
@GetMapping("/notes")                 // was @RequestMapping("/notes")
class NoteController {

    @GetMapping("/{id}")
    public NoteResponse getNote(@PathVariable @Positive Long id) { ... }
```

```bash
./mvnw compile
```

```
[ERROR] COMPILATION ERROR :
[ERROR] .../note/NoteController.java:[11,1] annotation interface not applicable to this kind of declaration
[ERROR] .../note/NoteService.java:[25,13] cannot find symbol
  symbol:   variable log
  location: class com.example.demo.note.NoteService
... 8 more "cannot find symbol" errors
[INFO] 10 errors
[ERROR] BUILD FAILURE
```

- **The first error is the real one.** The line it points at is `@GetMapping("/notes")`: the compiler refuses that label on a class.
- **The `cannot find symbol` lines are noise.** The compiler stopped before Lombok wrote `log` and the getters. Fix the first error, and they all go away.

### 3.2 Fix it: use the label that's allowed on a class

Put `@RequestMapping` back. It's allowed on classes and on methods, so it's the one that sets a shared path:

```java
@RestController
@RequestMapping("/notes")             // on a class: a prefix for every method below
class NoteController {
```

```bash
./mvnw compile
```

```
[INFO] BUILD SUCCESS
```

Who decided "methods only"? Spring did, when it wrote `@GetMapping`. Here is its declaration, shortened:

```java
@Target(ElementType.METHOD)                      // allowed on methods only
@Retention(RetentionPolicy.RUNTIME)              // kept until the app runs
@Documented                                      // listed in the Javadoc
@RequestMapping(method = RequestMethod.GET)      // "I am a @RequestMapping for GET"
public @interface GetMapping {

    @AliasFor(annotation = RequestMapping.class) // pass my path down to @RequestMapping
    String[] value() default {};
}
```

The labels on an annotation's own declaration are called **meta-annotations**:

- **`@Target`** lists where the label may go: `TYPE` (a class, interface or record), `METHOD`, `FIELD`, `PARAMETER` and a few more. The compiler checks it. That's what failed in 3.1.
- **`@Retention`** says how long the label is kept (section 3.3).
- **`@RequestMapping(method = RequestMethod.GET)`** makes `@GetMapping` a shortcut. A label built from other labels is a **composed annotation**. `@RestController` is one too: `@Controller` plus `@ResponseBody`.

### 3.3 Which labels survive compiling

`@Retention` picks one of three answers:

| `RetentionPolicy` | In the `.class` file? | Visible to reflection while the app runs? | Examples |
|---|---|---|---|
| `SOURCE` | no | no | `@Override`, `@SuppressWarnings`, Lombok's `@Getter` and `@Slf4j` |
| `CLASS` (the default) | yes | no | rarely chosen on purpose |
| `RUNTIME` | yes | yes | `@Service`, `@Transactional`, `@Entity`, `@NotBlank` |

`Note` carries both kinds: Lombok's `@Getter` and JPA's `@Entity`. Compile, then ask the JDK's `javap` tool what ended up in `Note.class`:

```bash
./mvnw compile
javap -p target/classes/com/example/demo/note/Note.class
javap -v target/classes/com/example/demo/note/Note.class | grep -E "Entity|Getter"
```

```
public class com.example.demo.note.Note {
  private java.lang.Long id;
  private java.lang.String title;
  ...
  public java.lang.Long getId();
  public java.lang.String getTitle();
  ...
}
  #59 = Utf8               Ljakarta/persistence/Entity;
    jakarta.persistence.Entity
```

- **The getters are in the class**, though `Note.java` has none. Lombok wrote them while compiling.
- **`@Entity` is still there**, so Hibernate finds it when the app starts.
- **`@Getter` is gone.** Its job ended at compile time, so nothing at runtime can ever see it.

The compiler has a few labels of its own, all for catching mistakes early:

- `@Override`: fail the build if this method doesn't override one.
- `@Deprecated`: warn everyone who still calls this.
- `@SuppressWarnings("unchecked")`: hide one named warning, here only.
- `@FunctionalInterface`: fail the build unless the interface has exactly one abstract method, so a lambda can implement it.

### 3.4 Break it: plain reflection can't find @Component on NoteService

Spring's scanner registers classes marked `@Component` (lesson 3.2). `NoteService` only says `@Service`, yet it's a bean. Ask Java directly, with a one-off `CommandLineRunner` in `DemoApplication` (lesson 2.6):

```java
@Bean
CommandLineRunner labelCheck() {
    return args -> {
        System.out.println("@Service?   " + NoteService.class.isAnnotationPresent(Service.class));
        System.out.println("@Component? " + NoteService.class.isAnnotationPresent(Component.class));
    };
}
```

```bash
./mvnw spring-boot:run
```

```
... Started DemoApplication in 2.375 seconds (process running for 2.571)
@Service?   true
@Component? false
```

`isAnnotationPresent` is plain reflection. It only sees labels written directly on the class. Code that looked for beans this way would skip `NoteService`, `NoteController` and every other class marked `@Service` or `@RestController`.

### 3.5 Fix it: ask Spring, which follows meta-annotations

Spring doesn't stop at the class. It also checks the labels **on** each label, as deep as they go. `@Service` is declared with `@Component` on top, so it counts. Spring's helper `AnnotatedElementUtils` runs the same search. Add one line to `labelCheck`:

```java
System.out.println("Spring: @Component? "
        + AnnotatedElementUtils.hasAnnotation(NoteService.class, Component.class));
```

```bash
./mvnw spring-boot:run
```

```
@Service?   true
@Component? false
Spring: @Component? true
```

That's component scanning, step by step:

1. Spring lists every class under `com.example.demo`, the main class's package (lesson 3.2).
2. For each class it asks: "is `@Component` on it, or on any label on it?"
3. `@Service`, `@Repository`, `@Configuration` and `@RestController` all carry `@Component`, so their classes become beans.

Delete `labelCheck` when you're done.

### 3.6 From label to proxy: how Spring acts on @Transactional

Finding a bean is half the job. Labels like `@Transactional` change what a method does, and Spring does that with a proxy (lesson 6.1). Print the class of the `NoteService` that Spring injects:

```java
@Bean
CommandLineRunner proxyCheck(NoteService noteService) {
    return args -> System.out.println("Bean class: " + noteService.getClass().getSimpleName());
}
```

```bash
./mvnw spring-boot:run
```

```
Bean class: NoteService$$SpringCGLIB$$0
```

What happened at startup:

1. Spring created the real `NoteService`.
2. A `BeanPostProcessor` looked at it with reflection and found `@Transactional` on `createNote` and `getNote`. It read their settings too, such as `readOnly = true`.
3. It wrapped the bean in a generated subclass, the proxy, and gave that to `NoteController`.
4. On every call, the proxy starts a transaction, calls the real method, then commits or rolls back.

`@Cacheable` (lesson 6.5) and `@Async` (lesson 6.6) work the same way. Each needs its `@Enable...` switch, because the switch registers the post-processor that reads the label. No reader, no behaviour.

## 4. Notes app example

**`NoteService`, with the reader of each label written next to it:**

```java
@Slf4j              // Lombok, while compiling (SOURCE): writes the log field, then disappears
@Service            // Spring, at startup (RUNTIME): a bean, because @Service carries @Component
public class NoteService {

    private final NoteRepository noteRepository;       // the constructor as before

    @Transactional                    // Spring's proxy, on every call (RUNTIME)
    public NoteResponse createNote(CreateNoteRequest request) { ... }

    @Transactional(readOnly = true)   // the same reader, plus a setting it reads
    public NoteResponse getNote(Long id) { ... }
}
```

**One startup check that asks every question from section 3.** Keep it for a run, then delete it:

```java
package com.example.demo;

import com.example.demo.note.Note;
import com.example.demo.note.NoteService;
import java.lang.reflect.Method;
import lombok.Getter;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Configuration
class LabelCheckConfig {

    @Bean
    CommandLineRunner labelCheck(NoteService noteService) {
        return args -> {
            Method getNote = NoteService.class.getMethod("getNote", Long.class);
            System.out.println("Reflection: @Component? " + NoteService.class.isAnnotationPresent(Component.class));
            System.out.println("Spring:     @Component? " + AnnotatedElementUtils.hasAnnotation(NoteService.class, Component.class));
            System.out.println("getNote readOnly?       " + getNote.getAnnotation(Transactional.class).readOnly());
            System.out.println("@Getter on Note?        " + Note.class.isAnnotationPresent(Getter.class));
            System.out.println("Bean class:             " + noteService.getClass().getSimpleName());
        };
    }
}
```

```bash
./mvnw spring-boot:run
```

```
Reflection: @Component? false
Spring:     @Component? true
getNote readOnly?       true
@Getter on Note?        false
Bean class:             NoteService$$SpringCGLIB$$0
```

`getAnnotation(Transactional.class)` hands back the label as an object, so `readOnly()` returns its setting. That's how Spring reads settings too. `@Getter` is `false` because it never reached the `.class` file.

**Who reads which label in the Notes app:**

| Label | Read by | When | `RetentionPolicy` |
|---|---|---|---|
| `@Override` on a validator's `isValid` (lesson 3.7) | `javac` | While compiling | `SOURCE` |
| `@Getter`, `@Slf4j`, `@RequiredArgsConstructor` | Lombok | While compiling | `SOURCE` |
| `@Service`, `@RestController`, `@Transactional` | Spring | At startup, then on every call | `RUNTIME` |
| `@Entity`, `@Column` | Hibernate | At startup | `RUNTIME` |
| `@NotBlank` on `CreateNoteRequest` | Hibernate Validator | On every `@Valid` request | `RUNTIME` |

## 5. Common beginner mistakes

- **Thinking the label does the work.** `@Transactional` holds no transaction code. If no reader runs (a missing starter, a missing `@Enable...` switch), nothing happens and nothing warns you.
- **`@GetMapping` on a class.** It's a method label. Use `@RequestMapping("/notes")` on the class for a shared path.
- **Reading the last compile error first.** One real error can trigger dozens of `cannot find symbol` lines from Lombok. Fix the first error, then compile again.
- **Looking for annotations with plain reflection.** `isAnnotationPresent(Component.class)` is `false` for `NoteService`. Use `AnnotatedElementUtils` when meta-annotations matter.
- **Expecting Spring to see Lombok's labels.** They're `SOURCE`: gone before the app starts.
- **Labels on an object Spring didn't create.** `new NoteService(...)` has no proxy, so its `@Transactional` is just text (lesson 6.1).

## 6. Interview corner

### Q1. What is an annotation, and who reads it?
- **What it is:** metadata attached to code. The compiler or an annotation processor reads it while compiling; a framework reads it with reflection while the app runs.
- **The goal:** say *what* code needs (a bean, a transaction, a check) without writing *how* in every class.
- **Notes example:** `@Transactional` on `NoteService.createNote` holds no transaction code. Spring reads it at startup and builds a proxy that opens and commits the transaction.

### Q2. What does @Retention control?
- **What it is:** how long a label is kept: `SOURCE` (compiler only), `CLASS` (in the `.class` file, invisible to reflection; the default) or `RUNTIME` (visible while the app runs).
- **The goal:** anything a framework reads while the app runs must be `RUNTIME`.
- **Notes example:** `javap` finds `@Entity` in `Note.class`, so Hibernate can read it. Lombok's `@Getter` is `SOURCE`, so it's gone, and only the getters it wrote remain.

### Q3. How does Spring find a @Service class when it scans for @Component?
- **What it is:** `@Service` carries `@Component` as a meta-annotation. Spring checks labels on labels, at any depth; plain reflection doesn't.
- **The goal:** let meaningful labels like `@Service` and `@RestController` still count as components.
- **Notes example:** `NoteService.class.isAnnotationPresent(Component.class)` prints `false`, while `AnnotatedElementUtils.hasAnnotation(...)` prints `true`, and the bean exists.

### Q4. How does a label like @Transactional change what a method does?
- **What it is:** at startup a `BeanPostProcessor` finds the label with reflection and wraps the bean in a proxy. The proxy runs the extra work around each call.
- **The goal:** keep transactions, caching and async out of the business code.
- **Notes example:** `noteService.getClass()` prints `NoteService$$SpringCGLIB$$0`. That proxy, not `NoteService`, opens the transaction around `createNote`.

## 7. Quick recap

- An annotation is a label. It does nothing until the compiler, an annotation processor, or a framework reads it.
- `@Target` says where a label may go, and the compiler enforces it: `@GetMapping` on a class fails the build.
- `@Retention` says how long it lives: `SOURCE` labels like Lombok's vanish at compile time; Spring, JPA and validation labels are `RUNTIME`.
- Spring follows meta-annotations, so `@Service` counts as `@Component`. Plain reflection doesn't.
- Labels that change behaviour work through a proxy built at startup.

## 8. Next up

You've seen how Spring's labels get read. Now write one of your own, with its own reader: [10.2 Writing your own custom annotation](02-writing-your-own-annotation.md) builds a method-timing label for the Notes app and checks it end to end.
