# 6.3 Testing

> Builds on: [6.2 Spring Security basics](02-spring-security-basics.md) and [3.4 Service layer](../03-fundamentals/04-service-layer.md). So far you checked every change by hand, with curl. This lesson lets the computer re-check the Notes app in seconds, every time you change something.

## 1. What it is

Here is a test for `NoteService.createNote`:

```java
@Test
void savesTheTitleWithoutExtraSpaces() {
    when(noteRepository.save(any(Note.class))).thenAnswer(call -> call.getArgument(0));   // hand back the note it was given

    NoteResponse response = noteService.createNote(new CreateNoteRequest("  Groceries ", "Milk"));

    assertThat(response.title()).isEqualTo("Groceries");      // what a user expects to see
}
```

A **test** is code that runs your code and checks the answer. This one needs no server, no database and no curl: `noteRepository` is a fake made by Mockito, a testing library you add in section 4. It runs in well under a second.

This lesson writes two kinds of test for the Notes app:

- **A unit test** checks one class on its own, like `NoteService`, with fakes for everything around it.
- **A web test** starts only the web part of Spring: `NoteController`, JSON, validation and your security rules. It checks what a curl would see, without starting Tomcat.

## 2. Why it matters

- **Curl checks are gone the moment you close the terminal.** A test runs again on every change, and on every teammate's machine.
- **Small changes break things far away.** Tidying one line in `NoteService` can change what every client sees. A test catches it before a user does.
- **Bugs are cheapest the minute they're made.** A failing test points at one method and one line, not "notes look weird sometimes".
- **Each kind catches different bugs.** A unit test can't see a wrong status code; a web test can't see a wrong SQL query. You want a few of each.

## 3. How it works

### 3.1 Break it: a tidy-up that keeps the spaces

Someone tidies `createNote` and, by accident, saves the raw title instead of the trimmed one:

```java
String title = request.title().trim();
if (noteRepository.existsByTitleIgnoreCase(title)) {
    throw new DuplicateNoteTitleException(title);
}
Note saved = noteRepository.save(new Note(request.title(), request.content()));   // oops: untrimmed
```

Nothing crashes. But `"  Groceries "` is stored with its spaces, and a later `"Groceries"` no longer counts as a duplicate. The test from section 1 lives in `src/test/java/com/example/demo/note/NoteServiceTest.java`:

```java
@ExtendWith(MockitoExtension.class)
class NoteServiceTest {

    @Mock NoteRepository noteRepository;          // a fake: no database
    @InjectMocks NoteService noteService;         // the real NoteService, given the fake

    @Test
    void savesTheTitleWithoutExtraSpaces() {
        when(noteRepository.save(any(Note.class))).thenAnswer(call -> call.getArgument(0));

        NoteResponse response = noteService.createNote(new CreateNoteRequest("  Groceries ", "Milk"));

        assertThat(response.title()).isEqualTo("Groceries");
    }
}
```

Run just this class:

```bash
./mvnw test -Dtest=NoteServiceTest
```

```
[ERROR] Tests run: 1, Failures: 1, Errors: 0, Skipped: 0, Time elapsed: 0.638 s <<< FAILURE! -- in com.example.demo.note.NoteServiceTest
[ERROR] com.example.demo.note.NoteServiceTest.savesTheTitleWithoutExtraSpaces -- Time elapsed: 0.626 s <<< FAILURE!
org.opentest4j.AssertionFailedError:

expected: "Groceries"
 but was: "  Groceries "
...
[ERROR] BUILD FAILURE
```

The test names the method, the expected value and the real one. That's the whole bug report.

### 3.2 Fix it: save the trimmed title, watch it turn green

```java
Note saved = noteRepository.save(new Note(title, request.content()));   // the trimmed title
```

```bash
./mvnw test -Dtest=NoteServiceTest
```

```
[INFO] Tests run: 1, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
```

Green. From now on, nobody can bring this bug back without this test failing first.

### 3.3 Break it: the controller forgets its 201

Another tidy-up removes `@ResponseStatus(HttpStatus.CREATED)` from `NoteController.createNote`. Notes still save, but clients now get `200` instead of `201`. A unit test can't see this: status codes, URLs, JSON and security rules are Spring's work, not `NoteService`'s. A web test can:

```java
@WebMvcTest(NoteController.class)                // start only the web part of Spring
@Import(SecurityConfig.class)                    // ...with our rules from lesson 6.2
class NoteControllerTest {

    @Autowired MockMvc mockMvc;                  // sends requests without a real server
    @MockitoBean NoteService noteService;        // a Mockito fake, registered as the bean

    @Test
    @WithMockUser(roles = "USER")                // act as a signed-in user
    void createsANoteWith201() throws Exception {
        mockMvc.perform(post("/notes").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\": \"Groceries\", \"content\": \"Milk\"}"))
                .andExpect(status().isCreated());
    }
}
```

```bash
./mvnw test -Dtest=NoteControllerTest
```

```
[ERROR] Tests run: 1, Failures: 1, Errors: 0, Skipped: 0, Time elapsed: 1.697 s <<< FAILURE! -- in com.example.demo.note.NoteControllerTest
java.lang.AssertionError: Status expected:<201> but was:<200>
...
[ERROR] BUILD FAILURE
```

`Status expected:<201> but was:<200>`: the same message a careful curl would have given you, without starting the app.

### 3.4 Fix it: put the 201 back

Restore `@ResponseStatus(HttpStatus.CREATED)` on `createNote` and run the test again:

```bash
./mvnw test -Dtest=NoteControllerTest
```

```
[INFO] Tests run: 1, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
```

### 3.5 What the web test starts, step by step

1. **JUnit finds `@WebMvcTest`** and asks Spring to build a small application context for the test (lesson 2.1).
2. **Spring loads only the web layer**: `NoteController`, `GlobalExceptionHandler`, JSON conversion, validation and the security filters. No `NoteRepository`, no database.
3. **`@Import(SecurityConfig.class)` adds your rules.** `@WebMvcTest` skips `@Configuration` classes, so without it Spring's default security answers every `POST` with `403`.
4. **`@MockitoBean` fills the gap.** `NoteController` needs a `NoteService`, so a Mockito fake goes into the context in its place.
5. **`MockMvc` sends each request** through the same filters and `DispatcherServlet` a real one would meet. `@WithMockUser` makes it look signed in.

Starting only one layer like this is called a **slice test**. Spring keeps the small context and reuses it for the next test class with the same setup, so a second run is quicker.

### 3.6 Which test catches which bug

| Bug | Unit test (`NoteServiceTest`) | Web test (`NoteControllerTest`) |
|---|---|---|
| Title saved with spaces | yes, in milliseconds | only if you check the JSON |
| `200` instead of `201` | no | yes |
| Blank title not refused with `400` | no | yes |
| Stranger allowed to create notes | no | yes |

The usual mix is many fast unit tests, some web tests, and a few slower tests of the whole app with a real database on top. That shape is called the **test pyramid**. [Part 9: Testing](../09-testing/01-why-we-test-and-the-test-pyramid.md) builds the whole pyramid step by step, including the database and full-app tests this lesson leaves out.

## 4. Notes app example

**Test dependencies** in `pom.xml`. The first brings JUnit, Mockito, AssertJ and `@WebMvcTest`; the second brings `@WithMockUser`:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-webmvc-test</artifactId>
    <scope>test</scope>
</dependency>
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-security-test</artifactId>
    <scope>test</scope>
</dependency>
```

**`NoteServiceTest`**, with its imports:

```java
package com.example.demo.note;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import com.example.demo.note.dto.CreateNoteRequest;
import com.example.demo.note.dto.NoteResponse;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class NoteServiceTest {

    @Mock NoteRepository noteRepository;
    @InjectMocks NoteService noteService;

    @Test
    void savesTheTitleWithoutExtraSpaces() {
        when(noteRepository.save(any(Note.class))).thenAnswer(call -> call.getArgument(0));

        NoteResponse response = noteService.createNote(new CreateNoteRequest("  Groceries ", "Milk"));

        assertThat(response.title()).isEqualTo("Groceries");
    }
}
```

**`NoteControllerTest`**, grown to three checks: the `201` with its JSON, a blank title refused before the service runs, and a stranger refused by the rules from 6.2:

```java
package com.example.demo.note;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.example.demo.config.SecurityConfig;
import com.example.demo.note.dto.CreateNoteRequest;
import com.example.demo.note.dto.NoteResponse;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(NoteController.class)
@Import(SecurityConfig.class)
class NoteControllerTest {

    @Autowired MockMvc mockMvc;
    @MockitoBean NoteService noteService;

    @Test
    @WithMockUser(roles = "USER")
    void createsANoteWith201() throws Exception {
        when(noteService.createNote(any(CreateNoteRequest.class)))
                .thenReturn(new NoteResponse(1L, "Groceries", "Milk", Instant.parse("2026-12-22T09:00:00Z")));

        mockMvc.perform(post("/notes").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\": \"Groceries\", \"content\": \"Milk\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("Groceries"));
    }

    @Test
    @WithMockUser(roles = "USER")
    void refusesABlankTitleWith400() throws Exception {
        mockMvc.perform(post("/notes").contentType(MediaType.APPLICATION_JSON).content("{\"title\": \"  \"}"))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(noteService);      // the service never ran
    }

    @Test
    void refusesAStrangerWith401() throws Exception {
        mockMvc.perform(post("/notes").contentType(MediaType.APPLICATION_JSON).content("{\"title\": \"Groceries\"}"))
                .andExpect(status().isUnauthorized());
    }
}
```

`jsonPath("$.title")` reads one field from the JSON answer. Run everything with `./mvnw test`: four tests, `BUILD SUCCESS`, in a few seconds.

## 5. Common beginner mistakes

- **Only testing the happy path.** The blank title and the stranger are where real bugs hide.
- **Forgetting `@Import(SecurityConfig.class)`.** Every request then meets Spring's default rules, and your `POST` tests fail with a puzzling `403`.
- **Mocking the class you're testing.** Then the test only proves Mockito works. Fake the neighbours, run the real class.
- **Starting the whole app for every test.** It's slow, so people stop running the tests. Most logic fits in a unit test.
- **Tests that depend on each other.** Each test sets up what it needs; JUnit may run them in any order.
- **A new `@MockitoBean` mix in every test class.** Each different mix makes Spring build a fresh context, and the suite slows down.

## 6. Interview corner

### Q1. What is the difference between a unit test and a `@WebMvcTest`?
- **What it is:** a unit test runs one class with fakes and no Spring. `@WebMvcTest` starts only Spring's web layer and sends requests through `MockMvc`.
- **The goal:** test logic fast, and test HTTP behaviour (status, JSON, validation, security) without a real server.
- **Notes example:** `NoteServiceTest` caught the untrimmed title in milliseconds. `NoteControllerTest` caught `200` instead of `201`.

### Q2. What is `@MockitoBean`, and how is it different from `@Mock`?
- **What it is:** `@Mock` makes a fake in a plain unit test. `@MockitoBean` makes a fake and puts it into the Spring test context as the bean.
- **The goal:** let Spring wire the real controller while the service behind it is fake.
- **Notes example:** `@MockitoBean NoteService` lets the real `NoteController` run with no repository and no database.

### Q3. How do you test an endpoint that needs a signed-in user?
- **What it is:** load your security rules with `@Import`, then mark the test with `@WithMockUser`, or leave it off to act as a stranger.
- **The goal:** prove the rules from lesson 6.2 hold, not just the happy path.
- **Notes example:** with `@WithMockUser(roles = "USER")`, `POST /notes` gets `201`; without it, `401`.

### Q4. What is the test pyramid?
- **What it is:** many fast unit tests at the bottom, some slice tests in the middle, a few full-app tests at the top.
- **The goal:** catch most bugs quickly and cheaply, and still prove the pieces work together.
- **Notes example:** `NoteServiceTest` is the bottom, `NoteControllerTest` the middle. Part 9 adds the database and full-app tests on top.

## 7. Quick recap

- A test runs your code and checks the answer, every time you change something.
- Unit tests use JUnit and Mockito with no Spring: fast, and they point at one line.
- `@WebMvcTest` with `MockMvc` and `@MockitoBean` checks URLs, status codes, JSON, validation and security.
- Add `@Import(SecurityConfig.class)` and `@WithMockUser` to test secured endpoints.
- Break it, watch it fail, fix it, watch it pass. Part 9 goes deeper.

## 8. Next up

Tests guard the app before release. Once it runs on a server, logs and Actuator show you what it's doing: [6.4 Logging and Actuator](04-logging-and-actuator.md). For more testing, Part 9 starts at [9.1 Why we test, and the test pyramid](../09-testing/01-why-we-test-and-the-test-pyramid.md).
