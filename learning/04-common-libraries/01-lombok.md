# 4.1 Lombok vs Java records

> Builds on: [3.10 Layered architecture and how Part 3 connects](../03-fundamentals/10-layered-architecture-and-how-it-all-connects.md) and [3.6 DTOs vs entities](../03-fundamentals/06-dtos-vs-entities.md). Part 3 left you with a working Notes app. Look closely and you'll see the same few lines typed again and again. This lesson hands that typing to a library, and shows where it goes wrong.

## 1. What it is

Here is `NoteService` from lesson 3.8. Look at the lines that only move a value from one place to another:

```java
@Service
public class NoteService {

    private final NoteRepository noteRepository;

    public NoteService(NoteRepository noteRepository) {   // takes the repository...
        this.noteRepository = noteRepository;               // ...and stores it. That's all.
    }

    // createNote(...) as in lesson 3.8
}
```

`Note` has four more lines like that: `getId()`, `getTitle()`, `getContent()` and `getCreatedAt()`, each returning one field.

**Lombok** is a library that writes those lines for you. You put a small label on the class, and Lombok adds the constructor or the getters while your code compiles:

```java
@Service
@RequiredArgsConstructor                 // Lombok: "write the constructor for my final fields"
public class NoteService {

    private final NoteRepository noteRepository;

    // createNote(...) unchanged
}
```

Both versions compile to the same class. The constructor is still there; you just don't type it or read it.

Code you write only because Java needs it, not because it says anything about notes, is called **boilerplate**. Lombok removes it. Lombok is an **annotation processor**: a plug-in for the Java compiler that reads annotations like `@RequiredArgsConstructor` and adds code before the class is written to disk.

## 2. Why it matters

- **The interesting code gets buried.** In `NoteService`, the rule "no two notes share a title" is what matters. Constructors and getters push it down the screen.
- **Hand-written code goes stale.** Every new dependency means three edits: a field, a constructor parameter, and an assignment. Forget one and the build breaks (section 3.1).
- **Shortcuts can bite.** One Lombok annotation, `@Data`, writes far more than you asked for, and the extra methods cause quiet bugs (section 3.3).
- **Java already has records.** `CreateNoteRequest` and `NoteResponse` are records from lesson 3.6, and they need no library. Knowing which tool fits which class keeps the code short without surprises.

## 3. How it works

### 3.1 Break it: one new helper, one constructor you forgot

Lesson 3.9 trimmed titles with a small package-private helper. Add it to the `note` package if you don't have it yet:

```java
package com.example.demo.note;

import org.springframework.stereotype.Component;

@Component
class NoteTitleNormalizer {          // package-private: only the note feature uses it

    String normalize(String title) {
        return title == null ? "" : title.trim();
    }
}
```

Now let `NoteService` use it. Add the field and change the first line of `createNote`, but leave the constructor alone, as people often do:

```java
@Service
public class NoteService {

    private final NoteRepository noteRepository;
    private final NoteTitleNormalizer titleNormalizer;            // new

    public NoteService(NoteRepository noteRepository) {           // not updated
        this.noteRepository = noteRepository;
    }

    @Transactional
    public NoteResponse createNote(CreateNoteRequest request) {
        String title = titleNormalizer.normalize(request.title());   // was request.title().trim()
        // ... the rest of createNote is unchanged
```

Compile it:

```bash
./mvnw compile
```

```
[ERROR] COMPILATION ERROR :
[ERROR] .../note/NoteService.java:[14,5] variable titleNormalizer might not have been initialized
[ERROR] BUILD FAILURE
```

Line 14 of the file is the constructor's closing `}`. A `final` field must get a value in every constructor, and this one never does. The compiler caught it, which is good. Still, every new dependency means editing three places by hand.

### 3.2 Fix it: let Lombok write the constructor and the getters

**1. Add Lombok to `pom.xml`.** Spring Boot manages its version, so the dependency has none:

```xml
<dependency>
    <groupId>org.projectlombok</groupId>
    <artifactId>lombok</artifactId>
    <optional>true</optional>     <!-- needed to compile, not passed on to other projects -->
</dependency>
```

Then tell the compiler to run it. Add this plugin inside `<build><plugins>`, next to `spring-boot-maven-plugin`:

```xml
<plugin>
    <groupId>org.apache.maven.plugins</groupId>
    <artifactId>maven-compiler-plugin</artifactId>
    <configuration>
        <annotationProcessorPaths>
            <path>
                <groupId>org.projectlombok</groupId>
                <artifactId>lombok</artifactId>
                <version>${lombok.version}</version>
            </path>
        </annotationProcessorPaths>
    </configuration>
</plugin>
```

**2. Swap the constructor in `NoteService` for one annotation:**

```java
@Service
@RequiredArgsConstructor                         // writes the constructor for both final fields
public class NoteService {

    private final NoteRepository noteRepository;
    private final NoteTitleNormalizer titleNormalizer;

    // createNote(...) as in 3.1, and no constructor anywhere
}
```

Do the same in `NoteController`: add `@RequiredArgsConstructor` and delete its constructor. Both files need `import lombok.RequiredArgsConstructor;`.

**3. Swap the four getters in `Note` for `@Getter`** (and `import lombok.Getter;`):

```java
@Getter                 // new: Lombok writes getId(), getTitle(), getContent(), getCreatedAt()
public class Note {     // keep the annotations Note already has from lesson 3.5

    // the fields, protected Note() and Note(title, content) stay as they are
    // the four hand-written getters: deleted
}
```

Compile:

```bash
./mvnw compile
```

```
[INFO] BUILD SUCCESS
```

Restart the app and send a title with spaces around it:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "  Groceries  ", "content": "Milk, eggs"}'
```

```
HTTP/1.1 201
Content-Type: application/json

{"id":1,"title":"Groceries","content":"Milk, eggs","createdAt":"2026-12-22T00:23:38.658538Z"}
```

- The build passes. `@RequiredArgsConstructor` saw two `final` fields and wrote a constructor with two parameters.
- Spring found that one constructor and passed in both beans, exactly as in lesson 2.3. No `@Autowired` needed.
- The title came back trimmed, so `titleNormalizer` really was set.
- `NoteResponse.from(note)` still calls `note.getTitle()`. It now calls the getter Lombok wrote.

### 3.3 Break it: @Data, the annotation that does too much

`@Data` looks like the ultimate shortcut: getters, setters, `equals`, `hashCode` and `toString` in one annotation. Swap `@Getter` for `@Data` on `Note` (and the import for `lombok.Data`). It compiles, and `POST /notes` still answers `201`.

To see what changed, add a one-off check to `DemoApplication`. A `CommandLineRunner` bean runs once at startup (lesson 2.6):

```java
@Bean
CommandLineRunner dataCheck() {
    return args -> {
        Note note = new Note("Groceries", "Milk");
        Set<Note> seen = new HashSet<>();
        seen.add(note);
        note.setContent("Milk, eggs");                // a setter that @Data added
        System.out.println("Still in the set? " + seen.contains(note));
    };
}
```

```bash
./mvnw spring-boot:run
```

```
... Started DemoApplication in 1.835 seconds (process running for 2.043)
Still in the set? false
```

The note is in the set, yet the set says no. Here's why:

1. `@Data` writes `hashCode()` from **every** field: id, title, content and createdAt.
2. A `HashSet` files each object under its hash code, like a drawer number.
3. `setContent` changed a field, so the hash code changed. The set looks in the new drawer, but the note sits in the old one.

`@Data` also brought back `setId` and `setCreatedAt`, the setters lesson 3.6 removed on purpose so that only the server decides a note's id and date.

### 3.4 Fix it: back to @Getter, and let the compiler guard the note

Swap `@Data` back to `@Getter` on `Note`. Leave the check in place for one more compile:

```bash
./mvnw compile
```

```
[ERROR] .../DemoApplication.java:[23,17] cannot find symbol
  symbol:   method setContent(java.lang.String)
  location: variable note of type com.example.demo.note.Note
[ERROR] BUILD FAILURE
```

That error is the fix working. Nothing outside `Note` can change a note behind its back any more, so its hash code can't move either. Delete the `dataCheck` bean and compile again:

```bash
./mvnw compile
```

```
[INFO] BUILD SUCCESS
```

### 3.5 What Lombok does when you compile

1. `./mvnw compile` starts the Java compiler, `javac`.
2. `javac` reads `Note.java` into a tree in memory: the class, its fields, its methods. This tree is called the **AST** (abstract syntax tree).
3. Before writing `Note.class`, `javac` hands the tree to every annotation processor on its list. Lombok is on it, thanks to the plugin from 3.2.
4. Lombok finds `@Getter` and adds four getter methods to the tree.
5. `javac` checks and compiles them like code you typed. They end up in `Note.class`.

Lombok is gone by the time the app runs; the app only sees plain methods. Your IDE needs to know about Lombok too, or it underlines `note.getTitle()` in red. IntelliJ IDEA has the Lombok plugin built in; turn on annotation processing if it asks.

### 3.6 Records or Lombok?

You now have two ways to skip hand-written code, and they suit different classes. Here are the two records from lesson 3.6, with their validation left out:

```java
public record CreateNoteRequest(String title, String content) { }

public record NoteResponse(Long id, String title, String content, Instant createdAt) { }
```

A record is plain Java. Java writes its constructor, its accessors (`title()`, not `getTitle()`), `equals`, `hashCode` and `toString`. Its fields can never change, so the `@Data` bug above can't happen to it.

| Class | What it is | Use |
|---|---|---|
| `CreateNoteRequest`, `NoteResponse` | Data that arrives or leaves once and never changes | A record |
| `Note` | JPA needs an empty constructor and fills the fields after creating it, so it can't be a record | `@Getter`, no setters |
| `NoteService`, `NoteController` | Spring beans with `final` dependencies | `@RequiredArgsConstructor` |

**Rule of thumb:** use a record whenever the data is created once and never changes, and use Lombok only for the classes that can't be records. Even then, prefer `@Getter` and `@RequiredArgsConstructor` to `@Data`.

## 4. Notes app example

Here is the Notes app after this lesson, with one more Lombok annotation: `@Builder`. A builder lets you create an object by naming each value, instead of remembering the order of the constructor's arguments.

**`@Builder` goes on the `Note` constructor**, not on the class:

```java
@Builder                                   // a builder for this constructor only
public Note(String title, String content) {
    this.title = title;
    this.content = content;
    this.createdAt = Instant.now();
}
```

**`NoteService`**, complete:

```java
package com.example.demo.note;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class NoteService {

    private final NoteRepository noteRepository;
    private final NoteTitleNormalizer titleNormalizer;

    @Transactional
    public NoteResponse createNote(CreateNoteRequest request) {
        String title = titleNormalizer.normalize(request.title());
        if (noteRepository.existsByTitleIgnoreCase(title)) {
            throw new DuplicateNoteTitleException(title);
        }
        Note note = Note.builder()
                .title(title)
                .content(request.content())
                .build();                                   // runs the constructor: createdAt is set
        Note saved = noteRepository.save(note);
        return NoteResponse.from(saved);
    }
}
```

Restart and create a note:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "Milk, eggs"}'
```

```
HTTP/1.1 201
Content-Type: application/json

{"id":1,"title":"Groceries","content":"Milk, eggs","createdAt":"2026-12-22T00:24:18.539998Z"}
```

`createdAt` is set because `build()` runs the constructor. The builder can only set what that constructor takes, so no caller can pick its own id or date.

Put `@Builder` on the class instead, and Lombok wants a constructor that takes **every** field, id and createdAt included. `Note` has none, so the build fails:

```
[ERROR] .../note/Note.java:[13,1] no suitable constructor found for Note(java.lang.Long,java.lang.String,java.lang.String,java.time.Instant)
```

**Which Lombok annotation goes where:**

| Class | Annotations | Why |
|---|---|---|
| `NoteService`, `NoteController` | `@RequiredArgsConstructor` | Constructor injection without typing the constructor |
| `Note` | `@Getter`, plus `@Builder` on the constructor | Read access and named arguments; no setters |
| `CreateNoteRequest`, `NoteResponse` | none: they're records | Java already writes everything |
| `NoteTitleNormalizer` | none | No fields, nothing to write |

## 5. Common beginner mistakes

- **`@Data` on `Note`.** Setters for `id` and `createdAt` come back, and `equals` and `hashCode` change whenever a field changes, so sets and maps lose the note. Use `@Getter`.
- **Forgetting `final` with `@RequiredArgsConstructor`.** Only `final` fields go into the constructor. Write `private NoteTitleNormalizer titleNormalizer;` and Lombok leaves it out. Spring never sets it, and the first `POST /notes` fails with a `NullPointerException` and a `500`.
- **`@Builder` on the whole class.** It needs a constructor for every field, and it would let callers set `id` and `createdAt`. Put it on the constructor you want people to use.
- **Not setting up the IDE.** Maven compiles fine, but the editor shows red errors on every getter. Turn on the Lombok plugin and annotation processing.
- **A Lombok class where a record fits.** A `CreateNoteRequest` class with `@Data` works, but a record does the same job in plain Java, can't be changed, and needs no library.

## 6. Interview corner

### Q1. How does Lombok generate code, and when does it run?
- **What it is:** an annotation processor. While `javac` compiles, Lombok edits the in-memory tree of each class and adds methods like getters and constructors.
- **The goal:** remove repeated code from the source with no cost at runtime. The app runs as if you had typed the methods.
- **Notes example:** `@Getter` on `Note` puts `getTitle()` into `Note.class` during `./mvnw compile`. `NoteResponse.from(note)` calls it like any other method.

### Q2. Why shouldn't you put @Data on a class like Note?
- **What it is:** `@Data` adds a setter for every field, plus `equals`, `hashCode` and `toString` built from every field.
- **The goal:** a note's id and date should be set only by the server, and its identity shouldn't shift when its text changes.
- **Notes example:** with `@Data`, `setContent` changes the hash code, and `seen.contains(note)` returns `false` for a note that is in the set. `setCreatedAt` also undoes lesson 3.6.

### Q3. Records or Lombok for DTOs?
- **What it is:** a record is a built-in Java type for data that never changes. Java writes the constructor, accessors, `equals`, `hashCode` and `toString`.
- **The goal:** use the language when it fits, and keep Lombok for the classes that can't be records.
- **Notes example:** `CreateNoteRequest` and `NoteResponse` are records. `Note` can't be one, because JPA needs an empty constructor, so it uses `@Getter`.

### Q4. How does @RequiredArgsConstructor work with Spring dependency injection?
- **What it is:** it writes a constructor with one parameter for each `final` field. Spring uses a class's only constructor for injection automatically.
- **The goal:** keep constructor injection, with `final` fields that are easy to test, without typing the constructor.
- **Notes example:** `NoteService` has `final NoteRepository` and `final NoteTitleNormalizer`. Lombok writes the two-parameter constructor, and Spring passes in both beans.

## 7. Quick recap

- Lombok writes repeated code while you compile: `@RequiredArgsConstructor` for constructors, `@Getter` for getters, `@Builder` for creating objects by name.
- Add it as an `optional` dependency and list it in the compiler plugin's `annotationProcessorPaths`.
- `@Data` adds setters and field-based `equals` and `hashCode`. On `Note` that undoes lesson 3.6 and loses notes in sets. Use `@Getter`.
- Put `@Builder` on a constructor, so the server still sets `id` and `createdAt`.
- Rule of thumb: records for data that never changes, Lombok only for the classes that can't be records.

## 8. Next up

`NoteResponse.from(note)` still copies every field by hand, and it gets riskier with each field you add. [4.2 MapStruct](02-mapstruct.md) writes that copying for you and checks it while compiling.
