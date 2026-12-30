# 8.4 Monolith vs modular monolith vs microservices

> Builds on: [8.3 Concurrency and data consistency](03-concurrency-and-consistency.md), [3.9 Package structure by feature](../03-fundamentals/09-package-structure-by-feature.md), and `NoteCreatedEvent` with its listeners from [8.1 Design patterns inside Spring](01-design-patterns-in-spring.md). Your Notes app is one application with one database. This lesson asks whether it should be split into several, and what that would cost.

## 1. What it is

Here's your Notes app today, with a small notification feature that reacts to `NoteCreatedEvent`:

```text
notes-app/                                one project, one jar, one database
└── src/main/java/com/example/demo/
    ├── note/            NoteController, NoteService, NoteRepository, Note
    └── notification/    a listener that tells followers about each new note
```

Teams arrange the same features in one of three ways:

- **Monolith:** one app, built and deployed as one unit, with one database. Any class can call any other.
- **Modular monolith:** still one app and one deployment, but split inside into modules with enforced borders.
- **Microservices:** several small apps, each built, deployed and scaled on its own, each with its own database, talking over the network.

None of them is "the modern one". Each trades simplicity for independence, and the pictures below show exactly what you trade.

## 2. Why it matters

As the app and the team grow, real pressures show up:

- **Releases collide.** Two teams change the same jar, so one team's bug blocks the other team's release.
- **Load is uneven.** A bulk import sends 50,000 notifications while note traffic stays flat. In one app, you scale both.
- **Failures spread.** A memory leak in the notification code takes down note editing too.
- **Splitting has a price.** Network calls, no shared transactions, and more things to deploy and watch.

Choosing well means fixing the pressure you actually have, without paying for problems you don't.

## 3. How it works

### 3.1 Where the code lives

```text
 MONOLITH                   MODULAR MONOLITH              MICROSERVICES
 1 project, 1 jar           1 project, 1 jar              1 project and 1 jar per service
┌──────────────────────┐   ┌──────────────────────────┐   ┌──────────────┐ ┌──────────────┐
│ NoteController       │   │ ┌─ note ──────────────┐  │   │ note-service │ │ notification-│
│ NoteService ───┐     │   │ │ NoteService  (open) │  │   │              │ │ service      │
│ Notification   │     │   │ │ internal/ (closed)  │  │   │ NoteService  │ │ Notification │
│ Sender ◄───────┘     │   │ └──────────┬──────────┘  │   │ Note, ...    │ │ Sender       │
│                      │   │      event ▼             │   └──────────────┘ └──────────────┘
│ any class may call   │   │ ┌─ notification ──────┐  │    separate builds, releases
│ any other class      │   │ │ listens to events   │  │    and deploys
└──────────────────────┘   │ └─────────────────────┘  │
                           └──────────────────────────┘
```

- **Monolith:** fast to start and easy to refactor, because your IDE sees everything. Without borders it can slowly become a "big ball of mud" where every change touches everything.
- **Modular monolith:** the same single jar, but each module has a small public API and hides the rest. Modules talk through that API or through events.
- **Microservices:** each service is its own project and jar, so a team can release its service without waiting for anyone else.

### 3.2 Who owns the database

```text
 MONOLITH                   MODULAR MONOLITH              MICROSERVICES
┌──────────────────────┐   ┌────────────┬─────────────┐   ┌──────────────┐ ┌──────────────┐
│ notes app            │   │ note       │ notification│   │ note-service │ │ notification-│
└──────────┬───────────┘   └─────┬──────┴──────┬──────┘   └──────┬───────┘ │ service      │
           │ any table           │ own tables  │ own tables      │         └──────┬───────┘
┌──────────▼───────────┐   ┌─────▼─────────────▼──────┐   ┌──────▼───────┐ ┌──────▼───────┐
│ one database         │   │ one database, tables     │   │ notes DB     │ │ notifications│
│ every table shared   │   │ grouped by owner module  │   │              │ │ DB           │
└──────────────────────┘   └──────────────────────────┘   └──────────────┘ └──────────────┘
 one @Transactional         one @Transactional still      no transaction spans
 covers everything          covers both modules           both databases
```

This is the biggest difference. In microservices, each service owns its data, and nobody else touches its tables. That keeps services independent, but a single `@Transactional` method can no longer change both sides at once.

### 3.3 What a call looks like

```text
 MONOLITH                   MODULAR MONOLITH              MICROSERVICES
 noteService.createNote()   noteService.createNote()      note-service
   └─► sender.send(note)      └─► publishEvent(event)       └─► HTTP POST /notifications
                                    └─► listener runs              └─► notification-service
 a Java method call         a Java method call            a network call:
 nanoseconds                nanoseconds                   find the address, send JSON,
 can't get lost             can't get lost                wait milliseconds; it can time
                                                          out, fail, or arrive twice
```

A network call adds four new problems you never had with a method call:

- **Latency:** milliseconds instead of nanoseconds, on every call.
- **Partial failure:** the other side may be down, slow, or answer `500`, while yours is fine.
- **Versioning:** you can't change both sides in one commit, so the JSON must stay compatible.
- **Debugging:** one user action now leaves logs in several apps.

### 3.4 What happens when something breaks

```text
 MONOLITH                   MODULAR MONOLITH              MICROSERVICES
 notification code          notification code             notification-service
 runs out of memory         runs out of memory            runs out of memory
          │                          │                             │
          ▼                          ▼                             ▼
 the one app is DOWN:       the one app is DOWN:          only notification-service is
 nobody can save notes      module borders don't          DOWN; note-service keeps saving
                            help at runtime               notes, if it doesn't wait on it
```

That last condition matters. If `note-service` waits for `notification-service` on every save, it fails along with it. Lessons 8.5 and 8.6 show the two standard protections: failing fast, and not waiting at all.

### 3.5 The modular monolith up close

It's the monolith with four rules added:

1. **One module per business area**, such as `note` and `notification`, never per layer.
2. **Each module owns its tables.** Other modules don't query them.
3. **A small public API.** Everything else lives in an `internal` package that other modules never import.
4. **Events for "something happened".** The `note` module publishes `NoteCreatedEvent`; it never calls `notification` code.

Rules on paper erode, so teams check them automatically. **Spring Modulith** can fail the build when one module imports another module's `internal` classes.

### 3.6 When one action spans two services

Say "share a note" must mark the note as shared in `note-service` and send an invite from `notification-service`. Two databases means no single transaction.

- **Two-phase commit** (one coordinator committing both) exists, but it's slow and fragile between services, so teams rarely use it.
- **Eventual consistency** is the usual answer: the services may disagree for a moment, then catch up as messages arrive.
- **A saga** chains local transactions with events. If a later step fails, a **compensating action** undoes an earlier one: the invite fails, so `note-service` marks the note "not shared" again.

A saga can be **choreographed** (each service reacts to events, no boss) or **orchestrated** (one coordinator tells each service what to do).

### 3.7 Where to draw the borders

- **By business capability, not technical layer.** `note-service` and `notification-service` are good. A "controller service" and a "database service" are not.
- **Keep data that must change together in one service.** A note and its likes stay together, so the row lock from 8.3 still works.
- **Never share a database** between services. Shared tables couple them as tightly as a monolith, with network calls on top.

### 3.8 Choosing

| | Monolith | Modular monolith | Microservices |
|---|---|---|---|
| Deploy | One unit | One unit | Each service alone |
| Scale | All together | All together | Each service alone |
| Transactions | One `@Transactional` | One `@Transactional` | Sagas, eventual consistency |
| A crash | Takes everything down | Takes everything down | Takes one service down |
| Running it | One app to watch | One app to watch | Many apps, a gateway, tracing, containers |

Split a module out only when a real sign appears: a separate team blocked by shared releases, very different scaling or reliability needs, and borders that have stopped moving. Until then, start as a **modular monolith**: you keep the simple transactions, and the borders are ready if you split later.

## 4. Notes app example

The Notes app as a modular monolith. Each feature package has a public face and an `internal` package:

```text
com.example.demo
├── note/                 public: NoteService, NoteCreatedEvent
│   └── internal/         Note, NoteRepository, NoteController: nobody outside imports these
└── notification/         public: nothing, it only listens
    └── internal/         NoteCreatedListener
```

The notification module only reacts to the public event. Its class is package-private, so other modules can't even see it:

```java
package com.example.demo.notification.internal;

@Component
class NoteCreatedListener {
    private static final Logger log = LoggerFactory.getLogger(NoteCreatedListener.class);

    @TransactionalEventListener              // runs after the note is committed (lesson 8.1)
    public void onNoteCreated(NoteCreatedEvent event) {
        log.info("Notify followers: new note {} '{}'", event.noteId(), event.title());
    }
}
```

`NoteService` never mentions notifications. That border is exactly where a split would happen. If notifications one day need their own team and scaling, the module becomes its own app, and the event travels between apps instead of inside one:

```text
notes-system/
├── api-gateway/            the single front door for clients
├── note-service/           the note module, as its own app with its own database
└── notification-service/   the notification module, as its own app
```

The next four lessons build exactly this, step by step, so you feel each cost and each fix yourself.

## 5. Common beginner mistakes

- **Splitting because big companies do.** Microservices solve team and scaling problems you may not have, and add network and operations problems you will.
- **Splitting by technical layer.** A "database service" that every other service calls is a monolith with network calls in the middle.
- **Sharing one database between services.** Any table change can break another team, and nobody owns the data.
- **Expecting `@Transactional` across services.** It stops at the service border. Plan for eventual consistency.
- **A modular monolith without checks.** Without an automatic border check, someone imports `internal` code within a month.

## 6. Interview corner

### Q1. What is the difference between a monolith, a modular monolith and microservices?
- **What it is:** a monolith is one deployable app with free calls between classes. A modular monolith is one deployable app with enforced internal modules. Microservices are separately deployed apps, each with its own database, talking over the network.
- **The goal:** pick the least complex structure that solves the team's real pressures.
- **Notes app example:** the `note` and `notification` packages with `internal` subpackages are a modular monolith; `note-service` and `notification-service` would be microservices.

### Q2. What are the main costs of microservices?
- **What it is:** network latency, partial failure, API versioning, harder debugging, no cross-service transactions, and much more to operate: a gateway, tracing, containers, pipelines.
- **The goal:** pay those costs only for real benefits: independent releases, scaling and fault isolation.
- **Notes app example:** once split, saving a note and telling followers become two databases and a network hop, so a failing `notification-service` must not break saving notes.

### Q3. How do you choose service boundaries?
- **What it is:** by business capability. Keep data that must change together in one service, and never share a database.
- **The goal:** services that change and deploy independently, with transactions that still fit inside one service.
- **Notes app example:** a note and its likes stay in `note-service`, so the 8.3 row lock still works. Notifications only need the `NoteCreatedEvent`, so they split cleanly.

### Q4. Why might you choose a modular monolith over microservices?
- **What it is:** it keeps one deployment and simple transactions, while enforcing clean borders between business modules.
- **The goal:** get most of the design benefit now, and keep the option to split later along borders that already exist.
- **Notes app example:** `notification` listens to `NoteCreatedEvent` and imports nothing from `note.internal`, so splitting it out later is a packaging change, not a rewrite.

## 7. Quick recap

- Monolith: one app, one database, method calls. Modular monolith: the same, with enforced module borders. Microservices: separate apps and databases over the network.
- Network calls bring latency, partial failure, versioning and harder debugging.
- Database per service means no `@Transactional` across services: use eventual consistency and sagas with compensating actions.
- Draw borders by business capability, keep data that changes together, and never share a database.
- Start modular; split when a real team, scaling or reliability need shows up.

## 8. Next up

Splitting brings new problems: clients need one front door, and one slow service shouldn't drag down another. Next you'll build the `notes-system` project with a gateway and a protected call between services: [8.5 Spring Cloud](05-spring-cloud.md).
