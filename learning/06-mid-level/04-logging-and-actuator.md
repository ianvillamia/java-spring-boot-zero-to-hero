# 6.4 Logging and Actuator

> Builds on: [6.3 Testing](03-testing.md) and [4.1 Lombok vs Java records](../04-common-libraries/01-lombok.md). Tests check the Notes app before release. Once it runs on a server, you can't step through it in a debugger. The console and a few built-in URLs are how you see inside it.

## 1. What it is

Two small things you'll add to the Notes app. A log line in `NoteService`:

```java
log.info("Created note {}", saved.getId());     // what happened, and to which note
```

And a URL you can ask at any time:

```bash
curl http://localhost:8080/actuator/health
```

```
{"groups":["liveness","readiness"],"status":"UP"}
```

**Logging** is the app writing short lines about what it's doing. Your code calls **SLF4J**, and Logback, Spring Boot's default engine behind it, writes the lines. This lesson is about writing the *useful* lines, and never the dangerous ones.

**Spring Boot Actuator** is a Spring Boot module that adds ready-made URLs under `/actuator` about the app itself, not about notes: is it up (`health`), and how busy is it (`metrics`). The numbers behind `metrics` come from **Micrometer**, a library that counts and times things inside the app.

## 2. Why it matters

- **Someone will ask "what happened?"** "Ana says her note didn't save at 9:20." Without a log line, support can only guess.
- **Servers need a yes-or-no answer.** A platform that runs the app needs a URL that says "healthy" or "not healthy", so it can stop sending users to a broken copy.
- **Slow is a bug too.** "Is creating a note fast?" needs numbers, not a feeling.
- **Logs leak.** Many people and tools read logs. A password or a private note in a log line is a leak, even if nobody meant it.

## 3. How it works

### 3.1 Break it: a refused note leaves no trace

Create a note, then send the same title again:

```bash
curl -i -u "ana:$ANA_PASSWORD" -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "Milk, eggs"}'
curl -i -u "ana:$ANA_PASSWORD" -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "Bread"}'
```

```
HTTP/1.1 201
HTTP/1.1 409
```

Now look at the console for those two requests:

```
INFO ... [nio-8080-exec-1] com.example.demo.common.TimingAspect : NoteService.createNote(..) took 258 ms
INFO ... [nio-8080-exec-2] com.example.demo.common.TimingAspect : NoteService.createNote(..) took 1 ms
```

The timer from lesson 6.1 says how long each call took, but not what happened. Was a note created? Which one? Why was the second refused? Tomorrow, nobody can tell.

### 3.2 Fix it: log what happened, with ids

Add Lombok's `@Slf4j` to `NoteService`, which writes a `log` field for you, and one line per outcome in `createNote`:

```java
@Transactional
public NoteResponse createNote(CreateNoteRequest request) {
    String title = request.title().trim();
    if (noteRepository.existsByTitleIgnoreCase(title)) {
        log.info("Refused a new note: the title is already taken");
        throw new DuplicateNoteTitleException(title);
    }
    Note saved = noteRepository.save(new Note(title, request.content()));
    log.info("Created note {}", saved.getId());           // {} is filled in only if INFO is on
    return NoteResponse.from(saved);
}
```

Restart and send the same two requests:

```bash
curl -s -o /dev/null -w "%{http_code}\n" -u "ana:$ANA_PASSWORD" -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" -d '{"title": "Groceries", "content": "Milk, eggs"}'
curl -s -o /dev/null -w "%{http_code}\n" -u "ana:$ANA_PASSWORD" -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" -d '{"title": "Groceries", "content": "Bread"}'
```

```
201
409
```

```
INFO ... [nio-8080-exec-1] com.example.demo.note.NoteService : Created note 1
INFO ... [nio-8080-exec-2] com.example.demo.note.NoteService : Refused a new note: the title is already taken
```

Now the story is in the log: note 1 was created, and a later request was refused as a duplicate.

### 3.3 What to log, and what never to log

**Log these:**

- What happened: created, refused, deleted, failed.
- Which thing it happened to: the note's id.
- How long slow things took, like the timer from 6.1.
- Unexpected errors, with the exception as the last argument, so the stack trace lands in the log.

**Never log these:**

- Passwords, the `Authorization` header, or tokens (lesson 6.2).
- Note titles and content. Notes are private; the id is enough to find the row.
- Whole request bodies "just in case". They're full of the two items above.

A handy test: would you be fine with this line on a big screen in a team meeting?

### 3.4 Logs a machine can search: structured logging

On a server, a **log collector** gathers lines from every copy of the app into one searchable place. Machines search JSON far better than free text. Turn it on only in production, with a profile (lesson 2.6), in `application-prod.yml`:

```yaml
logging:
  structured:
    format:
      console: ecs          # one JSON object per line (Elastic Common Schema)
```

Start with `SPRING_PROFILES_ACTIVE=prod` and the same "created" line becomes:

```
{"@timestamp":"2026-12-22T09:30:25.785963Z","log":{"level":"INFO","logger":"com.example.demo.note.NoteService"},"process":{"pid":82324,"thread":{"name":"http-nio-8080-exec-1"}},"message":"Created note 1","ecs":{"version":"8.11"}}
```

To make the id its own searchable field, use SLF4J's fluent style: `log.atInfo().addKeyValue("noteId", saved.getId()).log("Created a note")`. The JSON then gains `"noteId":1`, and the collector can find every line about note 1. This is called **structured logging**.

### 3.5 Ask the app how it's doing: health

Add `spring-boot-starter-actuator` (section 4 has the `pom.xml` lines), and say which endpoints to share over HTTP in `application.yml`:

```yaml
management:
  endpoints:
    web:
      exposure:
        include: health, metrics       # only these two; the rest stay hidden
```

The rules from lesson 6.2 still guard every URL, so give `SecurityConfig` two new rules, **above** the `/notes` ones:

```java
.requestMatchers("/actuator/health").permitAll()      // anyone may ask "are you up?"
.requestMatchers("/actuator/**").hasRole("ADMIN")     // everything else is for admins
```

```bash
curl -i http://localhost:8080/actuator/health
```

```
HTTP/1.1 200
Content-Type: application/vnd.spring-boot.actuator.v3+json

{"groups":["liveness","readiness"],"status":"UP"}
```

What happens behind that answer:

1. Actuator collects every **health indicator**: a bean that checks one thing. Spring Boot adds them for what you use, so the Notes app gets one for its database and one for free disk space.
2. It calls each one. The database indicator borrows a connection and checks that the database answers.
3. If **any** indicator says `DOWN`, the whole app is `DOWN`, and the answer becomes `503 Service Unavailable`.
4. Platforms read that status code and stop sending users to a copy that's `DOWN`. `liveness` and `readiness` are two extra checks for platforms like Kubernetes (lesson 8.8).

### 3.6 Count and time requests: metrics

Micrometer times every HTTP request on its own. Ask for the two `POST /notes` calls from section 3.2:

```bash
curl -u "admin:$ADMIN_PASSWORD" "http://localhost:8080/actuator/metrics/http.server.requests?tag=uri:/notes&tag=method:POST"
```

```
{"availableTags":[{"tag":"exception","values":["none"]},{"tag":"error","values":["none"]},{"tag":"outcome","values":["CLIENT_ERROR","SUCCESS"]},{"tag":"status","values":["409","201"]}],"baseUnit":"seconds","measurements":[{"statistic":"COUNT","value":2.0},{"statistic":"TOTAL_TIME","value":0.587741958},{"statistic":"MAX","value":0.499852208}],"name":"http.server.requests"}
```

Two requests, 0.59 seconds in total, the slowest 0.5 seconds (the very first request warms things up). Add `&tag=status:409` to count only refusals. A **tag** is a label like `status` or `uri` that lets you slice one metric.

Ana gets `403` here, and `/actuator/env` gives `404` because it isn't exposed. That's what you want.

## 4. Notes app example

**`pom.xml`:**

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-actuator</artifactId>
</dependency>
```

**`application.yml`** gains the `management` block; **`application-prod.yml`** holds the JSON logging:

```yaml
# application.yml
management:
  endpoints:
    web:
      exposure:
        include: health, metrics

# application-prod.yml
logging:
  structured:
    format:
      console: ecs
```

**`SecurityConfig`**, with the Actuator rules first:

```java
.authorizeHttpRequests(auth -> auth
    .requestMatchers("/actuator/health").permitAll()
    .requestMatchers("/actuator/**").hasRole("ADMIN")
    .requestMatchers(HttpMethod.DELETE, "/notes/**").hasRole("ADMIN")
    .requestMatchers("/notes/**").hasRole("USER")
    .anyRequest().authenticated())
```

**`NoteService`**, now with a logger:

```java
package com.example.demo.note;

import com.example.demo.note.dto.CreateNoteRequest;
import com.example.demo.note.dto.NoteResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
public class NoteService {

    private final NoteRepository noteRepository;

    public NoteService(NoteRepository noteRepository) {
        this.noteRepository = noteRepository;
    }

    @Transactional
    public NoteResponse createNote(CreateNoteRequest request) {
        String title = request.title().trim();
        if (noteRepository.existsByTitleIgnoreCase(title)) {
            log.info("Refused a new note: the title is already taken");
            throw new DuplicateNoteTitleException(title);
        }
        Note saved = noteRepository.save(new Note(title, request.content()));
        log.info("Created note {}", saved.getId());
        return NoteResponse.from(saved);
    }

    // getNote, getNotes, deleteNote and importNotes as in lessons 6.1 and 6.2
}
```

The `NoteControllerTest` from lesson 6.3 still passes: logging changes nothing a client sees.

## 5. Common beginner mistakes

- **`include: "*"` on a public port.** `env` and `heapdump` can reveal passwords and private notes. Expose only what you use, and keep the rest behind the `ADMIN` rule.
- **Logging secrets or private text.** Passwords, `Authorization` headers, tokens, note content. Log the id instead.
- **Building log text with `+`.** `log.info("Created note " + id)` builds the string even when INFO is off. Use `{}`: the text is only built when the level is on.
- **Health checks that call slow outside services.** If one is slow, your app looks `DOWN` for someone else's problem.
- **A metric tag per note.** `noteId` as a tag makes one time series per note and can swamp the monitoring system. Keep tags to a few fixed values, like `status`.
- **Swallowing an exception to log it.** Log it, then let it travel on, so the transaction still rolls back (lesson 6.1).

## 6. Interview corner

### Q1. What is Spring Boot Actuator?
- **What it is:** a module that adds endpoints under `/actuator` about the running app: `health`, `metrics`, `info`, `loggers` and more. Over HTTP, only `health` is shared by default.
- **The goal:** let people and platforms check and measure the app without you writing that code.
- **Notes example:** `/actuator/health` is open to everyone; `/actuator/metrics` needs the `ADMIN` role from lesson 6.2.

### Q2. How does the health endpoint decide UP or DOWN?
- **What it is:** it asks every health indicator (database, disk space, your own) and combines them. One `DOWN` makes the whole app `DOWN`, answered with `503`.
- **The goal:** one simple signal a platform can act on.
- **Notes example:** if the Notes database stops answering, `/actuator/health` returns `503` and the platform stops routing users to that copy.

### Q3. What should you log, and what should you never log?
- **What it is:** log what happened, to which id, how long it took, and unexpected errors with their stack trace. Never log passwords, tokens, `Authorization` headers or private content.
- **The goal:** logs that explain incidents without becoming a leak.
- **Notes example:** `Created note 1` and `Refused a new note: the title is already taken`, but never the note's title or text.

### Q4. What is structured logging, and why use it?
- **What it is:** writing each log line as a JSON object with named fields, instead of free text.
- **The goal:** let a log collector search and filter lines from many servers reliably.
- **Notes example:** with `ecs` in the `prod` profile and `addKeyValue("noteId", ...)`, support can find every line about note 1.

## 7. Quick recap

- Log what happened and which id, with `{}` placeholders. Never log secrets or note text.
- Structured logging writes JSON lines; turn it on in production with a profile.
- Actuator adds `/actuator/health` and `/actuator/metrics`; expose only what you use and protect the rest.
- Health combines indicators: any `DOWN` means `503`.
- Micrometer counts and times requests, sliced by tags like `status` and `uri`.

## 8. Next up

The metrics show the same note being loaded again and again. [6.5 Caching](05-caching.md) keeps a copy in memory, and shows the bug you get when that copy goes stale.
