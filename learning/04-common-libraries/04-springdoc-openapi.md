# 4.4 SpringDoc OpenAPI and Swagger UI

> Builds on: [4.3 Jackson JSON gotchas](03-jackson.md) and [3.8 Error handling](../03-fundamentals/08-error-handling.md). The Notes API now has a stable JSON shape and clean errors. But anyone who wants to call it still has to read your Java code to find out how. This lesson gives them a page that explains every endpoint and lets them try it.

## 1. What it is

Today, the only description of `POST /notes` is the code itself:

```java
@PostMapping
public ResponseEntity<NoteResponse> createNote(@Valid @RequestBody CreateNoteRequest request) {
    NoteResponse created = noteService.createNote(request);
    return ResponseEntity.status(HttpStatus.CREATED).body(created);
}
```

Add one dependency, and a library reads that code and serves two new URLs:

- **`/v3/api-docs`**: a JSON description of every endpoint: its URL, method, request body, responses and validation rules. It follows a standard format called **OpenAPI**.
- **`/swagger-ui.html`**: **Swagger UI**, a web page that draws that description and has a **Try it out** button on each endpoint.

The library is **SpringDoc** (`springdoc-openapi`). It builds the OpenAPI document from your controllers while the app runs. In short: OpenAPI is the format, Swagger UI is the page, and SpringDoc connects both to Spring.

## 2. Why it matters

- **Other people call your API.** A web or mobile front end, a tester, or you in six months. They need URLs, fields and status codes, not Java files.
- **Hand-written docs drift.** A wiki page about `POST /notes` doesn't know you added `color` in lesson 4.2. Docs built from the code change when the code does.
- **Trying beats reading.** Swagger UI sends real requests from the browser, so checking an endpoint takes seconds.
- **The docs are only as good as what the code says.** Section 3.3 shows SpringDoc guessing wrong, and how to correct it.

## 3. How it works

### 3.1 Break it: ask the Notes API to describe itself

```bash
curl -i http://localhost:8080/v3/api-docs
```

```
HTTP/1.1 404
Content-Type: application/json

{"timestamp":"2026-12-22T00:26:57.255Z","status":404,"error":"Not Found","path":"/v3/api-docs"}
```

Nothing there. The app can't describe itself, so the only docs are the Java files.

### 3.2 Fix it: add SpringDoc

Add the dependency to `pom.xml`:

```xml
<dependency>
    <groupId>org.springdoc</groupId>
    <artifactId>springdoc-openapi-starter-webmvc-ui</artifactId>
    <version>3.2.0</version>
</dependency>
```

- SpringDoc isn't part of Spring Boot, so you set the version. The 3.x line is the one for Spring Boot 4, and 3.2.0 is the release this lesson was checked with.
- `webmvc` means Spring MVC apps like this one. `ui` adds Swagger UI.

Restart and ask again:

```bash
curl -i http://localhost:8080/v3/api-docs
```

```
HTTP/1.1 200
Content-Type: application/json

{"openapi":"3.1.0","info":{"title":"OpenAPI definition","version":"v0"}, ... }
```

curl prints the whole document on one long line. Here is the part that describes the request body, formatted:

```json
"CreateNoteRequest": {
  "type": "object",
  "properties": {
    "title":   { "type": "string", "maxLength": 100, "minLength": 0 },
    "content": { "type": "string", "maxLength": 2000, "minLength": 0 },
    "color":   { "type": "string", "maxLength": 20, "minLength": 0 }
  },
  "required": ["title"]
}
```

You wrote none of this:

- `content`, not `text`: SpringDoc asks Jackson for the JSON names, so `@JsonProperty` from 4.3 counts.
- `maxLength` comes from `@Size`, and `required` from `@NotBlank` (lesson 3.7).
- `NoteResponse` in the same document has no `empty` field, because `@JsonIgnore` counts too.

### 3.3 Break it: docs that promise the wrong status

Now look at what the document says `POST /notes` answers:

```bash
curl -s http://localhost:8080/v3/api-docs
```

```
"post": {
  "tags": ["note-controller"],
  "operationId": "createNote",
  "responses": {
    "200": {
      "description": "OK",
      "content": { "*/*": { "schema": { "$ref": "#/components/schemas/NoteResponse" } } }
    }
  }
}
```

The real endpoint answers `201` on success (lesson 3.3), `400` for a blank title (3.7) and `409` for a duplicate (3.8). The docs list one response, `"200"`, and none of the errors. A client built from these docs would treat every `201` as unexpected.

Why? SpringDoc reads method signatures. `ResponseEntity<NoteResponse>` says "a `NoteResponse` comes back", but not which status: `HttpStatus.CREATED` is chosen inside the method, while it runs. The error handlers in `GlobalExceptionHandler` don't declare a status SpringDoc can read either.

### 3.4 Fix it: say what the endpoint really does

Describe the endpoint on the method, with SpringDoc's annotations:

```java
@PostMapping
@Operation(summary = "Create a note")
@ApiResponse(responseCode = "201", description = "Note created")
@ApiResponse(responseCode = "400", description = "Blank title or a field too long",
        content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
@ApiResponse(responseCode = "409", description = "A note with this title already exists",
        content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
public ResponseEntity<NoteResponse> createNote(@Valid @RequestBody CreateNoteRequest request) {
```

- `@Operation(summary = ...)` gives the endpoint a one-line title.
- Each `@ApiResponse` documents one status the endpoint really returns.
- The `content` part says the `400` and `409` bodies are a `ProblemDetail` (lesson 3.8). Leave it out, and SpringDoc reuses `NoteResponse` for the errors, which is wrong too.

The imports are `io.swagger.v3.oas.annotations.Operation`, `...responses.ApiResponse`, `...media.Content`, `...media.Schema` and `org.springframework.http.ProblemDetail`. Restart and look again:

```bash
curl -s http://localhost:8080/v3/api-docs
```

```
"summary": "Create a note",
"responses": {
  "201": { "description": "Note created", ... "$ref": "#/components/schemas/NoteResponse" },
  "400": { "description": "Blank title or a field too long", ... "$ref": "#/components/schemas/ProblemDetail" },
  "409": { "description": "A note with this title already exists", ... "$ref": "#/components/schemas/ProblemDetail" }
}
```

These annotations only change the docs. The endpoint behaves exactly as before.

### 3.5 Try POST /notes live in Swagger UI

First, check that the page is served:

```bash
curl -i http://localhost:8080/swagger-ui.html
```

```
HTTP/1.1 302
Location: /swagger-ui/index.html
```

Now open `http://localhost:8080/swagger-ui.html` in your browser:

1. Under **note-controller**, click **POST /notes**. You see "Create a note", the request body with its rules, and the `201`, `400` and `409` responses.
2. Click **Try it out**. The request body becomes editable, filled with placeholder values.
3. Replace them with `{"title": "Groceries", "content": "Milk, eggs", "color": "yellow"}` and click **Execute**.
4. Below, Swagger UI shows the curl command it sent, and the server's answer: code `201` and the new note.

The curl it shows works in a terminal too:

```bash
curl -X 'POST' 'http://localhost:8080/notes' \
  -H 'accept: */*' \
  -H 'Content-Type: application/json' \
  -d '{"title": "Groceries", "content": "Milk, eggs", "color": "yellow"}'
```

```
{"id":1,"title":"Groceries","content":"Milk, eggs","color":"yellow","createdAt":"2026-12-22T00:28:07.489576Z","updatedAt":"2026-12-22T00:28:07.489576Z"}
```

Click **Execute** a second time and you get `409`, with the `ProblemDetail` body from lesson 3.8. The docs and the real behaviour now agree.

### 3.6 How SpringDoc builds the document

1. At startup, Spring MVC builds its table of "URL + HTTP method → controller method" (lesson 3.3). SpringDoc reads the same table and finds `GET /notes` and `POST /notes`.
2. For each method, it reads the parameters: `@RequestBody CreateNoteRequest` becomes the request body.
3. For each type, it builds a **schema**: a description of a JSON object's fields. It asks Jackson for the field names.
4. It adds the validation rules: `@NotBlank` becomes `required`, and `@Size(max = 100)` becomes `maxLength`.
5. It reads the return type for the success response, then applies your `@Operation` and `@ApiResponse` details on top.
6. It serves the result at `/v3/api-docs`. Swagger UI is a static page that fetches that JSON and draws it.

Each endpoint in the document is called an **operation**. Because everything comes from the running code, the `color` field from 4.2 appeared without anyone writing docs. This style is called **code-first**. The opposite, **API-first**, writes the OpenAPI document by hand before any code exists.

## 4. Notes app example

**The complete `NoteController`**, with a `@Tag` that groups its endpoints under one heading:

```java
package com.example.demo.note;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/notes")
@Tag(name = "Notes", description = "Create and list notes")
@RequiredArgsConstructor
public class NoteController {

    private final NoteService noteService;

    @GetMapping
    @Operation(summary = "List all notes")
    public List<NoteResponse> listNotes() {
        return noteService.listNotes();
    }

    @PostMapping
    @Operation(summary = "Create a note")
    @ApiResponse(responseCode = "201", description = "Note created")
    @ApiResponse(responseCode = "400", description = "Blank title or a field too long",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(responseCode = "409", description = "A note with this title already exists",
            content = @Content(schema = @Schema(implementation = ProblemDetail.class)))
    public ResponseEntity<NoteResponse> createNote(@Valid @RequestBody CreateNoteRequest request) {
        NoteResponse created = noteService.createNote(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }
}
```

**Examples for Swagger UI.** `@Schema(example = ...)` replaces the placeholder values in **Try it out** with realistic ones:

```java
public record CreateNoteRequest(
        @Schema(example = "Groceries")
        @NotBlank @Size(max = 100) String title,

        @Schema(example = "Milk, eggs")
        @JsonProperty("content") @Size(max = 2000) String text,

        @Schema(description = "A colour label for the note", example = "yellow")
        @Size(max = 20) String color) {
}
```

**A title for the whole API.** The default title is "OpenAPI definition". An `OpenAPI` bean replaces it:

```java
package com.example.demo.common;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

    @Bean
    public OpenAPI notesOpenApi() {
        return new OpenAPI().info(new Info()
                .title("Notes API")
                .version("v1")
                .description("Create and list notes"));
    }
}
```

The document now starts with `"info": {"title": "Notes API", "description": "Create and list notes", "version": "v1"}`, and Swagger UI lists both endpoints under **Notes**.

**Docs off in production.** Public docs show everyone, attackers included, exactly what your API offers. Keep them for development and turn them off with a `prod` profile (lesson 2.6), in `application-prod.yml`:

```yaml
springdoc:
  api-docs:
    enabled: false
  swagger-ui:
    enabled: false
```

Started with `--spring.profiles.active=prod`, both URLs answer `404`:

```
HTTP/1.1 404
Content-Type: application/json

{"timestamp":"2026-12-22T00:28:34.969Z","status":404,"error":"Not Found","path":"/v3/api-docs"}
```

## 5. Common beginner mistakes

- **Trusting the generated statuses.** SpringDoc documented `200` for an endpoint that answers `201`, and no errors at all. Add `@ApiResponse` for every status the endpoint really returns.
- **Error responses without `content`.** Each `@ApiResponse` then reuses the method's return type, so the docs claim a `409` sends back a `NoteResponse`. Point errors at `ProblemDetail`.
- **Using the old springfox library.** Old tutorials use it, but it's no longer maintained and doesn't work with current Spring Boot. Use SpringDoc.
- **Repeating validation rules in descriptions.** `@Schema(description = "at most 100 characters")` copies `@Size(max = 100)`, which SpringDoc already reads. Two places to update means one goes stale.
- **Leaving the docs public by accident.** Decide on purpose, per environment. Once lesson 6.2 adds login, the docs URLs also need to be allowed through security.

## 6. Interview corner

### Q1. What is the difference between OpenAPI and Swagger UI?
- **What it is:** OpenAPI is a standard JSON or YAML format that describes a REST API. Swagger UI is a web page that draws an OpenAPI document and lets you try each endpoint.
- **The goal:** accurate, machine-readable docs, plus a quick way to test by hand.
- **Notes example:** `/v3/api-docs` is the Notes API's OpenAPI document; `/swagger-ui.html` shows it, and **Try it out** sends a real `POST /notes`.

### Q2. How does SpringDoc build the documentation?
- **What it is:** it reads Spring MVC's table of endpoints, the method signatures, the DTO types through Jackson, the validation annotations, and any `@Operation` or `@ApiResponse` details.
- **The goal:** docs that come from the code, so they can't drift away from it.
- **Notes example:** the `color` field from lesson 4.2 appeared in the docs without anyone editing them, and `@Size(max = 100)` showed up as `maxLength`.

### Q3. Why add @ApiResponse when SpringDoc already documents the endpoint?
- **What it is:** SpringDoc can only see what the signature says. A status chosen inside the method, or thrown by an exception handler, is invisible to it.
- **The goal:** docs that list every status a client must handle, with the right body for each.
- **Notes example:** `POST /notes` was documented as `200`; three `@ApiResponse` lines made it `201`, `400` and `409`, with `ProblemDetail` for the errors.

### Q4. Code-first or API-first?
- **What it is:** code-first generates the document from the code. API-first writes the document first, then builds code to match it.
- **The goal:** code-first is quick when one team owns the API. API-first helps when several teams must agree on the contract before anyone codes.
- **Notes example:** the Notes API is code-first with SpringDoc. If a separate front-end team needed a signed-off contract first, API-first would fit better.

## 7. Quick recap

- OpenAPI is the format, Swagger UI is the page, and SpringDoc builds the document from your Spring controllers.
- Add `springdoc-openapi-starter-webmvc-ui`, then read `/v3/api-docs` and open `/swagger-ui.html`.
- The docs pick up your DTOs, Jackson names and validation rules on their own.
- They can't see statuses chosen at runtime. Add `@Operation` and an `@ApiResponse` for each real status, with `ProblemDetail` for errors.
- Try endpoints live with **Try it out**, and turn the docs off in production with a profile.

## 8. Next up

Part 4 is complete: the Notes app is shorter, its mapping is checked, its JSON is deliberate, and its API documents itself. Part 5 opens up the one line that saves a note, `noteRepository.save(note)`. It starts with the SQL underneath it, typed by hand: [5.1 Day-to-day Spring Boot SQL crash course](../05-data/01-sql-crash-course.md).
