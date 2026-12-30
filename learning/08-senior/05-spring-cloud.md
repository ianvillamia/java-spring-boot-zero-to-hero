# 8.5 Spring Cloud

> Builds on: [8.4 Monolith vs modular monolith vs microservices](04-monolith-modular-microservices.md), Docker from [8.3 Concurrency and data consistency](03-concurrency-and-consistency.md), placeholders and environment variables from [2.6 Profiles and configuration](../02-spring-core/06-profiles-and-configuration.md), and proxies from [6.1 AOP and proxies](../06-mid-level/01-aop-and-proxies.md). This lesson starts the `notes-system` project that lessons 8.5 to 8.8 build together.

## 1. What it is

By the end of this lesson, this curl goes through a front door on port 8080 into a separate `note-service` app:

```bash
curl -s -X POST localhost:8080/api/notes -H "Content-Type: application/json" \
  -d '{"title": "Gateway test", "content": "Hello through the front door"}'
```

To get there, you'll split the Notes app into three small apps and use two parts of **Spring Cloud**, a family of Spring projects for systems made of several apps:

- **Spring Cloud Gateway**: one front door that routes each request to the right app.
- **Resilience4j** (through its Spring Boot starter): retries and a circuit breaker, so one sick app doesn't drag the others down.

You add them as starters and configure them in `application.yml`, like everything else in Spring Boot.

## 2. Why it matters

Once an app is split (lesson 8.4), new problems appear right away:

- **Many doors.** Clients would need the address of every app. A gateway gives them one address.
- **Addresses change.** `localhost:8081` on your laptop is something else in Docker or Kubernetes. Addresses must come from configuration.
- **Failures spread.** If `note-service` waits on a slow `notification-service`, saving notes becomes slow too. That's a **cascading failure**.

Spring Cloud packages the standard answers, so every team doesn't reinvent them.

## 3. How it works

### 3.1 The project you'll build in 8.5 to 8.8

```text
 curl
   │  POST /api/notes
   ▼
 api-gateway :8080 ── /api/notes/** becomes /notes/** ──► note-service :8081 ──► PostgreSQL
                                                              │
                                                              │ POST /notifications
                                                              ▼
                                                        notification-service :8082
```

Each app is its own Spring Boot project, made at start.spring.io (lesson 3.1), side by side in one folder:

```text
notes-system/
├── docker-compose.yml        PostgreSQL now; more containers in 8.6 to 8.8
├── api-gateway/              new: Spring Cloud Gateway, port 8080
├── note-service/             your Notes app from 8.3, moved to port 8081
└── notification-service/     new: a tiny app that tells followers, port 8082
```

### 3.2 Step 1: PostgreSQL with Docker Compose

In 8.3 you started PostgreSQL with one long `docker run`. With several containers, teams describe them in a file instead. **Docker Compose** reads `notes-system/docker-compose.yml` and starts everything in it:

```yaml
services:
  postgres:
    image: postgres:18
    environment:
      POSTGRES_DB: notes
      POSTGRES_USER: notes
      POSTGRES_PASSWORD: notes
    ports:
      - "5432:5432"
```

```bash
cd notes-system
docker compose up -d      # start everything in docker-compose.yml, in the background
docker compose ps         # postgres should show as running
```

If the 8.3 `notes-db` container still runs, remove it first with `docker rm -f notes-db`, since both want port 5432.

### 3.3 Step 2: note-service on port 8081

Copy your Notes app from 8.3 into `note-service/`. Keep its datasource settings, and add a name and a new port:

```yaml
spring:
  application:
    name: note-service      # appears in logs now, and in metrics and traces later
server:
  port: 8081                # the gateway takes 8080
```

Start it, then check it directly with `curl -s localhost:8081/notes`. You get `[]`, an empty list.

### 3.4 Step 3: the API gateway

Create `api-gateway` at start.spring.io with the gateway dependency built on Spring MVC: `spring-cloud-starter-gateway-server-webmvc`. Spring Cloud has its own BOM, called a **release train**, so its libraries match each other and your Boot version. start.spring.io fills in the version:

```xml
<properties>
    <java.version>21</java.version>
    <spring-cloud.version><!-- filled in by start.spring.io for your Boot version --></spring-cloud.version>
</properties>

<dependencies>
    <dependency>
        <groupId>org.springframework.cloud</groupId>
        <artifactId>spring-cloud-starter-gateway-server-webmvc</artifactId>
    </dependency>
</dependencies>
```

```xml
<dependencyManagement>
    <dependencies>
        <dependency>
            <groupId>org.springframework.cloud</groupId>
            <artifactId>spring-cloud-dependencies</artifactId>
            <version>${spring-cloud.version}</version>
            <type>pom</type>
            <scope>import</scope>
        </dependency>
    </dependencies>
</dependencyManagement>
```

The gateway needs no Java code. One route in `application.yml` does the job, and port 8080 is the default:

```yaml
spring:
  application:
    name: api-gateway
  cloud:
    gateway:
      server:
        webmvc:
          routes:
            - id: notes
              uri: ${NOTE_SERVICE_URL:http://localhost:8081}
              predicates:
                - Path=/api/notes/**
              filters:
                - StripPrefix=1
```

A **route** says where to send matching requests. A **predicate** decides whether a request matches. A **filter** changes it on the way. Here's one request, step by step:

```text
 GET localhost:8080/api/notes/1
   1. predicate Path=/api/notes/** matches, so route "notes" handles it
   2. filter StripPrefix=1 drops the first path segment: /api/notes/1 → /notes/1
   3. the gateway sends GET http://localhost:8081/notes/1
   4. note-service answers, and the gateway passes the answer back to curl
```

`${NOTE_SERVICE_URL:http://localhost:8081}` reads an environment variable and falls back to the local address (lesson 2.6). Lesson 8.8 sets it when the apps run in containers.

Start the gateway and send the curl from section 1, then list the notes through it:

```bash
curl -s localhost:8080/api/notes
```

```text
[{"id":1,"title":"Gateway test","content":"Hello through the front door","likes":0,"createdAt":"2026-12-22T10:02:11.835Z"}]
```

A gateway is also the place for things **every** request needs: checking a login token, rate limits, request ids, CORS. It must not hold business rules, such as "titles must be unique". Those stay in the service that owns the data.

### 3.5 Step 4: notification-service, and a call between apps

Create `notification-service` with the Spring Web dependency. Set `spring.application.name: notification-service` and `server.port: 8082`. It gets its own copy of the event record, plus one endpoint:

```java
public record NoteCreatedEvent(Long noteId, String title) {}       // NoteCreatedEvent.java

@RestController                                                     // NotificationController.java
public class NotificationController {
    private static final Logger log = LoggerFactory.getLogger(NotificationController.class);

    @PostMapping("/notifications")
    public void noteCreated(@RequestBody NoteCreatedEvent event) {
        log.info("Notify followers: new note {} '{}'", event.noteId(), event.title());
    }
}
```

In `note-service`, add `spring-boot-starter-restclient`. **`RestClient`** is Spring's client for calling other apps over HTTP. Spring Boot provides a `RestClient.Builder` bean; you set the base URL and build one:

```java
@Component
public class NotificationClient {
    private final RestClient restClient;

    public NotificationClient(RestClient.Builder builder,
                              @Value("${notification-service.url}") String url) {
        this.restClient = builder.baseUrl(url).build();
    }

    public void noteCreated(NoteCreatedEvent event) {
        restClient.post().uri("/notifications").body(event).retrieve().toBodilessEntity();
    }
}
```

Give it the URL and timeouts in note-service's `application.yml`. Every call to another app needs a timeout, or a hung app hangs you too:

```yaml
notification-service:
  url: ${NOTIFICATION_SERVICE_URL:http://localhost:8082}
spring:
  http:
    clients:
      connect-timeout: 1s     # give up if the other app doesn't accept the connection
      read-timeout: 2s        # give up if it accepts but doesn't answer
```

Call it after each note is committed, with the `NoteCreatedEvent` from 8.1. `NoteService` stays unchanged:

```java
@Component
@RequiredArgsConstructor
public class NotifyFollowersListener {
    private final NotificationClient notificationClient;

    @TransactionalEventListener              // after the note is committed (lesson 8.1)
    public void onNoteCreated(NoteCreatedEvent event) {
        notificationClient.noteCreated(event);
    }
}
```

Create a note through the gateway. The notification-service log shows `Notify followers: new note 2 'Lunch'`.

### 3.6 Step 5: break it, then add Resilience4j

Stop `notification-service` and create another note. The curl still gets `201` and the note is saved, because the listener runs after the commit. But note-service logs a `ResourceAccessException` (connection refused), and that notification is gone for good. Now add the Resilience4j starter to note-service:

```xml
<dependency>
    <groupId>io.github.resilience4j</groupId>
    <artifactId>resilience4j-spring-boot4</artifactId>
    <version>2.4.0</version>                    <!-- check Maven Central for the latest 2.x -->
</dependency>
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-aspectj</artifactId>   <!-- the annotations work through a proxy -->
</dependency>
```

Annotate the call, and give `NotificationClient` a `Logger` field for the fallback. **Retry** tries again a few times, which rides out a short blip such as a restart. The **circuit breaker** watches the results and stops calling a service that keeps failing:

```java
@Retry(name = "notifications", fallbackMethod = "skipNotification")
@CircuitBreaker(name = "notifications")
public void noteCreated(NoteCreatedEvent event) {
    restClient.post().uri("/notifications").body(event).retrieve().toBodilessEntity();
}

private void skipNotification(NoteCreatedEvent event, Throwable cause) {   // same parameters + the error
    log.warn("notification-service unavailable, skipped note {}: {}", event.noteId(), cause.toString());
}
```

Tune both in note-service's `application.yml`:

```yaml
resilience4j:
  retry:
    instances:
      notifications:
        max-attempts: 3              # the first try plus two retries
        wait-duration: 500ms
        ignore-exceptions: io.github.resilience4j.circuitbreaker.CallNotPermittedException
  circuitbreaker:
    instances:
      notifications:
        sliding-window-size: 4       # judge the last 4 calls
        minimum-number-of-calls: 4
        failure-rate-threshold: 50   # open when half of them failed
        wait-duration-in-open-state: 30s
```

`CallNotPermittedException` is what the breaker throws while it's open. Ignoring it in the retry means "don't retry a call the breaker already refused". The breaker moves between three states:

```text
            half of the last 4 calls failed
  CLOSED ───────────────────────────────────► OPEN
  calls go through,                            calls fail at once and the
  results are counted                          fallback runs; after 30 s:
     ▲                                             │
     │ trial calls succeed                         ▼
     └──────────────────────────────────── HALF_OPEN: a few trial calls go
                       trial calls fail ──► back to OPEN
```

### 3.7 Step 6: watch it with curl

Expose the breaker's state with `management.endpoints.web.exposure.include: health, circuitbreakers`. With notification-service still stopped, create five notes through the gateway and time each one:

```bash
for i in 1 2 3 4 5; do
  curl -s -o /dev/null -w "note $i: %{http_code} in %{time_total}s\n" -X POST localhost:8080/api/notes \
    -H "Content-Type: application/json" -d "{\"title\": \"Breaker $i\", \"content\": \"x\"}"
done
curl -s localhost:8081/actuator/circuitbreakers
```

```text
note 1: 201 in 1.12s
note 2: 201 in 0.52s
note 3: 201 in 0.01s
note 4: 201 in 0.01s
note 5: 201 in 0.01s
{"circuitBreakers":{"notifications":{"bufferedCalls":4,"failedCalls":4,"failureRate":"100.0%","failureRateThreshold":"50.0%","notPermittedCalls":4,"slowCallRate":"0.0%","slowCallRateThreshold":"100.0%","slowCalls":0,"slowFailedCalls":0,"state":"OPEN"}}}
```

- **Note 1** tried three times, 500 ms apart: about one second of waiting.
- **Note 2** failed once more. That made 4 failures out of 4, so the breaker opened and refused the retry.
- **Notes 3 to 5** fail fast: the breaker is `OPEN`, so the fallback runs at once and saving stays quick.

Start notification-service again. After 30 seconds the breaker goes `HALF_OPEN`, a trial call succeeds, and it closes. Use different titles if you rerun the loop, since the Notes app refuses duplicates.

### 3.8 What bigger setups add

This project uses environment variables with local defaults, which is enough for three apps. Larger systems often add:

- **Config Server:** every app's settings in one Git repository. Apps load them at startup with `spring.config.import`.
- **Service discovery (Eureka):** apps register by name and send heartbeats. Callers ask for `note-service` and get a live instance, spreading the load.
- **Kubernetes (lesson 8.8):** its Services and DNS replace discovery, and ConfigMaps and Secrets replace Config Server. Retries and circuit breakers still live in your code.

## 4. Notes app example

What you built, at a glance:

| App | Port | What it does |
|---|---|---|
| `api-gateway` | 8080 | Routes `/api/notes/**` to note-service, dropping `/api` |
| `note-service` | 8081 | The Notes app from 8.3; calls notification-service with retry and a circuit breaker |
| `notification-service` | 8082 | Logs a line for every new note it hears about |
| PostgreSQL | 5432 | Started by `docker compose up -d` |

Run the whole system in four terminals, one per command:

```bash
cd notes-system && docker compose up -d
cd notes-system/note-service && ./mvnw spring-boot:run
cd notes-system/notification-service && ./mvnw spring-boot:run
cd notes-system/api-gateway && ./mvnw spring-boot:run
```

Then create a note through the gateway. The happy path ends with this line in notification-service's log:

```text
INFO 41877 --- [notification-service] [nio-8082-exec-1] ... : Notify followers: new note 7 'Weekly plan'
```

One honest gap remains: while the breaker is open, notifications are skipped and lost for good. Lesson 8.6 removes the direct call entirely.

## 5. Common beginner mistakes

- **Putting business rules in the gateway.** It routes and applies rules every request shares; "titles must be unique" stays in note-service.
- **No timeouts on calls between apps.** A breaker only helps if slow calls actually end. Set `connect-timeout` and `read-timeout`.
- **A fallback on `@CircuitBreaker` and on `@Retry`.** The breaker's fallback answers first, so the retry never sees a failure and never retries. Put the fallback on the outer `@Retry`.
- **Retrying calls that aren't safe to repeat.** A retried write runs twice unless it carries an `Idempotency-Key` (lesson 8.3).
- **Calling `this.noteCreated()` from inside `NotificationClient`.** The annotations work through a proxy, so a self-call skips them (lesson 8.1).

## 6. Interview corner

### Q1. What does an API gateway do, and what should it not do?
- **What it is:** one front door that matches each request with a predicate, changes it with filters, and forwards it to the right app.
- **The goal:** clients know one address, and every request gets the same cross-cutting checks: login tokens, rate limits, request ids, CORS.
- **Notes app example:** `api-gateway` matches `Path=/api/notes/**`, applies `StripPrefix=1`, and forwards to `note-service`. The unique-title rule stays in `NoteService`.

### Q2. Explain the three states of a circuit breaker.
- **What it is:** `CLOSED` lets calls through and counts failures; `OPEN` fails fast and runs the fallback; `HALF_OPEN` lets a few trial calls through to test recovery.
- **The goal:** stop wasting time on an app that is down, and give it room to recover.
- **Notes app example:** with notification-service stopped, saving took about a second per note until 4 of 4 calls failed. Then the breaker opened and saves took about 10 ms.

### Q3. When is retrying a call safe, and how do you configure it?
- **What it is:** retry only calls that are safe to repeat: reads, or writes with an idempotency key. Use a few attempts with a wait between them, and never retry a call the breaker refused.
- **The goal:** ride out short blips without turning an outage into a flood of repeated calls.
- **Notes app example:** `@Retry(name = "notifications")` makes 3 attempts 500 ms apart and ignores `CallNotPermittedException`, so an open breaker isn't retried.

### Q4. What do Config Server and service discovery solve, and what replaces them on Kubernetes?
- **What it is:** Config Server keeps every app's settings in one place; discovery lets apps find live instances by name. On Kubernetes, ConfigMaps, Secrets, Services and DNS do both jobs.
- **The goal:** no hard-coded addresses or settings copied into every app.
- **Notes app example:** this project reads `NOTE_SERVICE_URL` and `NOTIFICATION_SERVICE_URL` with local defaults; lesson 8.8 sets them for containers.

## 7. Quick recap

- `notes-system` has three apps: `api-gateway` (8080), `note-service` (8081) and `notification-service` (8082), plus PostgreSQL from Docker Compose.
- A gateway route is a predicate (`Path=/api/notes/**`), filters (`StripPrefix=1`) and a destination `uri`.
- `RestClient` calls another app; every call needs connect and read timeouts.
- `@Retry` rides out blips; `@CircuitBreaker` fails fast once an app keeps failing. Put the fallback on the outer `@Retry`.
- Watch the breaker at `/actuator/circuitbreakers`: `"state":"OPEN"` means calls are being refused.

## 8. Next up

A skipped notification is lost for good, and note-service still has to know notification-service exists. Next, note-service just announces each new note on a message broker, and notification-service reads it whenever it's ready: [8.6 Messaging and event-driven design](06-messaging-event-driven.md).
