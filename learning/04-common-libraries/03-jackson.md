# 4.3 Jackson JSON gotchas

> Builds on: [4.2 MapStruct](02-mapstruct.md) and [3.6 DTOs vs entities](../03-fundamentals/06-dtos-vs-entities.md). MapStruct fills a `NoteResponse`, and the client receives JSON. In this lesson you send real requests to the Notes API, read exactly what comes back, and fix four surprises that look fine at first glance.

## 1. What it is

Create a note without a colour:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Call mum", "content": "Sunday"}'
```

```
HTTP/1.1 201
Content-Type: application/json

{"id":1,"title":"Call mum","content":"Sunday","color":null,"createdAt":"2026-12-22T00:25:29.067843Z","updatedAt":"2026-12-22T00:25:29.067843Z"}
```

`NoteController` returned a `NoteResponse` record, and something turned it into that text. That something is **Jackson**, the JSON library Spring Boot puts behind every `@RestController`. It works in both directions:

- Turning a Java object into JSON text is **serialization**. It happens to every `NoteResponse` you return.
- Turning JSON text into a Java object is **deserialization**. It happens to every `@RequestBody CreateNoteRequest`.

Spring Boot 4 uses **Jackson 3**. Its main classes live in the `tools.jackson` package. The annotations in this lesson kept their old package, `com.fasterxml.jackson.annotation` (lesson [1.4](../01-history-and-why/04-where-things-stand-today.md)).

## 2. Why it matters

The JSON is your API's contract. Clients read its field names and formats, not your Java code. Jackson's defaults are sensible, but a few of them surprise people:

- `null` fields show up in every response.
- A helper method on a DTO quietly becomes a JSON field.
- Renaming a Java field silently renames, or drops, a JSON field.
- A date format can crash the response after the note is already saved.

Each one passes a quick look at the code and only shows up in the actual JSON. So this lesson reads the JSON every time.

## 3. How it works

### 3.1 Break it: nulls and a helper in your JSON

Give `NoteResponse` a small helper, so Java code can ask whether a note has any text:

```java
public record NoteResponse(Long id, String title, String content, String color,
                           Instant createdAt, Instant updatedAt) {

    public boolean isEmpty() {                          // a helper: is there any text?
        return content == null || content.isBlank();
    }
}
```

Restart and send the same request as in section 1:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Call mum", "content": "Sunday"}'
```

```
HTTP/1.1 201
Content-Type: application/json

{"id":1,"title":"Call mum","content":"Sunday","color":null,"createdAt":"2026-12-22T00:25:40.814161Z","updatedAt":"2026-12-22T00:25:40.814161Z","empty":false}
```

Two surprises in one response:

- **`"color":null`.** Jackson writes every field, even one with no value. Clients have to handle `null` for every optional field.
- **`"empty":false`.** Jackson treats any public `isSomething()` or `getSomething()` method as a JSON field. A helper meant for your Java code is now part of your API.

### 3.2 Fix it: @JsonInclude for nulls, @JsonIgnore for the helper

```java
@JsonInclude(JsonInclude.Include.NON_NULL)               // leave out fields that are null
public record NoteResponse(Long id, String title, String content, String color,
                           Instant createdAt, Instant updatedAt) {

    @JsonIgnore                                          // a helper for Java code, not for clients
    public boolean isEmpty() {
        return content == null || content.isBlank();
    }
}
```

Both come from `com.fasterxml.jackson.annotation`. Restart and check:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Call mum", "content": "Sunday"}'
```

```
HTTP/1.1 201
Content-Type: application/json

{"id":1,"title":"Call mum","content":"Sunday","createdAt":"2026-12-22T00:25:50.322500Z","updatedAt":"2026-12-22T00:25:50.322500Z"}
```

- `@JsonInclude(JsonInclude.Include.NON_NULL)` on the record leaves out any field whose value is `null`. A note with a colour still shows it.
- `@JsonIgnore` on the method tells Jackson "this is not a JSON field". Java code can still call `isEmpty()`.

### 3.3 Break it: rename a Java field, lose a JSON field

`content` is a vague name, so you rename it to `text` in `CreateNoteRequest`. Your IDE's rename also updates `NoteService`, where `.content(request.content())` becomes `.content(request.text())`:

```java
public record CreateNoteRequest(
        @NotBlank @Size(max = 100) String title,
        @Size(max = 2000) String text,          // was content
        @Size(max = 20) String color) {
}
```

It compiles. But clients still send `content`, as they always have:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "Milk, eggs"}'
```

```
HTTP/1.1 201
Content-Type: application/json

{"id":1,"title":"Groceries","createdAt":"2026-12-22T00:25:59.015407Z","updatedAt":"2026-12-22T00:25:59.015407Z"}
```

The note was saved without its text, and nobody got an error. Two defaults met:

1. Jackson matches JSON names to Java names letter for letter. The JSON's `content` no longer matches anything.
2. Spring Boot tells Jackson to **ignore** JSON fields it doesn't recognise. That made lesson 3.6's fix against extra fields work. Here, it means the client's text is quietly thrown away.

### 3.4 Fix it: pin the JSON name with @JsonProperty

```java
public record CreateNoteRequest(
        @NotBlank @Size(max = 100) String title,
        @JsonProperty("content") @Size(max = 2000) String text,   // JSON name stays "content"
        @Size(max = 20) String color) {
}
```

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "Milk, eggs"}'
```

```
HTTP/1.1 201
Content-Type: application/json

{"id":1,"title":"Groceries","content":"Milk, eggs","createdAt":"2026-12-22T00:26:11.954915Z","updatedAt":"2026-12-22T00:26:11.954915Z"}
```

`@JsonProperty("content")` separates the two names. Java calls the field `text`, and the JSON keeps calling it `content`, so clients never notice the rename.

### 3.5 Break it: a date format that crashes after saving

The full timestamp looks noisy, so you shorten `createdAt` with `@JsonFormat`:

```java
public record NoteResponse(Long id, String title, String content, String color,
                           @JsonFormat(pattern = "yyyy-MM-dd HH:mm") Instant createdAt,
                           Instant updatedAt) {
```

Restart, then send the same note twice:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "Milk, eggs"}'
```

```
HTTP/1.1 500
Content-Type: application/json

{"timestamp":"2026-12-22T00:26:28.866Z","status":500,"error":"Internal Server Error","path":"/notes"}
```

```
HTTP/1.1 409
Content-Type: application/problem+json

{"detail":"A note titled 'Groceries' already exists","status":409,"title":"Duplicate title"}
```

The first call failed, yet the second says the note exists. The log explains the `500`:

```
HttpMessageNotWritableException: Could not write JSON: Unsupported field: YearOfEra
```

An `Instant` is a moment on a worldwide timeline, with no time zone. A pattern like `yyyy-MM-dd HH:mm` needs a calendar date and a clock time, and those depend on the zone. Jackson can't pick one, so writing the response fails. By then the service had already saved the note and committed.

### 3.6 Fix it: keep the standard format, or give the pattern a time zone

Adding a time zone makes the pattern work:

```java
@JsonFormat(pattern = "yyyy-MM-dd HH:mm", timezone = "UTC") Instant createdAt,
```

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "Milk, eggs"}'
```

```
HTTP/1.1 201
Content-Type: application/json

{"id":1,"title":"Groceries","content":"Milk, eggs","createdAt":"2026-12-22 00:26","updatedAt":"2026-12-22T00:26:38.125380Z"}
```

It works, but now one response holds two dates in two formats, and the short one has dropped the seconds and the zone. The simpler fix is to delete the `@JsonFormat` line. Jackson's default for an `Instant` is **ISO-8601** text in UTC, like `"2026-12-22T00:26:11.954915Z"`, which every language can read. That's what the rest of this course uses.

### 3.7 What Spring Boot 4 sets up for Jackson 3

You never configured Jackson. Spring Boot did, and these defaults explain everything above:

| Default | Where you saw it | To change it |
|---|---|---|
| One shared mapper bean, a `JsonMapper` from `tools.jackson.databind.json`, for every request and response | Every response so far | `spring.jackson.*` settings in `application.yml` |
| Fields with `null` are written | 3.1: `"color":null` | `@JsonInclude`, or `spring.jackson.default-property-inclusion: non_null` for the whole app |
| Unknown JSON fields are ignored | 3.3: `content` vanished | `spring.jackson.deserialization.fail-on-unknown-properties: true` |
| An `Instant` is written as ISO-8601 text | 3.6: `"2026-12-22T00:26:11.954915Z"` | `@JsonFormat`, always with a `timezone` |
| A record is read through its constructor and written in declared order | Field order in every response | Nothing to do |

Two things old tutorials tell you to do are no longer needed. Jackson 3 understands `java.time` types like `Instant` without an extra module, and it writes dates as text, not numbers, by default.

## 4. Notes app example

The two DTOs after this lesson:

```java
package com.example.demo.note;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;

@JsonInclude(JsonInclude.Include.NON_NULL)               // leave out fields that are null
public record NoteResponse(Long id, String title, String content, String color,
                           Instant createdAt, Instant updatedAt) {

    @JsonIgnore                                          // a helper for Java code, not for clients
    public boolean isEmpty() {
        return content == null || content.isBlank();
    }
}
```

```java
package com.example.demo.note;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateNoteRequest(
        @NotBlank @Size(max = 100) String title,
        @JsonProperty("content") @Size(max = 2000) String text,   // JSON name stays "content"
        @Size(max = 20) String color) {
}
```

**A stricter option for the whole app.** If you'd rather hear about a misspelled field than lose it, turn unknown fields into errors in `application.yml`:

```yaml
spring:
  jackson:
    deserialization:
      fail-on-unknown-properties: true    # a misspelled field gets 400 instead of vanishing
```

Now a request with `"contents"` instead of `"content"` is refused:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "contents": "Milk, eggs"}'
```

```
HTTP/1.1 400
Content-Type: application/json

{"timestamp":"2026-12-22T00:26:16.090Z","status":400,"error":"Bad Request","path":"/notes"}
```

The log names the culprit: `Unrecognized property "contents" (class com.example.demo.note.CreateNoteRequest), not marked as ignorable`. The trade-off: a newer client that sends an extra field your app doesn't know yet is refused too. Pick one behaviour for the whole API, on purpose.

**The gotchas at a glance:**

| What you saw | Why | Fix |
|---|---|---|
| `"color":null` | `null` fields are written | `@JsonInclude(JsonInclude.Include.NON_NULL)` |
| `"empty":false` | `isEmpty()` looks like a property | `@JsonIgnore` on the method |
| Text lost after a rename | Names match letter for letter; unknown fields are ignored | `@JsonProperty("content")` |
| `500`, but the note was saved | A date pattern on an `Instant` with no zone | Keep ISO-8601, or add `timezone` |

## 5. Common beginner mistakes

- **Renaming a DTO field without `@JsonProperty`.** The JSON name follows the Java name, so the rename quietly changes your API, or drops what clients send.
- **Formatting an `Instant` without a time zone.** The response fails with a `500` after the data is saved. Keep ISO-8601, or add `timezone = "UTC"`.
- **Public `isX()` or `getX()` helpers on DTOs.** They show up in the JSON. Add `@JsonIgnore`, or give the helper a name that isn't a getter.
- **Mixing Jackson 2 and Jackson 3 imports.** Old tutorials import `com.fasterxml.jackson.databind.ObjectMapper`. In Spring Boot 4 the mapper lives in `tools.jackson.databind`, while the annotations stay in `com.fasterxml.jackson.annotation`.
- **Creating your own `new JsonMapper()`.** It doesn't have Spring Boot's settings, so its JSON looks different from your API's. If your code needs the mapper, inject the one Boot made.

## 6. Interview corner

### Q1. How does Spring turn a returned object into JSON?
- **What it is:** Spring MVC hands the return value to its HTTP message converter for JSON, which uses Spring Boot's shared Jackson mapper. Jackson reads the record's components, or a class's getters.
- **The goal:** controllers return plain Java objects, and every response gets the same JSON rules.
- **Notes example:** `NoteController` returns a `NoteResponse`, and the client receives `{"id":1,"title":"Call mum",...}` with the fields in the record's order.

### Q2. What happens to a JSON field that the request record doesn't have?
- **What it is:** Spring Boot configures Jackson to ignore unknown properties, so the field is skipped without an error.
- **The goal:** tolerate harmless extras from clients. The risk is that a misspelled or renamed field is lost in silence.
- **Notes example:** after renaming `content` to `text`, a client's `"content"` was dropped and the note was saved empty. `@JsonProperty("content")` fixed it; `fail-on-unknown-properties: true` would have answered `400`.

### Q3. How do you control the JSON shape of a response?
- **What it is:** shape it with the DTO first, then adjust single fields with `@JsonInclude`, `@JsonIgnore`, `@JsonProperty` and `@JsonFormat`, and app-wide rules with `spring.jackson.*`.
- **The goal:** a deliberate, stable contract with as few annotations as possible.
- **Notes example:** `NoteResponse` holds exactly the fields clients need; `NON_NULL` hides a missing colour, and `@JsonIgnore` keeps `isEmpty()` out.

## 7. Quick recap

- Jackson turns `NoteResponse` into JSON and JSON into `CreateNoteRequest`. Spring Boot 4 uses Jackson 3 (`tools.jackson`), and its annotations stay in `com.fasterxml.jackson.annotation`.
- `@JsonInclude(JsonInclude.Include.NON_NULL)` drops `null` fields; `@JsonIgnore` hides a getter-like helper.
- JSON names follow Java names, and unknown fields are ignored. Pin names with `@JsonProperty`.
- Keep dates as ISO-8601. A `@JsonFormat` pattern on an `Instant` needs a `timezone`, or the response fails after saving.
- Always check changes with curl: these bugs are invisible in the Java code.

## 8. Next up

The JSON now has a clear, stable shape. [4.4 SpringDoc OpenAPI and Swagger UI](04-springdoc-openapi.md) publishes that shape as documentation built from the code, with a page where anyone can try `POST /notes`.
