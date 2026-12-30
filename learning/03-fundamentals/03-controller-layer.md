# 3.3 Controller layer

> Builds on: [3.2 The main class and @SpringBootApplication](02-main-class-and-springbootapplication.md). `SpringApplication.run` scanned the packages, created the beans and started Tomcat. This lesson follows what happens next: how a class marked `@RestController` receives an HTTP request. It also starts the **Note app build-along**: lessons 3.3 to 3.10 each add one piece to one small app with one endpoint, `POST /notes`.

## 1. What it is

Your app is running, but it can't answer anyone yet. When a client sends `POST /notes` with some JSON, something has to catch that request and send an answer back. That something is a **controller**: the class that speaks HTTP.

Most Spring Boot apps split their work into three layers, and the controller is the first one, the **web layer**. You'll build one layer per lesson:

| Layer | Its one job | Lesson |
|---|---|---|
| **Controller** (web) | Take an HTTP request in, hand an HTTP response back | 3.3 (this one) |
| **Service** (business) | Make the decisions | 3.4 |
| **Repository** (data) | Load and save data | 3.5 |

First, you need a tiny class to hold the JSON data (`Note.java`):

```java
public class Note {
    private String title;
    private String content;
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getContent() { return content; }
    public void setContent(String content) { this.content = content; }
}
```

Then the smallest useful controller, which uses it to answer `POST /notes`:

```java
@RestController                    // this class answers HTTP requests with JSON
@RequestMapping("/notes")          // every path in this class starts with /notes
public class NoteController {

    @PostMapping                   // POST /notes runs this method
    public ResponseEntity<Note> createNote(@RequestBody Note note) {   // JSON body -> Note
        return ResponseEntity.status(HttpStatus.CREATED).body(note);   // 201 + the note as JSON
    }
}
```

A controller method does three things, and nothing more:

1. **Read the input** from the URL, the query string, or the JSON body.
2. **Call one service method** to do the real work (from lesson 3.4 on).
3. **Return the result**, which Spring writes as JSON with a status code.

## 2. Why it matters

The controller is your app's front door. Clients (a mobile app, a web page, another system) only ever see your app through it: its URLs, HTTP methods, status codes and JSON.

- **Clients depend on it.** A wrong URL or status code breaks every client that calls it, even when the Java code compiles and runs.
- **Thin controllers keep the rules in one place.** Notes arrive through the API today; an import job may create them later. If the rules live in the controller, that job skips them, or copies them until the copies drift apart.
- **Each part can change on its own.** If the URLs or the JSON change, only the controller changes. The rules stay where they are.

## 3. How it works

### 3.1 From `SpringApplication.run` to your controller method

Lesson 3.2 ended with "the app is ready for requests". Here is how a request finds its way to `NoteController`, starting from that same `run` call.

**At startup (once):**

1. **The controller becomes a bean.** `@SpringBootApplication` turns on component scanning from the main class's package, `com.example.demo`. `@RestController` is a kind of `@Component`, so the scan finds `NoteController`, and Spring creates one object of it.
2. **The web starter brings the server and the front door.** `spring-boot-starter-web` (named `spring-boot-starter-webmvc` in Spring Boot 4) is on the classpath, so auto-configuration creates the **DispatcherServlet** and starts **embedded Tomcat** on port 8080.
3. **Spring builds the route map.** Spring MVC reads the mapping annotations on every controller bean. It joins the class path (`/notes`) and the HTTP method (`POST`), and stores the result in a lookup table, its **handler mappings**: `POST /notes` → `NoteController.createNote`.

The DispatcherServlet is Spring MVC's single front door: Tomcat hands it every request. This pattern is called a **front controller**.

**On every request:**

4. **Tomcat receives the request.** `POST /notes` arrives on port 8080. Tomcat turns the bytes into a request object and hands it to the DispatcherServlet.
5. **The DispatcherServlet finds the method** in the route map. No matching path gives `404 Not Found`; a matching path with the wrong HTTP method, like `GET /notes`, gives `405 Method Not Allowed`.
6. **Spring builds the arguments.** An **HTTP message converter** (a helper that turns a request body into a Java object and back, using Jackson, lesson 4.3) reads the JSON body and creates a `Note`.
7. **Your method runs** and returns a `ResponseEntity`.
8. **The answer goes back as JSON.** The message converter writes the `Note` as JSON, and Tomcat sends it with status `201 Created`.

```
STARTUP, once                                  EVERY REQUEST
SpringApplication.run                          curl: POST /notes {"title": ...}
  scan: @RestController -> bean                      |
  web starter: Tomcat + DispatcherServlet            v
  route map: POST /notes                       Tomcat (port 8080)
             -> NoteController.createNote            |
                                                     v
                                               DispatcherServlet -> route map
                                                     |
                                                     v
                                               NoteController.createNote(note)
                                                     |
                                                     v
                                               Note -> JSON, 201 Created
```

You write none of this plumbing. You write the controller and its annotations, and Spring builds the route map from them.

### 3.2 `@RestController` vs `@Controller`

- **`@Controller`** marks a web class whose methods return the **name of a page** to render, such as an HTML template.
- **`@RestController`** = `@Controller` + `@ResponseBody`. `@ResponseBody` means "write the return value straight into the response body". For a REST API, that's JSON.

The Note app is a JSON API with no HTML pages, so `NoteController` is a `@RestController`. Every controller in this course is.

### 3.3 Mapping URLs: `@RequestMapping` and `@PostMapping`

```java
@RequestMapping("/notes")     // on the class: every path in it starts with /notes
public class NoteController {

    @PostMapping              // on the method: POST, and nothing added to the path = POST /notes
    public ResponseEntity<Note> createNote(@RequestBody Note note) { ... }
}
```

`@RequestMapping` on the class sets the shared start of the path. Each method then adds its HTTP method, and optionally more path, with a shortcut annotation:

| Annotation | HTTP method | Use it to |
|---|---|---|
| `@GetMapping` | `GET` | Read; changes nothing |
| `@PostMapping` | `POST` | Create something, or run an action |
| `@PutMapping` | `PUT` | Replace or update something that exists |
| `@DeleteMapping` | `DELETE` | Remove something |

Each shortcut is `@RequestMapping` with the method filled in: `@PostMapping` means the same as `@RequestMapping(method = RequestMethod.POST)`. Creating a note is a `POST`, and the build-along needs nothing else. Lesson 10.3 adds `PATCH` and more on each method.

### 3.4 Reading the input: `@RequestBody`, and two cousins

`@RequestBody` tells Spring: "turn the JSON body into this parameter".

```java
public ResponseEntity<Note> createNote(@RequestBody Note note)
// body {"title": "Groceries", "content": "Milk"}  ->  note.getTitle() returns "Groceries"
```

Jackson creates the `Note` and copies each JSON field into the property with the same name. Broken JSON never reaches your method: Spring answers `400 Bad Request` first.

Two more annotations read input from the URL instead. The build-along doesn't need them, but you'll meet them in every codebase, including the production Notes controller in section 4:

```java
@GetMapping("/{id}")                                   // GET /notes/7
public Note getNote(@PathVariable Long id) { ... }     // id = 7

@GetMapping                                            // GET /notes?search=milk
public List<Note> search(@RequestParam String search) { ... }   // search = "milk"
```

| Annotation | Reads | Use it to |
|---|---|---|
| `@PathVariable` | A part of the path, written `{name}` in the mapping | Say *which* thing: `/notes/7` |
| `@RequestParam` | A query parameter: a `key=value` pair after `?` | Filter or page a list: `?search=milk` |
| `@RequestBody` | The JSON body | Carry the data of a create or an action |

- Spring converts the text to the parameter's type. `/notes/abc` can't become a `Long`, so Spring answers `400 Bad Request` without calling your method.
- A `@RequestParam` is required by default; a missing one is also a `400`. `@RequestParam(required = false)` makes it optional.

### 3.5 The response: `ResponseEntity` and status codes

If a method returns a plain object, Spring answers **200 OK** with that object as JSON. To choose another status, or add a header, return a **`ResponseEntity`**: a wrapper that holds the body together with the status code and the headers.

```java
return ResponseEntity.status(HttpStatus.CREATED).body(note);   // 201 Created, the note as the body
```

| Status | Means | How you get it |
|---|---|---|
| **200 OK** | Done; here is the result | Return the object |
| **201 Created** | Something new now exists | `ResponseEntity.status(HttpStatus.CREATED).body(...)`, or `ResponseEntity.created(location).body(...)` to also send the new thing's URL in a `Location` header |
| **204 No Content** | Done; there's no body | `ResponseEntity.noContent().build()` |
| **400 Bad Request** | The request itself is wrong: broken JSON, `abc` for an id | Spring answers it before your method runs; lesson 3.7 adds rules for each field |
| **404 Not Found** | The thing doesn't exist | The service throws an exception; lesson 3.8 turns it into a 404 |

- **The controller chooses the success status.** It knows whether the action created something (`201`) or has nothing to return (`204`).
- **The controller doesn't build error responses.** No `try/catch` in each method. The service throws, and one central handler (lesson 3.8) picks the status for every controller.

A `201` usually carries a `Location` header with the new thing's URL, like `/notes/1`. That URL needs a `GET /notes/{id}` endpoint to work, and the build-along stays on one endpoint, so it sends `201` without it. Section 4 shows the `Location` version on a production Notes controller.

`@ResponseStatus(HttpStatus.CREATED)` on a method is a shorter way to set a fixed success status when you don't need a header. Lesson 3.10 uses it.

### 3.6 Keep controllers thin

A **thin controller** only does HTTP work: read the input, call one service method, return the result.

| Belongs in the controller | Doesn't belong in the controller |
|---|---|
| URLs and HTTP methods, `@PathVariable`, `@RequestParam`, `@RequestBody` | Business rules: "no two notes share a title", "an archived note can't be pinned" |
| Choosing the success status (`200`, `201`, `204`) | Loading or saving data |
| Returning the response object | SQL, database transactions |

Why so strict? Everything in the right-hand column will have its own home soon: the rules in lesson 3.4, the data in lesson 3.5. A controller that does that work itself skips those homes, and with them the rules every other caller relies on.

### 3.7 Build it, step 1 of 8: a controller that answers POST /notes

**1. Set up the project (once).** On [start.spring.io](https://start.spring.io) (lesson 3.1), pick Maven, Java, the newest Spring Boot 4.x, Group `com.example`, Artifact `demo`, Jar, YAML and Java 21. Add four dependencies: **Spring Web**, **Spring Data JPA**, **Validation** and **H2 Database**. Download, unzip, and open the project in your IDE.

- You get `DemoApplication` in `com.example.demo`, the base package (lesson 3.2).
- All four dependencies go in now, so `pom.xml` never changes again. JPA and validation sit unused until lessons 3.5 and 3.7.
- **H2** is a small database that runs in memory, inside your app. Spring Boot finds it on the classpath and sets one up by itself, so the app starts without any database settings.
- Until lesson 3.9, put every new file in `com.example.demo`, next to `DemoApplication`. Lesson 3.9 sorts them into packages.

**2. First, create `Note.java`**, a plain class that gives the JSON body a shape (lesson 3.5 teaches it to live in a database):

```java
package com.example.demo;

public class Note {

    private String title;
    private String content;

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getContent() { return content; }
    public void setContent(String content) { this.content = content; }
}
```

`Note` declares no constructor, so Java gives it an empty one. Jackson uses it to create a `Note`, then fills the fields through the setters.

**3. Next, create `NoteController.java`:**

```java
package com.example.demo;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/notes")
public class NoteController {

    @PostMapping
    public ResponseEntity<Note> createNote(@RequestBody Note note) {
        return ResponseEntity.status(HttpStatus.CREATED).body(note);
    }
}
```

**4. Run it** with `./mvnw spring-boot:run` (or the Run button next to `DemoApplication`). The log ends with `Started DemoApplication`. In a second terminal, send a note:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "Milk, eggs, bread"}'
```

- `-i` prints the status line and the headers, not just the body.
- `-X POST` picks the HTTP method, `-H` says the body is JSON, and `-d` is the body itself.
- On Windows, run curl in Git Bash or WSL, so the quotes work as written.

You get this back (other headers trimmed):

```
HTTP/1.1 201
Content-Type: application/json

{"content":"Milk, eggs, bread","title":"Groceries"}
```

Tomcat leaves out the word "Created" after `201`; the number is what counts. Jackson lists a plain class's fields in alphabetical order, which doesn't matter in JSON. Records, from lesson 3.6, keep the order you declare.

Nothing is saved yet: the controller only echoes the note back. That's fine for now. It proves the request travels from curl, through Tomcat and the DispatcherServlet, into your method, and back out.

## 4. Notes app example

The build-along has one endpoint. A production Notes API also reads, searches and archives notes, and uses everything from section 3: path variables, a query parameter, request bodies, and three different success statuses.

```java
package com.example.demo;

import java.net.URI;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/notes")
public class NoteController {

    @GetMapping("/{id}")                                    // 200 with one note
    public Note getNote(@PathVariable Long id) {
        Note note = new Note();
        note.setTitle("Groceries");
        note.setContent("Milk");
        return note;
    }

    @GetMapping                                             // GET /notes?search=milk
    public List<Note> search(@RequestParam(required = false) String search) {
        return List.of();
    }

    @PostMapping                                            // 201 with a Location header
    public ResponseEntity<Note> createNote(@RequestBody Note note) {
        return ResponseEntity.created(URI.create("/notes/1")).body(note);
    }

    @DeleteMapping("/{id}")                                 // 204, no body
    public ResponseEntity<Void> archiveNote(@PathVariable Long id) {
        return ResponseEntity.noContent().build();
    }
}
```

Every method has the same shape: read the input, return a result with a status. A pin endpoint (`POST /{id}/pin`) looks exactly like `archiveNote`, except it returns the updated note with `200`.

The GET methods return a `Note` they built on the spot. Lesson 3.4 moves that work out of the controller. The `Location` header points at `GET /notes/1`, which this controller now has.

Notes apps keep history, so `archiveNote` marks the note as archived instead of deleting the row; the client still sees "this note is gone" (lesson 10.3).

A `PUT` that updates a note has the same shape:

```java
@PutMapping("/{id}")                          // PUT /notes/7
public Note updateNote(@PathVariable Long id, @RequestBody Note note) {
    return note;
}
```

**What a client gets:**

| Request | Answer |
|---|---|
| `GET /notes/1` | `200 OK` with the note as JSON |
| `GET /notes?search=milk` | `200 OK` with a JSON list (empty if nothing matches) |
| `POST /notes` with `{"title": "Groceries"}` | `201 Created`, header `Location: /notes/1`, and the note |
| `DELETE /notes/1` | `204 No Content`, no body |
| `GET /notes/abc` | `400 Bad Request`: `abc` isn't a number |
| `GET /notes/99`, a note that doesn't exist | `404 Not Found`, once lesson 3.8 adds the error handler |

## 5. Common beginner mistakes

- **Business rules in the controller.** If the controller checks for a duplicate title, or whether a note is archived, an import job or any other entry point skips the check. Rules get their own home in lesson 3.4.
- **Loading or saving data in the controller.** Once the app has a database (lesson 3.5), it's tempting to save straight from the controller. That skips the rules and the transaction. The controller hands the work over instead.
- **`@Controller` on a JSON API.** Without `@ResponseBody`, Spring looks for a page to render instead of writing JSON, and the request fails. Use `@RestController`.
- **Forgetting `@RequestBody`.** Without it, Spring doesn't read the JSON body. It fills `Note` from query parameters instead, and you get a note full of `null`s.
- **Forgetting the JSON header in curl.** Without `-H "Content-Type: application/json"`, curl sends `-d` as form data, and Spring answers `415 Unsupported Media Type`.
- **`GET` for something that changes data.** `GET /notes/1/archive` can be called again by a browser, a cache or a crawler without anyone noticing. Use `POST`, `PUT` or `DELETE` for changes.
- **`200` for everything.** After creating a note, `201 Created` tells the client that something new exists. Use `204` when there's no body.
- **Mixing up `@PathVariable` and `@RequestParam`.** `{id}` in the path needs `@PathVariable`; `?search=milk` needs `@RequestParam`. The wrong one makes Spring look in the wrong place, and the request fails with `400`.
- **`try/catch` in every method to build error responses.** Let exceptions travel up; lesson 3.8 handles them in one place.

## 6. Interview corner

### Q1. How does an HTTP request reach a controller method in Spring Boot?
- **What it is:** At startup, component scanning registers the `@RestController` bean, the web starter starts embedded Tomcat and the DispatcherServlet, and Spring MVC builds a route map from the mapping annotations. On each request, Tomcat hands it to the DispatcherServlet, which looks up the method, builds the arguments, calls it and writes the result as JSON.
- **The goal:** One front door routes every request, so your code only declares URLs and works with Java objects.
- **Notes example:** `GET /notes/1` goes Tomcat → DispatcherServlet → `NoteController.getNote(1L)` → `Note` → JSON with `200 OK`.

### Q2. What is the difference between @Controller and @RestController?
- **What it is:** `@RestController` is `@Controller` plus `@ResponseBody`.
- **The goal:** With `@RestController`, return values are written straight into the response body as JSON, instead of being treated as the name of a page.
- **Notes example:** `NoteController` returns a `Note`, and the client receives it as JSON. The Notes app has no HTML pages, so it never needs plain `@Controller`.

### Q3. When do you use @PathVariable, @RequestParam and @RequestBody?
- **What it is:** Three ways to read input: from the path, from the query string, and from the JSON body.
- **The goal:** Path variables identify one thing, query parameters filter or page a list, and the body carries the data of a create or an action.
- **Notes example:** `GET /notes/1` uses `@PathVariable Long id`; `GET /notes?search=milk` uses `@RequestParam String search`; `POST /notes` reads `{"title": "Groceries"}` with `@RequestBody Note`.

### Q4. Why should controllers be thin?
- **What it is:** A thin controller reads the input, calls one service method, and returns the result with the right status. No rules, no repository calls.
- **The goal:** Every entry point gets the same rules and the same transaction, and the HTTP side can change without touching the rules.
- **Notes example:** `createNote` only reads the body and returns `201`. Lesson 3.4 adds the one service call; an import job will call that same service.

## 7. Quick recap

- At startup, scanning registers the `@RestController` bean, the web starter starts embedded Tomcat and the DispatcherServlet, and Spring MVC builds a route map (handler mappings) from URL + HTTP method to controller method.
- On each request: Tomcat → DispatcherServlet → route map → controller method → JSON response.
- `@RestController` = `@Controller` + `@ResponseBody`. `@RequestMapping` on the class sets the path prefix; `@GetMapping`, `@PostMapping`, `@PutMapping` and `@DeleteMapping` map each method.
- `@PathVariable` reads the path, `@RequestParam` the query string, `@RequestBody` the JSON body.
- Return the object for `200`; use `ResponseEntity` for `201 Created` (with a `Location` header when there's a URL to point to) or `204 No Content`. `400` and `404` come from Spring and the error handler, not from hand-written `try/catch`.
- Keep controllers thin: no business rules, no repository calls.
- **Build-along, step 1:** `NoteController` answers `POST /notes` with `201` and echoes the note back.

## 8. Next up

`NoteController` echoed the note back without deciding anything, and the production controller mapped extra URLs the same way. [3.4 Service layer](04-service-layer.md) shows where the decisions go, and how Spring hands the service to the controller.
