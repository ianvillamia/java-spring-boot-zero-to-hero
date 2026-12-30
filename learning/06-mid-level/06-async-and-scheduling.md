# 6.6 Async work and scheduling

> Builds on: [6.5 Caching](05-caching.md) and [6.1 AOP and proxies](01-aop-and-proxies.md). When someone creates a note, the Notes app now also sends them a notification. This lesson stops users waiting for it, and runs a cleanup job on a timer.

## 1. What it is

The end of `NoteService.createNote`, with one new line:

```java
Note saved = noteRepository.save(new Note(title, request.content()));
log.info("Created note {}", saved.getId());
notificationService.noteCreated(saved.getId());     // a slow call to another service
return NoteResponse.from(saved);
```

And the one annotation that stops the user waiting for it:

```java
@Async                                    // run this somewhere else; let the caller move on
public void noteCreated(Long noteId) {
    // ... call the email or push service ...
}
```

Each HTTP request runs on one **thread**: one line of work inside the app, like `nio-8080-exec-1` in your logs (Part 7 explains threads in depth). `@Async` runs the method on a different thread, so the request can finish without waiting. Work that runs without the caller waiting is called **asynchronous**.

A second tool, `@Scheduled`, runs a method on a timer, like "every night at 3 a.m.", with no request at all.

## 2. Why it matters

- **Users wait for things that aren't theirs.** If the notification service takes 3 seconds, creating a note takes 3 seconds.
- **Someone else's outage becomes yours.** If the notification service is down, should saving a note fail? No. The note matters more than the message.
- **Waiting wastes resources.** While a request thread waits, it holds a database connection inside the transaction too.
- **Some work has no request.** Tidying up old notes should happen every night, whether anyone calls the API or not.

## 3. How it works

### 3.1 Break it: a 3-second POST

Here is the notification service. `Thread.sleep` stands in for a slow email or push service:

```java
@Slf4j
@Service
public class NotificationService {

    public void noteCreated(Long noteId) {
        try {
            Thread.sleep(3000);                    // pretend: a slow outside service
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();    // the polite way to stop waiting (Part 7)
        }
        log.info("Sent the new-note notification for note {}", noteId);
    }
}
```

`NoteService` gets it through its constructor, next to `NoteRepository`, and calls it as in section 1. Now time a `POST`:

```bash
curl -s -o /dev/null -w "HTTP %{http_code} in %{time_total}s\n" -u "ana:$ANA_PASSWORD" \
  -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" -d '{"title": "Groceries", "content": "Milk, eggs"}'
```

```
HTTP 201 in 3.085156s
```

```
INFO ... [nio-8080-exec-1] com.example.demo.note.NoteService : Created note 1
INFO ... [nio-8080-exec-1] c.example.demo.note.NotificationService : Sent the new-note notification for note 1
INFO ... [nio-8080-exec-1] com.example.demo.common.TimingAspect : NoteService.createNote(..) took 3002 ms
```

Every line ran on the same request thread, `nio-8080-exec-1`. The user waited three seconds for a message they don't even see in the response. The timer from lesson 6.1 caught it too.

### 3.2 Fix it: @Async, switched on with @EnableAsync

Switch the feature on once, in a new config class:

```java
@Configuration
@EnableAsync                   // look for @Async and wrap those beans
public class AsyncConfig {
}
```

Then add `@Async` to `NotificationService.noteCreated`, as in section 1. Restart and time the same `POST`:

```bash
curl -s -o /dev/null -w "HTTP %{http_code} in %{time_total}s\n" -u "ana:$ANA_PASSWORD" \
  -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" -d '{"title": "Groceries", "content": "Milk, eggs"}'
```

```
HTTP 201 in 0.081896s
```

```
INFO ... [nio-8080-exec-1] com.example.demo.note.NoteService : Created note 1
INFO ... [nio-8080-exec-1] com.example.demo.common.TimingAspect : NoteService.createNote(..) took 2 ms
INFO ... [         task-1] c.example.demo.note.NotificationService : Sent the new-note notification for note 1
```

From 3 seconds to 0.08. The notification still goes out, three seconds later, on a thread called `task-1`.

### 3.3 What happens on an @Async call, step by step

1. **`NoteService` calls `noteCreated`**, and the call lands on `NotificationService`'s proxy (lesson 6.1). They're two beans, so it really goes through the proxy.
2. **The proxy wraps the call as a task**: a small object meaning "call `noteCreated` with `1`".
3. **It hands the task to an executor**: an object that runs tasks on threads. Spring Boot sets one up that keeps a **thread pool**, a set of ready threads named `task-1`, `task-2` and so on.
4. **The proxy returns at once.** `createNote` carries on, the transaction commits, and the user gets `201`.
5. **A pool thread runs the real method** on its own time.

Three things follow from that:

- **A call on `this` runs on the same thread.** It skips the proxy, so nothing is async.
- **Exceptions from a `void` `@Async` method never reach the caller.** It has moved on. By default they're only logged, so catch and log them inside the method.
- **The async method isn't inside the caller's transaction.** That belongs to the request thread. Pass plain values like the note's id, not a `Note` entity.

### 3.4 Break it: a cleanup job that never runs

Quick notes saved with a title and no text, then never touched for a month, are clutter. The team wants them gone every night. Spring Data builds the delete from the method name (lesson 3.5):

```java
long deleteByContentIsNullAndCreatedAtBefore(Instant cutoff);        // in NoteRepository

@Transactional                                                       // in NoteService
public long deleteEmptyNotesOlderThan(Duration age) {
    return noteRepository.deleteByContentIsNullAndCreatedAtBefore(Instant.now().minus(age));
}
```

A small job calls it. It runs every 10 seconds for now, so you can watch:

```java
@Slf4j
@Component
public class NoteCleanupJob {

    private final NoteService noteService;
    public NoteCleanupJob(NoteService noteService) {
        this.noteService = noteService;
    }

    @Scheduled(fixedRate = 10_000)                   // every 10 seconds, for now
    public void removeOldEmptyNotes() {
        long removed = noteService.deleteEmptyNotesOlderThan(Duration.ofDays(30));
        log.info("Cleanup removed {} empty notes", removed);
    }
}
```

Start the app and wait half a minute:

```bash
./mvnw spring-boot:run
```

```
INFO ... [           main] com.example.demo.DemoApplication : Started DemoApplication in 2.912 seconds (process running for 3.215)
```

Nothing else. No error, no warning, and no cleanup. `@Scheduled` is only a label, and nobody is reading it yet.

### 3.5 Fix it: switch on scheduling, then make it nightly

Same pattern as `@EnableAsync`:

```java
@Configuration
@EnableScheduling              // find every @Scheduled method and start its timer
public class SchedulingConfig {
}
```

```bash
./mvnw spring-boot:run
```

```
INFO ... [   scheduling-1] com.example.demo.note.NoteCleanupJob : Cleanup removed 0 empty notes
INFO ... [   scheduling-1] com.example.demo.note.NoteCleanupJob : Cleanup removed 0 empty notes
INFO ... [   scheduling-1] com.example.demo.note.NoteCleanupJob : Cleanup removed 0 empty notes
```

One line every 10 seconds, on the scheduler's own thread, `scheduling-1`. Once you've seen it work, switch to a nightly timer:

```java
@Scheduled(cron = "0 0 3 * * *", zone = "UTC")       // 03:00 UTC, every night
```

A **cron expression** is a short pattern for times. Spring's has six fields: second, minute, hour, day of month, month, day of week. `*` means "every".

| Annotation | Runs |
|---|---|
| `@Scheduled(fixedRate = 10_000)` | every 10 s, counted from the start of the last run |
| `@Scheduled(fixedDelay = 10_000)` | 10 s after the last run **finishes** |
| `@Scheduled(cron = "0 0 3 * * *", zone = "UTC")` | at 03:00 UTC every day |

Things to know:

- **Spring Boot's scheduler has one thread.** A job that runs for an hour delays every other scheduled job. Keep jobs short.
- **Always set a `zone`.** "3 a.m." on a server in another country is a different hour.
- **Every copy of the app runs the timer.** Three copies, three cleanups. A repeated delete is harmless; three nightly emails aren't. Run such jobs on one copy, or use a database lock.
- **An exception is logged and the timer carries on.** A job can fail quietly every night, so log clearly and watch it (lesson 6.4).

## 4. Notes app example

**`AsyncConfig`** and **`SchedulingConfig`**, in the `config` package:

```java
@Configuration
@EnableAsync
public class AsyncConfig {
}

@Configuration
@EnableScheduling
public class SchedulingConfig {
}
```

**`NotificationService`**, now async and careful with its own errors:

```java
package com.example.demo.note;

import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

@Slf4j
@Service
public class NotificationService {

    @Async
    public void noteCreated(Long noteId) {
        try {
            Thread.sleep(3000);                    // pretend: a slow outside service
            log.info("Sent the new-note notification for note {}", noteId);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (RuntimeException e) {
            log.error("Could not send the notification for note {}", noteId, e);   // nobody else will see it
        }
    }
}
```

**`NoteService`** takes both dependencies in its constructor:

```java
private final NoteRepository noteRepository;
private final NotificationService notificationService;

public NoteService(NoteRepository noteRepository, NotificationService notificationService) {
    this.noteRepository = noteRepository;
    this.notificationService = notificationService;
}
```

**`NoteCleanupJob`**, on its nightly timer:

```java
package com.example.demo.note;

import java.time.Duration;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Slf4j
@Component
public class NoteCleanupJob {

    private final NoteService noteService;

    public NoteCleanupJob(NoteService noteService) {
        this.noteService = noteService;
    }

    @Scheduled(cron = "0 0 3 * * *", zone = "UTC")
    public void removeOldEmptyNotes() {
        long removed = noteService.deleteEmptyNotesOlderThan(Duration.ofDays(30));
        log.info("Cleanup removed {} empty notes", removed);
    }
}
```

**One test needs a nudge.** `NoteServiceTest` from lesson 6.3 now fails with a `NullPointerException`: `@InjectMocks` has no fake `NotificationService` to pass in. Add one line, and it's green again:

```java
@Mock NotificationService notificationService;
```

## 5. Common beginner mistakes

- **Forgetting `@EnableAsync` or `@EnableScheduling`.** The annotations are silently ignored: `@Async` runs on the caller's thread, and `@Scheduled` never runs.
- **Calling an `@Async` method on `this`.** It skips the proxy and runs on the same thread.
- **Ignoring errors in a `void` `@Async` method.** The caller never sees them. Catch and log inside.
- **Passing entities to async methods.** The `Note` belongs to the caller's transaction. Pass the id.
- **Long jobs on the one-thread scheduler.** They hold up every other scheduled job.
- **Forgetting that every copy runs the schedule**, or leaving out `zone` on a cron job.

## 6. Interview corner

### Q1. How does `@Async` work?
- **What it is:** Spring wraps the bean in a proxy. The proxy turns each call into a task, hands it to an executor with a thread pool, and returns at once. A pool thread runs the real method. It needs `@EnableAsync`.
- **The goal:** let the caller carry on without waiting for slow work.
- **Notes example:** `POST /notes` dropped from 3 seconds to 0.08, and the notification ran on `task-1`.

### Q2. Why doesn't an `@Async` method see the caller's transaction?
- **What it is:** Spring ties the transaction (and the signed-in user) to the current thread. `@Async` runs the method on a different thread.
- **The goal:** treat async work as independent: it starts its own transaction if it needs one.
- **Notes example:** `NotificationService.noteCreated` gets the note's id, not the `Note` entity, and loads anything else itself.

### Q3. What's the difference between `fixedRate`, `fixedDelay` and `cron`?
- **What it is:** `fixedRate` starts runs at a steady pace; `fixedDelay` waits after each run finishes; `cron` runs at clock times. All need `@EnableScheduling`.
- **The goal:** pick the timer that matches the job.
- **Notes example:** `fixedRate = 10_000` to watch the cleanup during development, then `cron = "0 0 3 * * *"` with `zone = "UTC"` for the nightly run.

### Q4. What goes wrong with `@Scheduled` when you run several copies of the app?
- **What it is:** every copy runs every timer, so each job runs once per copy.
- **The goal:** make sure jobs with side effects run exactly once.
- **Notes example:** three copies would run the cleanup three times. That's harmless for a delete, but not for sending emails, so use a database lock or one copy.

## 7. Quick recap

- `@Async` (with `@EnableAsync`) runs a method on a pool thread through a proxy, so the caller doesn't wait.
- Async methods run outside the caller's transaction; pass ids and handle their errors inside.
- `@Scheduled` (with `@EnableScheduling`) runs a method on a timer: `fixedRate`, `fixedDelay` or `cron` with a `zone`.
- Spring Boot's scheduler has one thread, and every copy of the app runs every timer.
- Like `@Transactional` and `@Cacheable`, both are labels read by a proxy or a post-processor; forget the `@Enable...` and nothing happens.

## 8. Next up

This lesson kept meeting threads: request threads like `nio-8080-exec-1`, pool threads like `task-1`, and the scheduler's `scheduling-1`. Part 7 explains how Java threads really work, from the beginning: [7.1 What a thread is](../07-java-concurrency/01-what-a-thread-is.md).
