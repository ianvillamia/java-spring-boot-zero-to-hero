# 4.2 MapStruct

> Builds on: [4.1 Lombok vs Java records](01-lombok.md) and [3.6 DTOs vs entities](../03-fundamentals/06-dtos-vs-entities.md). `NoteResponse.from(note)` copies a `Note` into a `NoteResponse`, one field at a time. This lesson adds a field and watches that copying go wrong, then hands it to a library that checks it for you.

## 1. What it is

Here is the copying method from lesson 3.6:

```java
public record NoteResponse(Long id, String title, String content, Instant createdAt) {

    public static NoteResponse from(Note note) {
        return new NoteResponse(note.getId(), note.getTitle(), note.getContent(), note.getCreatedAt());
    }
}
```

That's fine for four fields. **MapStruct** is a library that writes this copying code for you. You only declare the method:

```java
@Mapper(componentModel = "spring")          // "write this class for me, as a Spring bean"
public interface NoteMapper {

    NoteResponse toResponse(Note note);     // a Note in, a NoteResponse out
}
```

While the code compiles, MapStruct reads that interface and writes a real class, `NoteMapperImpl`. It fills `title` from `note.getTitle()`, `content` from `note.getContent()`, and so on. It matches fields **by name**, never by position.

Copying data between an entity and a DTO is called **mapping**, and a class that does it is a **mapper**. Like Lombok, MapStruct is an **annotation processor**. Unlike Lombok, it writes a brand-new `.java` file that you can open and read.

## 2. Why it matters

- **Every new field is another edit.** Add a field and you touch the entity, the request, the response, the service and `from(...)`.
- **The compiler can't tell two `String`s apart.** `new NoteResponse(...)` compiles whatever order you pass the strings in. Swap two, and clients get the wrong text with a `201` (section 3.1).
- **A forgotten field is silent.** A response field that nothing fills just shows up as `null` (section 3.3).

MapStruct matches by name and can fail the build when a field has no source. Both mistakes show up before the app even starts.

## 3. How it works

### 3.1 Break it: add a colour to notes, by hand

Notes get an optional colour label, like `yellow`. Start from the app at the end of lesson 4.1, with `@Builder` on the `Note` constructor. First, `Note` gets a field and a constructor parameter:

```java
private String color;                                    // new field in Note

@Builder
public Note(String title, String content, String color) {
    this.title = title;
    this.content = content;
    this.color = color;                                  // new
    this.createdAt = Instant.now();
}
```

The request gets one more component, and `NoteService` passes it to the builder:

```java
public record CreateNoteRequest(
        @NotBlank @Size(max = 100) String title,
        @Size(max = 2000) String content,
        @Size(max = 20) String color) {                  // new
}
```

```java
                .color(request.color())                  // new line in NoteService.createNote
```

Last, the response. The new component goes after `content`, and `NoteResponse.from(note)` gets one more argument:

```java
public record NoteResponse(Long id, String title, String content, String color, Instant createdAt) {

    public static NoteResponse from(Note note) {
        return new NoteResponse(note.getId(), note.getTitle(), note.getColor(),
                note.getContent(), note.getCreatedAt());
    }
}
```

Restart and create a note with a colour:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "Milk, eggs", "color": "yellow"}'
```

```
HTTP/1.1 201
Content-Type: application/json

{"id":1,"title":"Groceries","content":"yellow","color":"Milk, eggs","createdAt":"2026-12-22T00:24:34.023811Z"}
```

Read the JSON: the content is `yellow`, and the colour is the shopping list. In `from(...)`, `note.getColor()` sits in the third slot, which belongs to `content`. Both are `String`s, so it compiled, ran, and answered `201`.

### 3.2 Fix it: let MapStruct write the mapping

**1. Add MapStruct to `pom.xml`.** Spring Boot doesn't manage its version, so set it once in `<properties>`:

```xml
<properties>
    <java.version>21</java.version>
    <mapstruct.version>1.6.3</mapstruct.version>
    <lombok-mapstruct-binding.version>0.2.0</lombok-mapstruct-binding.version>
</properties>

<dependency>
    <groupId>org.mapstruct</groupId>
    <artifactId>mapstruct</artifactId>
    <version>${mapstruct.version}</version>
</dependency>
```

In the compiler plugin from 4.1, keep the Lombok `<path>` first and add these two after it:

```xml
<path>
    <groupId>org.projectlombok</groupId>
    <artifactId>lombok-mapstruct-binding</artifactId>
    <version>${lombok-mapstruct-binding.version}</version>
</path>
<path>
    <groupId>org.mapstruct</groupId>
    <artifactId>mapstruct-processor</artifactId>
    <version>${mapstruct.version}</version>
</path>
```

- `mapstruct` holds the annotations your code uses. `mapstruct-processor` is the part that writes the class.
- `lombok-mapstruct-binding` makes MapStruct wait until Lombok has added the getters it reads.
- These are the versions this lesson was checked with. Newer patch releases work the same way.

**2. Add `NoteMapper.java`** to the `note` package:

```java
package com.example.demo.note;

import org.mapstruct.Mapper;

@Mapper(componentModel = "spring")              // MapStruct writes the class; Spring makes it a bean
public interface NoteMapper {

    NoteResponse toResponse(Note note);
}
```

**3. Use it in `NoteService`**, and delete `from(...)` from `NoteResponse`:

```java
private final NoteMapper noteMapper;                   // new: @RequiredArgsConstructor injects it

// ... at the end of createNote:
Note saved = noteRepository.save(note);
return noteMapper.toResponse(saved);                   // was NoteResponse.from(saved)
```

Compile, restart, and send the same request:

```bash
./mvnw compile
```

```
[INFO] BUILD SUCCESS
```

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "Milk, eggs", "color": "yellow"}'
```

```
HTTP/1.1 201
Content-Type: application/json

{"id":1,"title":"Groceries","content":"Milk, eggs","color":"yellow","createdAt":"2026-12-22T00:24:51.924416Z"}
```

Each value is back in its own field. MapStruct paired `content` with `getContent()` and `color` with `getColor()` by name, so the order of the record's components no longer matters.

### 3.3 Break it: a new field the mapper can't fill

Add `updatedAt` to `NoteResponse`, so clients can tell when a note last changed. `Note` has no such field yet:

```java
public record NoteResponse(Long id, String title, String content, String color,
                           Instant createdAt, Instant updatedAt) {
}
```

```bash
./mvnw compile
```

```
[WARNING] .../note/NoteMapper.java:[8,18] Unmapped target property: "updatedAt".
[INFO] BUILD SUCCESS
```

One warning in a long build log, and the build passes. Restart and create a note:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "Milk, eggs", "color": "yellow"}'
```

```
HTTP/1.1 201
Content-Type: application/json

{"id":1,"title":"Groceries","content":"Milk, eggs","color":"yellow","createdAt":"2026-12-22T00:25:02.023331Z","updatedAt":null}
```

Every note now says `"updatedAt":null`. By default MapStruct only **warns** when a field in the result has no source, and a warning is easy to scroll past.

### 3.4 Fix it: make an unmapped field stop the build

Tell MapStruct to fail instead of warn, with `unmappedTargetPolicy`:

```java
@Mapper(componentModel = "spring", unmappedTargetPolicy = ReportingPolicy.ERROR)
public interface NoteMapper {

    NoteResponse toResponse(Note note);
}
```

```bash
./mvnw compile
```

```
[ERROR] .../note/NoteMapper.java:[9,18] Unmapped target property: "updatedAt".
[ERROR] BUILD FAILURE
```

Now the build makes you decide. Notes can't be edited yet, so a note was last updated when it was created. Say exactly that with `@Mapping`:

```java
@Mapper(componentModel = "spring", unmappedTargetPolicy = ReportingPolicy.ERROR)
public interface NoteMapper {

    @Mapping(target = "updatedAt", source = "createdAt")   // not edited yet: last change = creation
    NoteResponse toResponse(Note note);
}
```

```bash
./mvnw compile
```

```
[INFO] BUILD SUCCESS
```

Restart and send the same `POST /notes`. The end of the JSON now reads:

```
"createdAt":"2026-12-22T00:25:14.670089Z","updatedAt":"2026-12-22T00:25:14.670089Z"}
```

When editing arrives, give `Note` its own `updatedAt` field and delete the `@Mapping` line. MapStruct will then match it by name.

### 3.5 What MapStruct wrote for you

Open `target/generated-sources/annotations/com/example/demo/note/NoteMapperImpl.java`. Shortened, it reads:

```java
@Component
public class NoteMapperImpl implements NoteMapper {

    @Override
    public NoteResponse toResponse(Note note) {
        if ( note == null ) {
            return null;
        }
        // ... a local variable for each field, then:
        updatedAt = note.getCreatedAt();
        title = note.getTitle();
        content = note.getContent();
        color = note.getColor();
        // ... id and createdAt the same way, then new NoteResponse(...)
```

It's the code you would write by hand, minus the slip. Here's how MapStruct gets there:

1. `./mvnw compile` starts `javac`, which runs the processors listed in the plugin: Lombok first, then MapStruct.
2. MapStruct finds every interface marked `@Mapper`.
3. For `toResponse`, the source is `Note` and the target is `NoteResponse`. For a record, the target fields are its components.
4. For each target field, it looks for a getter with the same name on the source: `getTitle()` for `title`. A `@Mapping` line overrides one pairing.
5. A field with no match is reported: a warning, or an error under `ReportingPolicy.ERROR`.
6. It writes `NoteMapperImpl.java`, and `javac` compiles it with everything else. `@Component` on it makes Spring create one bean.

At runtime `NoteMapperImpl` is plain method calls. MapStruct uses no **reflection** (code that looks up fields by name while the app runs), so it's as fast as `from(...)` was.

## 4. Notes app example

The complete mapper, with a second method for lists:

```java
package com.example.demo.note;

import java.util.List;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import org.mapstruct.ReportingPolicy;

@Mapper(componentModel = "spring", unmappedTargetPolicy = ReportingPolicy.ERROR)
public interface NoteMapper {

    @Mapping(target = "updatedAt", source = "createdAt")   // not edited yet: last change = creation
    NoteResponse toResponse(Note note);

    List<NoteResponse> toResponses(List<Note> notes);      // MapStruct writes the loop
}
```

`toResponses` needs no body. MapStruct sees "a list of `Note` to a list of `NoteResponse`", finds `toResponse` for one item, and writes the loop around it.

**`NoteService`** gets the mapper through the constructor Lombok writes, and a new `listNotes`:

```java
@Service
@RequiredArgsConstructor
public class NoteService {

    private final NoteRepository noteRepository;
    private final NoteTitleNormalizer titleNormalizer;
    private final NoteMapper noteMapper;

    @Transactional(readOnly = true)
    public List<NoteResponse> listNotes() {
        return noteMapper.toResponses(noteRepository.findAll());
    }

    @Transactional
    public NoteResponse createNote(CreateNoteRequest request) {
        String title = titleNormalizer.normalize(request.title());
        if (noteRepository.existsByTitleIgnoreCase(title)) {
            throw new DuplicateNoteTitleException(title);
        }
        Note note = Note.builder()
                .title(title)
                .content(request.content())
                .color(request.color())
                .build();
        Note saved = noteRepository.save(note);
        return noteMapper.toResponse(saved);
    }
}
```

**`NoteController`** gets `GET /notes`, next to `createNote`:

```java
@GetMapping
public List<NoteResponse> listNotes() {
    return noteService.listNotes();
}
```

Create two notes, one without a colour, then list them:

```bash
curl -i http://localhost:8080/notes
```

```
HTTP/1.1 200
Content-Type: application/json

[{"id":1,"title":"Groceries","content":"Milk, eggs","color":"yellow","createdAt":"2026-12-22T00:25:29.024281Z","updatedAt":"2026-12-22T00:25:29.024281Z"},{"id":2,"title":"Call mum","content":"Sunday","color":null,"createdAt":"2026-12-22T00:25:29.067843Z","updatedAt":"2026-12-22T00:25:29.067843Z"}]
```

**When to use MapStruct, and when not:**

- Use it when an entity and its DTOs share most field names, and a forgotten field should stop the build.
- Write the mapping by hand when it holds a real decision, like "archived notes show no content". That's a business rule, and it belongs in `NoteService`, where it's easy to find and test.

## 5. Common beginner mistakes

- **Adding `mapstruct` but not `mapstruct-processor`.** It compiles, but no `NoteMapperImpl` is written, and startup fails because no bean of type `NoteMapper` exists.
- **Forgetting `componentModel = "spring"`.** The class is written but isn't a Spring bean, so injecting `NoteMapper` fails the same way.
- **Keeping the default policy.** A new response field stays `null` in every response, behind one warning. Use `ReportingPolicy.ERROR`.
- **Lombok after MapStruct, or no binding.** MapStruct can't see Lombok's getters yet and reports every field as unmapped. Keep Lombok's `<path>` first and add `lombok-mapstruct-binding`.
- **Business rules in a mapper.** Hiding a decision inside an `@Mapping` expression makes it hard to find and test. Mappers copy; services decide.

## 6. Interview corner

### Q1. Why use MapStruct instead of writing the mapping by hand?
- **What it is:** MapStruct writes plain Java mapping code at compile time, matching fields by name.
- **The goal:** no positional slips, and a build that fails when a field has no source, instead of `null` in production.
- **Notes example:** by hand, `note.getColor()` in the wrong slot sent the colour as the content. `NoteMapperImpl` pairs `color` with `getColor()` by name.

### Q2. How do you map a field when the names don't match?
- **What it is:** `@Mapping(target = ..., source = ...)` on the mapper method says where one target field gets its value.
- **The goal:** handle the exceptions on purpose, in one visible place, while every other field still maps by name.
- **Notes example:** `@Mapping(target = "updatedAt", source = "createdAt")` fills `NoteResponse.updatedAt` from `note.getCreatedAt()`, because notes can't be edited yet.

### Q3. How is MapStruct different from mappers that use reflection?
- **What it is:** reflection-based mappers look up fields by name while the app runs. MapStruct writes the calls out while compiling.
- **The goal:** speed, and mistakes found at build time instead of at runtime.
- **Notes example:** `NoteMapperImpl` is a class you can open and read. A missing `updatedAt` stopped `./mvnw compile`, long before any request.

### Q4. Why do Lombok and MapStruct need a binding library?
- **What it is:** both run during the same compile. `lombok-mapstruct-binding` makes MapStruct wait until Lombok has added its methods.
- **The goal:** MapStruct must see the finished class, getters included.
- **Notes example:** `Note.getColor()` only exists because of Lombok's `@Getter`. Without the binding, MapStruct might not see it and report `color` as unmapped.

## 7. Quick recap

- MapStruct writes entity-to-DTO copying code at compile time. You write the `NoteMapper` interface; it writes `NoteMapperImpl`.
- It matches fields by name, so two `String`s can't swap places.
- `componentModel = "spring"` makes the result a bean you inject like any other.
- `unmappedTargetPolicy = ReportingPolicy.ERROR` turns a forgotten field into a build failure. `@Mapping` handles the exceptions.
- With Lombok, list Lombok's processor first and add `lombok-mapstruct-binding`.

## 8. Next up

MapStruct fills the `NoteResponse`, and the client receives JSON. Look at the second note above: `"color":null`. [4.3 Jackson JSON gotchas](03-jackson.md) explains who writes that JSON, and fixes four surprises like it.
